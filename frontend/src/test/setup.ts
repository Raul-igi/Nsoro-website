// Test setup: adds extra checks like `toBeInTheDocument()` to every test.
import "@testing-library/jest-dom/vitest";
import {
  TEST_CONFIRMED_ORDER,
  TEST_CONTENT,
  TEST_CURRENCY,
  TEST_PRODUCTS,
  TEST_SHIPPING,
  TEST_TRACKED_ORDER,
} from "./fixtures";

// Stand-in for the backend: the shop's requests get the made-up test data instead.
// (Set up before any page code loads, since the catalogue is fetched on start-up.)
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const reply = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  if (url.startsWith("/api/shop/catalog/"))
    return reply({ products: TEST_PRODUCTS });
  if (url.startsWith("/api/shop/currency/")) return reply(TEST_CURRENCY);
  if (url.startsWith("/api/shop/shipping/")) return reply(TEST_SHIPPING);
  if (url.startsWith("/api/shop/content/")) return reply(TEST_CONTENT);
  // Track my order: only NS1001 with ama@example.com is found.
  if (url.startsWith("/api/shop/track/")) {
    const { number, email } = JSON.parse(String(init?.body ?? "{}"));
    return number === "NS1001" && email === "ama@example.com"
      ? reply(TEST_TRACKED_ORDER)
      : new Response(JSON.stringify({ detail: "We couldn't find it." }), {
          status: 404,
        });
  }
  if (url.startsWith("/api/shop/orders/") && url.endsWith("/confirm/"))
    return reply(TEST_CONFIRMED_ORDER);
  return new Response(null, { status: 404 });
}) as typeof fetch;

// The simulated browser used in tests (jsdom) lacks a few real-browser features
// our pages use. These stand-ins do nothing, which is all the tests need.

// Used by the product page to highlight the thumbnail of the picture in view.
class NoopIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.IntersectionObserver =
  NoopIntersectionObserver as unknown as typeof IntersectionObserver;

// Used to jump to the top of the page and to scroll to a picture.
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

// Used to ask "is this a touch screen?" (see src/lib/useMediaQuery.ts).
// Tests act like a computer with a mouse unless a test sets
// `globalThis.__touchScreen = true` to act like a phone.
declare global {
  var __touchScreen: boolean | undefined;
}
window.matchMedia = ((query: string) => ({
  matches: Boolean(globalThis.__touchScreen),
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as unknown as typeof window.matchMedia;
