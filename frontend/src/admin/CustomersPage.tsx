// CustomersPage: everyone who has ordered, one row per email address, with how many
// orders they placed and how much they spent. A search box, an "agreed to emails"
// filter, a sort choice, and a button to download the list as a spreadsheet file.
// Clicking a customer opens their page (orders and a private note).
import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  api,
  countryName,
  formatDay,
  formatKes,
  type CustomerPage,
  type CustomerSummary,
} from "./api";

// The filter tabs: everyone, or only those who agreed to marketing emails.
const FILTERS = [
  { value: false, label: "All" },
  { value: true, label: "Agreed to emails" },
];

// The ways to sort the list.
const SORTS = [
  { value: "recent", label: "Latest order" },
  { value: "spent", label: "Most spent" },
  { value: "orders", label: "Most orders" },
];

export function CustomersPage() {
  const [subscribed, setSubscribed] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CustomerPage | null>(null);
  const [customers, setCustomers] = useState<CustomerSummary[] | null>(null);
  const [error, setError] = useState("");

  // The search, filter and sort as address settings, shared by the list and the
  // download link (so the file holds exactly what's on screen).
  const params = new URLSearchParams();
  if (search.trim()) params.set("q", search.trim());
  if (subscribed) params.set("subscribed", "1");
  if (sort !== "recent") params.set("sort", sort);
  const query = params.toString();

  // Load the list whenever the search, filter or sort changes (starting again from
  // page 1), or when "Show more" asks for the next page. Typing waits a moment (250 ms)
  // before asking, so the backend isn't asked on every key press.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      api<CustomerPage>(`/customers/?${query}${query ? "&" : ""}page=${page}`)
        .then((p) => {
          if (!current) return;
          setData(p);
          setCustomers((before) =>
            page === 1 ? p.results : [...(before ?? []), ...p.results],
          );
        })
        .catch((err) => current && setError(err.message));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, page]);

  // Changing the search, filter or sort starts the list again from the top.
  function narrow(change: () => void) {
    change();
    setPage(1);
  }

  return (
    <div className="mx-auto max-w-5xl">
      {/* Title, the totals, and the download button. */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold uppercase [font-stretch:115%]">
            Customers
          </h1>
          {data && (
            <p className="mt-1 text-sm text-slate">
              {data.total} {data.total === 1 ? "customer" : "customers"} ·{" "}
              {data.subscribed_total} agreed to marketing emails
            </p>
          )}
        </div>
        <a
          href={`/api/admin/customers/export/${query ? `?${query}` : ""}`}
          download
          className="admin-btn-quiet"
        >
          Download list (CSV)
        </a>
      </div>

      {/* Filter tabs, search box and sort choice. */}
      <div className="mt-6 flex flex-col gap-3">
        <div
          role="tablist"
          aria-label="Show customers"
          className="flex flex-wrap gap-1"
        >
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              role="tab"
              aria-selected={subscribed === f.value}
              onClick={() => narrow(() => setSubscribed(f.value))}
              className={`rounded-full px-3.5 py-1.5 text-sm ${
                subscribed === f.value ? "bg-ink text-white" : "hover:bg-mist"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="search"
            value={search}
            onChange={(e) => narrow(() => setSearch(e.target.value))}
            placeholder="Search by name, email, phone or order number"
            aria-label="Search customers"
            className="admin-input sm:max-w-md"
          />
          <label className="flex items-center gap-2 text-sm sm:ml-auto">
            <span className="shrink-0 text-slate">Sort by</span>
            <select
              value={sort}
              onChange={(e) => narrow(() => setSort(e.target.value))}
              className="admin-input w-auto"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {error && <p className="mt-4 text-[#b03a2e]">{error}</p>}

      {/* The table (on phones, each customer becomes a stacked card). */}
      <div className="admin-card mt-4 overflow-hidden p-0">
        {/* Column titles, on larger screens only. */}
        <div className="hidden grid-cols-[1fr_80px_150px_120px] items-center gap-4 border-b border-mist px-4 py-3 sm:grid">
          <span className="admin-label">Customer</span>
          <span className="admin-label">Orders</span>
          <span className="admin-label">Spent</span>
          <span className="admin-label">Last order</span>
        </div>

        {customers === null && !error && (
          <p className="p-6 text-slate">Loading customers…</p>
        )}
        {customers?.length === 0 && (
          <p className="p-6 text-slate">
            {search || subscribed
              ? "No customers match."
              : "No customers yet. Everyone who pays for an order will appear here."}
          </p>
        )}

        <ul>
          {customers?.map((c) => (
            <CustomerRow key={c.id} customer={c} />
          ))}
        </ul>
      </div>

      {/* More than 50 customers: load the next 50 below. */}
      {data?.next && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            className="admin-btn-quiet"
          >
            Show more
          </button>
        </div>
      )}
    </div>
  );
}

// One customer in the list: name, email and country, orders, money spent, last order.
function CustomerRow({ customer }: { customer: CustomerSummary }) {
  return (
    <li className="border-b border-mist last:border-b-0">
      <Link
        to={`/admin/customers/${customer.id}`}
        className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-paper sm:grid-cols-[1fr_80px_150px_120px]"
      >
        <span className="col-span-2 min-w-0 sm:col-span-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-medium">
              {customer.name || customer.email}
            </span>
            {customer.subscribed && (
              <span className="admin-status admin-status--published shrink-0">
                Emails
              </span>
            )}
          </span>
          <span className="block truncate text-sm text-slate">
            {customer.email}
            {customer.country && ` · ${countryName(customer.country)}`}
          </span>
        </span>
        <span className="text-sm text-slate sm:text-ink">
          {customer.orders} {customer.orders === 1 ? "order" : "orders"}
        </span>
        <span className="text-right text-sm sm:text-left">
          {formatKes(customer.spent_kes)}
        </span>
        <span className="hidden text-sm text-slate sm:block">
          {formatDay(customer.last_order)}
        </span>
      </Link>
    </li>
  );
}
