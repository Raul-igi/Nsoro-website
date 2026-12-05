"""
Photo processing: turns one uploaded photo into the web-sized copies the shop uses.

Every photo is saved as WebP (a modern format that's much smaller than JPEG at the
same quality) in three widths, so a phone showing a small thumbnail never downloads
the full-size file:
- small  640px  (cart, thumbnails, admin lists)
- medium 900px  (gallery tiles)
- large  1280px (product pages, the opened photo)
"""

from io import BytesIO
from pathlib import Path

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

# The copies to make: (field on ProductImage, width in pixels, WebP quality 0-100).
SIZES = [("small", 640, 72), ("medium", 900, 74), ("large", 1280, 78)]

# The largest upload accepted, and the file types allowed.
MAX_UPLOAD_BYTES = 20 * 1024 * 1024
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}


# Check an uploaded file before saving it: it must be a real photo in an allowed
# format and not too large. Returns an error message, or None if it's fine.
def check_upload(upload):
    if upload.size > MAX_UPLOAD_BYTES:
        return "Photos must be 20 MB or smaller."
    try:
        with Image.open(upload) as picture:
            picture.verify()
            kind = picture.format
    # Pillow can't recognise the file, finds it damaged or truncated, or it is so
    # enormous it could overload the server (a "decompression bomb").
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError, ValueError):
        return "This file isn't a photo we can read. Use JPG, PNG or WebP."
    finally:
        upload.seek(0)
    if kind not in ALLOWED_FORMATS:
        return "Use a JPG, PNG or WebP photo."
    return None


# One web copy of an opened photo: at most `width` pixels wide (a photo that's already
# smaller is never enlarged), saved as WebP at the given quality. Used for product
# photos and for the welcome photo.
def resized_webp(picture, width, quality):
    target = min(width, picture.width)
    height = round(picture.height * target / picture.width)
    copy = picture.resize((target, height), Image.Resampling.LANCZOS)
    buffer = BytesIO()
    copy.save(buffer, "WEBP", quality=quality, method=6)
    return ContentFile(buffer.getvalue())


# Make the small, medium and large WebP copies of a ProductImage's original photo and
# save them on it. Photos are turned upright first (phones store rotation separately).
def make_web_copies(product_image):
    product_image.original.open("rb")
    with Image.open(product_image.original) as picture:
        picture = ImageOps.exif_transpose(picture).convert("RGB")
        stem = Path(product_image.original.name).stem
        folder = f"products/{product_image.colorway.product_id}"
        for field, width, quality in SIZES:
            getattr(product_image, field).save(
                f"{folder}/{stem}-{field}.webp",
                resized_webp(picture, width, quality),
                save=False,
            )
    product_image.original.close()
    product_image.save(update_fields=["small", "medium", "large"])
