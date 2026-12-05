"""
The order rules, in one place, used by both the shop and the admin portal:
- which delivery options a country gets;
- turning a checkout into an order (prices and stock are always checked here, from
  the database, never trusted from the customer's browser);
- recording a payment once Paystack confirms it (and taking the pieces out of stock);
- moving an order through its steps (packed, shipped, delivered...), putting stock
  back when a paid order is cancelled or returned.
"""

import logging
import math
from collections import Counter
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from catalog.models import Product, StockLevel
from shop.rates import current_rates

from . import emails
from .models import Customer, Order, OrderEvent, OrderItem, ShippingOption

logger = logging.getLogger(__name__)

# Most pieces of one item a customer can buy in one order.
MAX_QUANTITY = 10

# How Paystack's payment channels are named for people.
CHANNEL_NAMES = {"mobile_money": "M-Pesa", "card": "card"}

# Which steps an order can move to from each step. Unpaid orders can only be
# cancelled; a paid order moves forward, or is cancelled before it ships; a shipped
# or delivered order can come back as a return.
NEXT_STEPS = {
    Order.Status.PENDING: {Order.Status.CANCELLED},
    Order.Status.PAID: {Order.Status.PACKED, Order.Status.SHIPPED, Order.Status.CANCELLED},
    Order.Status.PACKED: {Order.Status.SHIPPED, Order.Status.CANCELLED},
    Order.Status.SHIPPED: {Order.Status.DELIVERED, Order.Status.RETURNED},
    Order.Status.DELIVERED: {Order.Status.RETURNED},
    Order.Status.CANCELLED: set(),
    Order.Status.RETURNED: set(),
}


# A problem with a checkout the customer can fix (shown to them as is).
class CheckoutError(Exception):
    pass


# The delivery options offered in a country: the switched-on options that list the
# country, or, if none does, the "every other country" options (no countries listed).
def options_for(country, options=None):
    if options is None:
        options = ShippingOption.objects.filter(active=True)
    options = [o for o in options if o.active]
    own = [o for o in options if country in o.countries]
    return own or [o for o in options if not o.countries]


# How many Kenyan shillings one US dollar buys today (customers are charged in KES).
def kes_rate():
    rate = current_rates()["rates"].get("KES")
    if not rate:
        raise CheckoutError("Payments are paused for a moment. Please try again shortly.")
    return Decimal(str(rate))


# Turn a checked checkout form (see serializers.CheckoutSerializer) into a new order
# awaiting payment. Raises CheckoutError if something can't be bought as asked.
@transaction.atomic
def create_order(data):
    # Delivery: the chosen option must be offered in the customer's country.
    option = next((o for o in options_for(data["country"]) if o.pk == data["shipping_id"]), None)
    if option is None:
        raise CheckoutError("Please choose a delivery option for your country.")

    # The same item may appear in several cart lines; add them up.
    wanted = Counter()
    for line in data["lines"]:
        wanted[(line["slug"], str(line["colorway_id"]), line["size"] or "")] += line["quantity"]

    # Look up every product in the cart in one go, with colours, photos and stock.
    products = {
        p.slug: p
        for p in Product.objects.filter(
            status=Product.Status.PUBLISHED, slug__in={slug for slug, _, _ in wanted}
        ).prefetch_related("colorways__images", "colorways__stock")
    }

    # Check each item: still on sale, a real colour and size, enough left in stock.
    items = []
    for (slug, colorway_id, size), quantity in wanted.items():
        product = products.get(slug)
        colorway = (
            next((c for c in product.colorways.all() if str(c.pk) == colorway_id), None)
            if product
            else None
        )
        if colorway is None:
            raise CheckoutError("Something in your bag is no longer available.")
        if size not in (product.sizes or [""]):
            raise CheckoutError(f"Please choose a size for the {product.name}.")
        if quantity > MAX_QUANTITY:
            raise CheckoutError(f"You can buy up to {MAX_QUANTITY} of each piece.")
        left = next((s.quantity for s in colorway.stock.all() if s.size == size), 0)
        if left < quantity:
            what = f"{product.name} ({colorway.name}{f', {size}' if size else ''})"
            raise CheckoutError(
                f"Only {left} left of the {what}." if left else f"The {what} is sold out."
            )
        image = next(iter(colorway.images.all()), None)
        items.append(
            OrderItem(
                product=product,
                colorway=colorway,
                product_name=product.name,
                colorway_name=colorway.name,
                size=size,
                unit_price_usd=product.price_usd,
                quantity=quantity,
                image=image.small.url if image and image.small else "",
            )
        )

    # The money, in US dollars, then in Kenyan shillings (rounded up to a whole
    # shilling, as Paystack charges whole amounts).
    subtotal = sum((item.unit_price_usd * item.quantity for item in items), Decimal(0))
    total = subtotal + option.price_usd
    rate = kes_rate()
    order = Order.objects.create(
        customer=Customer.for_email(data["email"]),
        email=data["email"],
        marketing_opt_in=data["marketing_opt_in"],
        phone=data["phone"],
        first_name=data["first_name"],
        last_name=data["last_name"],
        address_line1=data["address_line1"],
        address_line2=data["address_line2"],
        city=data["city"],
        postal_code=data["postal_code"],
        country=data["country"],
        shipping_option=option,
        shipping_name=option.name,
        subtotal_usd=subtotal,
        shipping_usd=option.price_usd,
        total_usd=total,
        kes_rate=rate,
        total_kes=math.ceil(total * rate),
        display_currency=data["currency"],
    )
    for item in items:
        item.order = order
    OrderItem.objects.bulk_create(items)
    OrderEvent.objects.create(order=order, status=Order.Status.PENDING, message="Checkout started")
    return order


# Take an order's pieces out of stock (once, when it's paid). If someone else bought
# the last piece in the meantime, stock stops at 0 and the timeline says so, so the
# owner can contact the customer.
def take_stock(order):
    for item in order.items.all():
        if not item.colorway_id:
            continue
        row = (
            StockLevel.objects.select_for_update()
            .filter(colorway_id=item.colorway_id, size=item.size)
            .first()
        )
        left = row.quantity if row else 0
        if row:
            row.quantity = max(0, left - item.quantity)
            row.save(update_fields=["quantity"])
        if left < item.quantity:
            OrderEvent.objects.create(
                order=order,
                status=order.status,
                message=(
                    f"Not enough stock: {item.product_name} ({item.colorway_name}"
                    f"{f', {item.size}' if item.size else ''}) had {left} left"
                ),
            )
    order.stock_taken = True


# Put an order's pieces back in stock (when a paid order is cancelled or returned).
def put_back_stock(order):
    for item in order.items.all():
        if not item.colorway_id:
            continue
        row, _ = StockLevel.objects.select_for_update().get_or_create(
            colorway_id=item.colorway_id, size=item.size
        )
        row.quantity += item.quantity
        row.save(update_fields=["quantity"])
    order.stock_taken = False


# Record what Paystack said about an order's payment. If the payment succeeded for
# the right amount, the order becomes Paid, its pieces leave the stock, and the
# customer and owner get emails. Safe to call more than once for the same payment
# (the thank-you page and Paystack's webhook may both report it).
def record_payment(reference, payment):
    with transaction.atomic():
        order = Order.objects.select_for_update().filter(reference=reference).first()
        if order is None or order.status != Order.Status.PENDING:
            return order
        if payment.get("status") != "success":
            return order
        # The amount must match what the order costs, in shillings (Paystack counts
        # in cents). Anything else is left for the owner to look into.
        if (
            payment.get("currency") != "KES"
            or int(payment.get("amount", 0)) != order.total_kes * 100
        ):
            logger.warning("Payment for %s didn't match the order total", order.number)
            return order

        order.status = Order.Status.PAID
        order.paid_at = parse_datetime(payment.get("paid_at") or "") or timezone.now()
        order.payment_channel = payment.get("channel") or ""
        channel = CHANNEL_NAMES.get(order.payment_channel, order.payment_channel or "Paystack")
        OrderEvent.objects.create(
            order=order,
            status=Order.Status.PAID,
            message=f"Paid KES {order.total_kes:,} with {channel}",
        )
        take_stock(order)
        order.save()
        # Send the emails only once everything above is safely saved.
        transaction.on_commit(lambda: emails.order_paid(order))
    return order


# Move an order to another step from the admin portal, e.g. "shipped". Shipping can
# add the carrier and tracking number; any step can add a short note for the timeline.
# Returns the updated order, or raises ValueError if that step isn't allowed.
def change_status(order_id, new_status, note="", carrier="", tracking_number=""):
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order_id)
        if new_status not in NEXT_STEPS[order.status]:
            current = Order.Status(order.status).label
            wanted = Order.Status(new_status).label
            raise ValueError(
                f"An order that is {current.lower()} can't be marked {wanted.lower()}."
            )

        order.status = new_status
        message = note
        if new_status == Order.Status.SHIPPED:
            order.carrier = carrier
            order.tracking_number = tracking_number
            shipped_with = " ".join(filter(None, [carrier, tracking_number]))
            message = "; ".join(filter(None, [shipped_with and f"With {shipped_with}", note]))
        # A cancelled or returned order gives its pieces back to the stock.
        if new_status in (Order.Status.CANCELLED, Order.Status.RETURNED) and order.stock_taken:
            put_back_stock(order)
            message = "; ".join(filter(None, ["Stock put back", note]))
        order.save()
        OrderEvent.objects.create(order=order, status=new_status, message=message)
        # Tell the customer their parcel is on its way.
        if new_status == Order.Status.SHIPPED:
            transaction.on_commit(lambda: emails.order_shipped(order))
    return order
