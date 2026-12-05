"""
The public storefront's API: open to everyone, read-only.

- GET /api/shop/catalog/    every published product, with its colours, photos, sizes
                            and which sizes are sold out (not the exact stock counts)
- GET /api/shop/currency/   the visitor's country and currency, plus today's exchange
                            rates, so the shop can show prices in their currency
"""

from django.conf import settings
from django.db.models import Prefetch
from django.utils.cache import patch_cache_control
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Colorway, Product

from .locations import COUNTRY_CURRENCY, TIMEZONE_COUNTRY
from .rates import current_rates


# One published product in the shape the storefront uses. Stock counts stay private:
# shoppers only learn which sizes are sold out.
def public_product(product):
    sizes = product.sizes
    colorways = []
    for colorway in product.colorways.all():
        images = [
            {
                "small": image.small.url,
                "medium": image.medium.url,
                "large": image.large.url,
                "alt": image.alt,
            }
            for image in colorway.images.all()
            if image.small and image.medium and image.large
        ]
        stock = {row.size: row.quantity for row in colorway.stock.all()}
        # One-size products keep their stock under an empty size name ("").
        sold_out = [size for size in (sizes or [""]) if stock.get(size, 0) <= 0]
        colorways.append(
            {
                "id": str(colorway.id),
                "name": colorway.name,
                "swatch": colorway.swatch,
                "background": colorway.background,
                "images": images,
                "soldOutSizes": sold_out,
            }
        )
    return {
        "slug": product.slug,
        "name": product.name,
        "description": product.description,
        "price": float(product.price_usd),
        "sizes": sizes,
        "sizeChart": product.size_chart or None,
        "colorways": colorways,
    }


# The whole published catalogue in one reply (the shop is small, so one request is
# faster than many). Browsers may reuse the reply for a minute.
class CatalogView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        products = Product.objects.filter(status=Product.Status.PUBLISHED).prefetch_related(
            Prefetch("colorways", queryset=Colorway.objects.prefetch_related("images", "stock"))
        )
        response = Response({"products": [public_product(p) for p in products]})
        patch_cache_control(response, public=True, max_age=60)
        return response


# Work out the visitor's country:
# 1. from the hosting service, once the site is live behind one that adds the
#    visitor's country to each request (e.g. Cloudflare's "CF-IPCountry" header);
# 2. otherwise from the time zone their browser reports (sent as ?tz=Africa/Nairobi).
# Returns a two-letter code like "KE", or None if it can't tell.
def visitor_country(request):
    header = getattr(settings, "COUNTRY_HEADER", "")
    if header:
        code = request.headers.get(header, "").upper()
        if len(code) == 2 and code.isalpha() and code != "XX":
            return code
    return TIMEZONE_COUNTRY.get(request.query_params.get("tz", ""))


# The visitor's country and currency (US dollars if unknown or if no rate exists for
# their currency), with all exchange rates so the shop can also offer a currency picker.
class CurrencyView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        country = visitor_country(request)
        rates = current_rates()
        currency = COUNTRY_CURRENCY.get(country or "", "USD")
        if currency not in rates["rates"]:
            currency = "USD"
        response = Response(
            {
                "country": country,
                "currency": currency,
                "rates": rates["rates"],
                "updated": rates["updated"],
            }
        )
        # Private: the answer depends on the visitor's own location.
        patch_cache_control(response, private=True, max_age=600)
        return response
