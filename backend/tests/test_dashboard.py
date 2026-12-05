"""
Tests for the sales dashboard's figures. Orders are saved straight into the test
database with chosen payment dates, so the sums can be checked by hand.
"""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from catalog.models import Colorway, Product, StockLevel
from orders.models import Order, OrderItem

TEST_PASSWORD = "test-owner-pass-123"


# A logged-in owner (staff account).
@pytest.fixture
def owner_client(db):
    get_user_model().objects.create_user(
        username="owner", email="owner@example.com", password=TEST_PASSWORD, is_staff=True
    )
    client = APIClient()
    client.login(username="owner", password=TEST_PASSWORD)
    return client


# A published shirt in black: 2 left in S (running low), 10 in M.
@pytest.fixture
def shirt(db):
    product = Product.objects.create(
        name="Shirt", status="published", price_usd=100, sizes=["S", "M"]
    )
    colorway = Colorway.objects.create(product=product, name="Black")
    StockLevel.objects.create(colorway=colorway, size="S", quantity=2)
    StockLevel.objects.create(colorway=colorway, size="M", quantity=10)
    return product, colorway


# Save an order paid `days_ago` days ago, for `quantity` shirts at KES 13,000 each.
def sold(shirt, days_ago, status="delivered", quantity=1, country="KE", channel="mobile_money"):
    product, colorway = shirt
    paid_at = timezone.now() - timedelta(days=days_ago)
    order = Order.objects.create(
        status=status,
        email="a@example.com",
        phone="1",
        first_name="A",
        last_name="B",
        address_line1="x",
        city="y",
        country=country,
        shipping_name="Kenya",
        subtotal_usd=100 * quantity,
        shipping_usd=0,
        total_usd=100 * quantity,
        kes_rate=130,
        total_kes=13000 * quantity,
        paid_at=paid_at if status != "pending" else None,
        payment_channel=channel,
    )
    OrderItem.objects.create(
        order=order,
        product=product,
        colorway=colorway,
        product_name="Shirt",
        colorway_name="Black",
        size="M",
        unit_price_usd=100,
        quantity=quantity,
    )
    return order


# Only paid, not cancelled or returned, orders in the period count; the previous
# period is counted separately for comparison; every day has a chart entry.
def test_dashboard_totals(owner_client, shirt):
    sold(shirt, 1, quantity=2)  # KES 26,000
    sold(shirt, 3, status="paid", country="UG", channel="card")  # KES 13,000
    sold(shirt, 2, status="cancelled")  # not a sale
    sold(shirt, 0, status="pending")  # not paid
    sold(shirt, 10)  # the week before: KES 13,000

    data = owner_client.get("/api/admin/dashboard/?period=7d").json()
    summary = data["summary"]
    assert summary["revenue_kes"] == 39000
    assert summary["orders"] == 2
    assert summary["average_kes"] == 19500
    assert summary["items"] == 3
    assert summary["previous"]["revenue_kes"] == 13000

    assert len(data["series"]) == 7
    assert sum(day["revenue_kes"] for day in data["series"]) == 39000

    assert data["best_sellers"][0]["units"] == 3
    assert data["best_sellers"][0]["revenue_kes"] == 39000
    assert [c["country"] for c in data["countries"]] == ["KE", "UG"]
    assert {m["channel"]: m["orders"] for m in data["payment_methods"]} == {
        "mobile_money": 1,
        "card": 1,
    }


# The to-do list: paid orders to pack, and sizes running low.
def test_dashboard_to_do(owner_client, shirt):
    sold(shirt, 0, status="paid")
    data = owner_client.get("/api/admin/dashboard/").json()
    assert data["period"] == "30d"
    assert data["todo"]["to_pack"] == 1
    assert data["todo"]["low_stock"][0]["size"] == "S"
    assert data["todo"]["low_stock_total"] == 1


# Twelve months are grouped by month; the dashboard is for the owner only.
def test_dashboard_months_and_login(owner_client, shirt):
    sold(shirt, 40)
    data = owner_client.get("/api/admin/dashboard/?period=12m").json()
    assert data["granularity"] == "month"
    assert len(data["series"]) == 12
    assert sum(m["revenue_kes"] for m in data["series"]) == 13000
    assert APIClient().get("/api/admin/dashboard/").status_code == 403
