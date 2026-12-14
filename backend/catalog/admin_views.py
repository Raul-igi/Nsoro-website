"""
The admin portal's product API: list, create, edit and delete products, add and
remove colourways, and upload, describe, reorder and delete photos.

Every address here is for the shop owner only: the visitor must be logged in as a
staff account (see accounts/views.py), otherwise the request is refused.
"""

from django.db import transaction
from django.db.models import Max, Prefetch, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .images import check_upload, make_web_copies
from .models import Colorway, Product, ProductImage
from .serializers import (
    ColorwaySerializer,
    ProductDetailSerializer,
    ProductImageSerializer,
    ProductListSerializer,
    sync_stock_rows,
)


# Fetch products together with their colourways, photos and stock in a few queries
# (instead of one query per product), so the list stays fast as the catalogue grows.
def products_with_details():
    return Product.objects.prefetch_related(
        Prefetch(
            "colorways",
            queryset=Colorway.objects.prefetch_related("images", "stock"),
        )
    )


# The products list shows up to 50 products per page.
class ProductPages(PageNumberPagination):
    page_size = 50


# GET: the products list, with optional search (?q=denim) and status filter
# (?status=draft). POST: create a new draft product from just a name.
class ProductListCreate(generics.ListCreateAPIView):
    permission_classes = [IsAdminUser]
    pagination_class = ProductPages

    # The list uses the short form; creating returns the full product for the editor.
    def get_serializer_class(self):
        return ProductListSerializer if self.request.method == "GET" else ProductDetailSerializer

    def get_queryset(self):
        products = products_with_details()
        search = self.request.query_params.get("q", "").strip()
        if search:
            products = products.filter(Q(name__icontains=search) | Q(slug__icontains=search))
        wanted = self.request.query_params.get("status")
        if wanted in Product.Status.values:
            products = products.filter(status=wanted)
        # The id settles ties, so no product is skipped or repeated between pages.
        return products.order_by("position", "-created_at", "-id")


# GET one product with everything the editor needs; PUT/PATCH saves the editor's
# changes; DELETE removes the product and its photos.
class ProductDetail(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = ProductDetailSerializer

    def get_queryset(self):
        return products_with_details()

    # After saving, send back the product fresh from the database (with photos and
    # stock), so the editor shows exactly what was stored.
    def update(self, request, *args, **kwargs):
        super().update(request, *args, **kwargs)
        product = self.get_queryset().get(pk=kwargs["pk"])
        return Response(self.get_serializer(product).data)


# POST: add a new colourway to a product (it gets a stock row for every size).
class ColorwayCreate(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, product_pk):
        product = get_object_or_404(Product, pk=product_pk)
        serializer = ColorwaySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        last = product.colorways.aggregate(last=Max("position"))["last"]
        colorway = Colorway.objects.create(
            product=product,
            name=serializer.validated_data.get("name", "New colour"),
            swatch=serializer.validated_data.get("swatch", "#1c1c1e"),
            background=serializer.validated_data.get("background", "#2f5a7a"),
            position=(last or 0) + 1,
        )
        sync_stock_rows(product, [colorway])
        return Response(ColorwaySerializer(colorway).data, status=status.HTTP_201_CREATED)


# DELETE: remove a colourway with its photos and stock. A product always keeps at
# least one colourway.
class ColorwayDelete(APIView):
    permission_classes = [IsAdminUser]

    def delete(self, request, pk):
        colorway = get_object_or_404(Colorway, pk=pk)
        if colorway.product.colorways.count() <= 1:
            return Response(
                {"detail": "A product needs at least one colour."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        colorway.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# POST: upload one or more photos to a colourway ("photos" field, several files
# allowed). Each is checked, saved, and turned into its small/medium/large copies.
class PhotoUpload(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser]

    def post(self, request, colorway_pk):
        colorway = get_object_or_404(Colorway, pk=colorway_pk)
        uploads = request.FILES.getlist("photos")
        if not uploads:
            return Response({"detail": "Choose at least one photo."}, status=400)
        # Check every file first, so nothing is saved if one of them is wrong.
        for upload in uploads:
            problem = check_upload(upload)
            if problem:
                return Response({"detail": f"{upload.name}: {problem}"}, status=400)
        last = colorway.images.aggregate(last=Max("position"))["last"] or 0
        created = []
        for offset, upload in enumerate(uploads, start=1):
            image = ProductImage.objects.create(
                colorway=colorway, original=upload, position=last + offset
            )
            make_web_copies(image)
            created.append(image)
        return Response(
            ProductImageSerializer(created, many=True).data, status=status.HTTP_201_CREATED
        )


# PATCH: change a photo's description. DELETE: remove the photo and its files.
class PhotoDetail(generics.UpdateAPIView, generics.DestroyAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = ProductImageSerializer
    queryset = ProductImage.objects.all()
    http_method_names = ["patch", "delete"]


# POST: put a colourway's photos in a new order, given as a list of photo ids
# ({"order": [5, 3, 4]}). The first photo is the one shown first in the shop.
class PhotoOrder(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, colorway_pk):
        colorway = get_object_or_404(Colorway, pk=colorway_pk)
        order = request.data.get("order")
        photos = {image.id: image for image in colorway.images.all()}
        if not isinstance(order, list) or sorted(order) != sorted(photos):
            return Response({"detail": "Send every photo of this colour exactly once."}, status=400)
        for position, photo_id in enumerate(order):
            photos[photo_id].position = position
        ProductImage.objects.bulk_update(photos.values(), ["position"])
        return Response(ProductImageSerializer(colorway.images.all(), many=True).data)
