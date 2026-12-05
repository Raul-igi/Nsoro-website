"""
The content app: the shop's words and pictures the owner can change in the admin
portal (welcome page, contact details, policies and the announcement bar).
"""

from django.apps import AppConfig


# Registers the app with Django under the name "content".
class ContentConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "content"
