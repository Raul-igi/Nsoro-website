"""
Database tables for the product catalogue.

How the pieces fit together:
- A Product is one item you sell (e.g. "Denim suit"), with a USD price, a list of
  sizes and an optional size chart.
- Each product has one or more Colourways (e.g. "Black", "Denim"). Each colourway has
  its own photos and its own stock.
- A ProductImage is one photo of a colourway. When a photo is uploaded, smaller web
  copies are made automatically (see catalog/images.py).
- A StockLevel says how many pieces of one colourway are left in one size.
"""

from django.db import models
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.utils.text import slugify


# A product: the main thing the shop sells.
class Product(models.Model):
    # Where a product is in its life: being prepared, on sale, or taken off the shop.
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    name = models.CharField(max_length=120)
    # The product's part of the web address, e.g. /product/denim-suit.
    slug = models.SlugField(max_length=140, unique=True)
    description = models.TextField(blank=True)
    # Price in US dollars; the shop converts it to each visitor's currency.
    price_usd = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    # The sizes in the order they're shown, e.g. ["XS", "S", "M"]. Empty = one size.
    sizes = models.JSONField(default=list, blank=True)
    # Size chart rows, e.g. [{"label": "Chest", "values": ["52 cm", "55 cm"]}],
    # with one value per size, in the same order as `sizes`.
    size_chart = models.JSONField(default=list, blank=True)
    # The order products appear in the shop (lower first).
    position = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Newest first by default, unless a position is set.
    class Meta:
        ordering = ["position", "-created_at"]

    def __str__(self):
        return self.name

    # Make a web address part from the name that no other product uses yet,
    # e.g. "denim-suit", or "denim-suit-2" if that's taken.
    def unique_slug(self, base_text):
        base = slugify(base_text)[:120] or "product"
        slug = base
        number = 2
        while Product.objects.filter(slug=slug).exclude(pk=self.pk).exists():
            slug = f"{base}-{number}"
            number += 1
        return slug

    # Give the product a web address automatically the first time it's saved.
    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = self.unique_slug(self.name)
        super().save(*args, **kwargs)


# One colour version of a product, with its own photos, stock and page colour.
class Colorway(models.Model):
    product = models.ForeignKey(Product, related_name="colorways", on_delete=models.CASCADE)
    name = models.CharField(max_length=60)
    # The little colour dot on the product page, as "#rrggbb".
    swatch = models.CharField(max_length=7, default="#1c1c1e")
    # The colour the shop's background turns when this colourway is shown.
    background = models.CharField(max_length=7, default="#2f5a7a")
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.product.name} / {self.name}"


# Where uploaded photos are saved: one folder per product.
def original_upload_path(image, filename):
    return f"products/{image.colorway.product_id}/originals/{filename}"


# One photo of a colourway. The original upload is kept, and three web-sized copies
# are made from it so the shop only downloads what it needs:
# small (640px wide), medium (900px) and large (1280px).
class ProductImage(models.Model):
    colorway = models.ForeignKey(Colorway, related_name="images", on_delete=models.CASCADE)
    original = models.ImageField(upload_to=original_upload_path)
    small = models.ImageField(blank=True)
    medium = models.ImageField(blank=True)
    large = models.ImageField(blank=True)
    # A short description of the photo for screen readers and search engines.
    alt = models.CharField(max_length=200, blank=True)
    position = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position", "id"]

    def __str__(self):
        return f"Photo {self.pk} of {self.colorway}"


# How many pieces of one colourway are left in one size.
# (For one-size products, the size is an empty string.)
class StockLevel(models.Model):
    colorway = models.ForeignKey(Colorway, related_name="stock", on_delete=models.CASCADE)
    size = models.CharField(max_length=20, blank=True)
    quantity = models.PositiveIntegerField(default=0)

    # Each colourway has only one stock count per size.
    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["colorway", "size"], name="one_stock_row_per_size")
        ]

    def __str__(self):
        return f"{self.colorway} / {self.size or 'one size'}: {self.quantity}"


# When a photo is deleted (on its own, or because its product or colourway was), also
# delete its files from storage, so old photos don't pile up on the disk.
@receiver(post_delete, sender=ProductImage)
def delete_photo_files(sender, instance, **kwargs):
    for field in ("original", "small", "medium", "large"):
        file = getattr(instance, field)
        if file:
            file.delete(save=False)
