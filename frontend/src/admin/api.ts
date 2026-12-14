// The admin portal's connection to the backend (Django), plus the shapes of the data
// it sends back. Every request carries the owner's login cookie, and every change
// (anything but a plain read) also carries the CSRF security token Django asks for.
import { announceChange } from "../lib/live";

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

// The steps an order goes through. "pending" means awaiting payment.
export type OrderStatus =
  | "pending"
  | "paid"
  | "packed"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "returned";

// How each step is named in the portal.
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

// An order as it appears in the orders list.
export interface OrderSummary {
  id: number;
  number: string; // e.g. "NS1001"
  status: OrderStatus;
  customer_name: string;
  email: string;
  country: string; // two-letter code, e.g. "KE"
  item_count: number;
  total_usd: string;
  total_kes: number;
  created_at: string;
  paid_at: string | null;
}

// One item of an order: a copy of what was bought, at the price of the time.
export interface OrderItem {
  id: number;
  product: number | null; // the product's id, if it still exists
  product_name: string;
  colorway_name: string;
  size: string;
  unit_price_usd: string;
  quantity: number;
  image: string;
}

// One step of an order's timeline.
export interface OrderEvent {
  id: number;
  status: OrderStatus;
  message: string;
  created_at: string;
}

// The full order, as the order page shows it.
export interface Order {
  id: number;
  number: string;
  reference: string; // the Paystack payment reference
  status: OrderStatus;
  next_steps: OrderStatus[]; // the steps it can move to from here
  customer: number | null; // the customer's id (their page is /admin/customers/<id>)
  customer_name: string;
  email: string;
  marketing_opt_in: boolean;
  phone: string;
  first_name: string;
  last_name: string;
  address_line1: string;
  address_line2: string;
  city: string;
  postal_code: string;
  country: string;
  shipping_name: string;
  subtotal_usd: string;
  shipping_usd: string;
  total_usd: string;
  kes_rate: string;
  total_kes: number;
  display_currency: string;
  paid_at: string | null;
  payment_channel: string; // "card" or "mobile_money"
  carrier: string;
  tracking_number: string;
  note: string;
  items: OrderItem[];
  events: OrderEvent[];
  created_at: string;
  updated_at: string;
}

// One customer in the customer list: everyone who ordered with one email address.
// Name, phone, country and marketing choice come from their latest order.
export interface CustomerSummary {
  id: number;
  email: string;
  name: string;
  phone: string;
  country: string;
  subscribed: boolean; // agreed to marketing emails (on their latest order)
  orders: number;
  spent_kes: number; // real sales only (not cancelled or returned)
  first_order: string;
  last_order: string;
}

// The customer list also says how many customers there are, and how many agreed to
// marketing emails.
export interface CustomerPage extends Page<CustomerSummary> {
  total: number;
  subscribed_total: number;
}

// One customer's page: their figures, the owner's private note and their orders.
export interface Customer extends CustomerSummary {
  note: string;
  order_list: OrderSummary[];
}

// The shop's editable content, as the Site content page reads and saves it.
export interface SiteContent {
  welcome_headline: string;
  welcome_button: string;
  welcome_photo_url: string | null; // null: the shop's built-in photo
  welcome_photo_alt: string;
  contact_intro: string;
  contact_email: string;
  contact_phone: string;
  contact_whatsapp: string;
  instagram: string;
  contact_hours: string;
  shipping_policy: string;
  returns_policy: string;
  privacy_policy: string;
  announcement_on: boolean;
  announcement_text: string;
  announcement_link: string;
  updated_at: string;
}

// The orders list also says how many orders are in each step, for the filter tabs.
export interface OrderPage extends Page<OrderSummary> {
  counts: Partial<Record<OrderStatus, number>>;
}

// One delivery option, e.g. "Nairobi delivery", $5, for ["KE"]. No countries means
// "every other country".
export interface ShippingOption {
  id: number;
  name: string;
  detail: string;
  price_usd: string;
  countries: string[];
  active: boolean;
  position: number;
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
  // Something was changed: tell any open shop tabs, so they show it straight away.
  if (response.ok && method !== "GET") announceChange();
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

// Format a day on its own, with the year, e.g. "5 Dec 2026".
const dayDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
export function formatDay(iso: string) {
  return dayDate.format(new Date(iso));
}

// Format a Kenyan shilling amount, e.g. "KES 36,445".
const kes = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export function formatKes(amount: number) {
  return `KES ${kes.format(amount)}`;
}

// Country names in English from their two-letter codes, e.g. "KE" → "Kenya".
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
export function countryName(code: string) {
  return regionNames.of(code) ?? code;
}
