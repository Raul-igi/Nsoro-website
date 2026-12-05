"""
The content API.

Public (anyone):
- GET /api/shop/content/              everything the shop shows: welcome page, contact
                                      details, policies and the announcement bar

Admin portal (owner login required):
- GET/PATCH   /api/admin/content/                read or change the texts
- POST/DELETE /api/admin/content/welcome-photo/  upload a new welcome photo, or go
                                                 back to the shop's built-in one
"""

from pathlib import Path

from django.utils.cache import patch_cache_control
from PIL import Image, ImageOps
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.images import check_upload, resized_webp

from .models import SiteContent
from .serializers import SiteContentSerializer, public_content

# The welcome photo's web copies: (field, width in pixels, WebP quality). The same two
# widths the built-in photo comes in.
WELCOME_SIZES = [("welcome_photo_large", 1280, 78), ("welcome_photo_xl", 1800, 80)]


# The shop's content in one small reply, fetched as the site starts. Browsers and the
# hosting service may reuse it for a minute, so a change in the portal shows on the
# shop within about a minute.
class PublicContent(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        response = Response(public_content(SiteContent.current()))
        patch_cache_control(response, public=True, max_age=60)
        return response


# Read or change the texts (only the fields sent are changed).
class ContentAdmin(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        return Response(SiteContentSerializer(SiteContent.current()).data)

    def patch(self, request):
        serializer = SiteContentSerializer(SiteContent.current(), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


# Upload a new welcome photo ("photo" field), or remove it (DELETE) to use the shop's
# built-in photo again. The old photo's files are deleted, so they don't pile up.
class WelcomePhoto(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser]

    def post(self, request):
        upload = request.FILES.get("photo")
        if not upload:
            return Response({"detail": "Choose a photo."}, status=400)
        problem = check_upload(upload)
        if problem:
            return Response({"detail": problem}, status=400)

        content = SiteContent.current()
        content.clear_welcome_photo()
        content.welcome_photo = upload
        content.save()

        # Make the two web copies from the saved original, turned upright first
        # (phones store a photo's rotation separately).
        stem = Path(content.welcome_photo.name).stem
        content.welcome_photo.open("rb")
        with Image.open(content.welcome_photo) as picture:
            picture = ImageOps.exif_transpose(picture).convert("RGB")
            for field, width, quality in WELCOME_SIZES:
                getattr(content, field).save(
                    f"content/welcome/{stem}-{width}.webp",
                    resized_webp(picture, width, quality),
                    save=False,
                )
        content.welcome_photo.close()
        content.save()
        return Response(SiteContentSerializer(content).data, status=201)

    def delete(self, request):
        content = SiteContent.current()
        content.clear_welcome_photo()
        return Response(SiteContentSerializer(content).data)
