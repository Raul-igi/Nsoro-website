"""
Orders and delivery options in Django's built-in admin (/django-admin/), a backup
tool. Day-to-day, the owner manages orders in the React portal at /admin.
"""

from django.contrib import admin

from .models import Order, OrderEvent, OrderItem, ShippingOption


# An order's items and timeline, listed inside the order's page.
class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0


class OrderEventInline(admin.TabularInline):
    model = OrderEvent
    extra = 0


# The orders list: number, customer, status, total, date; searchable and filterable.
@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["number", "email", "status", "total_usd", "total_kes", "created_at"]
    list_filter = ["status"]
    search_fields = ["number", "email", "first_name", "last_name", "reference"]
    inlines = [OrderItemInline, OrderEventInline]


# Delivery options.
@admin.register(ShippingOption)
class ShippingOptionAdmin(admin.ModelAdmin):
    list_display = ["name", "price_usd", "active", "position"]
