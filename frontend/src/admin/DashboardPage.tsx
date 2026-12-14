// DashboardPage: the sales dashboard, at /admin/dashboard (the portal's home).
//
// One row of controls at the top: the period (7 days, 30 days, 90 days, 12 months)
// and "Customize", which shows or hides each section. The period applies to every
// figure below it, except the to-do list, which is always "right now".
// Money is in Kenyan shillings: what Paystack actually collected.
//
// Sections: sales summary, sales chart, to-do, best sellers, countries, payment
// methods. Which ones are hidden is remembered in this browser.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useLiveTick } from "../lib/live";
import { api, countryName, formatKes } from "./api";
import { SalesChart, type SalesPoint } from "./SalesChart";

// The figures the backend sends (see backend/orders/dashboard.py).
interface Totals {
  revenue_kes: number;
  orders: number;
  average_kes: number;
  items: number;
}
interface DashboardData {
  period: Period;
  granularity: "day" | "month";
  summary: Totals & { previous: Totals };
  series: SalesPoint[];
  todo: {
    to_pack: number;
    to_ship: number;
    low_stock_total: number;
    low_stock: {
      product_id: number;
      product: string;
      colorway: string;
      size: string;
      quantity: number;
    }[];
  };
  best_sellers: {
    product_id: number | null;
    name: string;
    units: number;
    revenue_kes: number;
  }[];
  top_variants: {
    name: string;
    colorway: string;
    size: string;
    units: number;
  }[];
  countries: { country: string; orders: number; revenue_kes: number }[];
  payment_methods: { channel: string; orders: number; revenue_kes: number }[];
}

// The periods to choose from, and how each is described next to a comparison.
type Period = "7d" | "30d" | "90d" | "12m";
const PERIODS: { value: Period; label: string; previous: string }[] = [
  { value: "7d", label: "7 days", previous: "previous 7 days" },
  { value: "30d", label: "30 days", previous: "previous 30 days" },
  { value: "90d", label: "90 days", previous: "previous 90 days" },
  { value: "12m", label: "12 months", previous: "previous 12 months" },
];

// The sections, in page order, with the names shown in "Customize".
const SECTIONS = [
  { key: "summary", label: "Sales summary" },
  { key: "chart", label: "Sales over time" },
  { key: "todo", label: "To do" },
  { key: "best", label: "Best sellers" },
  { key: "countries", label: "Where customers are" },
  { key: "payments", label: "Payment methods" },
] as const;
type SectionKey = (typeof SECTIONS)[number]["key"];

// Hidden sections are saved in this browser under this name.
const HIDDEN_KEY = "nsoro-admin-dashboard-hidden";
function loadHidden(): SectionKey[] {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
  } catch {
    return [];
  }
}

// How Paystack's payment channels are named for people.
const CHANNELS: Record<string, string> = {
  mobile_money: "M-Pesa",
  card: "Card",
};

export function DashboardPage() {
  const [period, setPeriod] = useState<Period>("30d");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState<SectionKey[]>(loadHidden);
  const [customizing, setCustomizing] = useState(false);

  // Goes up when the page may be out of date, which loads it again (see lib/live.ts).
  const tick = useLiveTick();

  // Load the figures whenever the period changes. While new figures load, the old
  // ones stay on screen, faded, so the page doesn't jump.
  useEffect(() => {
    let current = true;
    api<DashboardData>(`/dashboard/?period=${period}`)
      .then((d) => {
        if (!current) return;
        setData(d);
        setError("");
      })
      .catch((err) => current && setError(err.message))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [period, tick]);

  // Choose another period (the old figures fade until the new ones arrive).
  function choosePeriod(value: Period) {
    if (value === period) return;
    setLoading(true);
    setPeriod(value);
  }

  // Show or hide one section, and remember the choice.
  function toggle(key: SectionKey) {
    const next = hidden.includes(key)
      ? hidden.filter((k) => k !== key)
      : [...hidden, key];
    setHidden(next);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
  }
  const shows = (key: SectionKey) => !hidden.includes(key);
  const previousLabel = PERIODS.find((p) => p.value === period)!.previous;

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-bold uppercase [font-stretch:115%]">
        Dashboard
      </h1>

      {/* The one row of controls: period tabs, then Customize on the right. */}
      <div className="relative mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Period"
          className="flex flex-wrap gap-1"
        >
          {PERIODS.map((p) => (
            <button
              key={p.value}
              type="button"
              role="tab"
              aria-selected={period === p.value}
              onClick={() => choosePeriod(p.value)}
              className={`rounded-full px-3.5 py-1.5 text-sm ${
                period === p.value ? "bg-ink text-white" : "hover:bg-mist"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setCustomizing((open) => !open)}
          aria-expanded={customizing}
          className="admin-btn-quiet"
        >
          Customize
        </button>

        {/* The Customize panel: one switch per section. */}
        {customizing && (
          <CustomizePanel
            hidden={hidden}
            onToggle={toggle}
            onClose={() => setCustomizing(false)}
          />
        )}
      </div>

      {error && <p className="mt-4 text-[#b03a2e]">{error}</p>}
      {!data && !error && <p className="mt-6 text-slate">Loading figures…</p>}
      {hidden.length === SECTIONS.length && (
        <div className="admin-card mt-6 text-slate">
          Every section is hidden. Use Customize to show some again.
        </div>
      )}

      {data && (
        <div
          className={`mt-6 flex flex-col gap-6 transition-opacity duration-200 ${
            loading ? "opacity-50" : ""
          }`}
          aria-busy={loading}
        >
          {shows("summary") && (
            <Summary summary={data.summary} previousLabel={previousLabel} />
          )}

          {shows("chart") && (
            <Card title="Sales over time">
              <SalesChart points={data.series} granularity={data.granularity} />
            </Card>
          )}

          {shows("todo") && <ToDo todo={data.todo} />}

          {/* The two smaller sections side by side on wide screens. */}
          {(shows("best") || shows("countries") || shows("payments")) && (
            <div className="grid gap-6 md:grid-cols-2">
              {shows("best") && <BestSellers data={data} />}
              {(shows("countries") || shows("payments")) && (
                <div className="flex flex-col gap-6">
                  {shows("countries") && (
                    <Card title="Where customers are">
                      <RankedBars
                        empty="No sales in this period."
                        rows={data.countries.map((c) => ({
                          key: c.country,
                          label:
                            c.country === "other"
                              ? "Other countries"
                              : countryName(c.country),
                          detail: `${c.orders} ${c.orders === 1 ? "order" : "orders"}`,
                          value: c.revenue_kes,
                          valueLabel: formatKes(c.revenue_kes),
                        }))}
                      />
                    </Card>
                  )}
                  {shows("payments") && (
                    <Card title="Payment methods">
                      <RankedBars
                        empty="No sales in this period."
                        rows={data.payment_methods.map((m) => ({
                          key: m.channel,
                          label: CHANNELS[m.channel] ?? m.channel,
                          detail: `${m.orders} ${m.orders === 1 ? "order" : "orders"}`,
                          value: m.revenue_kes,
                          valueLabel: formatKes(m.revenue_kes),
                        }))}
                      />
                    </Card>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// A white card with a small heading.
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="admin-card">
      <h2 className="admin-label mb-4">{title}</h2>
      {children}
    </section>
  );
}

// The Customize panel: a switch for each section. Escape or Done closes it.
function CustomizePanel({
  hidden,
  onToggle,
  onClose,
}: {
  hidden: SectionKey[];
  onToggle: (key: SectionKey) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label="Customize the dashboard"
      className="admin-card absolute top-full right-0 z-30 mt-2 w-64 p-4 shadow-lg"
    >
      <p className="admin-label mb-3">Show on the dashboard</p>
      <ul className="flex flex-col gap-2.5">
        {SECTIONS.map((section) => (
          <li key={section.key}>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={!hidden.includes(section.key)}
                onChange={() => onToggle(section.key)}
                className="size-4 accent-ink"
              />
              {section.label}
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={onClose} className="admin-btn-quiet">
          Done
        </button>
      </div>
    </div>
  );
}

// The sales summary: the period's revenue as the headline figure, then orders,
// average order and pieces sold, each compared with the period before.
function Summary({
  summary,
  previousLabel,
}: {
  summary: DashboardData["summary"];
  previousLabel: string;
}) {
  const previous = summary.previous;
  return (
    <section className="admin-card">
      <h2 className="admin-label">Sales</h2>
      <p className="mt-2 text-5xl font-semibold tracking-tight">
        {formatKes(summary.revenue_kes)}
      </p>
      <Change
        now={summary.revenue_kes}
        before={previous.revenue_kes}
        against={previousLabel}
      />

      {/* The three smaller figures. */}
      <dl className="mt-6 grid gap-4 border-t border-mist pt-5 sm:grid-cols-3">
        <Stat label="Orders" value={summary.orders.toLocaleString("en-US")}>
          <Change now={summary.orders} before={previous.orders} />
        </Stat>
        <Stat label="Average order" value={formatKes(summary.average_kes)}>
          <Change now={summary.average_kes} before={previous.average_kes} />
        </Stat>
        <Stat label="Pieces sold" value={summary.items.toLocaleString("en-US")}>
          <Change now={summary.items} before={previous.items} />
        </Stat>
      </dl>
    </section>
  );
}

// One small figure with its label and its change.
function Stat({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-sm text-slate">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
      <dd>{children}</dd>
    </div>
  );
}

// How a figure changed against the period before: "▲ 12% vs previous 30 days" in
// green, "▼ 5%" in red, "No change", or "New" when the period before had nothing.
// The arrow and words carry the meaning, so it never relies on colour alone.
function Change({
  now,
  before,
  against,
}: {
  now: number;
  before: number;
  against?: string;
}) {
  const suffix = against ? ` vs ${against}` : "";
  // Nothing in the period before, so there's no percentage to give.
  if (!before) {
    return (
      <p className="mt-1 text-sm text-slate">
        {now ? `None in the ${against ?? "period before"}` : "—"}
      </p>
    );
  }
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) {
    return <p className="mt-1 text-sm text-slate">No change{suffix}</p>;
  }
  const up = percent > 0;
  return (
    <p className="mt-1 text-sm">
      <span className={up ? "text-[#1e7a3c]" : "text-[#b03a2e]"}>
        {up ? "▲" : "▼"} {Math.abs(percent)}%
      </span>
      <span className="text-slate">{suffix}</span>
    </p>
  );
}

// To do, right now: orders to pack and to ship (each links to that list), and
// sizes running low or sold out (each links to its product).
function ToDo({ todo }: { todo: DashboardData["todo"] }) {
  return (
    <Card title="To do">
      <div className="grid gap-3 sm:grid-cols-2">
        <TaskLink
          to="/admin/orders?status=paid"
          count={todo.to_pack}
          label={todo.to_pack === 1 ? "order to pack" : "orders to pack"}
        />
        <TaskLink
          to="/admin/orders?status=packed"
          count={todo.to_ship}
          label={todo.to_ship === 1 ? "order to ship" : "orders to ship"}
        />
      </div>

      <h3 className="mt-6 mb-2 text-sm font-medium">
        Low stock
        {todo.low_stock_total > 0 && (
          <span className="ml-2 font-mono text-xs text-slate">
            {todo.low_stock_total}
          </span>
        )}
      </h3>
      {todo.low_stock.length === 0 ? (
        <p className="text-sm text-slate">
          Every size on sale has more than 3 left.
        </p>
      ) : (
        <ul className="divide-y divide-mist">
          {todo.low_stock.map((row) => (
            <li key={`${row.product_id}-${row.colorway}-${row.size}`}>
              <Link
                to={`/admin/products/${row.product_id}`}
                className="flex items-center justify-between gap-3 py-2 text-sm hover:underline"
              >
                <span className="min-w-0 truncate">
                  {row.product} · {row.colorway}
                  {row.size ? ` · ${row.size}` : ""}
                </span>
                <span
                  className={`shrink-0 ${
                    row.quantity === 0 ? "text-[#b03a2e]" : "text-[#9a6400]"
                  }`}
                >
                  {row.quantity === 0 ? "Sold out" : `${row.quantity} left`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {todo.low_stock_total > todo.low_stock.length && (
        <p className="mt-2 text-sm text-slate">
          And {todo.low_stock_total - todo.low_stock.length} more.
        </p>
      )}
    </Card>
  );
}

// A to-do figure that opens the matching orders list.
function TaskLink({
  to,
  count,
  label,
}: {
  to: string;
  count: number;
  label: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-baseline gap-2 rounded-xl border border-mist px-4 py-3 hover:border-ink"
    >
      <span className="text-2xl font-semibold">{count}</span>
      <span className="text-sm text-slate">{label}</span>
      <span className="ml-auto text-slate" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

// Best sellers: products by pieces sold, then the most popular colour and size
// combinations.
function BestSellers({ data }: { data: DashboardData }) {
  return (
    <Card title="Best sellers">
      <RankedBars
        empty="No sales in this period."
        rows={data.best_sellers.map((p) => ({
          key: `${p.product_id}-${p.name}`,
          label: p.name,
          detail: formatKes(p.revenue_kes),
          value: p.units,
          valueLabel: `${p.units} sold`,
          to: p.product_id ? `/admin/products/${p.product_id}` : undefined,
        }))}
      />
      {data.top_variants.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 text-sm font-medium">
            Most popular colour and size
          </h3>
          <ol className="divide-y divide-mist text-sm">
            {data.top_variants.map((v) => (
              <li
                key={`${v.name}-${v.colorway}-${v.size}`}
                className="flex justify-between gap-3 py-2"
              >
                <span className="min-w-0 truncate">
                  {v.name} · {v.colorway}
                  {v.size ? ` · ${v.size}` : ""}
                </span>
                <span className="shrink-0 text-slate">{v.units} sold</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  );
}

// A ranked list with a bar under each row: biggest first, one colour (the bars
// compare sizes; the names say what each row is). The value sits at the end of the
// row, so it's readable without hovering.
interface RankedRow {
  key: string;
  label: string;
  detail: string;
  value: number;
  valueLabel: string;
  to?: string;
}
function RankedBars({ rows, empty }: { rows: RankedRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-slate">{empty}</p>;
  const largest = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="flex flex-col gap-3.5">
      {rows.map((row) => {
        const name = row.to ? (
          <Link to={row.to} className="truncate font-medium hover:underline">
            {row.label}
          </Link>
        ) : (
          <span className="truncate font-medium">{row.label}</span>
        );
        return (
          <li key={row.key} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-2">
                {name}
                <span className="shrink-0 text-xs text-slate">
                  {row.detail}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{row.valueLabel}</span>
            </div>
            {/* The bar: square at its start, 4px rounded at its end. */}
            <div
              className="mt-1.5 h-2 rounded-r bg-ink"
              style={{ width: `${Math.max((row.value / largest) * 100, 1)}%` }}
              aria-hidden="true"
            />
          </li>
        );
      })}
    </ul>
  );
}
