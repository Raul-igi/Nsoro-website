// Prices in the visitor's own currency.
// Every price is set in US dollars in the admin portal. On start-up the shop asks the
// backend which currency the visitor uses (worked out from their location) and for
// today's exchange rates, then shows every price converted into that currency.
// Visitors can also pick another currency from the menu; that choice is remembered
// in their browser.
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface CurrencyState {
  code: string; // the currency prices are shown in, e.g. "KES"
  detected: string; // the currency found from the visitor's location
  country: string | null; // the visitor's country, e.g. "KE", if it could be found
  chosen: string | null; // a currency the visitor picked themselves, if any
  rates: Record<string, number>; // how many of each currency 1 USD buys
  ratesUpdated: string | null; // when the rates were last updated (ISO time)
  choose: (code: string) => void;
}

export const useCurrency = create<CurrencyState>()(
  persist(
    (set) => ({
      code: "USD",
      detected: "USD",
      country: null,
      chosen: null,
      rates: { USD: 1 },
      ratesUpdated: null,
      // The visitor picks a currency in the menu. Picking the one found from their
      // location clears the choice, so it follows their location again.
      choose: (code) =>
        set((s) => ({ code, chosen: code === s.detected ? null : code })),
    }),
    // Only the visitor's own choice is saved in the browser; rates are always fresh.
    { name: "nsoro-currency", partialize: (s) => ({ chosen: s.chosen }) },
  ),
);

// Ask the backend for the visitor's currency and today's rates. The browser's time
// zone (e.g. "Africa/Nairobi") tells the backend the visitor's country without using
// any outside location service. If this fails, prices stay in US dollars.
async function loadCurrency() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
    const response = await fetch(
      `/api/shop/currency/?tz=${encodeURIComponent(tz)}`,
    );
    if (!response.ok) return;
    const data: {
      country: string | null;
      currency: string;
      rates: Record<string, number>;
      updated: string | null;
    } = await response.json();
    const { chosen } = useCurrency.getState();
    // Keep the visitor's own choice if it still has a rate.
    const code = chosen && data.rates[chosen] ? chosen : data.currency;
    useCurrency.setState({
      code,
      detected: data.currency,
      country: data.country,
      rates: data.rates,
      ratesUpdated: data.updated,
    });
  } catch {
    // No connection: prices stay in US dollars.
  }
}
loadCurrency();

// Number formatters, one per currency, made once and reused (making them is slow).
// US dollars keep their cents; converted prices are rounded to whole units, since
// they're a guide to the price rather than the exact amount charged.
const formatters = new Map<string, Intl.NumberFormat>();
function formatterFor(code: string) {
  let formatter = formatters.get(code);
  if (!formatter) {
    const decimals = code === "USD" ? 2 : 0;
    formatter = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(code, formatter);
  }
  return formatter;
}

// Turn a US dollar amount into a price label in a currency, e.g. "KES 36,445".
export function formatIn(code: string, rate: number, usd: number) {
  return `${code} ${formatterFor(code).format(usd * rate)}`;
}

// For components: a function that turns US dollars into a price label in the
// visitor's currency. Components using it update when the currency changes.
export function usePrice() {
  const code = useCurrency((s) => s.code);
  const rate = useCurrency((s) => s.rates[s.code] ?? 1);
  return (usd: number) => formatIn(code, rate, usd);
}
