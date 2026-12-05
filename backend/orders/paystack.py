"""
Talking to Paystack, the payment service (M-Pesa and cards).

How a payment works:
1. `start_payment` tells Paystack about the order (amount in Kenyan shillings, the
   customer's email, our payment reference) and gets back the address of Paystack's
   own payment page. The customer is sent there to pay with M-Pesa or a card, so card
   details never touch the Nsoro site.
2. Paystack sends the customer back to the shop's thank-you page, which asks the
   backend to `check_payment`: the backend asks Paystack directly whether the money
   really arrived (a customer could fake the return trip, but not Paystack's answer).
3. Paystack also calls the backend's webhook address on its own when a payment
   succeeds; `signature_is_valid` proves such a call really came from Paystack.

The secret key comes from the PAYSTACK_SECRET_KEY setting. Test keys (sk_test_...)
move no real money; live keys (sk_live_...) are only for the real shop.
"""

import hashlib
import hmac
import json
import logging
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.conf import settings

logger = logging.getLogger(__name__)

API = "https://api.paystack.co"


# Something went wrong talking to Paystack (not set up, unreachable, or refused).
class PaystackError(Exception):
    pass


# Send one request to Paystack's API and return the "data" part of its answer.
def _call(method, path, body=None):
    secret = settings.PAYSTACK_SECRET_KEY
    if not secret:
        raise PaystackError("Payments aren't set up yet (no Paystack key).")
    request = Request(
        f"{API}{path}",
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={
            "Authorization": f"Bearer {secret}",
            "Content-Type": "application/json",
            "User-Agent": "nsoro-shop",
        },
    )
    try:
        with urlopen(request, timeout=15) as response:
            reply = json.load(response)
    # Paystack answered with an error (e.g. a bad key), or couldn't be reached.
    except HTTPError as error:
        logger.warning("Paystack refused %s %s: %s", method, path, error.read()[:500])
        raise PaystackError("Paystack refused the request.") from error
    except (URLError, TimeoutError, ValueError) as error:
        logger.warning("Couldn't reach Paystack for %s %s", method, path, exc_info=True)
        raise PaystackError("Couldn't reach Paystack.") from error
    if not reply.get("status"):
        raise PaystackError(reply.get("message") or "Paystack refused the request.")
    return reply["data"]


# Start a payment for an order. Returns the address of Paystack's payment page.
def start_payment(order, callback_url):
    data = _call(
        "POST",
        "/transaction/initialize",
        {
            "email": order.email,
            # Paystack counts in cents: KES 36,445 is sent as 3644500.
            "amount": order.total_kes * 100,
            "currency": "KES",
            "reference": order.reference,
            "callback_url": callback_url,
            "channels": ["card", "mobile_money"],
            "metadata": {"order_number": order.number},
        },
    )
    return data["authorization_url"]


# Ask Paystack what happened to a payment. Returns Paystack's details, including
# "status" ("success", "failed", "abandoned"...), "amount" (in cents), "currency"
# and "channel" ("card" or "mobile_money").
def check_payment(reference):
    return _call("GET", f"/transaction/verify/{reference}")


# Paystack signs each webhook call with the secret key (an HMAC-SHA512 of the exact
# bytes it sent). Matching that signature proves the call came from Paystack.
def signature_is_valid(raw_body, signature):
    secret = settings.PAYSTACK_SECRET_KEY
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha512).hexdigest()
    return hmac.compare_digest(expected, signature)
