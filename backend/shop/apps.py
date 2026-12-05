"""
The shop app: what the public storefront reads from the backend
(the published catalogue, and exchange rates for showing prices in each
visitor's currency).
"""

from django.apps import AppConfig


# Registers the app with Django under the name "shop".
class ShopConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "shop"
