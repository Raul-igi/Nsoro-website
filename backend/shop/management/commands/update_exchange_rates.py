"""
Fetch today's exchange rates now (instead of waiting for the shop to do it).

    uv run python manage.py update_exchange_rates

Once the site is live, this can run from a daily scheduled job.
"""

from django.core.management.base import BaseCommand, CommandError

from shop.rates import fetch_rates


class Command(BaseCommand):
    help = "Fetch and save today's exchange rates (per 1 US dollar)."

    def handle(self, *args, **options):
        table = fetch_rates()
        if table is None:
            raise CommandError("Couldn't fetch exchange rates. The old ones are kept.")
        self.stdout.write(
            self.style.SUCCESS(
                f"Saved {len(table.rates)} rates, updated {table.source_updated_at:%Y-%m-%d %H:%M} UTC"
            )
        )
