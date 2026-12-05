// The admin portal's connection to the backend (Django), plus the shapes of the data
// it sends back. Every request carries the owner's login cookie, and every change
// (anything but a plain read) also carries the CSRF security token Django asks for.

// A product as it appears in the products list.
export interface ProductSummary {
  id: number;
  name: string;
  slug: string;
  status: ProductStatus;
  price_usd: string; // e.g. "240.00" (sent as text so cents are never rounded)
  thumbnail: string | null;
  total_stock: number;
  colorway_count: number;
  updated_at: string;
}

// Where a product is in its life: being prepared, on sale, or taken off the shop.
export type ProductStatus = "draft" | "published" | "archived";

// One photo, with the addresses of its small, medium and large copies.
export interface Photo {
  id: number;
  alt: string;
  position: number;
  small: string | null;
  medium: string | null;
  large: string | null;
}

// One colour version of a product, with its photos and stock per size.
export interface Colorway {
  id: number;
  name: string;
  swatch: string;
  background: string;
  position: number;
  images: Photo[];
  stock: Record<string, number>;
}

// A row of the size chart: a label and one value per size.
export interface SizeChartRow {
  label: string;
  values: string[];
}

// The full product, as the editor shows it.
export interface Product {
  id: number;
  name: string;
  slug: string;
  description: string;
  price_usd: string;
  status: ProductStatus;
  sizes: string[];
  size_chart: SizeChartRow[];
  position: number;
  colorways: Colorway[];
  created_at: string;
  updated_at: string;
}

// The logged-in owner.
export interface Owner {
  username: string;
  email: string;
  name: string;
}

// A list split into pages (the backend sends up to 50 products at a time).
export interface Page<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// An error from the backend. `message` is a sentence to show the owner; `fields` has
// the problem with each form field, when the backend named one (e.g. price_usd).
export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;
  constructor(status: number, message: string, fields: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// Read the CSRF security token Django left in the browser's cookies.
function csrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

// Turn Django's error replies into one readable message plus per-field messages.
// Django can answer {"detail": "..."}, {"field": ["..."]} or {"field": "..."}.
function readError(status: number, body: unknown): ApiError {
  const fields: Record<string, string> = {};
  let message = "Something went wrong. Please try again.";
  if (status === 403) message = "Please log in again.";
  if (body && typeof body === "object") {
    for (const [key, value] of Object.entries(body)) {
      const text = Array.isArray(value) ? String(value[0]) : String(value);
      if (key === "detail" || key === "non_field_errors") message = text;
      else fields[key] = text;
    }
    // When only fields were named, show the first field's problem as the message.
    const first = Object.values(fields)[0];
    if (first && !("detail" in body)) message = first;
  }
  return new ApiError(status, message, fields);
}

// Send one request to the backend and return its JSON reply (or nothing for "204 No
// Content"). Plain objects are sent as JSON; FormData (photo uploads) is sent as is.
export async function api<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) body = options.body;
  else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  if (method !== "GET") headers["X-CSRFToken"] = csrfToken();

  const response = await fetch(`/api/admin${path}`, {
    method,
    headers,
    body,
    credentials: "same-origin",
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw readError(response.status, data);
  return data as T;
}

// Stock at or below this number is flagged as running low (amber) in the portal.
export const LOW_STOCK = 3;

// Format a USD amount for the portal, e.g. "$1,240.00".
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
export function formatUsd(amount: string | number) {
  return usd.format(Number(amount) || 0);
}

// Format a date and time briefly, e.g. "5 Dec, 13:05".
const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
export function formatDate(iso: string) {
  return shortDate.format(new Date(iso));
}
