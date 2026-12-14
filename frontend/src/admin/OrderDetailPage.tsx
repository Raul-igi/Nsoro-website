// OrderDetailPage: one order, at /admin/orders/<id>.
// Left: what was bought, the money, and the order's timeline.
// Right: the customer, the delivery address, the parcel's tracking, and a private note.
// At the top, buttons move the order to its next step (packed, shipped, delivered...);
// shipping, cancelling and returning first open a small form.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useLiveTick } from "../lib/live";
import {
  api,
  ApiError,
  countryName,
  formatDate,
  formatKes,
  formatUsd,
  ORDER_STATUS_LABELS,
  type Order,
  type OrderStatus,
} from "./api";
import { OrderBadge } from "./OrdersPage";

// The button text for moving an order to each step.
const STEP_ACTIONS: Record<OrderStatus, string> = {
  pending: "",
  paid: "",
  packed: "Mark packed",
  shipped: "Mark shipped",
  delivered: "Mark delivered",
  cancelled: "Cancel order",
  returned: "Mark returned",
};

// Steps that open a small form first (to add tracking, or confirm and explain).
const ASKS_FIRST: OrderStatus[] = ["shipped", "cancelled", "returned"];

// How Paystack's payment channels are named for people.
const CHANNELS: Record<string, string> = {
  mobile_money: "M-Pesa",
  card: "Card",
};

export function OrderDetailPage() {
  const { id } = useParams();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<OrderStatus | null>(null);

  // Goes up when the order may be out of date, which loads it again (see lib/live.ts).
  const tick = useLiveTick();

  // Load the order when the page opens, and again when it may have changed (for
  // example when the payment comes in).
  useEffect(() => {
    let current = true;
    api<Order>(`/orders/${id}/`)
      .then((o) => current && setOrder(o))
      .catch((err) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [id, tick]);

  // Move the order to a step, with optional tracking details and a note.
  async function moveTo(
    status: OrderStatus,
    extra: { carrier?: string; tracking_number?: string; note?: string } = {},
  ) {
    setBusy(true);
    setError("");
    try {
      const updated = await api<Order>(`/orders/${id}/status/`, {
        method: "POST",
        body: { status, ...extra },
      });
      setOrder(updated);
      setAsking(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't update.");
    } finally {
      setBusy(false);
    }
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-5xl">
        <BackLink />
        <p className={`mt-6 ${error ? "text-[#b03a2e]" : "text-slate"}`}>
          {error || "Loading order…"}
        </p>
      </div>
    );
  }

  // Forward steps get the solid button; cancelling and returning the red one.
  const forward = order.next_steps.filter(
    (s) => s !== "cancelled" && s !== "returned",
  );
  const backward = order.next_steps.filter(
    (s) => s === "cancelled" || s === "returned",
  );

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink />

      {/* Title row: order number, status, date, and the next-step buttons. */}
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-3xl font-semibold">{order.number}</h1>
            <OrderBadge status={order.status} />
          </div>
          <p className="mt-1 text-sm text-slate">
            Placed {formatDate(order.created_at)}
            {order.paid_at && ` · paid ${formatDate(order.paid_at)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {backward.map((step) => (
            <button
              key={step}
              type="button"
              disabled={busy}
              onClick={() => setAsking(step)}
              className="admin-btn-danger"
            >
              {STEP_ACTIONS[step]}
            </button>
          ))}
          {forward.map((step) => (
            <button
              key={step}
              type="button"
              disabled={busy}
              onClick={() =>
                ASKS_FIRST.includes(step) ? setAsking(step) : moveTo(step)
              }
              className={step === forward[0] ? "admin-btn" : "admin-btn-quiet"}
            >
              {STEP_ACTIONS[step]}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="mt-4 text-[#b03a2e]">{error}</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        {/* LEFT COLUMN */}
        <div className="flex min-w-0 flex-col gap-6">
          {/* What was bought, and the money. */}
          <Card title="Items">
            <ul className="flex flex-col gap-3">
              {order.items.map((item) => (
                <li key={item.id} className="flex items-center gap-3">
                  <span className="block aspect-[4/5] w-12 shrink-0 overflow-hidden rounded-lg bg-mist">
                    {item.image && (
                      <img
                        src={item.image}
                        alt=""
                        className="size-full object-cover"
                      />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    {item.product ? (
                      <Link
                        to={`/admin/products/${item.product}`}
                        className="block truncate font-medium hover:underline"
                      >
                        {item.product_name}
                      </Link>
                    ) : (
                      <span className="block truncate font-medium">
                        {item.product_name}
                      </span>
                    )}
                    <span className="block text-sm text-slate">
                      {[item.colorway_name, item.size || "One size"].join(
                        " / ",
                      )}
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    <span className="block">
                      {item.quantity} × {formatUsd(item.unit_price_usd)}
                    </span>
                    <span className="block text-slate">
                      {formatUsd(Number(item.unit_price_usd) * item.quantity)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>

            {/* The money: dollars, then the shillings actually charged. */}
            <dl className="mt-5 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-mist pt-4 text-sm">
              <dt>Subtotal</dt>
              <dd className="text-right">{formatUsd(order.subtotal_usd)}</dd>
              <dt>Delivery ({order.shipping_name})</dt>
              <dd className="text-right">{formatUsd(order.shipping_usd)}</dd>
              <dt className="font-semibold">Total</dt>
              <dd className="text-right font-semibold">
                {formatUsd(order.total_usd)}
              </dd>
              <dt className="text-slate">
                Charged in shillings (1 USD = {Number(order.kes_rate)} KES)
              </dt>
              <dd className="text-right text-slate">
                {formatKes(order.total_kes)}
              </dd>
              {order.paid_at && (
                <>
                  <dt className="text-slate">Paid with</dt>
                  <dd className="text-right text-slate">
                    {CHANNELS[order.payment_channel] ??
                      (order.payment_channel || "Paystack")}
                  </dd>
                </>
              )}
            </dl>
          </Card>

          {/* The timeline: every step, oldest first. */}
          <Card title="Timeline">
            <ol className="flex flex-col gap-3">
              {order.events.map((event) => (
                <li key={event.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-ink" />
                  <span className="flex-1">
                    <span className="font-medium">
                      {ORDER_STATUS_LABELS[event.status]}
                    </span>
                    {event.message && (
                      <span className="text-slate"> · {event.message}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-slate">
                    {formatDate(event.created_at)}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        {/* RIGHT COLUMN */}
        <div className="flex flex-col gap-6">
          <Card title="Customer">
            <p className="font-medium">{order.customer_name}</p>
            <p className="text-sm">
              <a href={`mailto:${order.email}`} className="hover:underline">
                {order.email}
              </a>
            </p>
            <p className="text-sm">
              <a href={`tel:${order.phone}`} className="hover:underline">
                {order.phone}
              </a>
            </p>
            <p className="mt-2 text-xs text-slate">
              {order.marketing_opt_in
                ? "Agreed to emails about new drops"
                : "Didn't sign up for marketing emails"}
            </p>
            {/* Their customer page: all their orders and a note about them. */}
            {order.customer && (
              <Link
                to={`/admin/customers/${order.customer}`}
                className="mt-3 inline-block text-sm font-medium hover:underline"
              >
                All orders from this customer →
              </Link>
            )}
          </Card>

          <Card title="Deliver to">
            <address className="text-sm not-italic">
              {order.customer_name}
              <br />
              {order.address_line1}
              {order.address_line2 && (
                <>
                  <br />
                  {order.address_line2}
                </>
              )}
              <br />
              {[order.city, order.postal_code].filter(Boolean).join(" ")}
              <br />
              {countryName(order.country)}
            </address>
          </Card>

          {(order.carrier || order.tracking_number) && (
            <Card title="Tracking">
              <p className="text-sm">
                {order.carrier}
                {order.carrier && order.tracking_number && " · "}
                <span className="font-mono">{order.tracking_number}</span>
              </p>
            </Card>
          )}

          <NoteCard order={order} onSaved={setOrder} />
        </div>
      </div>

      {asking && (
        <StepDialog
          order={order}
          step={asking}
          busy={busy}
          onCancel={() => setAsking(null)}
          onConfirm={(extra) => moveTo(asking, extra)}
        />
      )}
    </div>
  );
}

// "← Orders": back to the list.
function BackLink() {
  return (
    <Link to="/admin/orders" className="text-sm text-slate hover:text-ink">
      ← Orders
    </Link>
  );
}

// A white card with a small heading (also used by the customer page).
export function Card({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="admin-card">
      <h2 className="admin-label mb-3">{title}</h2>
      {children}
    </section>
  );
}

// The owner's private note about the order (customers never see it), saved with
// its own button.
function NoteCard({
  order,
  onSaved,
}: {
  order: Order;
  onSaved: (order: Order) => void;
}) {
  const [note, setNote] = useState(order.note);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");

  async function save() {
    setState("saving");
    try {
      onSaved(
        await api<Order>(`/orders/${order.id}/`, {
          method: "PATCH",
          body: { note },
        }),
      );
      setState("saved");
    } catch {
      setState("idle");
    }
  }

  return (
    <Card title="Private note">
      <textarea
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setState("idle");
        }}
        rows={3}
        placeholder="Only you can see this"
        aria-label="Private note"
        className="admin-input resize-y"
      />
      <div className="mt-2 flex items-center justify-end gap-3">
        {state === "saved" && <span className="text-sm text-slate">Saved</span>}
        <button
          type="button"
          onClick={save}
          disabled={state === "saving" || note === order.note}
          className="admin-btn-quiet"
        >
          {state === "saving" ? "Saving…" : "Save note"}
        </button>
      </div>
    </Card>
  );
}

// The small form shown before shipping (carrier and tracking number), cancelling or
// returning (a reason, and what happens to stock and money).
function StepDialog({
  order,
  step,
  busy,
  onCancel,
  onConfirm,
}: {
  order: Order;
  step: OrderStatus;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (extra: {
    carrier?: string;
    tracking_number?: string;
    note?: string;
  }) => void;
}) {
  const [carrier, setCarrier] = useState(order.carrier);
  const [tracking, setTracking] = useState(order.tracking_number);
  const [note, setNote] = useState("");

  // Escape closes the pop-up.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  function submit(e: FormEvent) {
    e.preventDefault();
    onConfirm(
      step === "shipped"
        ? { carrier, tracking_number: tracking, note }
        : { note },
    );
  }

  const paid = Boolean(order.paid_at);
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/30 px-4"
      onClick={onCancel}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="step-title"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="admin-card w-full max-w-md p-6"
      >
        <h2 id="step-title" className="text-lg font-semibold">
          {STEP_ACTIONS[step]}
        </h2>

        {/* Shipping: carrier and tracking number, both optional. The customer is
            emailed that their order is on its way, with these details. */}
        {step === "shipped" && (
          <>
            <label className="mt-4 block">
              <span className="admin-label mb-1.5">Carrier</span>
              <input
                className="admin-input"
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                placeholder="e.g. G4S, DHL, Sendy"
                maxLength={80}
                autoFocus
              />
            </label>
            <label className="mt-3 block">
              <span className="admin-label mb-1.5">Tracking number</span>
              <input
                className="admin-input"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                maxLength={80}
              />
            </label>
            <p className="mt-2 text-sm text-slate">
              {order.customer_name} gets an email that their order is on its
              way.
            </p>
          </>
        )}

        {/* Cancelling or returning: what happens to the stock and the money. */}
        {step !== "shipped" && (
          <p className="mt-2 text-sm text-slate">
            {paid
              ? "The pieces go back into stock. Refund the payment from your Paystack dashboard (Transactions)."
              : "This order was never paid, so there's nothing to refund."}
          </p>
        )}

        <label className="mt-4 block">
          <span className="admin-label mb-1.5">
            {step === "shipped" ? "Note (optional)" : "Reason (optional)"}
          </span>
          <input
            className="admin-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            autoFocus={step !== "shipped"}
          />
        </label>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="admin-btn-quiet">
            Back
          </button>
          <button
            type="submit"
            disabled={busy}
            className={step === "shipped" ? "admin-btn" : "admin-btn-danger"}
          >
            {busy ? "Saving…" : STEP_ACTIONS[step]}
          </button>
        </div>
      </form>
    </div>
  );
}
