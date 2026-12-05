// CheckoutCompletePage: where Paystack sends customers back after paying, at
// /checkout/complete?reference=... (Paystack adds the payment reference).
//
// It asks the backend to confirm the payment with Paystack, then shows one of:
// - paid: thank you, the order number and what was bought (and the bag is emptied);
// - still waiting: M-Pesa payments can take a moment, so it checks again a few times;
// - didn't go through: the bag is still saved, with a link back to checkout.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useCart } from "../store/cart";
import { formatIn, usePrice } from "../store/currency";
import { CheckoutHeader } from "./CheckoutPage";

// The order as the backend sends it to this page.
interface ConfirmedOrder {
  number: string;
  paymentState: "paid" | "pending" | "failed";
  email: string;
  firstName: string;
  items: {
    name: string;
    colorway: string;
    size: string;
    quantity: number;
    price: number;
    image: string;
  }[];
  shippingName: string;
  subtotal: number;
  shipping: number;
  total: number;
  totalKes: number;
}

// How many times to check again while a payment is still being confirmed, and how
// long to wait between checks (an M-Pesa prompt can take a little while).
const MAX_CHECKS = 5;
const CHECK_EVERY_MS = 3000;

export function CheckoutCompletePage() {
  const [params] = useSearchParams();
  const reference = params.get("reference") ?? params.get("trxref") ?? "";
  const clearCart = useCart((s) => s.clear);
  const formatPrice = usePrice();
  const [order, setOrder] = useState<ConfirmedOrder | null>(null);
  const [problem, setProblem] = useState("");
  const [checks, setChecks] = useState(0);

  // Ask the backend to confirm the payment. A paid order empties the bag.
  const confirm = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/shop/orders/${encodeURIComponent(reference)}/confirm/`,
        { method: "POST" },
      );
      if (!response.ok) {
        setProblem("We couldn't find this order.");
        return;
      }
      const data: ConfirmedOrder = await response.json();
      setOrder(data);
      if (data.paymentState === "paid") clearCart();
    } catch {
      setProblem("No connection. Please check your internet and refresh.");
    } finally {
      setChecks((n) => n + 1);
    }
  }, [reference, clearCart]);

  // Confirm as soon as the page opens; while the payment is still pending, check
  // again every few seconds, a few times. Each check is scheduled on a timer (the
  // first with no wait), so leaving the page cancels any check still to come.
  useEffect(() => {
    if (!reference) return;
    const first = checks === 0;
    if (!first && (order?.paymentState !== "pending" || checks >= MAX_CHECKS))
      return;
    const timer = setTimeout(confirm, first ? 0 : CHECK_EVERY_MS);
    return () => clearTimeout(timer);
  }, [reference, checks, order?.paymentState, confirm]);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <CheckoutHeader />
      <main className="mx-auto max-w-xl px-4 py-16">
        {/* No reference in the address, or the order couldn't be found. */}
        {(!reference || problem) && (
          <Message title="Something went wrong">
            {problem || "This page needs an order reference."}
          </Message>
        )}

        {/* Waiting for the first answer. */}
        {reference && !problem && !order && (
          <p className="text-center text-slate" aria-busy="true">
            Confirming your payment…
          </p>
        )}

        {/* The payment didn't go through: the bag is still saved. */}
        {order?.paymentState === "failed" && (
          <Message title="Payment didn't go through">
            Nothing was charged and your bag is still saved.{" "}
            <Link
              to="/checkout"
              className="font-semibold text-ink underline underline-offset-4"
            >
              Try again
            </Link>
          </Message>
        )}

        {/* Still waiting for Paystack to confirm. */}
        {order?.paymentState === "pending" && (
          <Message title="Waiting for your payment">
            {checks < MAX_CHECKS
              ? "If you're paying with M-Pesa, enter your PIN on your phone. This page updates on its own."
              : "We haven't received the payment yet. If you paid, it can take a few minutes; we'll email you as soon as it's confirmed."}
            {checks >= MAX_CHECKS && (
              <button
                type="button"
                onClick={() => {
                  setChecks(1);
                  confirm();
                }}
                className="mt-4 block w-full rounded-lg border border-mist bg-white py-3 text-ink hover:border-slate"
              >
                Check again
              </button>
            )}
          </Message>
        )}

        {/* Paid: thank you, the order number and the summary. */}
        {order?.paymentState === "paid" && (
          <div>
            <p className="text-center font-mono text-sm tracking-[0.12em] text-slate uppercase">
              Order {order.number}
            </p>
            <h1 className="mt-2 text-center text-3xl font-semibold">
              Thank you, {order.firstName}.
            </h1>
            <p className="mt-3 text-center text-slate">
              Your order is paid. A receipt is on its way to {order.email}, and
              we&apos;ll email you again when it ships.
            </p>

            {/* What was bought. */}
            <ul className="mt-10 flex flex-col gap-4">
              {order.items.map((item, i) => (
                <li key={i} className="flex items-center gap-4">
                  <span className="relative shrink-0">
                    {item.image ? (
                      <img
                        src={item.image}
                        alt=""
                        className="aspect-[4/5] w-14 rounded-lg border border-mist object-cover"
                      />
                    ) : (
                      <span className="block aspect-[4/5] w-14 rounded-lg bg-mist" />
                    )}
                    <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-ink text-xs text-white">
                      {item.quantity}
                    </span>
                  </span>
                  <span className="flex-1">
                    <span className="block font-medium uppercase">
                      {item.name}
                    </span>
                    <span className="block text-sm text-slate uppercase">
                      {item.colorway}
                      {item.size ? ` / ${item.size}` : ""}
                    </span>
                  </span>
                  <span>{formatPrice(item.price * item.quantity)}</span>
                </li>
              ))}
            </ul>

            {/* The money, and the amount actually charged in shillings. */}
            <dl className="mt-6 grid grid-cols-[1fr_auto] gap-y-2 border-t border-mist pt-6 text-[0.9375rem]">
              <dt>Subtotal</dt>
              <dd className="text-right">{formatPrice(order.subtotal)}</dd>
              <dt>Shipping ({order.shippingName})</dt>
              <dd className="text-right">{formatPrice(order.shipping)}</dd>
              <dt className="mt-3 text-xl font-semibold">Total</dt>
              <dd className="mt-3 text-right text-xl font-semibold">
                {formatPrice(order.total)}
              </dd>
              <dd className="col-span-2 text-right text-sm text-slate">
                Paid {formatIn("KES", 1, order.totalKes)}
              </dd>
            </dl>

            {/* The shared black button, "rise" version for light pages. */}
            <Link to="/shop" className="btn-black btn-black-rise mt-10 w-full">
              Back to the shop
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}

// A centred title with a short explanation underneath.
function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="text-center">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="mt-3 text-slate">{children}</div>
    </div>
  );
}
