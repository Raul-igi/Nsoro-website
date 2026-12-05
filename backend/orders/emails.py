"""
Order emails:
- when an order is paid: a receipt to the customer and a "new order" note to the owner;
- when the owner marks it shipped: an "on its way" email to the customer.

Emails go out through whatever service the EMAIL_URL setting names (e.g. Resend's
SMTP). Without one, in development, they're printed in the backend's terminal instead.

Sending an email can take a second or two, so it happens in the background: the
customer's thank-you page doesn't wait for it. A failed email is written to the log
but never breaks the order itself.
"""

import logging
import threading

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string

logger = logging.getLogger(__name__)


# Send the prepared emails one after another in a background thread.
def send_in_background(messages):
    def send():
        for message in messages:
            try:
                message.send()
            except Exception:
                logger.exception("Couldn't send the email %r", message.subject)

    threading.Thread(target=send, daemon=True).start()


# Where the owner's order notes go: OWNER_EMAIL if set, otherwise the email address
# of every owner (staff) account.
def owner_addresses():
    if settings.OWNER_EMAIL:
        return [settings.OWNER_EMAIL]
    users = get_user_model().objects.filter(is_staff=True, is_active=True).exclude(email="")
    return list(users.values_list("email", flat=True))


# Everything the email templates need about an order, with the money written out.
def order_details(order):
    items = [
        {
            "name": item.product_name,
            "variant": " / ".join(filter(None, [item.colorway_name, item.size])),
            "quantity": item.quantity,
            "total": f"${item.total_usd:,.2f}",
        }
        for item in order.items.all()
    ]
    address = [
        order.customer_name,
        order.address_line1,
        order.address_line2,
        " ".join(filter(None, [order.city, order.postal_code])),
        order.country,
        order.phone,
    ]
    return {
        "order": order,
        "items": items,
        "subtotal": f"${order.subtotal_usd:,.2f}",
        "shipping": f"${order.shipping_usd:,.2f}",
        "total": f"${order.total_usd:,.2f}",
        "total_kes": f"KES {order.total_kes:,}",
        "address": [line for line in address if line],
        "shop_url": settings.FRONTEND_URL,
        "admin_url": f"{settings.FRONTEND_URL}/admin/orders/{order.pk}",
    }


# Build one email from a pair of templates in orders/templates/orders/emails/: a
# plain-text version (for every email app) and a styled HTML version.
def build(template, subject, to, context):
    text = render_to_string(f"orders/emails/{template}.txt", context)
    html = render_to_string(f"orders/emails/{template}.html", context)
    message = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, to)
    message.attach_alternative(html, "text/html")
    return message


# A paid order: the customer's receipt and the owner's "new order" note.
def order_paid(order):
    context = order_details(order)
    messages = [build("paid_customer", f"Your Nsoro order {order.number}", [order.email], context)]
    owners = owner_addresses()
    if owners:
        messages.append(
            build(
                "paid_owner",
                f"New order {order.number}: {context['total_kes']}",
                owners,
                context,
            )
        )
    send_in_background(messages)


# A shipped order: tell the customer, with the tracking number if there is one.
def order_shipped(order):
    context = order_details(order)
    send_in_background(
        [
            build(
                "shipped_customer",
                f"Your Nsoro order {order.number} is on its way",
                [order.email],
                context,
            )
        ]
    )
