"""
The accounts app: the owner's login for the admin portal.
"""

from django.apps import AppConfig


# Registers the app with Django under the name "accounts".
class AccountsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "accounts"
