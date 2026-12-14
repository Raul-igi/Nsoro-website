"""
Tests for the admin portal's login and product API.

Photos are saved into a temporary folder (not the real media folder), which is
deleted after each test.
"""

from io import BytesIO

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from catalog.models import Product, ProductImage, StockLevel

# A made-up password used only inside these tests.
TEST_PASSWORD = "test-owner-pass-123"


# Save uploaded photos in a temporary folder for each test.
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


# A small made-up JPEG photo to upload.
def fake_photo(name="photo.jpg", size=(1600, 2000)):
    buffer = BytesIO()
    Image.new("RGB", size, (120, 60, 40)).save(buffer, "JPEG")
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/jpeg")


# Visitors who aren't logged in as the owner can't see or change products.
@pytest.mark.django_db
def test_products_need_owner_login():
    client = APIClient()
    assert client.get("/api/admin/products/").status_code == 403
    get_user_model().objects.create_user(username="shopper", password=TEST_PASSWORD)
    client.login(username="shopper", password=TEST_PASSWORD)
    assert client.get("/api/admin/products/").status_code == 403


# Logging in works with the email address too, and a wrong password is refused.
@pytest.mark.django_db
def test_login_with_email_and_wrong_password():
    get_user_model().objects.create_user(
        username="owner", email="owner@example.com", password=TEST_PASSWORD, is_staff=True
    )
    client = APIClient()
    bad = client.post("/api/admin/login/", {"username": "owner", "password": "nope"})
    assert bad.status_code == 400
    good = client.post(
        "/api/admin/login/", {"username": "owner@example.com", "password": TEST_PASSWORD}
    )
    assert good.status_code == 200
    assert client.get("/api/admin/session/").json()["authenticated"] is True


# Creating a product from a name gives a draft with a web address and one colourway.
def test_create_product(owner_client):
    response = owner_client.post("/api/admin/products/", {"name": "Linen Shirt"}, format="json")
    assert response.status_code == 201
    data = response.json()
    assert data["slug"] == "linen-shirt"
    assert data["status"] == "draft"
    assert len(data["colorways"]) == 1


# Saving sizes creates stock rows for each size; stock counts are then saved.
def test_sizes_and_stock(owner_client):
    product = owner_client.post("/api/admin/products/", {"name": "Tee"}, format="json").json()
    colorway_id = product["colorways"][0]["id"]
    response = owner_client.patch(
        f"/api/admin/products/{product['id']}/",
        {
            "sizes": ["S", "M"],
            "colorways": [{"id": colorway_id, "stock": {"S": 3, "M": 0}}],
        },
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["colorways"][0]["stock"] == {"S": 3, "M": 0}
    # Removing a size removes its stock row.
    owner_client.patch(f"/api/admin/products/{product['id']}/", {"sizes": ["S"]}, format="json")
    assert set(StockLevel.objects.values_list("size", flat=True)) == {"S"}


# A product can't be published without a price and a photo.
def test_publish_needs_price_and_photo(owner_client):
    product = owner_client.post("/api/admin/products/", {"name": "Coat"}, format="json").json()
    url = f"/api/admin/products/{product['id']}/"
    no_price = owner_client.patch(url, {"status": "published"}, format="json")
    assert no_price.status_code == 400
    no_photo = owner_client.patch(url, {"status": "published", "price_usd": "90"}, format="json")
    assert no_photo.status_code == 400
    colorway_id = product["colorways"][0]["id"]
    owner_client.post(
        f"/api/admin/colorways/{colorway_id}/photos/",
        {"photos": [fake_photo()]},
        format="multipart",
    )
    published = owner_client.patch(url, {"status": "published", "price_usd": "90"}, format="json")
    assert published.status_code == 200


# Uploading photos makes the three web-sized copies; reordering and deleting work.
def test_photo_upload_order_and_delete(owner_client):
    product = owner_client.post("/api/admin/products/", {"name": "Jacket"}, format="json").json()
    colorway_id = product["colorways"][0]["id"]
    response = owner_client.post(
        f"/api/admin/colorways/{colorway_id}/photos/",
        {"photos": [fake_photo("a.jpg"), fake_photo("b.jpg")]},
        format="multipart",
    )
    assert response.status_code == 201
    photos = response.json()
    assert len(photos) == 2
    assert photos[0]["small"].endswith(".webp")
    image = ProductImage.objects.get(pk=photos[0]["id"])
    assert image.large.width == 1280
    assert image.small.width == 640

    # Swap the order.
    order = [photos[1]["id"], photos[0]["id"]]
    reordered = owner_client.post(
        f"/api/admin/colorways/{colorway_id}/photos/order/", {"order": order}, format="json"
    )
    assert [p["id"] for p in reordered.json()] == order

    # Delete one.
    assert owner_client.delete(f"/api/admin/photos/{photos[0]['id']}/").status_code == 204
    assert ProductImage.objects.count() == 1


# Files that aren't photos are refused.
def test_upload_rejects_non_photos(owner_client):
    product = owner_client.post("/api/admin/products/", {"name": "Hat"}, format="json").json()
    colorway_id = product["colorways"][0]["id"]
    bad = SimpleUploadedFile("notes.jpg", b"not a photo", content_type="image/jpeg")
    response = owner_client.post(
        f"/api/admin/colorways/{colorway_id}/photos/", {"photos": [bad]}, format="multipart"
    )
    assert response.status_code == 400


# Colourways can be added; the last one can't be deleted.
def test_colorways(owner_client):
    product = owner_client.post("/api/admin/products/", {"name": "Scarf"}, format="json").json()
    first = product["colorways"][0]["id"]
    added = owner_client.post(
        f"/api/admin/products/{product['id']}/colorways/",
        {"name": "Sand", "swatch": "#c2b280", "background": "#8a7a50"},
        format="json",
    )
    assert added.status_code == 201
    assert owner_client.delete(f"/api/admin/colorways/{first}/").status_code == 204
    last = added.json()["id"]
    assert owner_client.delete(f"/api/admin/colorways/{last}/").status_code == 400


# The list can be searched and filtered by status.
def test_list_search_and_filter(owner_client):
    Product.objects.create(name="Denim suit", status="published")
    Product.objects.create(name="Wool coat")
    found = owner_client.get("/api/admin/products/?q=denim").json()["results"]
    assert [p["name"] for p in found] == ["Denim suit"]
    drafts = owner_client.get("/api/admin/products/?status=draft").json()["results"]
    assert [p["name"] for p in drafts] == ["Wool coat"]


# With more than 50 products, the second page holds the rest: none missing, none twice
# (even when many were created at the same moment).
def test_every_product_is_on_exactly_one_page(owner_client):
    Product.objects.bulk_create(
        [Product(name=f"Piece {n}", slug=f"piece-{n}", price_usd=10) for n in range(60)]
    )
    Product.objects.update(created_at="2026-12-14T10:00:00Z")
    first = owner_client.get("/api/admin/products/?page=1").json()
    second = owner_client.get("/api/admin/products/?page=2").json()
    assert (len(first["results"]), len(second["results"])) == (50, 10)
    assert second["next"] is None
    assert len({p["id"] for p in first["results"] + second["results"]}) == 60
