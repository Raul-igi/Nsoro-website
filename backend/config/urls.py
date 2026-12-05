"""
URL routes for the backend: which address goes to which code.
"""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import JsonResponse
from django.urls import path

from accounts.views import LoginView, LogoutView, SessionView
from catalog import admin_views as catalog_admin
from content import views as content_views
from orders import admin_views as orders_admin
from orders import views as orders_views
from shop.views import CatalogView, CurrencyView


# Health check: a tiny endpoint the frontend (or a hosting service)
# can call to confirm the backend is up and running.
def health(request):
    return JsonResponse({"status": "ok"})


# Address list:
# - /django-admin/   Django's built-in admin panel (a backup tool; the real portal is
#                    the React one at /admin on the website)
# - /api/health/     the health check above
# - /api/shop/...    the public storefront's API (catalogue, currency, content,
#                    delivery, checkout, payment confirmation and order tracking)
# - /api/admin/...   the admin portal's API (owner login required, except to log in)
urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/health/", health),
    # Public storefront.
    path("api/shop/catalog/", CatalogView.as_view()),
    path("api/shop/currency/", CurrencyView.as_view()),
    path("api/shop/content/", content_views.PublicContent.as_view()),
    # Checkout and payment.
    path("api/shop/shipping/", orders_views.ShippingView.as_view()),
    path("api/shop/checkout/", orders_views.CheckoutView.as_view()),
    path("api/shop/orders/<str:reference>/confirm/", orders_views.ConfirmView.as_view()),
    path("api/shop/paystack/webhook/", orders_views.paystack_webhook),
    path("api/shop/track/", orders_views.TrackView.as_view()),
    # Owner login.
    path("api/admin/session/", SessionView.as_view()),
    path("api/admin/login/", LoginView.as_view()),
    path("api/admin/logout/", LogoutView.as_view()),
    # Products, colourways and photos.
    path("api/admin/products/", catalog_admin.ProductListCreate.as_view()),
    path("api/admin/products/<int:pk>/", catalog_admin.ProductDetail.as_view()),
    path("api/admin/products/<int:product_pk>/colorways/", catalog_admin.ColorwayCreate.as_view()),
    path("api/admin/colorways/<int:pk>/", catalog_admin.ColorwayDelete.as_view()),
    path("api/admin/colorways/<int:colorway_pk>/photos/", catalog_admin.PhotoUpload.as_view()),
    path(
        "api/admin/colorways/<int:colorway_pk>/photos/order/",
        catalog_admin.PhotoOrder.as_view(),
    ),
    path("api/admin/photos/<int:pk>/", catalog_admin.PhotoDetail.as_view()),
    # Orders and delivery options.
    path("api/admin/orders/", orders_admin.OrderList.as_view()),
    path("api/admin/orders/<int:pk>/", orders_admin.OrderDetail.as_view()),
    path("api/admin/orders/<int:pk>/status/", orders_admin.OrderStatus.as_view()),
    path("api/admin/shipping/", orders_admin.ShippingList.as_view()),
    path("api/admin/shipping/<int:pk>/", orders_admin.ShippingDetail.as_view()),
    # Sales dashboard.
    path("api/admin/dashboard/", orders_admin.Dashboard.as_view()),
    # Customers.
    path("api/admin/customers/", orders_admin.CustomerList.as_view()),
    path("api/admin/customers/export/", orders_admin.CustomerExport.as_view()),
    path("api/admin/customers/<int:pk>/", orders_admin.CustomerDetail.as_view()),
    # Site content (welcome page, contact, policies, announcement bar).
    path("api/admin/content/", content_views.ContentAdmin.as_view()),
    path("api/admin/content/welcome-photo/", content_views.WelcomePhoto.as_view()),
]

# In development only, let Django serve uploaded product images itself.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
