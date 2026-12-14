// App: decides which page to show for each address (URL).
// Shop pages (welcome, shop, products, lookbook...) share the coloured background,
// the header and the cart; the checkout page has its own calm, light layout.
//
// Speed: only the welcome page is part of the first download. Every other page is a
// separate small file that's fetched when it's first visited (React "lazy" loading),
// so visitors don't download code for pages they never open. Once the welcome page
// has finished loading and the browser is idle, the shop and product pages are
// fetched quietly in the background, so tapping "Discover" still feels instant.
import { lazy, Suspense, useEffect } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { AnnouncementBar } from "./components/AnnouncementBar";
import { CartPanel } from "./components/CartPanel";
import { ColorField } from "./components/ColorField";
import { Header } from "./components/Header";
import { useCatalog } from "./data/products";
import { useLiveRefresh } from "./lib/live";
import { WelcomePage } from "./pages/WelcomePage";
import { useContent } from "./store/content";

// Where each on-demand page's code lives. Kept as functions so the same file can be
// fetched early (see below) and then reused by React.
const loadShop = () => import("./pages/HomePage");
const loadProduct = () => import("./pages/ProductPage");
const loadInfo = () => import("./pages/InfoPage");

// The on-demand pages. (React's lazy loading expects a "default" page, so pages that
// are exported by name are mapped to one here.)
const HomePage = lazy(() => loadShop().then((m) => ({ default: m.HomePage })));
const ProductPage = lazy(() =>
  loadProduct().then((m) => ({ default: m.ProductPage })),
);
const LookbookPage = lazy(() =>
  import("./pages/LookbookPage").then((m) => ({ default: m.LookbookPage })),
);
const CheckoutPage = lazy(() =>
  import("./pages/CheckoutPage").then((m) => ({ default: m.CheckoutPage })),
);
const CheckoutCompletePage = lazy(() =>
  import("./pages/CheckoutCompletePage").then((m) => ({
    default: m.CheckoutCompletePage,
  })),
);
const ContactPage = lazy(() =>
  loadInfo().then((m) => ({ default: m.ContactPage })),
);
const PoliciesPage = lazy(() =>
  loadInfo().then((m) => ({ default: m.PoliciesPage })),
);
const TrackOrderPage = lazy(() =>
  loadInfo().then((m) => ({ default: m.TrackOrderPage })),
);
const NotFoundPage = lazy(() =>
  loadInfo().then((m) => ({ default: m.NotFoundPage })),
);
// The owner's admin portal: its own download, fetched only when /admin is opened.
const AdminApp = lazy(() => import("./admin/AdminApp"));

// After the first page is ready and the browser has nothing else to do, quietly fetch
// the pages visitors usually open next (shop and product), so they open instantly.
function usePrefetchNextPages() {
  useEffect(() => {
    const prefetch = () => {
      loadShop();
      loadProduct();
    };
    // Safari doesn't have requestIdleCallback, so it waits a couple of seconds instead.
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(prefetch, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(prefetch, 2000);
    return () => clearTimeout(timer);
  }, []);
}

// Keeps the products and the owner's texts up to date while the shop is open: after a
// change in the admin portal, on coming back to the tab, once a minute, and when moving
// to another page (unless the products were checked in the last few seconds).
function useFreshShop() {
  const { pathname } = useLocation();
  useLiveRefresh(() => {
    useCatalog.getState().refresh();
    useContent.getState().refresh();
  });
  useEffect(() => {
    useCatalog.getState().refresh(5000);
  }, [pathname]);
}

// The frame around every shop page: background, the owner's announcement bar (when
// it's switched on), header, cart, then the page itself.
// While an on-demand page is still downloading (a split second), the coloured
// background and header stay on screen instead of a blank page.
function ShopLayout() {
  useFreshShop();
  return (
    <>
      <ColorField />
      <AnnouncementBar />
      <Header />
      <CartPanel />
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </>
  );
}

function App() {
  usePrefetchNextPages();

  return (
    <Routes>
      {/* Pages inside the shop frame. */}
      <Route element={<ShopLayout />}>
        {/* "/" is the welcome photo; "/shop" is the endless photo gallery. */}
        <Route index element={<WelcomePage />} />
        <Route path="shop" element={<HomePage />} />
        <Route path="product/:slug" element={<ProductPage />} />
        <Route path="lookbook" element={<LookbookPage />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="policies" element={<PoliciesPage />} />
        <Route path="track" element={<TrackOrderPage />} />
        {/* The old Account page's address leads to Track my order. */}
        <Route path="account" element={<Navigate to="/track" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* The admin portal at /admin (and every page under it), outside the shop frame. */}
      <Route
        path="admin/*"
        element={
          <Suspense fallback={null}>
            <AdminApp />
          </Suspense>
        }
      />

      {/* Checkout stands on its own (its own light page, no shop frame). */}
      <Route
        path="checkout"
        element={
          <Suspense fallback={null}>
            <CheckoutPage />
          </Suspense>
        }
      />
      {/* Where Paystack sends customers back after paying (also its own light page). */}
      <Route
        path="checkout/complete"
        element={
          <Suspense fallback={null}>
            <CheckoutCompletePage />
          </Suspense>
        }
      />
    </Routes>
  );
}

export default App;
