"""
Tests for delivery options, checkout, Paystack payments and the portal's orders.

Paystack is never really called: its two functions are swapped for stand-ins that
answer like Paystack would. Emails are captured by Django's test mail box, and sent
straight away instead of in the background, so the tests can check them.
"""

import hashlib
import hmac
import json

import pytest
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from rest_framework.test import APIClient

from catalog.models import Colorway, Product, ProductImage, StockLevel
from orders import emails, paystack
from orders.models import Order, ShippingOption
from shop.models import RateTable

TEST_PASSWORD = "test-owner-pass-123"


# Every test: an empty cache, a test Paystack key and owner email, emails sent at
# once (tests never commit to the database, so "after saving" steps run straight
# away), and Paystack swapped for a stand-in that records what it was asked.
@pytest.fixture(autouse=True)
def setup(settings, monkeypatch):
    cache.clear()
    settings.PAYSTACK_SECRET_KEY = "sk_test_example"
    settings.OWNER_EMAIL = "owner@example.com"
    settings.FRONTEND_URL = "https://shop.example"
    monkeypatch.setattr(emails, "send_in_background", lambda ms: [m.send() for m in ms])
    monkeypatch.setattr(transaction, "on_commit", lambda func, *args, **kwargs: func())
    started = []

    def fake_start(order, callback_url):
        started.append((order.reference, order.total_kes, callback_url))
        return f"https://checkout.paystack.com/{order.reference}"

    monkeypatch.setattr(paystack, "start_payment", fake_start)
    return started


# Saved exchange rates: 1 USD = 130 KES.
@pytest.fixture
def rates(db):
    return RateTable.objects.create(rates={"KES": 130.0}, source_updated_at=timezone.now())


# A published $100 shirt in black, 2 left in S and 0 in M; and two delivery options:
# Kenya ($5) and the rest of the world ($30).
@pytest.fixture
def shop(db, rates):
    product = Product.objects.create(
        name="Shirt", status="published", price_usd=100, sizes=["S", "M"]
    )
    colorway = Colorway.objects.create(product=product, name="Black")
    ProductImage.objects.create(
        colorway=colorway, original="x.jpg", small="s.webp", medium="m.webp", large="l.webp"
    )
    StockLevel.objects.create(colorway=colorway, size="S", quantity=2)
    StockLevel.objects.create(colorway=colorway, size="M", quantity=0)
    kenya = ShippingOption.objects.create(name="Kenya", price_usd=5, countries=["KE"])
    world = ShippingOption.objects.create(name="Worldwide", price_usd=30, countries=[])
    return {"product": product, "colorway": colorway, "kenya": kenya, "world": world}


# A checkout form for the shirt, delivered in Kenya.
def checkout_form(shop, **changes):
    form = {
        "email": "ama@example.com",
        "phone": "+254700000000",
        "firstName": "Ama",
        "lastName": "Otieno",
        "address1": "1 Moi Avenue",
        "city": "Nairobi",
        "country": "KE",
        "shippingId": shop["kenya"].pk,
        "currency": "KES",
        "lines": [
            {"slug": "shirt", "colorwayId": str(shop["colorway"].pk), "size": "S", "quantity": 1}
        ],
    }
    form.update(changes)
    return form


# Paystack's answer for a successful payment of an order.
def paid(order, channel="mobile_money"):
    return {
        "status": "success",
        "amount": order.total_kes * 100,
        "currency": "KES",
        "channel": channel,
        "paid_at": "2026-12-05T10:00:00Z",
    }


# Kenya gets its own option; other countries get the "everywhere else" option.
def test_shipping_options_per_country(client, shop):
    data = client.get("/api/shop/shipping/").json()
    assert data["optionsByCountry"]["KE"] == [shop["kenya"].pk]
    assert data["optionsByCountry"]["GB"] == [shop["world"].pk]
    assert "US" in data["countries"]


# A checkout saves an order awaiting payment, priced from the database (not the
# browser), charged in shillings, and returns Paystack's payment page.
def test_checkout_creates_order(shop, setup):
    response = APIClient().post("/api/shop/checkout/", checkout_form(shop), format="json")
    assert response.status_code == 201, response.json()
    order = Order.objects.get()
    assert order.status == "pending"
    assert order.number == f"NS{1000 + order.pk}"
    assert order.total_usd == 105  # $100 shirt + $5 Kenya delivery
    assert order.total_kes == 13650  # 105 x 130
    # The order is linked to its customer, found by email in small letters.
    assert order.customer.email == order.email.lower()
    assert response.json()["paymentUrl"].endswith(order.reference)
    assert setup == [(order.reference, 13650, "https://shop.example/checkout/complete")]
    # Nothing leaves the stock until the order is paid.
    assert StockLevel.objects.get(size="S").quantity == 2


# Sold-out sizes, too many pieces, and a delivery option from another country are
# refused with a message the customer can act on.
def test_checkout_refusals(shop):
    client = APIClient()
    line = {"slug": "shirt", "colorwayId": str(shop["colorway"].pk), "quantity": 1}
    sold_out = client.post(
        "/api/shop/checkout/",
        checkout_form(shop, lines=[{**line, "size": "M"}]),
        format="json",
    )
    assert "sold out" in sold_out.json()["detail"]
    too_many = client.post(
        "/api/shop/checkout/",
        checkout_form(shop, lines=[{**line, "size": "S", "quantity": 3}]),
        format="json",
    )
    assert too_many.json()["detail"] == "Only 2 left of the Shirt (Black, S)."
    wrong_option = client.post(
        "/api/shop/checkout/", checkout_form(shop, country="GB"), format="json"
    )
    assert wrong_option.status_code == 400
    assert Order.objects.count() == 0


# After paying, the thank-you page confirms with Paystack: the order becomes paid,
# stock goes down, and the customer and owner get emails. Confirming again changes
# nothing (no double stock or emails).
def test_confirm_payment(shop, monkeypatch):
    client = APIClient()
    client.post("/api/shop/checkout/", checkout_form(shop), format="json")
    order = Order.objects.get()
    monkeypatch.setattr(paystack, "check_payment", lambda ref: paid(order))

    data = client.post(f"/api/shop/orders/{order.reference}/confirm/").json()
    assert data["paymentState"] == "paid"
    assert data["number"] == order.number
    order.refresh_from_db()
    assert order.status == "paid"
    assert order.payment_channel == "mobile_money"
    assert StockLevel.objects.get(size="S").quantity == 1
    assert [m.to for m in mail.outbox] == [["ama@example.com"], ["owner@example.com"]]
    assert "KES 13,650" in mail.outbox[0].body

    client.post(f"/api/shop/orders/{order.reference}/confirm/")
    assert StockLevel.objects.get(size="S").quantity == 1
    assert len(mail.outbox) == 2


# A payment for the wrong amount, or one that failed, leaves the order unpaid.
def test_confirm_refuses_wrong_amount(shop, monkeypatch):
    client = APIClient()
    client.post("/api/shop/checkout/", checkout_form(shop), format="json")
    order = Order.objects.get()
    monkeypatch.setattr(paystack, "check_payment", lambda ref: {**paid(order), "amount": 100})
    assert (
        client.post(f"/api/shop/orders/{order.reference}/confirm/").json()["paymentState"]
        == "pending"
    )
    monkeypatch.setattr(paystack, "check_payment", lambda ref: {"status": "failed"})
    assert (
        client.post(f"/api/shop/orders/{order.reference}/confirm/").json()["paymentState"]
        == "failed"
    )
    order.refresh_from_db()
    assert order.status == "pending"


# Paystack's webhook only counts with a valid signature; a signed one marks the order
# paid.
def test_webhook_signature(shop, monkeypatch, client):
    APIClient().post("/api/shop/checkout/", checkout_form(shop), format="json")
    order = Order.objects.get()
    monkeypatch.setattr(paystack, "check_payment", lambda ref: paid(order, "card"))
    body = json.dumps({"event": "charge.success", "data": {"reference": order.reference}})

    forged = client.post(
        "/api/shop/paystack/webhook/",
        body,
        content_type="application/json",
        headers={"x-paystack-signature": "nope"},
    )
    assert forged.status_code == 401
    signature = hmac.new(b"sk_test_example", body.encode(), hashlib.sha512).hexdigest()
    real = client.post(
        "/api/shop/paystack/webhook/",
        body,
        content_type="application/json",
        headers={"x-paystack-signature": signature},
    )
    assert real.status_code == 200
    order.refresh_from_db()
    assert order.status == "paid"


# A logged-in owner (staff account).
@pytest.fixture
def owner_client(db):
    get_user_model().objects.create_user(
        username="owner", email="owner@example.com", password=TEST_PASSWORD, is_staff=True
    )
    client = APIClient()
    client.login(username="owner", password=TEST_PASSWORD)
    return client


# The owner moves a paid order to shipped (the customer is emailed the tracking
# number), can't jump backwards, and cancelling a paid order puts stock back.
def test_owner_moves_order_through_steps(shop, owner_client, monkeypatch):
    APIClient().post("/api/shop/checkout/", checkout_form(shop), format="json")
    order = Order.objects.get()
    monkeypatch.setattr(paystack, "check_payment", lambda ref: paid(order))
    APIClient().post(f"/api/shop/orders/{order.reference}/confirm/")
    mail.outbox.clear()

    listing = owner_client.get("/api/admin/orders/").json()
    assert [o["number"] for o in listing["results"]] == [order.number]
    assert listing["counts"] == {"paid": 1}

    shipped = owner_client.post(
        f"/api/admin/orders/{order.pk}/status/",
        {"status": "shipped", "carrier": "G4S", "tracking_number": "TRK1"},
        format="json",
    )
    assert shipped.json()["status"] == "shipped"
    assert "TRK1" in mail.outbox[0].body
    backwards = owner_client.post(
        f"/api/admin/orders/{order.pk}/status/", {"status": "paid"}, format="json"
    )
    assert backwards.status_code == 400

    owner_client.post(f"/api/admin/orders/{order.pk}/status/", {"status": "returned"})
    assert StockLevel.objects.get(size="S").quantity == 2


# Only the owner can see orders or change delivery options; the owner can add one.
def test_admin_needs_owner(shop, owner_client):
    assert APIClient().get("/api/admin/orders/").status_code == 403
    assert APIClient().get("/api/admin/shipping/").status_code == 403
    created = owner_client.post(
        "/api/admin/shipping/",
        {"name": "Uganda", "price_usd": "12.00", "countries": ["ug"]},
        format="json",
    )
    assert created.status_code == 201
    assert created.json()["countries"] == ["UG"]


# If Paystack can't open a payment page, the customer is told and no order is left.
def test_checkout_when_paystack_is_down(shop, monkeypatch):
    def fail(order, callback_url):
        raise paystack.PaystackError("down")

    monkeypatch.setattr(paystack, "start_payment", fail)
    response = APIClient().post("/api/shop/checkout/", checkout_form(shop), format="json")
    assert response.status_code == 503
    assert Order.objects.count() == 0
