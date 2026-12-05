// SalesChart: money taken per day (or per month), as thin columns.
//
// Drawn by hand in SVG (no chart library, so the portal stays light):
// - one series, one colour (ink); thin columns, 4px rounded tops, square at the
//   bottom, with a 2px gap between neighbours;
// - faint hairline gridlines and a few round axis values (e.g. 0 / 20K / 40K);
// - hovering or tabbing to a column shows its date, money and number of orders;
// - "Show as table" lists every value, so nothing depends on hovering.
import { useEffect, useRef, useState } from "react";
import { formatKes } from "./api";

// One day (or month) of sales, as the backend sends it.
export interface SalesPoint {
  date: string; // "2026-12-05" (the 1st of the month for monthly figures)
  revenue_kes: number;
  orders: number;
}

// The chart's fixed measurements, in pixels.
const HEIGHT = 220;
const LEFT = 44; // room for the axis values
const BOTTOM = 26; // room for the dates
const TOP = 8;
const MAX_BAR = 24;
const GAP = 2;

// Axis values written short: 0, 500, 20K, 1.2M.
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

// Dates written short: "5 Dec" for days, "Dec" for months; and in full for the
// tooltip and table: "Sat 5 Dec" or "December 2026".
const dayShort = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
});
const dayLong = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const monthShort = new Intl.DateTimeFormat("en-GB", { month: "short" });
const monthLong = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
});

// Read "2026-12-05" as a calendar date (at noon, so no time zone can shift the day).
const asDate = (iso: string) => new Date(`${iso}T12:00:00`);

// A round top for the axis, and the step between its lines: e.g. a best day of
// 37,000 gives a top of 40,000 in steps of 10,000.
function niceScale(largest: number) {
  if (largest <= 0) return { top: 1000, step: 250 };
  const rough = largest / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ??
    10 * power;
  return { top: Math.ceil(largest / step) * step, step };
}

// The outline of one column: square at the bottom, 4px rounded corners on top.
function columnPath(x: number, y: number, width: number, height: number) {
  const r = Math.min(4, width / 2, height);
  const bottom = y + height;
  return `M${x},${bottom} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${bottom} Z`;
}

export function SalesChart({
  points,
  granularity,
}: {
  points: SalesPoint[];
  granularity: "day" | "month";
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  // Measure the space the chart has, and again whenever it changes size.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [asTable]);

  const monthly = granularity === "month";
  const shortDate = (iso: string) =>
    (monthly ? monthShort : dayShort).format(asDate(iso));
  const longDate = (iso: string) =>
    (monthly ? monthLong : dayLong).format(asDate(iso));
  const noSales = points.every((p) => p.revenue_kes === 0);

  // The table view: every value in rows.
  if (asTable) {
    return (
      <div>
        <ViewSwitch asTable onChange={setAsTable} />
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-mist text-left">
                <th className="admin-label py-2">
                  {monthly ? "Month" : "Day"}
                </th>
                <th className="admin-label py-2 text-right">Sales</th>
                <th className="admin-label py-2 text-right">Orders</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {points.map((p) => (
                <tr key={p.date} className="border-b border-mist">
                  <td className="py-1.5">{longDate(p.date)}</td>
                  <td className="py-1.5 text-right">
                    {formatKes(p.revenue_kes)}
                  </td>
                  <td className="py-1.5 text-right">{p.orders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Sizes: the drawing area, each column's slot, and the column's own width.
  const plotWidth = Math.max(width - LEFT, 0);
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const slot = points.length ? plotWidth / points.length : 0;
  const barWidth = Math.max(Math.min(MAX_BAR, slot - GAP), 1);
  const { top, step } = niceScale(
    Math.max(...points.map((p) => p.revenue_kes)),
  );
  const yFor = (value: number) => TOP + plotHeight - (value / top) * plotHeight;
  const ticks = Array.from(
    { length: Math.round(top / step) + 1 },
    (_, i) => i * step,
  );

  // Show about one date label per 70px, always including the first and last.
  const every = Math.max(
    1,
    Math.ceil(points.length / Math.max(plotWidth / 70, 1)),
  );
  const labelled = (i: number) =>
    i === 0 ||
    i === points.length - 1 ||
    (i % every === 0 && points.length - 1 - i >= every);

  const hovered = active !== null ? points[active] : null;

  return (
    <div>
      <ViewSwitch asTable={false} onChange={setAsTable} />
      <div
        ref={frame}
        className="relative"
        onPointerLeave={() => setActive(null)}
      >
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Sales per ${monthly ? "month" : "day"}, in Kenyan shillings`}
            className="block overflow-visible"
          >
            {/* Gridlines with their values on the left. */}
            {ticks.map((value) => (
              <g key={value}>
                <line
                  x1={LEFT}
                  x2={width}
                  y1={yFor(value)}
                  y2={yFor(value)}
                  stroke="var(--color-mist)"
                  strokeWidth={1}
                />
                <text
                  x={LEFT - 8}
                  y={yFor(value)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-slate font-mono text-[0.6875rem] tabular-nums"
                >
                  {compact.format(value)}
                </text>
              </g>
            ))}

            {/* One column per day/month, centred in its slot. */}
            {points.map((p, i) => {
              const height = (p.revenue_kes / top) * plotHeight;
              const x = LEFT + i * slot + (slot - barWidth) / 2;
              return (
                height > 0 && (
                  <path
                    key={p.date}
                    d={columnPath(x, yFor(p.revenue_kes), barWidth, height)}
                    fill={
                      active === i ? "var(--color-slate)" : "var(--color-ink)"
                    }
                  />
                )
              );
            })}

            {/* Dates under the columns. */}
            {points.map(
              (p, i) =>
                labelled(i) && (
                  <text
                    key={p.date}
                    x={LEFT + i * slot + slot / 2}
                    y={HEIGHT - 8}
                    textAnchor={
                      i === 0
                        ? "start"
                        : i === points.length - 1
                          ? "end"
                          : "middle"
                    }
                    className="fill-slate font-mono text-[0.6875rem]"
                  >
                    {shortDate(p.date)}
                  </text>
                ),
            )}

            {/* Hover and keyboard targets: the whole height of each slot (much easier
                to hit than a thin column). Each can be reached with Tab and names its
                own date and values for screen readers. */}
            {points.map((p, i) => (
              <rect
                key={p.date}
                x={LEFT + i * slot}
                y={TOP}
                width={slot}
                height={plotHeight}
                fill="transparent"
                tabIndex={0}
                aria-label={`${longDate(p.date)}: ${formatKes(p.revenue_kes)}, ${p.orders} ${p.orders === 1 ? "order" : "orders"}`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className="outline-none"
              />
            ))}
          </svg>
        )}

        {/* The tooltip: the money first and boldest, then the date and orders. It
            sits above the hovered column, kept inside the chart's edges. */}
        {hovered && active !== null && (
          <div
            className="pointer-events-none absolute z-10 rounded-lg border border-mist bg-white px-3 py-2 text-sm shadow-md"
            style={{
              left: Math.min(
                Math.max(LEFT + active * slot + slot / 2 - 80, 0),
                Math.max(width - 160, 0),
              ),
              top: Math.max(yFor(hovered.revenue_kes) - 70, 0),
              width: 160,
            }}
          >
            <p className="font-semibold">{formatKes(hovered.revenue_kes)}</p>
            <p className="text-slate">
              {longDate(hovered.date)} · {hovered.orders}{" "}
              {hovered.orders === 1 ? "order" : "orders"}
            </p>
          </div>
        )}

        {noSales && (
          <p className="pointer-events-none absolute inset-x-0 top-1/3 text-center text-sm text-slate">
            No sales in this period yet.
          </p>
        )}
      </div>
    </div>
  );
}

// The small "Show as table" / "Show as chart" switch above the chart.
function ViewSwitch({
  asTable,
  onChange,
}: {
  asTable: boolean;
  onChange: (asTable: boolean) => void;
}) {
  return (
    <div className="-mt-10 mb-4 flex justify-end">
      <button
        type="button"
        onClick={() => onChange(!asTable)}
        className="text-sm text-slate hover:text-ink"
      >
        {asTable ? "Show as chart" : "Show as table"}
      </button>
    </div>
  );
}
