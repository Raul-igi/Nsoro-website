"""
Django settings for the Nsoro backend.

Secret or machine-specific values (secret key, database address, debug mode)
are read from the .env file in this folder, so they never get committed to Git.
See .env.example for the full list.
"""

from pathlib import Path

import environ

# Folder paths: BASE_DIR is the backend/ folder.
BASE_DIR = Path(__file__).resolve().parent.parent

# Load the .env file and declare each setting's type and default value.
env = environ.Env(
    DEBUG=(bool, False),
    ALLOWED_HOSTS=(list, []),
    CORS_ALLOWED_ORIGINS=(list, []),
)
environ.Env.read_env(BASE_DIR / ".env")

# Core security settings: the secret key signs logins and must stay private;
# DEBUG shows detailed error pages and must be off on the live site.
SECRET_KEY = env("SECRET_KEY")
DEBUG = env("DEBUG")
ALLOWED_HOSTS = env("ALLOWED_HOSTS")

# Installed apps: Django's built-in features, then third-party add-ons.
# Our own store apps (products, orders, ...) will be added at the end.
INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "corsheaders",
    # Our own apps: the owner login, the product catalogue, the public shop API,
    # checkout with orders, and the shop's editable content.
    "accounts",
    "catalog",
    "shop",
    "orders",
    "content",
]

# Middleware: code that runs on every request, in order.
# CorsMiddleware must be near the top so it can add CORS headers to every response.
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

# URL and server entry points.
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# Templates: only used by the Django admin panel (React handles the store pages).
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# Database: PostgreSQL, using the DATABASE_URL from .env
# (for example postgres://localhost:5432/nsoro).
DATABASES = {"default": env.db("DATABASE_URL")}

# Speed: keep each database connection open for up to 60 seconds and reuse it for
# the next requests, instead of opening a brand-new connection every time (which adds
# delay to every page that reads the database). The health check makes sure a reused
# connection still works before using it, so a dropped connection can't cause errors.
DATABASES["default"]["CONN_MAX_AGE"] = 60
DATABASES["default"]["CONN_HEALTH_CHECKS"] = True

# Password rules for user accounts: block passwords that are too similar
# to the username, too short, too common, or only numbers.
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Language and time zone: store all times in UTC, show them in Nairobi time.
LANGUAGE_CODE = "en-us"
TIME_ZONE = "Africa/Nairobi"
USE_I18N = True
USE_TZ = True

# Static files (CSS/JS for the admin panel) and media files (uploaded product photos).
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

# Default type for database ID columns: big integers, so IDs never run out.
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS: which website addresses may call this API from a browser
# (the React dev server in development, the real domain in production).
CORS_ALLOWED_ORIGINS = env("CORS_ALLOWED_ORIGINS")

# Django REST Framework defaults: return JSON, recognise logged-in visitors by their
# login session (the cookie set by /api/admin/login/), and split long lists into
# pages of 20.
REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
}

# Login cookies for the admin portal:
# - the session lasts 2 weeks, and can't be read by page scripts (HttpOnly);
# - SameSite=Lax stops other websites from sending requests with it;
# - on the live site (DEBUG off) cookies are only ever sent over HTTPS.
SESSION_COOKIE_AGE = 60 * 60 * 24 * 14
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG
# The React site sends requests from these addresses; trust them for CSRF checks.
CSRF_TRUSTED_ORIGINS = CORS_ALLOWED_ORIGINS

# Visitor country for showing prices in their currency. Once the site is live behind a
# hosting service that adds the visitor's country to each request, name that header
# here (e.g. COUNTRY_HEADER=CF-IPCountry for Cloudflare). Left empty, the shop uses the
# time zone the visitor's browser reports instead.
COUNTRY_HEADER = env("COUNTRY_HEADER", default="")

# The shop's own address (the React site). Paystack sends customers back to it after
# paying, and emails link to it. On the live site this is the real domain.
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:5173").rstrip("/")

# Paystack (M-Pesa and card payments). The secret key comes from the Paystack
# dashboard: a test key (sk_test_...) while building, the live key only on the real
# shop. Empty means checkout can't take payments yet.
PAYSTACK_SECRET_KEY = env("PAYSTACK_SECRET_KEY", default="")

# Emails (order receipts and notes). EMAIL_URL names the sending service, e.g.
# smtp+tls://resend:<api key>@smtp.resend.com:587 for Resend. Without it, emails are
# printed in the backend's terminal instead of being sent.
_email = environ.Env.email_url_config(env("EMAIL_URL", default="") or "consolemail://")
MAILERS = {
    "default": {
        "BACKEND": _email["EMAIL_BACKEND"],
        # Connection details for a real sending service (not needed for the terminal).
        "OPTIONS": (
            {
                "host": _email.get("EMAIL_HOST", ""),
                "port": _email.get("EMAIL_PORT") or 587,
                "username": _email.get("EMAIL_HOST_USER", ""),
                "password": _email.get("EMAIL_HOST_PASSWORD", ""),
                "use_tls": _email.get("EMAIL_USE_TLS", False),
                "use_ssl": _email.get("EMAIL_USE_SSL", False),
                "timeout": 10,  # seconds to wait for the email service
            }
            if _email["EMAIL_BACKEND"].endswith("smtp.EmailBackend")
            else {}
        ),
    }
}
# Who emails come from, and where "new order" notes go (empty: every owner account's
# email address).
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="Nsoro <orders@localhost>")
OWNER_EMAIL = env("OWNER_EMAIL", default="")
