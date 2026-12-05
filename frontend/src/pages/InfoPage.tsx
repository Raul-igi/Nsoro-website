// InfoPage: the simple pages (Contact, Policies, Track my order, page not found),
// each shown on a frosted card over the coloured background.
// Contact and Policies show the words the owner set in the admin portal (Site
// content page).
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { paragraphs, useContent, useShopContent } from "../store/content";

// Shared card layout for every info page.
function InfoCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-start justify-center px-4 pt-[calc(7rem+var(--announce-h))] pb-16 sm:pt-[calc(9rem+var(--announce-h))]">
      <article className="glass w-full max-w-2xl rounded-2xl p-6 sm:p-10">
        <h1 className="text-3xl font-bold uppercase [font-stretch:118%] sm:text-4xl">
          {title}
        </h1>
        <div className="mt-6 flex max-w-[65ch] flex-col gap-4 text-[1rem] leading-relaxed">
          {children}
        </div>
      </article>
    </main>
  );
}

// While the content is loading: a short line. If it couldn't load: a message with a
// "Try again" button. Returns null once the content is there.
function ContentState() {
  const status = useContent((s) => s.status);
  const load = useContent((s) => s.load);
  if (status === "error") {
    return (
      <>
        <p>This page couldn't be loaded. Check your connection.</p>
        <button
          type="button"
          onClick={load}
          className="self-start font-semibold underline underline-offset-4"
        >
          Try again
        </button>
      </>
    );
  }
  return <p className="opacity-70">Loading…</p>;
}

// Contact page: the owner's text, then each way to reach them that they filled in.
export function ContactPage() {
  const content = useShopContent();
  if (!content) {
    return (
      <InfoCard title="Contact">
        <ContentState />
      </InfoCard>
    );
  }
  const { intro, email, phone, whatsapp, instagram, hours } = content.contact;

  // Each way of getting in touch: its label, the text shown, and where it links.
  const ways = [
    email && { label: "Email", text: email, href: `mailto:${email}` },
    phone && { label: "Phone", text: phone, href: `tel:${phone}` },
    whatsapp && {
      label: "WhatsApp",
      text: whatsapp,
      href: `https://wa.me/${whatsapp.replace(/\D/g, "")}`,
    },
    instagram && {
      label: "Instagram",
      text: `@${instagram}`,
      href: `https://www.instagram.com/${instagram}/`,
    },
    hours && { label: "Hours", text: hours, href: "" },
  ].filter((way) => !!way);

  return (
    <InfoCard title="Contact">
      {paragraphs(intro).map((p) => (
        <p key={p} className="whitespace-pre-line">
          {p}
        </p>
      ))}
      {ways.length > 0 && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
          {ways.map((way) => (
            <div key={way.label} className="contents">
              <dt className="font-mono text-sm uppercase opacity-70">
                {way.label}
              </dt>
              <dd className="min-w-0 break-words">
                {way.href ? (
                  <a
                    href={way.href}
                    // Outside sites (WhatsApp, Instagram) open in a new tab.
                    {...(way.href.startsWith("https")
                      ? { target: "_blank", rel: "noreferrer" }
                      : {})}
                    className="underline-offset-4 hover:underline"
                  >
                    {way.text}
                  </a>
                ) : (
                  way.text
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </InfoCard>
  );
}

// Policies page: shipping, returns and privacy (any the owner left empty are skipped).
export function PoliciesPage() {
  const content = useShopContent();
  if (!content) {
    return (
      <InfoCard title="Policies">
        <ContentState />
      </InfoCard>
    );
  }
  const sections = [
    { title: "Shipping", text: content.policies.shipping },
    { title: "Returns", text: content.policies.returns },
    { title: "Privacy", text: content.policies.privacy },
  ].filter((s) => s.text.trim());

  return (
    <InfoCard title="Policies">
      {sections.map((section) => (
        <section key={section.title} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{section.title}</h2>
          {paragraphs(section.text).map((p) => (
            <p key={p} className="whitespace-pre-line">
              {p}
            </p>
          ))}
        </section>
      ))}
    </InfoCard>
  );
}

// An order as "Track my order" receives it from the backend.
interface TrackedOrder {
  number: string;
  status: Step;
  placedAt: string;
  steps: { status: Step; at: string }[];
  carrier: string;
  trackingNumber: string;
  shippingName: string;
  items: {
    name: string;
    colorway: string;
    size: string;
    quantity: number;
    image: string;
  }[];
  totalKes: number;
}
type Step =
  "paid" | "packed" | "shipped" | "delivered" | "cancelled" | "returned";

// How each step is named for customers.
const STEP_LABELS: Record<Step, string> = {
  paid: "Order received",
  packed: "Packed",
  shipped: "On its way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

// The usual journey, in order (cancelled and returned orders show their own line).
const JOURNEY: Step[] = ["paid", "packed", "shipped", "delivered"];

// Dates written short, e.g. "Sat 5 Dec".
const stepDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

// Track my order: the customer types their order number and email, and sees where
// their order is. (It replaces the old "Account" page; shoppers don't have logins.)
export function TrackOrderPage() {
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState<TrackedOrder | null>(null);

  // Ask the backend for the order. Both the number and the email must match.
  async function find(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/shop/track/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number, email }),
      });
      const data = await response.json().catch(() => null);
      if (response.ok) setOrder(data);
      else if (response.status === 429)
        setError("Too many tries. Please wait a minute and try again.");
      else setError(data?.detail ?? "Something went wrong. Please try again.");
    } catch {
      setError("Couldn't connect. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (order) {
    return (
      <InfoCard title="Track my order">
        <TrackedOrderView order={order} />
        <button
          type="button"
          onClick={() => setOrder(null)}
          className="self-start font-semibold underline underline-offset-4"
        >
          Track another order
        </button>
      </InfoCard>
    );
  }

  return (
    <InfoCard title="Track my order">
      <p>
        Enter your order number (it's in your confirmation email, e.g. NS1001)
        and the email address you ordered with.
      </p>
      <form onSubmit={find} className="flex flex-col gap-3">
        <label>
          <span className="sr-only">Order number</span>
          <input
            required
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="Order number"
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={20}
            className="glass-input font-mono uppercase placeholder:font-sans placeholder:normal-case"
          />
        </label>
        <label>
          <span className="sr-only">Email</span>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            autoComplete="email"
            className="glass-input"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn-white mt-1">
          {busy ? "Looking…" : "Find my order"}
        </button>
      </form>
    </InfoCard>
  );
}

// The order found: its steps (done ones with their dates), the tracking details once
// shipped, and what's in it.
function TrackedOrderView({ order }: { order: TrackedOrder }) {
  const reached = new Map(order.steps.map((s) => [s.status, s.at]));
  const stopped = order.status === "cancelled" || order.status === "returned";
  // Cancelled or returned orders list only the steps they reached, then that ending.
  const shown = stopped ? order.steps.map((s) => s.status) : JOURNEY;
  // How far along the journey the order is. A step the owner skipped (e.g. marked
  // shipped straight from paid) still counts as done, just without a date.
  const furthest = Math.max(
    ...JOURNEY.map((step, index) => (reached.has(step) ? index : -1)),
  );
  const done = (step: Step) =>
    reached.has(step) || (!stopped && JOURNEY.indexOf(step) <= furthest);

  return (
    <>
      <p>
        Order <span className="font-mono font-medium">{order.number}</span> ·{" "}
        <strong>{STEP_LABELS[order.status]}</strong>
      </p>

      {/* The steps, top to bottom: a filled dot for done, an empty one for to come. */}
      <ol className="flex flex-col gap-2">
        {shown.map((step) => {
          const at = reached.get(step);
          return (
            <li key={step} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`size-3 shrink-0 rounded-full border border-current ${
                  done(step) ? "bg-current" : "opacity-50"
                }`}
              />
              <span className={done(step) ? "" : "opacity-60"}>
                {STEP_LABELS[step]}
              </span>
              <span className="ml-auto font-mono text-sm opacity-70">
                {at ? stepDate.format(new Date(at)) : ""}
              </span>
            </li>
          );
        })}
      </ol>

      {/* How it's being delivered, and its tracking number once shipped. */}
      <p className="text-sm opacity-85">
        {order.shippingName}
        {(order.carrier || order.trackingNumber) && (
          <>
            {" · "}
            {order.carrier}{" "}
            <span className="font-mono">{order.trackingNumber}</span>
          </>
        )}
      </p>

      {/* What's in the order. */}
      <ul className="flex flex-col gap-3 border-t border-white/25 pt-4">
        {order.items.map((item, index) => (
          <li key={index} className="flex items-center gap-3">
            {item.image && (
              <img
                src={item.image}
                alt=""
                className="aspect-[4/5] w-12 rounded-md object-cover"
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{item.name}</span>
              <span className="block text-sm opacity-75">
                {[item.colorway, item.size].filter(Boolean).join(" · ")}
                {item.quantity > 1 && ` · ×${item.quantity}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm opacity-85">
        Paid: KES {order.totalKes.toLocaleString("en-US")}
      </p>
    </>
  );
}

// Shown for any address that doesn't match a page.
export function NotFoundPage() {
  return (
    <InfoCard title="Page not found">
      <p>
        This page doesn't exist. It may have moved, or the link may be mistyped.
      </p>
      <Link to="/shop" className="font-semibold underline underline-offset-4">
        Back to the shop
      </Link>
    </InfoCard>
  );
}
