"""
The catalog app: everything about the products the shop sells
(products, their colours, photos, sizes and stock).
"""

from django.apps import AppConfig


# Registers the app with Django under the name "catalog".
class CatalogConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "catalog"
