// SizeChart: the frosted pop-up with a product's measurements per size.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Product } from "../data/products";
import { CloseIcon, SwipeIcon } from "./icons";

interface Props {
  product: Product;
  onClose: () => void;
}

export function SizeChart({ product, onClose }: Props) {
  // The box around the table that scrolls sideways on narrow screens.
  const scrollerRef = useRef<HTMLDivElement>(null);
  // Whether the table is wider than the screen (so there is more to swipe to).
  const [overflows, setOverflows] = useState(false);
  // Whether the shopper has swiped all the way to the right end.
  const [atEnd, setAtEnd] = useState(false);

  // Close with the Escape key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Work out whether the table is cut off and whether we have reached its end.
  // The 2px of slack stops rounding on high-density screens counting as "more".
  const measure = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setOverflows(el.scrollWidth > el.clientWidth + 2);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
  }, []);

  // Re-measure when the pop-up opens and whenever its size changes
  // (e.g. the phone is turned sideways). ResizeObserver only fires on real size
  // changes, so it costs nothing while the shopper is just looking.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // Nothing to show if this product has no chart (e.g. one-size items).
  if (!product.sizeChart) return null;

  // The hint shows only while there is still more of the table to the right.
  const showHint = overflows && !atEnd;

  return (
    <div className="fixed inset-0 z-40 grid place-items-center p-4">
      {/* Frosted layer over the page; clicking it closes the chart. */}
      <div
        className="absolute inset-0 bg-black/20 backdrop-blur-[3px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* The chart card. min-w-0 stops the card stretching to the table's full
          width on phones (which pushed it off the screen); the table scrolls
          inside it instead. */}
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`${product.name} size chart`}
        className="glass relative w-full max-w-3xl min-w-0 rounded-2xl p-5 sm:p-8"
      >
        {/* Title and close button. The title may wrap, the button never shrinks. */}
        <div className="mb-6 flex items-center justify-between gap-4">
          <h2 className="min-w-0 text-xl font-bold uppercase [font-stretch:115%]">
            {product.name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close size chart"
            className="shrink-0"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Swipe hint: only on screens too narrow for the whole table. It hides
            once the shopper reaches the end of the table. */}
        {overflows && (
          <p
            className={`mb-3 flex items-center gap-2 font-mono text-xs uppercase transition-opacity duration-300 ${
              showHint ? "opacity-80" : "opacity-0"
            }`}
            aria-hidden={!showHint}
          >
            <span className="swipe-hint-icon">
              <SwipeIcon />
            </span>
            Swipe to see all sizes
          </p>
        )}

        {/* The table wrapper. It scrolls sideways on narrow phones instead of
            squashing, and the right edge fades out while more is hidden. */}
        <div>
          <div
            ref={scrollerRef}
            onScroll={measure}
            className={`overflow-x-auto overscroll-x-contain ${showHint ? "swipe-fade" : ""}`}
            tabIndex={overflows ? 0 : undefined}
            aria-label={overflows ? "Size chart, scrolls sideways" : undefined}
            role={overflows ? "region" : undefined}
          >
            <table className="w-full border-collapse font-mono text-sm uppercase">
              {/* Size names across the top. */}
              <thead>
                <tr>
                  <td className="border-0" />
                  {product.sizes.map((size) => (
                    <th
                      key={size}
                      scope="col"
                      className="border border-current/50 px-3 py-3 font-medium"
                    >
                      {size}
                    </th>
                  ))}
                </tr>
              </thead>
              {/* One row per measurement. */}
              <tbody>
                {product.sizeChart.map((row) => (
                  <tr key={row.label}>
                    <th
                      scope="row"
                      className="border border-current/50 px-3 py-3 text-left font-medium"
                    >
                      {row.label}
                    </th>
                    {row.values.map((value, i) => (
                      <td
                        key={i}
                        className="border border-current/50 px-3 py-3 text-center whitespace-nowrap"
                      >
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-4 text-sm opacity-80">
          Measurements are taken with the garment lying flat.
        </p>
      </section>
    </div>
  );
}
