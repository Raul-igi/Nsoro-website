"""
The admin portal's orders and delivery API (owner login required):

- GET   /api/admin/orders/              orders list (?status=paid, ?q=search), with a
                                        count per status for the filter tabs
- GET   /api/admin/orders/<id>/         one order with its items and timeline
- PATCH /api/admin/orders/<id>/         save the owner's private note
- POST  /api/admin/orders/<id>/status/  move the order to its next step
- GET/POST         /api/admin/shipping/       delivery options (list, add)
- PATCH/DELETE     /api/admin/shipping/<id>/  change or remove one
- GET   /api/admin/dashboard/?period=30d  the sales dashboard's figures
"""

from django.db.models import Count, Q
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .dashboard import PERIODS, dashboard
from .models import Order, ShippingOption
from .serializers import (
    COUNTRY_CODES,
    OrderDetailSerializer,
    OrderListSerializer,
    ShippingOptionSerializer,
)
from .services import change_status


# Up to 50 orders per page, plus how many orders are in each step (for the tabs).
class OrderPages(PageNumberPagination):
    page_size = 50

    def get_paginated_response(self, data):
        response = super().get_paginated_response(data)
        counts = Order.objects.values("status").annotate(n=Count("id"))
        response.data["counts"] = {row["status"]: row["n"] for row in counts}
        return response


# The orders list. Without a status filter it shows every order except those still
# awaiting payment (unfinished checkouts), which have their own tab.
class OrderList(generics.ListAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = OrderListSerializer
    pagination_class = OrderPages

    def get_queryset(self):
        orders = Order.objects.annotate(item_count=Count("items")).order_by("-created_at")
        wanted = self.request.query_params.get("status", "")
        if wanted in Order.Status.values:
            orders = orders.filter(status=wanted)
        else:
            orders = orders.exclude(status=Order.Status.PENDING)
        search = self.request.query_params.get("q", "").strip()
        if search:
            orders = orders.filter(
                Q(number__icontains=search)
                | Q(email__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
                | Q(phone__icontains=search)
            )
        return orders


# One order: read it, or save the owner's private note.
class OrderDetail(generics.RetrieveUpdateAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = OrderDetailSerializer
    http_method_names = ["get", "patch"]

    def get_queryset(self):
        return Order.objects.prefetch_related("items", "events")


# Move an order to another step: {"status": "shipped", "carrier": "DHL",
# "tracking_number": "123", "note": "..."}. Refused if the step isn't allowed.
class OrderStatus(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        if not Order.objects.filter(pk=pk).exists():
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        wanted = request.data.get("status", "")
        if wanted not in Order.Status.values:
            return Response({"detail": "Unknown step."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            change_status(
                pk,
                wanted,
                note=str(request.data.get("note", ""))[:200],
                carrier=str(request.data.get("carrier", ""))[:80],
                tracking_number=str(request.data.get("tracking_number", ""))[:80],
            )
        except ValueError as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        order = Order.objects.prefetch_related("items", "events").get(pk=pk)
        return Response(OrderDetailSerializer(order).data)


# The delivery options (all of them, switched on or off; there are only a few, so no
# pages), plus every country code for the portal's country picker.
class ShippingList(generics.ListCreateAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = ShippingOptionSerializer
    pagination_class = None
    queryset = ShippingOption.objects.all()

    def list(self, request, *args, **kwargs):
        options = self.get_serializer(self.get_queryset(), many=True).data
        return Response({"options": options, "countries": COUNTRY_CODES})


# Change or remove one delivery option. Past orders keep their own copy of its name
# and price, so removing it doesn't change them.
class ShippingDetail(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = ShippingOptionSerializer
    queryset = ShippingOption.objects.all()


# The sales dashboard's figures for a period: 7d, 30d (the default), 90d or 12m.
class Dashboard(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        period = request.query_params.get("period", "30d")
        if period not in PERIODS:
            period = "30d"
        return Response(dashboard(period))
