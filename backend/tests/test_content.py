"""
Tests for the shop's editable content: the public reply, saving texts from the
portal (with its checks), and uploading or removing the welcome photo.
"""

from io import BytesIO

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from content.models import SiteContent

TEST_PASSWORD = "test-owner-pass-123"


# Uploaded files go to a temporary folder, deleted after each test.
@pytest.fixture(autouse=True)
def temporary_media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


# A logged-in owner (staff account).
@pytest.fixture
def owner_client(db):
    get_user_model().objects.create_user(
        username="owner", email="owner@example.com", password=TEST_PASSWORD, is_staff=True
    )
    client = APIClient()
    client.login(username="owner", password=TEST_PASSWORD)
    return client


# A small JPEG photo to upload.
def photo(size=(2400, 1600)):
    buffer = BytesIO()
    Image.new("RGB", size, (120, 60, 40)).save(buffer, "JPEG")
    return SimpleUploadedFile("welcome.jpg", buffer.getvalue(), content_type="image/jpeg")


# Before the owner changes anything, the shop gets the starting text, the built-in
# photo (None) and no announcement bar; browsers may reuse the reply for a minute.
@pytest.mark.django_db
def test_public_content_defaults():
    response = APIClient().get("/api/shop/content/")
    data = response.json()
    assert data["welcome"]["headline"] == "Gorillas Must Be Aliens"
    assert data["welcome"]["photo"] is None
    assert data["contact"]["instagram"] == "nsorohq"
    assert data["announcement"] is None
    assert "max-age=60" in response["Cache-Control"]


# The owner saves texts; links and numbers are tidied, wrong ones refused.
def test_owner_saves_content(owner_client):
    response = owner_client.patch(
        "/api/admin/content/",
        {
            "welcome_headline": "  New season  ",
            "instagram": "https://www.instagram.com/nsoro.studio/",
            "contact_whatsapp": "+254 712 345 678",
            "announcement_on": True,
            "announcement_text": "Free delivery in Nairobi",
            "announcement_link": "/shop",
        },
        format="json",
    )
    assert response.status_code == 200
    content = SiteContent.current()
    assert content.welcome_headline == "New season"
    assert content.instagram == "nsoro.studio"
    assert content.contact_whatsapp == "+254712345678"

    public = APIClient().get("/api/shop/content/").json()
    assert public["announcement"] == {"text": "Free delivery in Nairobi", "link": "/shop"}

    # A link to another site must be https; the bar needs a message; no empty headline.
    for bad in (
        {"announcement_link": "javascript:alert(1)"},
        {"announcement_text": ""},
        {"welcome_headline": ""},
        {"contact_whatsapp": "call me"},
    ):
        assert owner_client.patch("/api/admin/content/", bad, format="json").status_code == 400


# Uploading a welcome photo makes 1280px and 1800px copies the shop then uses;
# removing it goes back to the built-in photo. Only the owner can change content.
def test_welcome_photo(owner_client):
    response = owner_client.post("/api/admin/content/welcome-photo/", {"photo": photo()})
    assert response.status_code == 201
    content = SiteContent.current()
    with Image.open(content.welcome_photo_xl) as xl:
        assert xl.width == 1800
    with Image.open(content.welcome_photo_large) as large:
        assert large.width == 1280
    assert APIClient().get("/api/shop/content/").json()["welcome"]["photo"]["xl"].endswith(".webp")

    assert owner_client.delete("/api/admin/content/welcome-photo/").status_code == 200
    assert APIClient().get("/api/shop/content/").json()["welcome"]["photo"] is None

    stranger = APIClient()
    assert stranger.patch("/api/admin/content/", {"welcome_headline": "x"}).status_code == 403
    assert stranger.post("/api/admin/content/welcome-photo/", {"photo": photo()}).status_code == 403
