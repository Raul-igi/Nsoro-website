"""
The shop's checkout API: open to everyone.

- GET  /api/shop/shipping/                  delivery options and the countries served
- POST /api/shop/checkout/                  turn the bag into an order and start paying
- POST /api/shop/orders/<reference>/confirm/ after paying: check with Paystack, and
                                            show the order on the thank-you page
- POST /api/shop/paystack/webhook/          Paystack's own "payment succeeded" call
- POST /api/shop/track/                     "Track my order": order number + email in,
                                            the order's progress out
"""

import json
import logging

from django.conf import settings
from django.http import HttpResponse
from django.utils.cache import patch_cache_control
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from . import paystack
from .models import Order, ShippingOption
from .serializers import COUNTRY_CODES, CheckoutSerializer, public_order, tracked_order
from .services import CheckoutError, create_order, options_for, record_payment

logger = logging.getLogger(__name__)


# Limits for the public order addresses, so nobody can flood them: 20 checkouts and
# 60 confirmations a minute from one address is far more than a real customer needs.
# Order tracking allows 10 tries a minute, so order numbers and emails can't be
# guessed at speed. Each limit has its own name (scope), so each keeps its own count.
class CheckoutThrottle(AnonRateThrottle):
    scope = "checkout"
    rate = "20/min"


class ConfirmThrottle(AnonRateThrottle):
    scope = "confirm"
    rate = "60/min"


class TrackThrottle(AnonRateThrottle):
    scope = "track"
    rate = "10/min"


# The delivery options and the countries they cover. If any option covers "every
# other country", every country is listed; otherwise only the ones named.
class ShippingView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        options = list(ShippingOption.objects.filter(active=True))
        if any(not o.countries for o in options):
            countries = COUNTRY_CODES
        else:
            countries = sorted({code for o in options for code in o.countries})
        response = Response(
            {
                "countries": countries,
                # For each country, the ids of the options it gets (so the shop can
                # show the right ones as soon as the customer picks a country).
                "optionsByCountry": {
                    code: [o.pk for o in options_for(code, options)] for code in countries
                },
                "options": [
                    {
                        "id": o.pk,
                        "name": o.name,
                        "detail": o.detail,
                        "price": float(o.price_usd),
                    }
                    for o in options
                ],
            }
        )
        patch_cache_control(response, public=True, max_age=60)
        return response


# The checkout: check the form and the bag, save the order (awaiting payment), and ask
# Paystack for its payment page. The shop then sends the customer there.
class CheckoutView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [CheckoutThrottle]

    def post(self, request):
        form = CheckoutSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            order = create_order(form.validated_data)
        except CheckoutError as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        try:
            payment_url = paystack.start_payment(
                order, callback_url=f"{settings.FRONTEND_URL}/checkout/complete"
            )
        # Paystack couldn't start the payment: remove the order again, so unfinished
        # attempts don't pile up in the portal, and let the customer try again.
        except paystack.PaystackError:
            order.delete()
            return Response(
                {"detail": "We couldn't open the payment page. Please try again in a moment."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(
            {"number": order.number, "paymentUrl": payment_url, "totalKes": order.total_kes},
            status=status.HTTP_201_CREATED,
        )


# After paying, the customer lands on the thank-you page, which calls this. If the
# order still awaits payment, Paystack is asked whether the money arrived (and the
# order is marked paid if so). Then the order is sent back for the page to show.
class ConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ConfirmThrottle]

    def post(self, request, reference):
        order = Order.objects.filter(reference=reference).first()
        if order is None:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        state = "paid"
        if order.status == Order.Status.PENDING:
            state = "pending"
            try:
                payment = paystack.check_payment(reference)
            except paystack.PaystackError:
                payment = {}
            order = record_payment(reference, payment) or order
            if order.status != Order.Status.PENDING:
                state = "paid"
            elif payment.get("status") in ("failed", "abandoned", "reversed"):
                state = "failed"
        elif order.status == Order.Status.CANCELLED and not order.paid_at:
            state = "failed"

        order = Order.objects.prefetch_related("items").get(pk=order.pk)
        return Response(public_order(order, state))


# Paystack calls this on its own when a payment succeeds, even if the customer closed
# their browser before reaching the thank-you page. The signature proves it's Paystack;
# the payment is then checked with Paystack again before the order is marked paid.
@csrf_exempt
@require_POST
def paystack_webhook(request):
    if not paystack.signature_is_valid(
        request.body, request.headers.get("x-paystack-signature", "")
    ):
        return HttpResponse(status=401)
    try:
        event = json.loads(request.body)
    except ValueError:
        return HttpResponse(status=400)
    if event.get("event") == "charge.success":
        reference = (event.get("data") or {}).get("reference", "")
        if Order.objects.filter(reference=reference, status=Order.Status.PENDING).exists():
            try:
                record_payment(reference, paystack.check_payment(reference))
            except paystack.PaystackError:
                # Paystack retries webhooks that fail, so ask it to try again later.
                return HttpResponse(status=503)
    return HttpResponse(status=200)


# "Track my order": the customer types their order number and the email they used.
# Both must match, so knowing one order number isn't enough to see someone's order.
# Every miss gets the same answer, so it doesn't reveal which part was wrong.
class TrackView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [TrackThrottle]

    def post(self, request):
        number = str(request.data.get("number", "")).strip().upper().lstrip("#")
        email = str(request.data.get("email", "")).strip()
        order = (
            Order.objects.filter(number=number, email__iexact=email)
            .exclude(status=Order.Status.PENDING)
            .prefetch_related("items", "events")
            .first()
            if number and email
            else None
        )
        if order is None:
            return Response(
                {"detail": "We couldn't find an order with that number and email."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(tracked_order(order))
