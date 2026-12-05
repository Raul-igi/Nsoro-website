"""
Serializers: turn catalogue data into JSON for the admin portal, and check and save
the changes the portal sends back.
"""

import re

from django.db import transaction
from rest_framework import serializers

from .models import Colorway, Product, ProductImage, StockLevel

# A colour written as "#rrggbb".
HEX_COLOUR = re.compile(r"^#[0-9a-fA-F]{6}$")


# One photo: its id, description, position and the addresses of its three web copies.
class ProductImageSerializer(serializers.ModelSerializer):
    small = serializers.SerializerMethodField()
    medium = serializers.SerializerMethodField()
    large = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = ["id", "alt", "position", "small", "medium", "large"]
        read_only_fields = ["position"]

    # Each web copy's address (paths like /media/..., so they work behind any host).
    def get_small(self, image):
        return image.small.url if image.small else None

    def get_medium(self, image):
        return image.medium.url if image.medium else None

    def get_large(self, image):
        return image.large.url if image.large else None


# One colourway with its photos, and its stock as {size: quantity}.
class ColorwaySerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(required=False)
    images = ProductImageSerializer(many=True, read_only=True)
    # Stock is received as {size: quantity}; it's sent back by to_representation below.
    stock = serializers.DictField(
        child=serializers.IntegerField(min_value=0), required=False, write_only=True
    )

    class Meta:
        model = Colorway
        fields = ["id", "name", "swatch", "background", "position", "images", "stock"]

    # Send stock as a simple {size: quantity} map instead of a list of rows.
    def to_representation(self, colorway):
        data = super().to_representation(colorway)
        data["stock"] = {row.size: row.quantity for row in colorway.stock.all()}
        return data

    # Colours must be written as "#rrggbb".
    def validate_swatch(self, value):
        if not HEX_COLOUR.match(value):
            raise serializers.ValidationError("Use a colour like #1c1c1e.")
        return value.lower()

    def validate_background(self, value):
        return self.validate_swatch(value)


# A short version of a product for the products list: no photos list or size chart,
# just what the table shows (a thumbnail, total stock, number of colourways).
class ProductListSerializer(serializers.ModelSerializer):
    thumbnail = serializers.SerializerMethodField()
    total_stock = serializers.SerializerMethodField()
    colorway_count = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id",
            "name",
            "slug",
            "status",
            "price_usd",
            "thumbnail",
            "total_stock",
            "colorway_count",
            "updated_at",
        ]

    # The first photo of the first colourway, small size.
    # (Uses the photos fetched in advance by the view, so there's no extra query.)
    def get_thumbnail(self, product):
        for colorway in product.colorways.all():
            for image in colorway.images.all():
                return image.small.url if image.small else None
        return None

    # All pieces in stock, across every colourway and size the product still sells.
    def get_total_stock(self, product):
        sizes = set(product.sizes) or {""}
        return sum(
            row.quantity
            for colorway in product.colorways.all()
            for row in colorway.stock.all()
            if row.size in sizes
        )

    def get_colorway_count(self, product):
        return len(product.colorways.all())


# The full product for the editor, and saving the editor's changes in one go
# (product details, colourways' names and colours, and stock).
class ProductDetailSerializer(serializers.ModelSerializer):
    colorways = ColorwaySerializer(many=True, required=False)

    class Meta:
        model = Product
        fields = [
            "id",
            "name",
            "slug",
            "description",
            "price_usd",
            "status",
            "sizes",
            "size_chart",
            "position",
            "colorways",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]
        extra_kwargs = {"slug": {"required": False}}

    # Sizes: a list of short, unique labels, e.g. ["S", "M", "L"].
    def validate_sizes(self, sizes):
        if not isinstance(sizes, list) or not all(isinstance(s, str) for s in sizes):
            raise serializers.ValidationError("Sizes must be a list of labels.")
        cleaned = [s.strip() for s in sizes if s.strip()]
        if len(set(cleaned)) != len(cleaned):
            raise serializers.ValidationError("Each size can only be listed once.")
        if any(len(s) > 20 for s in cleaned):
            raise serializers.ValidationError("Size labels must be 20 characters or fewer.")
        return cleaned

    # Size chart: rows of {"label": text, "values": [text, ...]}.
    def validate_size_chart(self, rows):
        if not isinstance(rows, list):
            raise serializers.ValidationError("The size chart must be a list of rows.")
        cleaned = []
        for row in rows:
            if (
                not isinstance(row, dict)
                or not isinstance(row.get("label"), str)
                or not isinstance(row.get("values"), list)
            ):
                raise serializers.ValidationError("Each row needs a label and a list of values.")
            cleaned.append(
                {"label": row["label"].strip(), "values": [str(v) for v in row["values"]]}
            )
        return cleaned

    # The web address part: lowercase letters, numbers and dashes, not used elsewhere.
    def validate_slug(self, slug):
        others = Product.objects.filter(slug=slug)
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("Another product already uses this address.")
        return slug

    def validate_price_usd(self, price):
        if price < 0:
            raise serializers.ValidationError("The price can't be negative.")
        return price

    # Checks across several fields: a product can only go on sale (be published) once
    # it has a price and at least one photo, so the shop never shows a broken item.
    def validate(self, data):
        status = data.get("status", self.instance.status if self.instance else None)
        if status == Product.Status.PUBLISHED:
            price = data.get("price_usd", self.instance.price_usd if self.instance else 0)
            if not price or price <= 0:
                raise serializers.ValidationError({"price_usd": "Set a price before publishing."})
            has_photo = (
                self.instance is not None
                and ProductImage.objects.filter(colorway__product=self.instance).exists()
            )
            if not has_photo:
                raise serializers.ValidationError(
                    {"status": "Add at least one photo before publishing."}
                )
        return data

    # Create a new product. It always starts with one colourway so photos can be added.
    @transaction.atomic
    def create(self, data):
        data.pop("colorways", None)
        product = Product.objects.create(**data)
        colorway = Colorway.objects.create(product=product, name="Main")
        sync_stock_rows(product, [colorway])
        return product

    # Save the editor's changes: the product's own fields, then each colourway sent
    # (matched by id), then stock counts. Everything is saved together or not at all.
    @transaction.atomic
    def update(self, product, data):
        colorways_data = data.pop("colorways", None)
        for field, value in data.items():
            setattr(product, field, value)
        product.save()

        colorways = list(product.colorways.all())
        if colorways_data is not None:
            by_id = {c.id: c for c in colorways}
            for item in colorways_data:
                colorway = by_id.get(item.get("id"))
                if colorway is None:
                    continue  # new colourways are added with their own request
                for field in ("name", "swatch", "background", "position"):
                    if field in item:
                        setattr(colorway, field, item[field])
                colorway.save()
                if "stock" in item:
                    for size, quantity in item["stock"].items():
                        StockLevel.objects.update_or_create(
                            colorway=colorway, size=size, defaults={"quantity": quantity}
                        )
        sync_stock_rows(product, colorways)
        return product


# Make sure every colourway has exactly one stock row per size the product sells:
# new sizes start at 0, and rows for sizes that were removed are deleted.
def sync_stock_rows(product, colorways):
    sizes = product.sizes or [""]
    for colorway in colorways:
        colorway.stock.exclude(size__in=sizes).delete()
        existing = set(colorway.stock.values_list("size", flat=True))
        StockLevel.objects.bulk_create(
            [StockLevel(colorway=colorway, size=size) for size in sizes if size not in existing]
        )
