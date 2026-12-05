"""
Database table for the shop's editable content.

There is only ever one row (the shop has one welcome page, one set of contact details
and so on). `SiteContent.current()` returns it, creating it with the starting text the
first time it's asked for.
"""

from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver

# The starting text: what the shop showed before the owner could change it.
DEFAULT_CONTACT_INTRO = (
    "Questions about an order, sizing or a return? Write to us and we'll reply within "
    "two working days. Include your order number if you have one."
)
DEFAULT_SHIPPING = (
    "Orders leave within 2 working days. Delivery times and prices are shown at checkout."
)
DEFAULT_RETURNS = "Unworn items with tags can be returned within 14 days of delivery."
DEFAULT_PRIVACY = "We only use your details to process and deliver your order."
DEFAULT_ALT = "Model in the Nsoro black quilted set on a leather sofa beside a red lamp"


# Where an uploaded welcome photo is kept, e.g. media/content/welcome/originals/x.jpg.
def welcome_upload_path(content, filename):
    return f"content/welcome/originals/{filename}"


# The one row of editable content.
class SiteContent(models.Model):
    # Welcome page. Without an uploaded photo the shop uses its built-in one.
    welcome_headline = models.CharField(max_length=80, default="Gorillas Must Be Aliens")
    welcome_button = models.CharField(max_length=30, default="Discover")
    welcome_photo = models.ImageField(upload_to=welcome_upload_path, blank=True)
    # Web-sized copies of the uploaded photo (1280px and 1800px wide, WebP).
    welcome_photo_large = models.ImageField(blank=True)
    welcome_photo_xl = models.ImageField(blank=True)
    # A short description of the photo for screen readers and search engines.
    welcome_photo_alt = models.CharField(max_length=200, default=DEFAULT_ALT, blank=True)

    # Contact page. Empty fields are simply left off the page.
    contact_intro = models.TextField(default=DEFAULT_CONTACT_INTRO, blank=True)
    contact_email = models.EmailField(default="hello@nsoro.example", blank=True)
    contact_phone = models.CharField(max_length=30, blank=True)
    # A WhatsApp number in international form, e.g. "+254712345678".
    contact_whatsapp = models.CharField(max_length=30, blank=True)
    # An Instagram username, without the @ (e.g. "nsorohq").
    instagram = models.CharField(max_length=30, default="nsorohq", blank=True)
    contact_hours = models.CharField(max_length=120, blank=True)

    # Policies page: plain text, with a blank line between paragraphs.
    shipping_policy = models.TextField(default=DEFAULT_SHIPPING, blank=True)
    returns_policy = models.TextField(default=DEFAULT_RETURNS, blank=True)
    privacy_policy = models.TextField(default=DEFAULT_PRIVACY, blank=True)

    # The thin message strip at the top of the shop, e.g. "Free delivery in Nairobi",
    # with an optional link (a shop page like /shop, or a full https:// address).
    announcement_on = models.BooleanField(default=False)
    announcement_text = models.CharField(max_length=120, blank=True)
    announcement_link = models.CharField(max_length=200, blank=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "site content"

    def __str__(self):
        return "Site content"

    # The one row, made with the starting text if it doesn't exist yet.
    @classmethod
    def current(cls):
        content, _ = cls.objects.get_or_create(pk=1)
        return content

    # Remove the uploaded welcome photo and its copies (the shop goes back to its
    # built-in photo).
    def clear_welcome_photo(self):
        for field in ("welcome_photo", "welcome_photo_large", "welcome_photo_xl"):
            file = getattr(self, field)
            if file:
                file.delete(save=False)
        self.save()


# If the row is ever deleted, also delete its photo files from storage.
@receiver(post_delete, sender=SiteContent)
def delete_welcome_files(sender, instance, **kwargs):
    for field in ("welcome_photo", "welcome_photo_large", "welcome_photo_xl"):
        file = getattr(instance, field)
        if file:
            file.delete(save=False)
