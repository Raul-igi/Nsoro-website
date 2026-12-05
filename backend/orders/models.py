"""
Database tables for delivery options and orders.

How the pieces fit together:
- A ShippingOption is one way of delivering (e.g. "Nairobi delivery", $5), offered
  to a list of countries. An option with no countries is offered everywhere that
  has no option of its own ("rest of the world").
- A Customer is everyone who used one email address at checkout.
- An Order is one customer's purchase: their contact and address, the delivery
  chosen, the money (in US dollars, plus the Kenyan shilling amount actually
  charged), and where it is in its journey (awaiting payment, paid, packed...).
- Each order has OrderItems: copies of what was bought (name, colour, size, price at
  the time), so the order stays correct even if the product changes later.
- OrderEvents are the order's timeline: one line for every step it went through.
"""

import secrets

from django.db import models


# One delivery option the owner sets up in the portal.
class ShippingOption(models.Model):
    name = models.CharField(max_length=80)
    # A short line under the name, e.g. "2 to 3 business days".
    detail = models.CharField(max_length=120, blank=True)
    price_usd = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    # Two-letter country codes this option is offered in, e.g. ["KE"]. Empty means
    # "every other country" (the ones with no option of their own).
    countries = models.JSONField(default=list, blank=True)
    # Switched-off options stay saved but aren't offered at checkout.
    active = models.BooleanField(default=True)
    position = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return self.name


# One customer: everyone who checks out with the same email address (in any mix of
# capital letters) is the same customer. Shoppers don't have logins; this row lets
# the owner see a customer's orders together and keep private notes about them.
# Their name, phone and country come from their latest order.
class Customer(models.Model):
    # Always saved in small letters, so "Ann@x.com" and "ann@x.com" match.
    email = models.EmailField(unique=True)
    # Private notes for the owner (customers never see them).
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.email

    # The customer with this email, created the first time they check out.
    @classmethod
    def for_email(cls, email):
        customer, _ = cls.objects.get_or_create(email=email.strip().lower())
        return customer


# A fresh, hard-to-guess payment reference for Paystack, e.g. "nso_3f9c1a...".
# It also lets the customer's thank-you page find their order, so it must be secret.
def new_reference():
    return f"nso_{secrets.token_hex(12)}"


# One customer order.
class Order(models.Model):
    # The steps an order goes through. "Awaiting payment" orders are checkouts that
    # haven't been paid (yet): the customer may still be paying, or gave up.
    class Status(models.TextChoices):
        PENDING = "pending", "Awaiting payment"
        PAID = "paid", "Paid"
        PACKED = "packed", "Packed"
        SHIPPED = "shipped", "Shipped"
        DELIVERED = "delivered", "Delivered"
        CANCELLED = "cancelled", "Cancelled"
        RETURNED = "returned", "Returned"

    # The short order number shown to the customer and owner, e.g. "NS1001".
    number = models.CharField(max_length=20, unique=True, blank=True)
    reference = models.CharField(max_length=40, unique=True, default=new_reference)
    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True
    )

    # Who ordered (every order is linked to its customer, found by email).
    customer = models.ForeignKey(
        Customer, related_name="orders", null=True, blank=True, on_delete=models.SET_NULL
    )

    # Contact.
    email = models.EmailField()
    marketing_opt_in = models.BooleanField(default=False)
    phone = models.CharField(max_length=30)

    # Delivery address.
    first_name = models.CharField(max_length=80)
    last_name = models.CharField(max_length=80)
    address_line1 = models.CharField(max_length=200)
    address_line2 = models.CharField(max_length=200, blank=True)
    city = models.CharField(max_length=100)
    postal_code = models.CharField(max_length=20, blank=True)
    country = models.CharField(max_length=2)  # two-letter code, e.g. "KE"

    # Delivery chosen (its name and price are copied, in case the option changes).
    shipping_option = models.ForeignKey(
        ShippingOption, null=True, blank=True, on_delete=models.SET_NULL
    )
    shipping_name = models.CharField(max_length=80)

    # Money. Prices are in US dollars; the customer is charged in Kenyan shillings at
    # the rate of the moment they checked out (kept here so the sums can be checked).
    subtotal_usd = models.DecimalField(max_digits=10, decimal_places=2)
    shipping_usd = models.DecimalField(max_digits=10, decimal_places=2)
    total_usd = models.DecimalField(max_digits=10, decimal_places=2)
    kes_rate = models.DecimalField(max_digits=12, decimal_places=4)
    total_kes = models.PositiveIntegerField()
    # The currency the customer was browsing in (e.g. "EUR"), for reference.
    display_currency = models.CharField(max_length=3, blank=True)

    # Payment, filled in once Paystack confirms it.
    # Indexed: the sales dashboard looks orders up by when they were paid.
    paid_at = models.DateTimeField(null=True, blank=True, db_index=True)
    payment_channel = models.CharField(max_length=30, blank=True)  # e.g. "card"
    # Whether the bought pieces were taken out of stock (done once, when paid), so
    # cancelling or returning knows whether to put them back.
    stock_taken = models.BooleanField(default=False)

    # Shipping details the owner adds when sending the parcel.
    carrier = models.CharField(max_length=80, blank=True)
    tracking_number = models.CharField(max_length=80, blank=True)

    # Private notes for the owner (customers never see them).
    note = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Newest first.
    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.number or f"Order {self.pk}"

    @property
    def customer_name(self):
        return f"{self.first_name} {self.last_name}".strip()

    # Give the order its number the first time it's saved: "NS" followed by its
    # database id plus 1000, so the first order is NS1001.
    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.number:
            self.number = f"NS{1000 + self.pk}"
            super().save(update_fields=["number"])


# One line of an order: a copy of what was bought, as it was at the time.
class OrderItem(models.Model):
    order = models.ForeignKey(Order, related_name="items", on_delete=models.CASCADE)
    # Links back to the product and colour (empty if they're deleted later).
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.SET_NULL)
    colorway = models.ForeignKey(
        "catalog.Colorway", null=True, blank=True, on_delete=models.SET_NULL
    )
    product_name = models.CharField(max_length=120)
    colorway_name = models.CharField(max_length=60)
    size = models.CharField(max_length=20, blank=True)  # "" for one-size products
    unit_price_usd = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveIntegerField()
    # The small photo of the colour, for the portal and emails.
    image = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"{self.quantity} x {self.product_name} / {self.colorway_name} {self.size}"

    @property
    def total_usd(self):
        return self.unit_price_usd * self.quantity


# One step in an order's timeline, e.g. "Paid with M-Pesa" or "Shipped with DHL".
class OrderEvent(models.Model):
    order = models.ForeignKey(Order, related_name="events", on_delete=models.CASCADE)
    status = models.CharField(max_length=10, choices=Order.Status.choices)
    message = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self):
        return f"{self.order}: {self.status}"
