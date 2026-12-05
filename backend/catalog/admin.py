"""
Django's built-in admin (at /django-admin/): a plain backup view of the catalogue.
The owner's everyday tool is the React admin portal at /admin.
"""

from django.contrib import admin

from .models import Colorway, Product, ProductImage, StockLevel


# Colourways listed inside a product's page.
class ColorwayInline(admin.TabularInline):
    model = Colorway
    extra = 0


# Products: searchable by name, filterable by status.
@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["name", "status", "price_usd", "updated_at"]
    list_filter = ["status"]
    search_fields = ["name", "slug"]
    inlines = [ColorwayInline]


# Photos and stock, listed on their own pages.
admin.site.register(ProductImage)
admin.site.register(StockLevel)
