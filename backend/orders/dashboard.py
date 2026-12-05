"""
The figures for the admin portal's sales dashboard.

Only real sales count: orders that were paid and not cancelled or returned (Paid,
Packed, Shipped, Delivered). Money is in Kenyan shillings, what Paystack actually
collected, so the dashboard matches the owner's Paystack and M-Pesa statements.

Each figure is worked out by the database in one query (sums and counts), so the
dashboard stays quick however many orders there are.
"""

from datetime import datetime, timedelta
from decimal import Decimal

from django.db.models import Count, DecimalField, ExpressionWrapper, F, Sum
from django.db.models.functions import TruncDate, TruncMonth
from django.utils import timezone

from catalog.models import Product, StockLevel

from .models import Order, OrderItem

# The orders that count as sales.
SOLD = [
    Order.Status.PAID,
    Order.Status.PACKED,
    Order.Status.SHIPPED,
    Order.Status.DELIVERED,
]

# The periods the dashboard offers: how many days, or months for "12m".
PERIODS = {"7d": 7, "30d": 30, "90d": 90, "12m": 12}

# Stock at or below this is "running low" (the same number the portal uses).
LOW_STOCK = 3


# The start and end of a period (and of the period just before it, for comparison),
# in the shop's own time zone (Nairobi), counted in whole days or whole months.
def period_bounds(period):
    now = timezone.localtime()
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "12m":
        start = today.replace(day=1)
        for _ in range(11):
            start = (start - timedelta(days=1)).replace(day=1)
        previous_start = start
        for _ in range(12):
            previous_start = (previous_start - timedelta(days=1)).replace(day=1)
        return start, now, previous_start
    days = PERIODS[period]
    start = today - timedelta(days=days - 1)
    return start, now, start - timedelta(days=days)


# Totals for a set of sold orders: money, number of orders, average order, pieces.
def totals(orders):
    figures = orders.aggregate(revenue=Sum("total_kes"), count=Count("id"))
    pieces = OrderItem.objects.filter(order__in=orders).aggregate(n=Sum("quantity"))["n"]
    revenue = figures["revenue"] or 0
    count = figures["count"]
    return {
        "revenue_kes": revenue,
        "orders": count,
        "average_kes": round(revenue / count) if count else 0,
        "items": pieces or 0,
    }


# Sales per day (or per month for "12m"), with every day/month in the period listed,
# including the ones without sales (as 0), so the chart has no gaps.
def sales_series(orders, period, start, end):
    monthly = period == "12m"
    trunc = TruncMonth("paid_at") if monthly else TruncDate("paid_at")
    rows = (
        orders.annotate(bucket=trunc)
        .values("bucket")
        .annotate(revenue=Sum("total_kes"), count=Count("id"))
    )
    # Day groups come back as dates, month groups as date-times (the 1st at midnight);
    # both are turned into "YYYY-MM-DD" to look them up.
    found = {}
    for row in rows:
        bucket = row["bucket"]
        day = bucket.date() if isinstance(bucket, datetime) else bucket
        found[day.isoformat()] = row

    series = []
    day = start.date()
    while day <= end.date():
        row = found.get(day.isoformat(), {})
        series.append(
            {
                "date": day.isoformat(),
                "revenue_kes": row.get("revenue") or 0,
                "orders": row.get("count") or 0,
            }
        )
        if monthly:
            day = (day.replace(day=28) + timedelta(days=4)).replace(day=1)
        else:
            day += timedelta(days=1)
    return series


# The money one order line brought in, in shillings (its dollar price times the rate
# the order was charged at).
LINE_KES = ExpressionWrapper(
    F("unit_price_usd") * F("quantity") * F("order__kes_rate"),
    output_field=DecimalField(max_digits=16, decimal_places=4),
)


# Best-selling products, and best-selling colour and size combinations, by pieces sold.
def best_sellers(orders):
    items = OrderItem.objects.filter(order__in=orders)
    products = (
        items.values("product_id", "product_name")
        .annotate(units=Sum("quantity"), revenue=Sum(LINE_KES))
        .order_by("-units", "-revenue")[:5]
    )
    variants = (
        items.values("product_name", "colorway_name", "size")
        .annotate(units=Sum("quantity"))
        .order_by("-units")[:5]
    )
    return (
        [
            {
                "product_id": row["product_id"],
                "name": row["product_name"],
                "units": row["units"],
                "revenue_kes": round(row["revenue"] or Decimal(0)),
            }
            for row in products
        ],
        [
            {
                "name": row["product_name"],
                "colorway": row["colorway_name"],
                "size": row["size"],
                "units": row["units"],
            }
            for row in variants
        ],
    )


# Sales by the customer's country (the top 8, then the rest together as "other").
def by_country(orders):
    rows = list(
        orders.values("country")
        .annotate(revenue=Sum("total_kes"), count=Count("id"))
        .order_by("-revenue")
    )
    top = [
        {"country": r["country"], "orders": r["count"], "revenue_kes": r["revenue"]}
        for r in rows[:8]
    ]
    rest = rows[8:]
    if rest:
        top.append(
            {
                "country": "other",
                "orders": sum(r["count"] for r in rest),
                "revenue_kes": sum(r["revenue"] for r in rest),
            }
        )
    return top


# Sales by payment method: M-Pesa ("mobile_money") or card.
def by_payment_method(orders):
    rows = (
        orders.values("payment_channel")
        .annotate(revenue=Sum("total_kes"), count=Count("id"))
        .order_by("-revenue")
    )
    return [
        {
            "channel": r["payment_channel"] or "other",
            "orders": r["count"],
            "revenue_kes": r["revenue"],
        }
        for r in rows
    ]


# What needs doing right now (not tied to the period): orders to pack and to ship,
# and on-sale pieces that are running low or sold out.
def to_do():
    counts = dict(
        Order.objects.filter(status__in=[Order.Status.PAID, Order.Status.PACKED])
        .values_list("status")
        .annotate(n=Count("id"))
    )
    low = StockLevel.objects.filter(
        colorway__product__status=Product.Status.PUBLISHED, quantity__lte=LOW_STOCK
    ).select_related("colorway__product")
    # Only sizes the product still offers (a removed size may leave an old row).
    rows = [
        s
        for s in low.order_by("quantity", "colorway__product__name")
        if s.size in (s.colorway.product.sizes or [""])
    ]
    return {
        "to_pack": counts.get(Order.Status.PAID, 0),
        "to_ship": counts.get(Order.Status.PACKED, 0),
        "low_stock_total": len(rows),
        "low_stock": [
            {
                "product_id": s.colorway.product_id,
                "product": s.colorway.product.name,
                "colorway": s.colorway.name,
                "size": s.size,
                "quantity": s.quantity,
            }
            for s in rows[:10]
        ],
    }


# Everything the dashboard shows, for one period ("7d", "30d", "90d" or "12m").
def dashboard(period):
    start, end, previous_start = period_bounds(period)
    sold = Order.objects.filter(status__in=SOLD)
    current = sold.filter(paid_at__gte=start, paid_at__lte=end)
    previous = sold.filter(paid_at__gte=previous_start, paid_at__lt=start)
    products, variants = best_sellers(current)
    return {
        "period": period,
        "start": start.date().isoformat(),
        "end": end.date().isoformat(),
        "granularity": "month" if period == "12m" else "day",
        "summary": {**totals(current), "previous": totals(previous)},
        "series": sales_series(current, period, start, end),
        "todo": to_do(),
        "best_sellers": products,
        "top_variants": variants,
        "countries": by_country(current),
        "payment_methods": by_payment_method(current),
    }
