// Header: sits across the top of every shop page (layout from the "update 1" inspo).
// Left: the hamburger button that slides the menu in from the left.
// Centre: the Nsoro logo, which goes back to the welcome page. On the welcome page it
// floats gently, like the photos in the shop.
// Right: the "Track my order" icon and the bag with the number of items in the cart.
// When the announcement bar is showing, the header sits just below it.
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router";
import { MENU_LINKS } from "../config/store";
import { useCatalog } from "../data/products";
import { startFloating, type Floating } from "../lib/floating";
import { useShopContent } from "../store/content";
import { countItems, useCart } from "../store/cart";
import { useCurrency } from "../store/currency";
import { useUi } from "../store/ui";
import {
  CartIcon,
  ChevronDownIcon,
  CloseIcon,
  MenuIcon,
  PersonIcon,
} from "./icons";

// Shared look for the round icon buttons. The faint shadow keeps the white icons
// readable on top of photos and light colours.
const iconButton =
  "grid size-10 place-items-center rounded-full drop-shadow-[0_1px_4px_rgb(0_0_0/0.3)] hover:opacity-75";

// How far the logo is lifted when it floats, in pixels. Less than the shop photos'
// (up to 12), because the logo is small and sits close to the top of the screen.
const LOGO_RISE = 6;

export function Header() {
  const products = useCatalog((s) => s.products);
  const count = useCart((s) => countItems(s.lines, products));
  const { menuOpen, setMenuOpen, cartOpen, setCartOpen } = useUi();
  const onWelcomePage = useLocation().pathname === "/";

  // The logo, and its floating movement (null while it stands still).
  const logo = useRef<HTMLAnchorElement>(null);
  const floating = useRef<Floating | null>(null);

  // Floating: only on the welcome page. On leaving it, the logo glides back to its place
  // and stays still. Not for people who asked their device for less motion.
  useEffect(() => {
    if (!onWelcomePage || !logo.current) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    floating.current = startFloating(
      [{ element: logo.current, delay: 0, rise: LOGO_RISE, side: -1 }],
      null,
    );
    return () => {
      floating.current?.settle();
      floating.current = null;
    };
  }, [onWelcomePage]);

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-(--announce-h) z-30 grid grid-cols-[1fr_auto_1fr] items-center px-3 py-3 sm:px-6 sm:py-5">
        {/* Left: hamburger menu button. */}
        <div className="pointer-events-auto flex">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            aria-label="Open menu"
            // Hidden while the menu is open, so it doesn't show under the menu's ✕.
            className={`${iconButton} ${menuOpen ? "invisible" : ""}`}
          >
            <MenuIcon />
          </button>
        </div>

        {/* Centre: the logo, linking to the welcome page. The shadow sits on the link
            because the logo shape itself is cut out with a mask, which would hide it.
            While it floats, it settles under a mouse so it's easy to click. */}
        <Link
          ref={logo}
          to="/"
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse")
              floating.current?.hold(e.currentTarget);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse")
              floating.current?.release(e.currentTarget);
          }}
          onClick={() => setMenuOpen(false)}
          aria-label="Nsoro home"
          className="pointer-events-auto drop-shadow-[0_1px_6px_rgb(0_0_0/0.25)]"
        >
          <span className="logo-mark block h-5 w-28 sm:h-7 sm:w-40" />
        </Link>

        {/* Right: track my order, and the cart. */}
        <div className="pointer-events-auto flex justify-end gap-1">
          {/* Track my order (shoppers don't have accounts; this finds an order by its
              number and email). */}
          <Link to="/track" aria-label="Track my order" className={iconButton}>
            <PersonIcon />
          </Link>

          {/* Bag with the item count: opens and closes the cart. */}
          <button
            type="button"
            onClick={() => setCartOpen(!cartOpen)}
            aria-expanded={cartOpen}
            aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}
            className={`${iconButton} relative`}
          >
            <CartIcon />
            {count > 0 && (
              <span className="absolute top-0.5 right-0.5 grid size-4.5 place-items-center rounded-full bg-white font-mono text-[0.625rem] font-medium text-ink">
                {count}
              </span>
            )}
          </button>
        </div>
      </header>

      <MenuDrawer />
    </>
  );
}

// MenuDrawer: the menu panel that slides in from the left when the hamburger is
// pressed. It stays in the page while closed (so it can slide), but is hidden from
// keyboard and screen readers until opened.
function MenuDrawer() {
  const { menuOpen, setMenuOpen } = useUi();
  const close = () => setMenuOpen(false);
  // The menu's links, plus Instagram at the end when the owner has set a username
  // (Site content page in the admin portal).
  const instagram = useShopContent()?.contact.instagram;
  const links = [
    ...MENU_LINKS,
    ...(instagram
      ? [
          {
            label: "Instagram",
            to: `https://www.instagram.com/${instagram}/`,
            external: true,
          },
        ]
      : []),
  ];

  // Close the menu with the Escape key.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen, setMenuOpen]);

  return (
    <>
      {/* Very light dimming over the page while the menu is open (kept light so the
          see-through menu still shows the page); clicking it closes the menu. */}
      <div
        aria-hidden="true"
        onClick={close}
        className={`fixed inset-0 z-40 bg-black/15 transition-opacity duration-300 ${
          menuOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* The sliding panel itself: no background colour and no border, just a soft
          blur of the page behind it, so the menu reads as frosted, see-through glass.
          White text with a faint shadow stays readable over any photo or colour. */}
      <nav
        id="site-menu"
        aria-label="Main"
        inert={!menuOpen}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(340px,86vw)] flex-col p-6 text-white backdrop-blur-xl [text-shadow:0_1px_8px_rgb(0_0_0/0.3)] transition-transform duration-300 ease-out motion-reduce:transition-none ${
          menuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Close button. */}
        <button
          type="button"
          onClick={close}
          aria-label="Close menu"
          className="grid size-10 place-items-center self-start rounded-full hover:bg-white/15"
        >
          <CloseIcon />
        </button>

        {/* The links, stacked. Same lettering as the welcome page's Discover button
            (Archivo at normal width, medium weight, capitals with wide letter spacing),
            just a little larger so they're easy to tap. */}
        <ul className="mt-8 flex flex-col gap-5 text-base font-medium tracking-[0.12em] uppercase">
          {links.map((link) => (
            <li key={link.label}>
              {/* Outside links (Instagram) open in a new tab; shop pages stay in this one. */}
              {link.external ? (
                <a
                  href={link.to}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:opacity-60"
                >
                  {link.label}
                </a>
              ) : (
                <Link to={link.to} onClick={close} className="hover:opacity-60">
                  {link.label}
                </Link>
              )}
            </li>
          ))}
        </ul>

        {/* Currency picker at the bottom of the menu. */}
        <CurrencyPicker />
      </nav>
    </>
  );
}

// The currency names to show in the picker, e.g. "KES · Kenyan Shilling", worked out
// by the browser itself (no extra download).
const currencyNames = new Intl.DisplayNames(["en"], { type: "currency" });

// CurrencyPicker: "Prices in KES" with a dropdown to choose another currency. It
// starts on the currency of the visitor's location. Prices are converted from US
// dollars at today's rate.
function CurrencyPicker() {
  const { code, rates, choose } = useCurrency();
  // Every currency with a rate that the browser knows by name (this leaves out a
  // few special codes the rate service also lists, like "CNH"), alphabetically.
  const codes = Object.keys(rates)
    .filter((c) => c === code || currencyNames.of(c) !== c)
    .sort();

  return (
    <div className="mt-auto font-mono text-sm text-white/75">
      {/* The dropdown takes the space left beside "Prices in" and never wider, so a
          long currency name can't push it past the edge of the menu. */}
      <label className="flex items-center gap-2">
        <span className="shrink-0">Prices in</span>
        {/* The browser's own dropdown arrow is hidden (appearance-none) and our
            chevron icon sits on top instead, with the same gap from the right edge
            as the text has from the left, so both line up evenly. */}
        <span className="relative flex min-w-0 flex-1 items-center">
          <select
            value={code}
            onChange={(e) => choose(e.target.value)}
            aria-label="Currency"
            className="w-full min-w-0 cursor-pointer appearance-none truncate rounded-md border border-white/30 bg-transparent py-1.5 pr-9 pl-3 text-white [&>option]:text-ink"
          >
            {codes.map((c) => (
              <option key={c} value={c}>
                {c} · {currencyNames.of(c)}
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-3 scale-75">
            <ChevronDownIcon />
          </span>
        </span>
      </label>
      {code !== "USD" && (
        <p className="mt-2 text-xs text-white/60">
          Converted from US dollars at today&apos;s rate.
        </p>
      )}
    </div>
  );
}
