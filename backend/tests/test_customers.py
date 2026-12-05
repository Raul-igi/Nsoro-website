"""
Tests for the portal's customer list: grouping orders by email, the figures, search
and filter, private notes, and the spreadsheet download.
"""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from orders.models import Customer, Order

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


# Save an order for `email` (linked to its customer, as checkout does).
def order(email, status="delivered", total_kes=10000, first_name="Ann", opt_in=False):
    return Order.objects.create(
        customer=Customer.for_email(email),
        status=status,
        email=email,
        marketing_opt_in=opt_in,
        phone="+254712000000",
        first_name=first_name,
        last_name="Wanjiru",
        address_line1="x",
        city="Nairobi",
        country="KE",
        shipping_name="Nairobi delivery",
        subtotal_usd=100,
        shipping_usd=0,
        total_usd=100,
        kes_rate=100,
        total_kes=total_kes,
    )


# One customer per email (any capitals); unpaid checkouts don't count; money spent
# leaves out cancelled orders; details and marketing choice come from the latest order.
def test_customer_list(owner_client):
    order("ann@example.com", total_kes=10000, opt_in=True)
    order("ANN@example.com", status="cancelled", total_kes=5000)
    order("ann@example.com", status="paid", total_kes=20000, first_name="Annie")
    order("ghost@example.com", status="pending")  # never paid: not a customer
    order("bo@example.com", total_kes=1000, first_name="Bo", opt_in=True)

    data = owner_client.get("/api/admin/customers/?sort=spent").json()
    assert data["total"] == 2
    ann = data["results"][0]
    assert ann["email"] == "ann@example.com"
    assert ann["orders"] == 3
    assert ann["spent_kes"] == 30000
    assert ann["name"] == "Annie Wanjiru"
    assert ann["subscribed"] is False  # unticked on her latest order
    assert data["subscribed_total"] == 1

    # Search by name, and the "agreed to marketing" filter.
    assert [
        c["email"] for c in owner_client.get("/api/admin/customers/?q=bo").json()["results"]
    ] == ["bo@example.com"]
    subscribed = owner_client.get("/api/admin/customers/?subscribed=1").json()["results"]
    assert [c["email"] for c in subscribed] == ["bo@example.com"]


# The owner opens a customer, sees their orders and saves a private note.
def test_customer_detail_and_note(owner_client):
    first = order("ann@example.com")
    order("ann@example.com", status="pending")  # unfinished checkout: not listed
    customer_id = first.customer_id

    data = owner_client.get(f"/api/admin/customers/{customer_id}/").json()
    assert [o["number"] for o in data["order_list"]] == [first.number]

    saved = owner_client.patch(
        f"/api/admin/customers/{customer_id}/", {"note": "Prefers size M"}, format="json"
    )
    assert saved.json()["note"] == "Prefers size M"
    assert Customer.objects.get(pk=customer_id).note == "Prefers size M"


# The download is a CSV file; a name that a spreadsheet would run as a formula is made
# plain text. Only the owner can see customers.
def test_customer_csv(owner_client):
    order("ann@example.com", first_name="=HYPERLINK(1)", opt_in=True)
    response = owner_client.get("/api/admin/customers/export/")
    assert response["Content-Type"].startswith("text/csv")
    text = response.content.decode("utf-8-sig")
    lines = text.strip().splitlines()
    assert lines[0].startswith("Name,Email")
    assert lines[1].startswith("'=HYPERLINK(1) Wanjiru,ann@example.com")
    assert ",Yes," in lines[1]
    # A phone number starting with + stays as it is.
    assert ",+254712000000," in lines[1]

    assert APIClient().get("/api/admin/customers/").status_code == 403
    assert APIClient().get("/api/admin/customers/export/").status_code == 403
