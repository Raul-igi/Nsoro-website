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
- GET   /api/admin/customers/          customers (?q=search, ?subscribed=1,
                                        ?sort=recent|spent|orders), 50 per page
- GET   /api/admin/customers/export/   the same list as a CSV spreadsheet file
- GET   /api/admin/customers/<id>/     one customer with their orders
- PATCH /api/admin/customers/<id>/     save the owner's private note about them
"""

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .customers import customer_list, customer_row, customers_csv
from .dashboard import PERIODS, dashboard
from .models import Customer, Order, ShippingOption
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
        # Newest first; the id settles ties, so none is skipped or repeated between pages.
        orders = Order.objects.annotate(item_count=Count("items")).order_by("-created_at", "-id")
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


# The search, filter and sort the customer list and its download share, read from the
# address (?q=ann&subscribed=1&sort=spent).
def customers_for(request):
    params = request.query_params
    return customer_list(
        search=params.get("q", ""),
        subscribed=params.get("subscribed") == "1",
        sort=params.get("sort", "recent"),
    )


# Up to 50 customers per page.
class CustomerPages(PageNumberPagination):
    page_size = 50


# The customer list, plus how many customers there are in all and how many agreed to
# marketing emails (for the page's summary line).
class CustomerList(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        customers = customers_for(request)
        pages = CustomerPages()
        page = pages.paginate_queryset(customers, request, view=self)
        response = pages.get_paginated_response([customer_row(c) for c in page])
        everyone = customer_list()
        response.data["total"] = everyone.count()
        response.data["subscribed_total"] = everyone.filter(subscribed=True).count()
        return response


# The customer list as a spreadsheet file (with the same search and filter).
class CustomerExport(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        return customers_csv(customers_for(request))


# One customer: their details, figures, private note and every order they placed
# (newest first). PATCH {"note": "..."} saves the note.
class CustomerDetail(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request, pk):
        return Response(self.details(pk))

    def patch(self, request, pk):
        customer = get_object_or_404(Customer, pk=pk)
        customer.note = str(request.data.get("note", ""))[:5000]
        customer.save(update_fields=["note"])
        return Response(self.details(pk))

    # The customer's row from the list (so the figures match it), plus note and orders.
    def details(self, pk):
        customer = get_object_or_404(customer_list(), pk=pk)
        orders = (
            customer.orders.exclude(status=Order.Status.PENDING)
            .annotate(item_count=Count("items"))
            .order_by("-created_at")
        )
        return {
            **customer_row(customer),
            "note": customer.note,
            "order_list": OrderListSerializer(orders, many=True).data,
        }
