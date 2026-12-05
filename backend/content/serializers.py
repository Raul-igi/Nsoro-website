"""
How the shop's content is checked when the owner saves it, and the shape the public
shop receives it in.
"""

import re

from rest_framework import serializers

from .models import SiteContent

# An Instagram username: letters, numbers, dots and underscores, up to 30.
INSTAGRAM_NAME = re.compile(r"^[A-Za-z0-9._]{1,30}$")


# The content as the portal reads and saves it. The welcome photo itself is uploaded
# separately (see views.py), so here it's only shown, not changed.
class SiteContentSerializer(serializers.ModelSerializer):
    welcome_photo_url = serializers.SerializerMethodField()

    class Meta:
        model = SiteContent
        fields = [
            "welcome_headline",
            "welcome_button",
            "welcome_photo_url",
            "welcome_photo_alt",
            "contact_intro",
            "contact_email",
            "contact_phone",
            "contact_whatsapp",
            "instagram",
            "contact_hours",
            "shipping_policy",
            "returns_policy",
            "privacy_policy",
            "announcement_on",
            "announcement_text",
            "announcement_link",
            "updated_at",
        ]
        read_only_fields = ["welcome_photo_url", "updated_at"]

    # The uploaded welcome photo's preview (1280px copy), or None for the built-in one.
    def get_welcome_photo_url(self, content):
        return content.welcome_photo_large.url if content.welcome_photo_large else None

    # Before the checks: every text is trimmed of spaces at its ends, and a pasted
    # Instagram link like "https://www.instagram.com/nsorohq/" (or "@nsorohq") is
    # cut down to just the username, so it fits the 30-letter limit.
    def to_internal_value(self, data):
        if hasattr(data, "items"):
            data = {k: v.strip() if isinstance(v, str) else v for k, v in data.items()}
            if isinstance(data.get("instagram"), str):
                data["instagram"] = re.sub(
                    r"^(https?://)?(www\.)?instagram\.com/", "", data["instagram"]
                ).strip("/@ ")
        return super().to_internal_value(data)

    # The headline and button can't be empty (the welcome page needs both).
    def validate_welcome_headline(self, value):
        if not value:
            raise serializers.ValidationError("Write a headline.")
        return value

    def validate_welcome_button(self, value):
        if not value:
            raise serializers.ValidationError("Write the button's label.")
        return value

    # The Instagram username (already cut out of a pasted link above) must be valid.
    def validate_instagram(self, value):
        if value and not INSTAGRAM_NAME.match(value):
            raise serializers.ValidationError("Enter an Instagram username, e.g. nsorohq.")
        return value

    # A WhatsApp number with its country code, e.g. "+254 712 345 678". It's saved as
    # "+254712345678", the form WhatsApp links need.
    def validate_contact_whatsapp(self, value):
        if not value:
            return value
        digits = re.sub(r"[\s\-()]", "", value)
        if not re.fullmatch(r"\+?\d{7,15}", digits):
            raise serializers.ValidationError(
                "Enter the number with its country code, e.g. +254 712 345 678."
            )
        return "+" + digits.lstrip("+")

    # The announcement's link: a shop page (starting with "/") or a full https:// link.
    def validate_announcement_link(self, value):
        if value and not (
            (value.startswith("/") and not value.startswith("//")) or value.startswith("https://")
        ):
            raise serializers.ValidationError(
                "Use a shop page like /shop, or a full link starting with https://."
            )
        return value

    # The announcement bar can only be switched on when it has a message.
    def validate(self, attrs):
        on = attrs.get("announcement_on", self.instance and self.instance.announcement_on)
        text = attrs.get("announcement_text", self.instance and self.instance.announcement_text)
        if on and not text:
            raise serializers.ValidationError(
                {"announcement_text": "Write the message to show, or switch the bar off."}
            )
        return attrs


# The content as the public shop receives it (only what the shop shows).
def public_content(content):
    photo = None
    if content.welcome_photo_large and content.welcome_photo_xl:
        photo = {"large": content.welcome_photo_large.url, "xl": content.welcome_photo_xl.url}
    announcement = None
    if content.announcement_on and content.announcement_text:
        announcement = {"text": content.announcement_text, "link": content.announcement_link}
    return {
        "welcome": {
            "headline": content.welcome_headline,
            "button": content.welcome_button,
            # None means "use the shop's built-in photo".
            "photo": photo,
            "alt": content.welcome_photo_alt,
        },
        "contact": {
            "intro": content.contact_intro,
            "email": content.contact_email,
            "phone": content.contact_phone,
            "whatsapp": content.contact_whatsapp,
            "instagram": content.instagram,
            "hours": content.contact_hours,
        },
        "policies": {
            "shipping": content.shipping_policy,
            "returns": content.returns_policy,
            "privacy": content.privacy_policy,
        },
        "announcement": announcement,
    }
