// CheckoutPage: a calm, light page (like the inspo checkout) with two columns.
// Left: contact, delivery address, delivery option and payment.
// Right: the order summary with a discount code box and totals.
//
// "Place order" sends the form and bag to the backend, which checks prices and stock,
// saves the order, and answers with the address of Paystack's secure payment page.
// The customer pays there (M-Pesa or card) and comes back to /checkout/complete.
// Everyone is charged in Kenyan shillings; prices are shown in the visitor's currency.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { CartIcon, ChevronDownIcon } from "../components/icons";
import { useCatalog } from "../data/products";
import { useLiveTick } from "../lib/live";
import { resolveLine, subtotal, useCart } from "../store/cart";
import { formatIn, useCurrency, usePrice } from "../store/currency";

// Shared look for every text box on this page.
const field =
  "w-full rounded-lg border border-mist bg-white px-4 py-3.5 text-[0.9375rem] text-ink placeholder:text-slate/70 focus:border-slate focus:outline-none";

// The delivery options the owner set up, as the backend sends them.
interface ShippingData {
  countries: string[]; // two-letter codes of every country delivered to
  optionsByCountry: Record<string, number[]>; // which options each country gets
  options: { id: number; name: string; detail: string; price: number }[];
}

// Country names in English from their two-letter codes (built into the browser).
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

// The customer's details, as typed into the form.
const EMPTY_FORM = {
  email: "",
  marketingOptIn: false,
  firstName: "",
  lastName: "",
  address1: "",
  address2: "",
  city: "",
  postalCode: "",
  phone: "",
};

// The page's top bar: logo back to the welcome page, bag icon back to the shop.
// The thank-you page uses it too.
export function CheckoutHeader() {
  return (
    <header className="border-b border-mist">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-8">
        <Link to="/" aria-label="Nsoro home">
          <span className="logo-mark logo-mark--black block h-6 w-32" />
        </Link>
        <Link to="/shop" aria-label="Back to the shop" className="text-slate">
          <CartIcon />
        </Link>
      </div>
    </header>
  );
}

export function CheckoutPage() {
  const lines = useCart((s) => s.lines);
  // The catalogue (to look up each line's product) and the price formatter for the
  // visitor's currency. All amounts below are in US dollars until formatted.
  const products = useCatalog((s) => s.products);
  const formatPrice = usePrice();
  const currencyCode = useCurrency((s) => s.code);
  const kesRate = useCurrency((s) => s.rates.KES);
  const detectedCountry = useCurrency((s) => s.country);

  const [form, setForm] = useState(EMPTY_FORM);
  const [shipping, setShipping] = useState<ShippingData | null>(null);
  const [shippingError, setShippingError] = useState(false);
  const [chosenCountry, setChosenCountry] = useState<string | null>(null);
  const [chosenOptionId, setChosenOptionId] = useState<number | null>(null);
  const [discountNote, setDiscountNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Fetch the delivery options when the page opens, and again whenever the owner may
  // have changed something (see lib/live.ts), together with the products and prices.
  const tick = useLiveTick();
  useEffect(() => {
    let current = true;
    useCatalog.getState().refresh(5000);
    fetch("/api/shop/shipping/")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((data: ShippingData) => {
        if (!current) return;
        setShipping(data);
        setShippingError(false);
      })
      .catch(() => current && setShippingError(true));
    return () => {
      current = false;
    };
  }, [tick]);

  // The countries in the dropdown, sorted by name.
  const countries = (shipping?.countries ?? [])
    .map((code) => ({ code, name: countryNames.of(code) ?? code }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // The country: the customer's choice, or else the one found from their location
  // (if it's delivered to), or else Kenya, or else the first in the list.
  const available = shipping?.countries ?? [];
  const country =
    chosenCountry ??
    [detectedCountry, "KE"].find((c) => c && available.includes(c)) ??
    countries[0]?.code ??
    "";

  // The delivery options for that country; the chosen one, or else the first.
  const options = (shipping?.optionsByCountry[country] ?? [])
    .map((id) => shipping?.options.find((o) => o.id === id))
    .filter((o) => o !== undefined);
  const option = options.find((o) => o.id === chosenOptionId) ?? options[0];

  // Work out the money: items, delivery, total, and the total in Kenyan shillings
  // (what Paystack will charge; the backend works out the exact same amount).
  const itemsTotal = subtotal(lines, products);
  const shippingPrice = option?.price ?? 0;
  const total = itemsTotal + shippingPrice;
  const chargeLabel = kesRate
    ? formatIn("KES", 1, Math.ceil(total * kesRate))
    : null;

  // Update one field of the form as the customer types.
  function update<K extends keyof typeof EMPTY_FORM>(
    key: K,
    value: (typeof EMPTY_FORM)[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // Place the order: the browser has already checked the required fields. On
  // success, the customer is sent to Paystack's payment page; the bag stays saved
  // until the payment is confirmed.
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!option) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/shop/checkout/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          country,
          shippingId: option.id,
          currency: currencyCode,
          lines,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.paymentUrl) {
        setError(
          typeof data.detail === "string"
            ? data.detail
            : "Please check your details and try again.",
        );
        // Something may have just sold out or changed price: show the latest.
        useCatalog.getState().refresh();
        setBusy(false);
        return;
      }
      window.location.assign(data.paymentUrl);
    } catch {
      setError("No connection. Please check your internet and try again.");
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <CheckoutHeader />

      {/* Empty cart: nothing to check out. */}
      {lines.length === 0 ? (
        <main className="mx-auto max-w-xl px-4 py-24 text-center">
          <h1 className="text-2xl font-semibold">Your cart is empty</h1>
          {/* Why, if the last piece went off sale while checking out. */}
          {error && <p className="mt-2">{error}</p>}
          <p className="mt-2 text-slate">
            Add something from the shop to check out.
          </p>
          <Link
            to="/shop"
            className="mt-6 inline-block font-semibold underline underline-offset-4"
          >
            Browse the shop
          </Link>
        </main>
      ) : (
        <main className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-8 lg:grid-cols-[1fr_420px] lg:gap-16">
          {/* LEFT COLUMN: the form. */}
          <form
            onSubmit={handleSubmit}
            className="order-2 flex flex-col gap-10 lg:order-1"
          >
            {/* Contact details. */}
            <section className="flex flex-col gap-3">
              <h2 className="text-2xl font-semibold text-slate">Contact</h2>
              <input
                type="email"
                required
                placeholder="Email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                className={field}
              />
              <label className="flex items-center gap-3 text-[0.9375rem] text-slate">
                <input
                  type="checkbox"
                  checked={form.marketingOptIn}
                  onChange={(e) => update("marketingOptIn", e.target.checked)}
                  className="size-4 accent-slate"
                />
                Email me about new drops and offers
              </label>
            </section>

            {/* Delivery address. */}
            <section className="flex flex-col gap-3">
              <h2 className="text-2xl font-semibold text-slate">Delivery</h2>
              {/* Country box: the small "Country/Region" caption sits inside the top of
                  the dropdown. `relative` keeps that caption inside this box, and
                  htmlFor/id link the caption to the dropdown for screen readers. */}
              <label htmlFor="country" className="relative">
                <span className="absolute top-2 left-4 text-xs text-slate">
                  Country/Region
                </span>
                {/* appearance-none turns off the browser's own dropdown look. Safari
                    ignores inner spacing on its built-in dropdown, which pushed the
                    chosen country up into the caption; without it the spacing below
                    works in every browser. We draw our own arrow instead. */}
                <select
                  id="country"
                  required
                  value={country}
                  onChange={(e) => setChosenCountry(e.target.value)}
                  className={`${field} h-14 appearance-none pt-6 pr-10 pb-2`}
                >
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {/* Our own dropdown arrow, on the right. Clicks pass through it to the dropdown. */}
                <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-slate">
                  <ChevronDownIcon />
                </span>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="First name"
                  autoComplete="given-name"
                  value={form.firstName}
                  onChange={(e) => update("firstName", e.target.value)}
                  className={field}
                />
                <input
                  required
                  placeholder="Last name"
                  autoComplete="family-name"
                  value={form.lastName}
                  onChange={(e) => update("lastName", e.target.value)}
                  className={field}
                />
              </div>
              <input
                required
                placeholder="Address"
                autoComplete="address-line1"
                value={form.address1}
                onChange={(e) => update("address1", e.target.value)}
                className={field}
              />
              <input
                placeholder="Apartment, suite, etc. (optional)"
                autoComplete="address-line2"
                value={form.address2}
                onChange={(e) => update("address2", e.target.value)}
                className={field}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="City"
                  autoComplete="address-level2"
                  value={form.city}
                  onChange={(e) => update("city", e.target.value)}
                  className={field}
                />
                <input
                  placeholder="Postal code (optional)"
                  autoComplete="postal-code"
                  value={form.postalCode}
                  onChange={(e) => update("postalCode", e.target.value)}
                  className={field}
                />
              </div>
              <input
                required
                type="tel"
                placeholder="Phone"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => update("phone", e.target.value)}
                className={field}
              />
            </section>

            {/* Delivery option: one row per option for the chosen country, the chosen
                one shaded. While loading, or if delivery isn't set up, a note instead. */}
            <section className="flex flex-col gap-3">
              <h2 className="text-2xl font-semibold text-slate">
                Shipping method
              </h2>
              {options.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-mist bg-white">
                  {options.map((o) => (
                    <label
                      key={o.id}
                      className={`flex cursor-pointer items-start gap-3 border-b border-mist px-4 py-4 last:border-b-0 ${
                        option?.id === o.id ? "bg-mist/50" : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="shipping"
                        checked={option?.id === o.id}
                        onChange={() => setChosenOptionId(o.id)}
                        className="mt-1 accent-slate"
                      />
                      <span className="flex-1">
                        <span className="block">{o.name}</span>
                        {o.detail && (
                          <span className="block text-sm text-slate">
                            {o.detail}
                          </span>
                        )}
                      </span>
                      <span>{o.price ? formatPrice(o.price) : "Free"}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <Note>
                  {shippingError
                    ? "Delivery options couldn't load. Please refresh the page."
                    : shipping
                      ? "We can't take orders online just yet. Please check back soon."
                      : "Loading delivery options…"}
                </Note>
              )}
            </section>

            {/* Payment: happens on Paystack's secure page, in Kenyan shillings. */}
            <section className="flex flex-col gap-3">
              <h2 className="text-2xl font-semibold text-slate">Payment</h2>
              <Note>
                You&apos;ll pay on Paystack&apos;s secure page with M-Pesa or a
                card.
                {chargeLabel && (
                  <>
                    {" "}
                    You&apos;ll be charged{" "}
                    <strong className="font-semibold text-ink">
                      {chargeLabel}
                    </strong>
                    .
                  </>
                )}
              </Note>
            </section>

            {/* Place order, plus any problem to fix.
                The button uses the shared black button style in its "rise" version
                (btn-black + btn-black-rise in index.css): 40% black at rest, solid
                black on hover, the reverse of Discover on the welcome page. */}
            <div className="flex flex-col gap-3">
              <button
                type="submit"
                disabled={!option || busy}
                className="btn-black btn-black-rise w-full disabled:cursor-not-allowed"
              >
                {busy ? "Opening payment…" : "Place order and pay"}
              </button>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-mist px-4 py-3 text-[0.9375rem]"
                >
                  {error}
                </p>
              )}
            </div>
          </form>

          {/* RIGHT COLUMN: order summary. Shown first on phones so people see what they're buying. */}
          <aside className="order-1 lg:order-2">
            <div className="flex flex-col gap-6 lg:sticky lg:top-10">
              {/* Each item with a quantity badge on its picture. */}
              <ul className="flex flex-col gap-4">
                {lines.map((line) => {
                  const item = resolveLine(line, products);
                  if (!item) return null;
                  return (
                    <li
                      key={`${line.slug}-${line.colorwayId}-${line.size}`}
                      className="flex items-center gap-4"
                    >
                      <span className="relative shrink-0">
                        {/* The small copy of the product's first photo, cropped to 4:5. */}
                        <img
                          src={item.colorway.images[0]?.small}
                          alt=""
                          className="aspect-[4/5] w-14 rounded-lg border border-mist object-cover"
                        />
                        <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-ink text-xs text-white">
                          {line.quantity}
                        </span>
                      </span>
                      <span className="flex-1">
                        <span className="block font-medium uppercase">
                          {item.product.name}
                        </span>
                        <span className="block text-sm text-slate uppercase">
                          {item.colorway.name}
                          {line.size ? ` / ${line.size}` : ""}
                        </span>
                      </span>
                      <span>{formatPrice(item.total)}</span>
                    </li>
                  );
                })}
              </ul>

              {/* Discount code box. Codes aren't set up yet, so Apply explains that. */}
              <div>
                <div className="flex gap-2">
                  <input
                    placeholder="Discount code"
                    aria-label="Discount code"
                    className={field}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDiscountNote("Discount codes aren't set up yet.")
                    }
                    className="rounded-lg border border-mist bg-white px-5 text-slate hover:border-slate"
                  >
                    Apply
                  </button>
                </div>
                {discountNote && (
                  <p className="mt-2 text-sm text-slate">{discountNote}</p>
                )}
              </div>

              {/* Money summary. When the visitor browses in another currency, the
                  shilling amount they'll actually be charged is shown under the total. */}
              <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-[0.9375rem]">
                <dt>Subtotal</dt>
                <dd className="text-right">{formatPrice(itemsTotal)}</dd>
                <dt>Shipping</dt>
                <dd className="text-right">
                  {option ? formatPrice(shippingPrice) : "—"}
                </dd>
                <dt className="mt-3 text-xl font-semibold">Total</dt>
                <dd className="mt-3 text-right text-xl font-semibold">
                  {formatPrice(total)}
                </dd>
                {chargeLabel && currencyCode !== "KES" && (
                  <dd className="col-span-2 text-right text-sm text-slate">
                    Charged as {chargeLabel}
                  </dd>
                )}
              </dl>
            </div>
          </aside>
        </main>
      )}
    </div>
  );
}

// A plain note box, used for the delivery and payment messages.
function Note({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-mist bg-white px-4 py-4 text-[0.9375rem] text-slate">
      {children}
    </p>
  );
}
