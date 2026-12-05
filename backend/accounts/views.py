"""
Owner login for the admin portal.

The portal uses Django's own secure login sessions: after logging in, the browser
holds a session cookie that Django checks on every request. Only staff accounts
(the owner) may log in here; customers can't use these addresses.

Addresses:
- GET  /api/admin/session/  who is logged in (also hands the browser its CSRF cookie,
                            a security token that must be sent back with every change)
- POST /api/admin/login/    log in with username (or email) and password
- POST /api/admin/logout/   log out
"""

from django.contrib.auth import authenticate, get_user_model, login, logout
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView


# The details of a logged-in owner that the portal shows (name, email).
def describe(user):
    return {
        "username": user.get_username(),
        "email": user.email,
        "name": user.get_full_name() or user.get_username(),
    }


# Tells the portal whether the browser is logged in as the owner, and makes sure the
# browser has the CSRF security cookie before it sends any changes.
@method_decorator(ensure_csrf_cookie, name="get")
class SessionView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        user = request.user
        if user.is_authenticated and user.is_staff:
            return Response({"authenticated": True, "user": describe(user)})
        return Response({"authenticated": False, "user": None})


# Slow down password guessing: at most 10 login attempts per minute from one address.
class LoginThrottle(AnonRateThrottle):
    rate = "10/min"


# Log in. Accepts a username or an email address with the password. Gives the same
# message for every kind of failure, so it doesn't reveal which accounts exist.
# The CSRF check is required here too, so another website can't log a visitor in.
@method_decorator(csrf_protect, name="post")
class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [LoginThrottle]

    def post(self, request):
        identifier = str(request.data.get("username", "")).strip()
        password = str(request.data.get("password", ""))
        username = identifier
        # If an email was typed, find the account it belongs to.
        if "@" in identifier:
            match = get_user_model().objects.filter(email__iexact=identifier).first()
            if match:
                username = match.get_username()
        user = authenticate(request, username=username, password=password)
        if user is None or not user.is_staff:
            return Response(
                {"detail": "That username or password isn't right."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        login(request, user)
        return Response({"authenticated": True, "user": describe(user)})


# Log out and forget the session.
class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        logout(request)
        return Response({"authenticated": False, "user": None})
