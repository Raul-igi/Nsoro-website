"""
The admin portal's customer list, worked out from orders.

A customer appears once they have at least one order that got past "awaiting
payment" (a checkout that was never paid doesn't make someone a customer). For each
one the list shows:
- name, phone, country and marketing choice from their latest order (so a customer
  who unticks "send me news" on a later order is no longer counted as agreeing);
- how many orders they placed, how much they spent (real sales only: paid, packed,
  shipped or delivered, in KES), and when they first and last ordered.

Everything is worked out by the database in one query per page, so the list stays
quick however many customers there are.
"""

import csv
import re

from django.db.models import Count, Exists, Max, Min, OuterRef, Q, Subquery, Sum
from django.http import HttpResponse
from django.utils import timezone

from .dashboard import SOLD
from .models import Customer, Order

# Orders that count as "ordered" (anything except unfinished checkouts).
PLACED = ~Q(orders__status=Order.Status.PENDING)

# The ways the list can be sorted: newest order first, biggest spender first, or most
# orders first.
SORTS = {
    "recent": ["-last_order", "-id"],
    "spent": ["-spent", "-last_order", "-id"],
    "orders": ["-order_count", "-last_order", "-id"],
}


# Every customer with their figures and latest details, optionally narrowed by a
# search (email, name or phone) and to those who agreed to marketing emails.
def customer_list(search="", subscribed=False, sort="recent"):
    latest = (
        Order.objects.filter(customer=OuterRef("pk"))
        .exclude(status=Order.Status.PENDING)
        .order_by("-created_at")
    )
    customers = (
        Customer.objects.annotate(
            order_count=Count("orders", filter=PLACED),
            spent=Sum("orders__total_kes", filter=Q(orders__status__in=SOLD)),
            first_order=Min("orders__created_at", filter=PLACED),
            last_order=Max("orders__created_at", filter=PLACED),
            first_name=Subquery(latest.values("first_name")[:1]),
            last_name=Subquery(latest.values("last_name")[:1]),
            phone=Subquery(latest.values("phone")[:1]),
            country=Subquery(latest.values("country")[:1]),
            subscribed=Subquery(latest.values("marketing_opt_in")[:1]),
        )
        .filter(order_count__gt=0)
        .order_by(*SORTS.get(sort, SORTS["recent"]))
    )
    search = search.strip()
    if search:
        # A customer matches if their email does, or any of their orders' name or
        # phone does (checked with EXISTS, so each customer is listed only once).
        matching_order = Order.objects.filter(customer=OuterRef("pk")).filter(
            Q(first_name__icontains=search)
            | Q(last_name__icontains=search)
            | Q(phone__icontains=search)
            | Q(number__iexact=search)
        )
        customers = customers.filter(Q(email__icontains=search) | Exists(matching_order))
    if subscribed:
        customers = customers.filter(subscribed=True)
    return customers


# One customer as the list shows them.
def customer_row(customer):
    return {
        "id": customer.id,
        "email": customer.email,
        "name": f"{customer.first_name or ''} {customer.last_name or ''}".strip(),
        "phone": customer.phone or "",
        "country": customer.country or "",
        "subscribed": bool(customer.subscribed),
        "orders": customer.order_count,
        "spent_kes": customer.spent or 0,
        "first_order": customer.first_order,
        "last_order": customer.last_order,
    }


# Spreadsheet programs run a cell starting with = + - @ as a formula. A customer could
# type one into their name at checkout, so such cells get a ' in front to stay text.
# A plain phone number like "+254 712 345 678" is left as it is: only digits, spaces
# and brackets can't do anything harmful.
PLAIN_NUMBER = re.compile(r"^\+?[\d\s()]+$")


def safe_cell(value):
    text = str(value)
    if PLAIN_NUMBER.match(text):
        return text
    return f"'{text}" if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


# The customer list (same search and filter as on screen) as a CSV file that opens in
# Excel, Google Sheets or an email marketing tool.
def customers_csv(customers):
    today = timezone.localdate().isoformat()
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="nsoro-customers-{today}.csv"'
    # A byte-order mark first, so Excel reads accented names correctly.
    response.write("﻿")
    writer = csv.writer(response)
    writer.writerow(
        [
            "Name",
            "Email",
            "Phone",
            "Country",
            "Agreed to marketing emails",
            "Orders",
            "Spent (KES)",
            "First order",
            "Last order",
        ]
    )
    for customer in customers.iterator():
        row = customer_row(customer)
        writer.writerow(
            [
                safe_cell(row["name"]),
                safe_cell(row["email"]),
                safe_cell(row["phone"]),
                row["country"],
                "Yes" if row["subscribed"] else "No",
                row["orders"],
                row["spent_kes"],
                timezone.localtime(row["first_order"]).date().isoformat(),
                timezone.localtime(row["last_order"]).date().isoformat(),
            ]
        )
    return response
