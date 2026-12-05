"""
Exchange rates: how many of each currency one US dollar buys.

Rates come from ExchangeRate-API's free service (https://www.exchangerate-api.com),
which updates once a day and needs no account. Its terms ask sites to credit it;
the credit link was taken off the site at the owner's request.

How rates stay fresh without slowing the shop down:
- The latest rates are kept in the database, and in memory for 10 minutes, so most
  visits don't touch the database at all.
- When the saved rates are more than a day old, the next visitor's request fetches
  new ones (only one request at a time does this). If the service can't be reached,
  the shop keeps using the last saved rates.
- `uv run python manage.py update_exchange_rates` fetches them on demand, e.g. from a
  daily scheduled job once the site is live.
"""

import json
import logging
from datetime import UTC, datetime, timedelta
from urllib.request import Request, urlopen

from django.core.cache import cache
from django.utils import timezone

from .models import RateTable

logger = logging.getLogger(__name__)

RATES_URL = "https://open.er-api.com/v6/latest/USD"
MAX_AGE = timedelta(hours=24)  # refresh rates older than this
MEMORY_SECONDS = 10 * 60  # keep rates in memory this long between database reads
CACHE_KEY = "shop:exchange-rates"
LOCK_KEY = "shop:exchange-rates:refreshing"


# Ask the rate service for today's rates and save them. Returns the saved RateTable,
# or None if the service couldn't be reached or answered with something unexpected.
def fetch_rates():
    try:
        request = Request(RATES_URL, headers={"User-Agent": "nsoro-shop"})
        with urlopen(request, timeout=5) as response:
            data = json.load(response)
        if data.get("result") != "success" or data.get("base_code") != "USD":
            raise ValueError("unexpected reply")
        rates = {code: float(rate) for code, rate in data["rates"].items() if rate}
        updated = datetime.fromtimestamp(data["time_last_update_unix"], tz=UTC)
    # Any failure (no internet, service down, odd reply): keep the old rates.
    except Exception:
        logger.warning("Couldn't fetch exchange rates", exc_info=True)
        return None
    table = RateTable.objects.create(rates=rates, source_updated_at=updated)
    # Keep only the newest few sets, so the table doesn't grow forever.
    old = RateTable.objects.values_list("id", flat=True)[5:]
    RateTable.objects.filter(id__in=list(old)).delete()
    cache.delete(CACHE_KEY)
    return table


# The current rates as {"rates": {...}, "updated": "<ISO time>"}. Always includes
# USD at 1, even before any rates were ever fetched.
def current_rates():
    cached = cache.get(CACHE_KEY)
    if cached:
        return cached

    table = RateTable.objects.first()
    stale = table is None or timezone.now() - table.fetched_at > MAX_AGE
    # cache.add only succeeds for one request at a time, so only one fetches.
    if stale and cache.add(LOCK_KEY, True, timeout=60):
        try:
            table = fetch_rates() or table
        finally:
            cache.delete(LOCK_KEY)

    result = {
        "rates": {**(table.rates if table else {}), "USD": 1.0},
        "updated": table.source_updated_at.isoformat() if table else None,
    }
    cache.set(CACHE_KEY, result, MEMORY_SECONDS)
    return result
