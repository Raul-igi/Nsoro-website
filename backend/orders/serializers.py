"""
Checking what comes in, and shaping what goes out, for orders and delivery options.

- CheckoutSerializer checks the shop's checkout form. The shop sends its field names
  in camelCase (firstName), like the rest of the public shop API.
- public_order is the order as the customer's thank-you page sees it.
- The other serializers are for the admin portal (snake_case, like the products API).
"""

from rest_framework import serializers

from shop.locations import COUNTRY_CURRENCY

from .models import Order, OrderEvent, OrderItem, ShippingOption
from .services import NEXT_STEPS

# Every country the shop can deliver to: each two-letter code the shop knows, except
# "EU" (the currency list has an entry for the European Union, which isn't a country).
COUNTRY_CODES = sorted(set(COUNTRY_CURRENCY) - {"EU"})


# One line of the customer's bag: which product, colour and size, and how many.
class CartLineSerializer(serializers.Serializer):
    slug = serializers.SlugField()
    colorwayId = serializers.CharField(max_length=20, source="colorway_id")
    size = serializers.CharField(max_length=20, allow_null=True, allow_blank=True)
    quantity = serializers.IntegerField(min_value=1, max_value=99)


# The checkout form: contact, address, delivery choice and the bag.
class CheckoutSerializer(serializers.Serializer):
    email = serializers.EmailField()
    marketingOptIn = serializers.BooleanField(default=False, source="marketing_opt_in")
    phone = serializers.CharField(max_length=30)
    firstName = serializers.CharField(max_length=80, source="first_name")
    lastName = serializers.CharField(max_length=80, source="last_name")
    address1 = serializers.CharField(max_length=200, source="address_line1")
    address2 = serializers.CharField(
        max_length=200, required=False, allow_blank=True, default="", source="address_line2"
    )
    city = serializers.CharField(max_length=100)
    postalCode = serializers.CharField(
        max_length=20, required=False, allow_blank=True, default="", source="postal_code"
    )
    country = serializers.CharField(max_length=2)
    shippingId = serializers.IntegerField(source="shipping_id")
    # The currency the customer was browsing in, kept for reference.
    currency = serializers.CharField(max_length=3, required=False, default="")
    lines = CartLineSerializer(many=True, allow_empty=False, max_length=50)

    # The country must be a real two-letter code.
    def validate_country(self, value):
        value = value.upper()
        if value not in COUNTRY_CODES:
            raise serializers.ValidationError("Please choose a country.")
        return value


# The order as the customer sees it on the thank-you page. The private parts (notes,
# the full address) aren't included.
def public_order(order, payment_state):
    return {
        "number": order.number,
        "status": order.status,
        # "paid", "pending" (not confirmed yet) or "failed".
        "paymentState": payment_state,
        "email": order.email,
        "firstName": order.first_name,
        "items": [
            {
                "name": item.product_name,
                "colorway": item.colorway_name,
                "size": item.size,
                "quantity": item.quantity,
                "price": float(item.unit_price_usd),
                "image": item.image,
            }
            for item in order.items.all()
        ],
        "shippingName": order.shipping_name,
        "subtotal": float(order.subtotal_usd),
        "shipping": float(order.shipping_usd),
        "total": float(order.total_usd),
        "totalKes": order.total_kes,
    }


# The order as "Track my order" shows it: where it is, when each step happened, the
# tracking details once shipped, and what's in it. The timeline's written messages are
# left out (they can hold the owner's private notes); only each step and its date are
# shown. The address isn't included either.
def tracked_order(order):
    reached = {}
    for event in order.events.all():
        reached.setdefault(event.status, event.created_at)
    return {
        "number": order.number,
        "status": order.status,
        "placedAt": order.paid_at or order.created_at,
        "steps": [
            {"status": step, "at": reached[step]}
            for step in ("paid", "packed", "shipped", "delivered", "cancelled", "returned")
            if step in reached
        ],
        "carrier": order.carrier,
        "trackingNumber": order.tracking_number,
        "shippingName": order.shipping_name,
        "items": [
            {
                "name": item.product_name,
                "colorway": item.colorway_name,
                "size": item.size,
                "quantity": item.quantity,
                "image": item.image,
            }
            for item in order.items.all()
        ],
        "totalKes": order.total_kes,
    }


# A delivery option, for the portal's Delivery page (read and edit).
class ShippingOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShippingOption
        fields = ["id", "name", "detail", "price_usd", "countries", "active", "position"]

    # Countries must be known two-letter codes, each listed once.
    def validate_countries(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError("Countries must be a list.")
        codes = []
        for code in value:
            code = str(code).upper()
            if code not in COUNTRY_CODES:
                raise serializers.ValidationError(f"Unknown country code: {code}")
            if code not in codes:
                codes.append(code)
        return codes

    def validate_price_usd(self, value):
        if value < 0:
            raise serializers.ValidationError("The price can't be below zero.")
        return value


# A row in the portal's orders list.
class OrderListSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(read_only=True)
    item_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "number",
            "status",
            "customer_name",
            "email",
            "country",
            "item_count",
            "total_usd",
            "total_kes",
            "created_at",
            "paid_at",
        ]


# One item of an order, in the portal.
class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = [
            "id",
            "product",
            "product_name",
            "colorway_name",
            "size",
            "unit_price_usd",
            "quantity",
            "image",
        ]


# One step in the order's timeline.
class OrderEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderEvent
        fields = ["id", "status", "message", "created_at"]


# The full order, for the portal's order page. Only the private note can be edited
# directly; the status changes through its own address (see admin_views).
class OrderDetailSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(read_only=True)
    items = OrderItemSerializer(many=True, read_only=True)
    events = OrderEventSerializer(many=True, read_only=True)
    next_steps = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "number",
            "reference",
            # The customer's id, so the order page can link to their customer page.
            "customer",
            "status",
            "next_steps",
            "customer_name",
            "email",
            "marketing_opt_in",
            "phone",
            "first_name",
            "last_name",
            "address_line1",
            "address_line2",
            "city",
            "postal_code",
            "country",
            "shipping_name",
            "subtotal_usd",
            "shipping_usd",
            "total_usd",
            "kes_rate",
            "total_kes",
            "display_currency",
            "paid_at",
            "payment_channel",
            "carrier",
            "tracking_number",
            "note",
            "items",
            "events",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [f for f in fields if f != "note"]

    # The steps the order can move to next, for the portal's buttons.
    def get_next_steps(self, order):
        return sorted(NEXT_STEPS[order.status], key=list(Order.Status.values).index)
