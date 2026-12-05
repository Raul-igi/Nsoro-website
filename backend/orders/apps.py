"""
The orders app: delivery options, checkout, Paystack payments, and the orders the
owner manages in the admin portal (paid, packed, shipped, delivered...).
"""

from django.apps import AppConfig


# Registers the app with Django under the name "orders".
class OrdersConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "orders"
