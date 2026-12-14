"""
Tests for the public storefront API: the published catalogue and visitor currency.
No real exchange-rate service is called: rates are saved in the test database first.
"""

import pytest
from django.core.cache import cache
from django.utils import timezone

from catalog.models import Colorway, Product, ProductImage, StockLevel
from shop.models import RateTable


# Start every test with an empty in-memory cache, so saved rates aren't reused.
@pytest.fixture(autouse=True)
def fresh_cache():
    cache.clear()


# Saved exchange rates, fresh enough that the shop won't try to fetch new ones.
@pytest.fixture
def rates(db):
    return RateTable.objects.create(
        rates={"KES": 130.0, "UGX": 3700.0, "EUR": 0.92}, source_updated_at=timezone.now()
    )


# A product with one colour, one photo (file names only) and stock for two sizes.
def make_product(name, status, stock):
    product = Product.objects.create(
        name=name, status=status, price_usd=100, sizes=list(stock), size_chart=[]
    )
    colorway = Colorway.objects.create(product=product, name="Black")
    ProductImage.objects.create(
        colorway=colorway, original="x.jpg", small="s.webp", medium="m.webp", large="l.webp"
    )
    for size, quantity in stock.items():
        StockLevel.objects.create(colorway=colorway, size=size, quantity=quantity)
    return product


# Only published products are listed, sold-out sizes are named, and stock counts
# themselves aren't shared.
@pytest.mark.django_db
def test_catalog_lists_published_only(client):
    make_product("Shirt", "published", {"S": 2, "M": 0})
    make_product("Secret", "draft", {"S": 1})
    data = client.get("/api/shop/catalog/").json()
    assert [p["name"] for p in data["products"]] == ["Shirt"]
    colorway = data["products"][0]["colorways"][0]
    assert colorway["soldOutSizes"] == ["M"]
    assert colorway["images"][0]["small"].endswith("s.webp")
    assert "stock" not in colorway
    assert data["products"][0]["price"] == 100.0


# Archiving a product takes it off the shop on the very next request, while an unchanged
# catalogue is answered with a tiny "304 Not Modified" instead of being sent again.
@pytest.mark.django_db
def test_archived_product_disappears_at_once(client):
    product = make_product("Shirt", "published", {"S": 2})
    first = client.get("/api/shop/catalog/")
    assert "no-cache" in first["Cache-Control"]
    assert "max-age" not in first["Cache-Control"]
    tag = first["ETag"]
    assert client.get("/api/shop/catalog/", headers={"If-None-Match": tag}).status_code == 304

    product.status = "archived"
    product.save()
    after = client.get("/api/shop/catalog/", headers={"If-None-Match": tag})
    assert after.status_code == 200
    assert after.json()["products"] == []


# A Nairobi time zone means Kenya and Kenyan shillings.
def test_currency_from_time_zone(client, rates):
    data = client.get("/api/shop/currency/?tz=Africa/Nairobi").json()
    assert data["country"] == "KE"
    assert data["currency"] == "KES"
    assert data["rates"]["KES"] == 130.0
    assert data["rates"]["USD"] == 1.0


# Unknown places, and currencies without a rate, fall back to US dollars.
def test_currency_falls_back_to_usd(client, rates):
    assert client.get("/api/shop/currency/").json()["currency"] == "USD"
    # Japan's yen has no saved rate in this test.
    assert client.get("/api/shop/currency/?tz=Asia/Tokyo").json()["currency"] == "USD"


# When the hosting service names the visitor's country, that wins over the time zone.
def test_currency_from_hosting_header(client, rates, settings):
    settings.COUNTRY_HEADER = "CF-IPCountry"
    data = client.get("/api/shop/currency/?tz=Africa/Nairobi", HTTP_CF_IPCOUNTRY="UG").json()
    assert data["currency"] == "UGX"
