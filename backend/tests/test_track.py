"""
Tests for "Track my order": the order number and email must both match, unpaid
checkouts can't be looked up, and private timeline notes are never shown.
"""

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from orders.models import Order, OrderEvent


# Start each test with empty rate-limit counters.
@pytest.fixture(autouse=True)
def fresh_limits():
    cache.clear()


# A shipped order with a private note in its timeline.
@pytest.fixture
def shipped(db):
    order = Order.objects.create(
        status="shipped",
        email="Ann@Example.com",
        phone="1",
        first_name="Ann",
        last_name="W",
        address_line1="x",
        city="y",
        country="KE",
        shipping_name="Nairobi delivery",
        subtotal_usd=100,
        shipping_usd=0,
        total_usd=100,
        kes_rate=130,
        total_kes=13000,
        paid_at=timezone.now(),
        carrier="DHL",
        tracking_number="123",
    )
    OrderEvent.objects.create(order=order, status="paid", message="Paid KES 13,000")
    OrderEvent.objects.create(order=order, status="shipped", message="Rude customer, careful")
    return order


# The right number and email (any capitals, with or without #) show the order's
# steps and tracking, without any timeline messages.
def test_track_order(shipped):
    response = APIClient().post(
        "/api/shop/track/",
        {"number": f"#{shipped.number.lower()}", "email": " ann@example.com "},
        format="json",
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "shipped"
    assert [step["status"] for step in data["steps"]] == ["paid", "shipped"]
    assert data["carrier"] == "DHL"
    assert "careful" not in response.content.decode()
    assert "address" not in response.content.decode()


# A wrong email, a wrong number or an unpaid checkout all get the same "not found".
def test_track_refusals(shipped):
    client = APIClient()
    wrong_email = client.post(
        "/api/shop/track/", {"number": shipped.number, "email": "x@example.com"}, format="json"
    )
    wrong_number = client.post(
        "/api/shop/track/", {"number": "NS999999", "email": "ann@example.com"}, format="json"
    )
    assert wrong_email.status_code == wrong_number.status_code == 404
    assert wrong_email.json() == wrong_number.json()

    shipped.status = "pending"
    shipped.save()
    unpaid = client.post(
        "/api/shop/track/", {"number": shipped.number, "email": "ann@example.com"}, format="json"
    )
    assert unpaid.status_code == 404


# After 10 tries in a minute from one address, further tries are refused for a while.
def test_track_rate_limit(shipped):
    client = APIClient()
    answers = [
        client.post(
            "/api/shop/track/", {"number": "NS1", "email": "a@b.com"}, format="json"
        ).status_code
        for _ in range(11)
    ]
    assert answers[:10] == [404] * 10
    assert answers[10] == 429
