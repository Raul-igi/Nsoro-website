// OrdersPage: every order in a table, newest first, with filter tabs for each step
// (with how many orders are in it) and a search box. Clicking an order opens it.
// "All" leaves out orders still awaiting payment (unfinished checkouts); they have
// their own tab at the end.
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import {
  api,
  countryName,
  formatDate,
  formatKes,
  formatUsd,
  ORDER_STATUS_LABELS,
  type OrderPage,
  type OrderStatus,
  type OrderSummary,
} from "./api";

// The filter tabs above the table, in the order work flows.
const FILTERS: { value: OrderStatus | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "paid", label: "To pack" },
  { value: "packed", label: "Packed" },
  { value: "shipped", label: "Shipped" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "returned", label: "Returned" },
  { value: "pending", label: "Awaiting payment" },
];

export function OrdersPage() {
  // The tab to start on can come from the address, e.g. /admin/orders?status=paid
  // (the dashboard's to-do links use this).
  const [params] = useSearchParams();
  const [filter, setFilter] = useState<OrderStatus | "">(() => {
    const wanted = params.get("status") ?? "";
    return FILTERS.some((f) => f.value === wanted)
      ? (wanted as OrderStatus | "")
      : "";
  });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<OrderPage | null>(null);
  const [error, setError] = useState("");

  // Load the list whenever the filter or search changes. Typing waits a moment
  // (250 ms) before asking, so the backend isn't asked on every key press.
  useEffect(() => {
    const params = new URLSearchParams();
    if (filter) params.set("status", filter);
    if (search.trim()) params.set("q", search.trim());
    let current = true;
    const timer = setTimeout(() => {
      api<OrderPage>(`/orders/?${params}`)
        .then((p) => current && setPage(p))
        .catch((err) => current && setError(err.message));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [filter, search]);

  const orders = page?.results ?? null;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-bold uppercase [font-stretch:115%]">
        Orders
      </h1>

      {/* Filter tabs (each with its count, when there are any) and the search box. */}
      <div className="mt-6 flex flex-col gap-3">
        <div
          role="tablist"
          aria-label="Show orders"
          className="flex flex-wrap gap-1"
        >
          {FILTERS.map((f) => {
            const count = f.value ? page?.counts[f.value] : undefined;
            return (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={`rounded-full px-3.5 py-1.5 text-sm ${
                  filter === f.value ? "bg-ink text-white" : "hover:bg-mist"
                }`}
              >
                {f.label}
                {count ? (
                  <span className="ml-1.5 font-mono text-xs opacity-70">
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by order number, name, email or phone"
          aria-label="Search orders"
          className="admin-input max-w-md"
        />
      </div>

      {error && <p className="mt-4 text-[#b03a2e]">{error}</p>}

      {/* The table (on phones, each order becomes a stacked card). */}
      <div className="admin-card mt-4 overflow-hidden p-0">
        {/* Column titles, on larger screens only. */}
        <div className="hidden grid-cols-[110px_1fr_70px_140px_150px] items-center gap-4 border-b border-mist px-4 py-3 sm:grid">
          <span className="admin-label">Order</span>
          <span className="admin-label">Customer</span>
          <span className="admin-label">Items</span>
          <span className="admin-label">Total</span>
          <span className="admin-label">Status</span>
        </div>

        {orders === null && !error && (
          <p className="p-6 text-slate">Loading orders…</p>
        )}
        {orders?.length === 0 && (
          <p className="p-6 text-slate">
            {search || filter
              ? "No orders match."
              : "No orders yet. They'll appear here as soon as a customer pays."}
          </p>
        )}

        <ul>
          {orders?.map((o) => (
            <OrderRow key={o.id} order={o} />
          ))}
        </ul>
      </div>
    </div>
  );
}

// One order in the list: number and date, customer, items, total, status.
function OrderRow({ order }: { order: OrderSummary }) {
  return (
    <li className="border-b border-mist last:border-b-0">
      <Link
        to={`/admin/orders/${order.id}`}
        className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:grid-cols-[110px_1fr_70px_140px_150px]"
      >
        <span>
          <span className="block font-mono text-sm font-medium">
            {order.number}
          </span>
          <span className="block text-xs text-slate">
            {formatDate(order.created_at)}
          </span>
        </span>
        <span className="order-first col-span-2 min-w-0 sm:order-none sm:col-span-1">
          <span className="block truncate font-medium">
            {order.customer_name}
          </span>
          <span className="block truncate text-sm text-slate">
            {order.email} · {countryName(order.country)}
          </span>
        </span>
        <span className="hidden text-sm sm:block">{order.item_count}</span>
        <span className="text-sm">
          <span className="block">{formatUsd(order.total_usd)}</span>
          <span className="block text-xs text-slate">
            {formatKes(order.total_kes)}
          </span>
        </span>
        <span>
          <OrderBadge status={order.status} />
        </span>
      </Link>
    </li>
  );
}

// The coloured badge showing which step an order is at.
export function OrderBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`admin-status admin-status--${status}`}>
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}
