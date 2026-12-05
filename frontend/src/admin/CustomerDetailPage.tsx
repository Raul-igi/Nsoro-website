// CustomerDetailPage: one customer. Their contact details, whether they agreed to
// marketing emails, their figures (orders, money spent, first and last order), every
// order they placed, and a private note only the owner can see.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import {
  api,
  countryName,
  formatDate,
  formatDay,
  formatKes,
  type Customer,
} from "./api";
import { Card } from "./OrderDetailPage";
import { OrderBadge } from "./OrdersPage";

export function CustomerDetailPage() {
  const { id } = useParams();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [error, setError] = useState("");

  // Load the customer when the page opens (or when another customer is opened).
  useEffect(() => {
    let current = true;
    api<Customer>(`/customers/${id}/`)
      .then((c) => current && setCustomer(c))
      .catch((err) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [id]);

  if (error) {
    return (
      <div className="mx-auto max-w-5xl">
        <BackLink />
        <p className="mt-6 text-[#b03a2e]">{error}</p>
      </div>
    );
  }
  if (!customer) {
    return (
      <div className="mx-auto max-w-5xl">
        <BackLink />
        <p className="mt-6 text-slate">Loading customer…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink />
      <h1 className="mt-3 text-3xl font-bold uppercase [font-stretch:115%] break-words">
        {customer.name || customer.email}
      </h1>
      <p className="mt-1 text-sm text-slate">
        Customer since {formatDay(customer.first_order)}
      </p>

      {/* Their figures in a row (two by two on phones). */}
      <dl className="admin-card mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Figure label="Orders" value={String(customer.orders)} />
        <Figure label="Spent" value={formatKes(customer.spent_kes)} />
        <Figure label="First order" value={formatDay(customer.first_order)} />
        <Figure label="Last order" value={formatDay(customer.last_order)} />
      </dl>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        {/* LEFT: their orders, newest first. */}
        <Card title="Orders">
          <ul className="-mx-5 -mb-5">
            {customer.order_list.map((order) => (
              <li key={order.id} className="border-t border-mist">
                <Link
                  to={`/admin/orders/${order.id}`}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-paper sm:grid-cols-[110px_1fr_auto]"
                >
                  <span>
                    <span className="block font-mono text-sm font-medium">
                      {order.number}
                    </span>
                    <span className="block text-xs text-slate">
                      {formatDate(order.created_at)}
                    </span>
                  </span>
                  <span className="text-sm">
                    {order.item_count}{" "}
                    {order.item_count === 1 ? "item" : "items"} ·{" "}
                    {formatKes(order.total_kes)}
                  </span>
                  <span className="col-span-2 sm:col-span-1">
                    <OrderBadge status={order.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        {/* RIGHT: contact details, then the private note. */}
        <div className="flex flex-col gap-6">
          <Card title="Contact">
            <p className="text-sm break-all">
              <a href={`mailto:${customer.email}`} className="hover:underline">
                {customer.email}
              </a>
            </p>
            {customer.phone && (
              <p className="text-sm">
                <a href={`tel:${customer.phone}`} className="hover:underline">
                  {customer.phone}
                </a>
              </p>
            )}
            {customer.country && (
              <p className="text-sm">{countryName(customer.country)}</p>
            )}
            <p className="mt-2 text-xs text-slate">
              {customer.subscribed
                ? "Agreed to emails about new drops"
                : "Didn't sign up for marketing emails"}
            </p>
          </Card>

          <NoteCard customer={customer} onSaved={setCustomer} />
        </div>
      </div>
    </div>
  );
}

// "← Customers": back to the list.
function BackLink() {
  return (
    <Link to="/admin/customers" className="text-sm text-slate hover:text-ink">
      ← Customers
    </Link>
  );
}

// One figure: a small label above a value.
function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-slate">{label}</dt>
      <dd className="mt-1 truncate text-lg font-semibold tabular-nums">
        {value}
      </dd>
    </div>
  );
}

// The owner's private note about the customer (they never see it), e.g. "prefers
// size M", saved with its own button. Works like the note on an order.
function NoteCard({
  customer,
  onSaved,
}: {
  customer: Customer;
  onSaved: (customer: Customer) => void;
}) {
  const [note, setNote] = useState(customer.note);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");

  async function save() {
    setState("saving");
    try {
      onSaved(
        await api<Customer>(`/customers/${customer.id}/`, {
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
        rows={4}
        placeholder="Only you can see this, e.g. prefers size M"
        aria-label="Private note"
        className="admin-input resize-y"
      />
      <div className="mt-2 flex items-center justify-end gap-3">
        {state === "saved" && <span className="text-sm text-slate">Saved</span>}
        <button
          type="button"
          onClick={save}
          disabled={state === "saving" || note === customer.note}
          className="admin-btn-quiet"
        >
          {state === "saving" ? "Saving…" : "Save note"}
        </button>
      </div>
    </Card>
  );
}
