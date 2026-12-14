"""
Keeps what the shop shows up to date without making it slow.

Browsers may keep a copy of a reply, but must ask "is this still right?" before every
use. If nothing changed, the answer is a tiny "304 Not Modified" with no data; if the
owner archived a product or changed a price, the new version is sent straight away.
"""

from django.utils.cache import patch_cache_control
from django.utils.decorators import method_decorator
from django.views.decorators.http import conditional_page


# Put this above a public API view (as @always_fresh) whose data the owner can change.
# conditional_page adds the reply's fingerprint (its "ETag") and answers the 304s.
def always_fresh(view_class):
    original = view_class.finalize_response

    # Mark every reply: keep a copy if you like, but check it before using it.
    def finalize_response(self, request, response, *args, **kwargs):
        response = original(self, request, response, *args, **kwargs)
        patch_cache_control(response, public=True, no_cache=True)
        return response

    view_class.finalize_response = finalize_response
    return method_decorator(conditional_page, name="dispatch")(view_class)
