"""
Load the shop's three starter products into the database, with their photos from
the "NSORO 2.0" shoot. Run it once on a fresh database:

    uv run python manage.py load_starter_products

Products that already exist (same web address) are skipped, so running it again is
safe. The names, prices, sizes and size charts are the same TEMPLATE values the
storefront uses today; change them in the admin portal.
"""

from pathlib import Path

from django.conf import settings
from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from catalog.images import make_web_copies
from catalog.models import Colorway, Product, ProductImage
from catalog.serializers import sync_stock_rows

# The original photos, in the project's Media folder (next to backend/).
DEFAULT_PHOTO_FOLDER = settings.BASE_DIR.parent / "Media" / "NSORO 2.0"

# Sizes shared by all three starter products.
SIZES = ["XS", "S", "M", "L", "XL", "XXL"]

# The starter products. Each photo is (file name without .jpg, description).
STARTER_PRODUCTS = [
    {
        "slug": "quilted-set",
        "name": "Quilted overshirt set",
        "description": "Black quilted overshirt with a tan contrast collar, worn with "
        "wide-leg trousers. Sold as a set.",
        "price_usd": 280,
        "size_chart": [
            {
                "label": "Overshirt chest",
                "values": ["60 cm", "63 cm", "66 cm", "69 cm", "72 cm", "75 cm"],
            },
            {
                "label": "Overshirt length",
                "values": ["74 cm", "76 cm", "78 cm", "80 cm", "82 cm", "84 cm"],
            },
            {
                "label": "Trouser waist",
                "values": ["72 cm", "76 cm", "80 cm", "84 cm", "88 cm", "92 cm"],
            },
        ],
        "colorway": {"name": "Black", "swatch": "#1c1c1e", "background": "#5a1a1f"},
        "sold_out": ["XXL"],
        "photos": [
            ("ED248546", "Model seated front-on on the black sofa over a red rug"),
            ("ED248515", "Side view of the model standing in the black quilted set"),
            ("ED248538", "Model seated with legs apart beside the red lamp"),
            ("ED248508", "Close-up of the black quilted overshirt sleeve and hand"),
            ("ED248554", "Close-up of the wide black trousers and shoes on the rug"),
        ],
    },
    {
        "slug": "two-tone-shirt",
        "name": "Two-tone shirt",
        "description": "Brown long-sleeve shirt with a tan pocket and pointed collar, "
        "shown with pleated trousers.",
        "price_usd": 150,
        "size_chart": [
            {"label": "Chest", "values": ["52 cm", "55 cm", "58 cm", "61 cm", "64 cm", "67 cm"]},
            {"label": "Length", "values": ["72 cm", "74 cm", "76 cm", "78 cm", "80 cm", "82 cm"]},
        ],
        "colorway": {"name": "Brown", "swatch": "#7a5a3e", "background": "#6b4e36"},
        "sold_out": ["XS"],
        "photos": [
            ("ED248587", "Model seated on a woven bench in the brown shirt and dark trousers"),
            ("ED248563", "Side view of the model in the brown two-tone shirt"),
            ("ED248577", "Close-up of the pleated trousers and the brown shirt hem"),
        ],
    },
    {
        "slug": "denim-suit",
        "name": "Denim suit",
        "description": "Double-breasted denim blazer with matching tailored shorts, sold as a set.",
        "price_usd": 240,
        "size_chart": [
            {
                "label": "Blazer chest",
                "values": ["52 cm", "55 cm", "58 cm", "61 cm", "64 cm", "67 cm"],
            },
            {
                "label": "Blazer length",
                "values": ["72 cm", "74 cm", "76 cm", "78 cm", "80 cm", "82 cm"],
            },
            {
                "label": "Shorts waist",
                "values": ["72 cm", "76 cm", "80 cm", "84 cm", "88 cm", "92 cm"],
            },
        ],
        "colorway": {"name": "Denim", "swatch": "#3b5f86", "background": "#2f5a7a"},
        "sold_out": ["XXL"],
        "photos": [
            ("ED248595", "Model in the denim suit and orange shoes beside a potted plant"),
            (
                "ED248600",
                "Model in the double-breasted denim blazer and shorts beside a tall plant",
            ),
            ("ED248607", "Close portrait over the shoulder in the denim blazer"),
            ("ED248609", "Back view of the denim suit beside a potted plant"),
        ],
    },
]

# Placeholder stock for sizes that aren't sold out, so the shop has something to sell.
STARTER_STOCK = 5


class Command(BaseCommand):
    help = "Load the three starter products (with photos) into the database."

    # Optional: a different folder to read the photos from.
    def add_arguments(self, parser):
        parser.add_argument("--photos", type=Path, default=DEFAULT_PHOTO_FOLDER)

    def handle(self, *args, **options):
        folder = options["photos"]
        if not folder.is_dir():
            raise CommandError(f"Photo folder not found: {folder}")

        # Add each product that isn't in the database yet, all in the order listed.
        for position, data in enumerate(STARTER_PRODUCTS):
            if Product.objects.filter(slug=data["slug"]).exists():
                self.stdout.write(f"Skipped {data['name']} (already exists)")
                continue
            self.load_product(data, position, folder)
            self.stdout.write(self.style.SUCCESS(f"Added {data['name']}"))

    # Create one product with its colourway, stock and photos. If anything fails, none
    # of that product is saved.
    @transaction.atomic
    def load_product(self, data, position, folder):
        product = Product.objects.create(
            slug=data["slug"],
            name=data["name"],
            description=data["description"],
            price_usd=data["price_usd"],
            sizes=SIZES,
            size_chart=data["size_chart"],
            position=position,
            status=Product.Status.PUBLISHED,
        )
        colorway = Colorway.objects.create(product=product, **data["colorway"])
        sync_stock_rows(product, [colorway])
        colorway.stock.exclude(size__in=data["sold_out"]).update(quantity=STARTER_STOCK)

        # Copy each photo in and make its web-sized versions.
        for index, (name, alt) in enumerate(data["photos"]):
            path = folder / f"{name}.jpg"
            if not path.exists():
                raise CommandError(f"Photo not found: {path}")
            with path.open("rb") as handle:
                image = ProductImage(colorway=colorway, alt=alt, position=index)
                image.original.save(path.name, File(handle), save=True)
            make_web_copies(image)
