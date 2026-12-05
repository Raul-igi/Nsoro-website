// AdminApp: the owner's admin portal, at /admin on the website.
// It's a separate download from the shop (loaded only when someone opens /admin), so
// shop visitors never download any of it.
//
// On opening, it asks the backend whether the browser is logged in as the owner:
// - not logged in: the login screen;
// - logged in: the portal, with a sidebar of sections and the chosen page beside it.
import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router";
import { CloseIcon, MenuIcon } from "../components/icons";
import "./admin.css";
import { api, type Owner } from "./api";
import { DashboardPage } from "./DashboardPage";
import { DeliveryPage } from "./DeliveryPage";
import { LoginPage } from "./LoginPage";
import { OrderDetailPage } from "./OrderDetailPage";
import { OrdersPage } from "./OrdersPage";
import { ProductEditPage } from "./ProductEditPage";
import { ProductsPage } from "./ProductsPage";

// What the backend says about the login: still asking, logged out, or the owner.
type Session =
  { state: "checking" } | { state: "out" } | { state: "in"; owner: Owner };

export default function AdminApp() {
  const [session, setSession] = useState<Session>({ state: "checking" });

  // Ask who's logged in (this also gives the browser its CSRF security cookie).
  useEffect(() => {
    api<{ authenticated: boolean; user: Owner | null }>("/session/")
      .then((s) =>
        setSession(
          s.authenticated && s.user
            ? { state: "in", owner: s.user }
            : { state: "out" },
        ),
      )
      .catch(() => setSession({ state: "out" }));
  }, []);

  // The portal paints the whole page paper-coloured (also the area shown when a page
  // is scrolled past its ends), and puts the shop's colours back when leaving.
  useEffect(() => {
    const root = document.documentElement.style;
    const before = root.background;
    root.background = "var(--color-paper)";
    document.title = "Nsoro admin";
    return () => {
      root.background = before;
      document.title = "Nsoro";
    };
  }, []);

  // Log out, then show the login screen.
  async function logout() {
    await api("/logout/", { method: "POST" }).catch(() => {});
    setSession({ state: "out" });
  }

  if (session.state === "checking") {
    return <div className="admin" aria-busy="true" />;
  }
  if (session.state === "out") {
    return (
      <LoginPage onLoggedIn={(owner) => setSession({ state: "in", owner })} />
    );
  }
  return (
    <AdminLayout owner={session.owner} onLogout={logout}>
      <Routes>
        {/* /admin opens on the dashboard. Addresses are written in full, so they
            work from any page. */}
        <Route index element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="products/:id" element={<ProductEditPage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="orders/:id" element={<OrderDetailPage />} />
        <Route path="delivery" element={<DeliveryPage />} />
        <Route
          path="customers"
          element={<ComingSoon title="Customers" phase={5} />}
        />
        <Route
          path="content"
          element={<ComingSoon title="Site content" phase={5} />}
        />
        <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
      </Routes>
    </AdminLayout>
  );
}

// The portal's sections, in sidebar order. `ready` marks the ones built so far.
const SECTIONS = [
  { to: "dashboard", label: "Dashboard", ready: true },
  { to: "products", label: "Products", ready: true },
  { to: "orders", label: "Orders", ready: true },
  { to: "delivery", label: "Delivery", ready: true },
  { to: "customers", label: "Customers", ready: false },
  { to: "content", label: "Site content", ready: false },
];

// The frame around every portal page: the sidebar (a slide-in panel on phones) and
// the page itself.
function AdminLayout({
  owner,
  onLogout,
  children,
}: {
  owner: Owner;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  // On phones the sidebar is hidden until the menu button opens it.
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="admin lg:grid lg:grid-cols-[240px_1fr]">
      {/* Phone top bar: menu button and logo. */}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-mist bg-paper px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          className="grid size-10 place-items-center rounded-full hover:bg-mist"
        >
          <MenuIcon />
        </button>
        <span className="logo-mark h-5 w-24" aria-label="Nsoro" />
      </header>

      {/* Dark layer behind the open sidebar on phones; tapping it closes the menu. */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* The sidebar: logo, sections, and the owner with a log-out button. On large
          screens it's always shown; on phones it slides in from the left. */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] flex-col border-r border-mist bg-paper p-5 transition-transform duration-200 lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="mb-8 flex items-center justify-between">
          <span className="logo-mark h-6 w-28" aria-label="Nsoro" />
          <button
            type="button"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
            className="grid size-9 place-items-center rounded-full hover:bg-mist lg:hidden"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Section links. Sections still to come are marked "Soon". The addresses are
            written in full (/admin/orders), so they work from any page, including
            deeper ones like /admin/orders/12; the link stays highlighted there too. */}
        <nav aria-label="Admin sections" className="flex flex-col gap-1">
          {SECTIONS.map((section) => (
            <NavLink
              key={section.to}
              to={`/admin/${section.to}`}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-[0.9375rem] ${
                  isActive ? "bg-ink text-white" : "hover:bg-mist"
                }`
              }
            >
              {section.label}
              {!section.ready && (
                <span className="font-mono text-[0.6875rem] uppercase opacity-60">
                  Soon
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Bottom: a link to the shop, then who's logged in and the log-out button. */}
        <div className="mt-auto flex flex-col gap-3 border-t border-mist pt-4 text-sm">
          <a
            href="/shop"
            target="_blank"
            rel="noreferrer"
            className="hover:underline"
          >
            View the shop ↗
          </a>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate" title={owner.email}>
              {owner.name}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="text-slate hover:text-ink"
            >
              Log out
            </button>
          </div>
        </div>
      </aside>

      {/* The chosen page. */}
      <main className="min-w-0 px-4 py-6 sm:px-8 lg:py-10">{children}</main>
    </div>
  );
}

// A placeholder for sections that come in later phases.
function ComingSoon({ title, phase }: { title: string; phase: number }) {
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-bold uppercase [font-stretch:115%]">
        {title}
      </h1>
      <div className="admin-card mt-6 text-slate">
        This section is coming in phase {phase} of the admin portal.
      </div>
    </div>
  );
}
