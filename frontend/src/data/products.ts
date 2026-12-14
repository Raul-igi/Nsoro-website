// The shop's catalogue: every published product, read from the backend (managed in
// the admin portal at /admin). It's fetched as soon as the site starts, kept in a small
// shared store so every page can use it, and refreshed while the site is open (see
// lib/live.ts), so archived products and new prices show without reloading the page.
import { create } from "zustand";

// A size label, e.g. "M" for clothes or "EU 42" for shoes.
export type Size = string;

// One photo: its three web-sized copies (640, 900 and 1280px wide) and description.
export interface ProductImage {
  small: string;
  medium: string;
  large: string;
  alt: string;
}

// One colour version of a product: its own pictures and its own page background.
export interface Colorway {
  id: string;
  name: string;
  swatch: string; // the little colour dot shown on the product page
  background: string; // the colour the whole page turns when this item is shown
  images: ProductImage[]; // in the order they appear on the product page
  // Sizes with none left. For one-size products, "" means it's sold out.
  soldOutSizes: Size[];
}

// A row of the size chart, e.g. "Chest width" with one value per size.
export interface SizeChartRow {
  label: string;
  values: string[];
}

// A product as the shop sees it.
export interface Product {
  slug: string; // used in the page address, e.g. /product/denim-suit
  name: string;
  description: string;
  price: number; // in US dollars; shown in the visitor's currency (see store/currency)
  sizes: Size[]; // empty list means one size only
  colorways: Colorway[];
  sizeChart: SizeChartRow[] | null;
}

// One photo on the gallery wall and in the lookbook, with the product it shows.
export interface Photo {
  id: string; // unique key, e.g. "denim-suit-2-0" (product, colour, photo number)
  image: ProductImage;
  alt: string;
  product: Product;
  colorway: Colorway;
}

// The "srcset" list for a photo: lets the browser pick the smallest file that still
// looks sharp at the size the photo is shown on that screen.
export function photoSrcSet(image: ProductImage) {
  return `${image.small} 640w, ${image.medium} 900w, ${image.large} 1280w`;
}

// The page colour used before a page picks its own: a deep, near-black charcoal that
// suits the studio photos.
export const DEFAULT_BACKGROUND = "#1a1a1c";

// Every photo of every product, product by product, colour by colour. The gallery wall
// and the lookbook show these.
function photosOf(products: Product[]): Photo[] {
  return products.flatMap((product) =>
    product.colorways.flatMap((colorway) =>
      colorway.images.map((image, index) => ({
        id: `${product.slug}-${colorway.id}-${index}`,
        image,
        alt: image.alt || `${product.name} in ${colorway.name}`,
        product,
        colorway,
      })),
    ),
  );
}

// The shared catalogue store: whether it has loaded, the products and their photos.
interface CatalogState {
  status: "loading" | "ready" | "error";
  products: Product[];
  photos: Photo[];
  load: () => Promise<void>;
  // Check for changes quietly, keeping the current products on screen meanwhile.
  // Skipped if the catalogue was checked less than `maxAge` milliseconds ago.
  refresh: (maxAge?: number) => Promise<void>;
}

// The last reply as text (to tell whether anything changed), when the backend was last
// asked, and a count of requests (so a slow, older reply never replaces a newer one).
let lastReply = "";
let lastAsked = 0;
let requests = 0;

// Ask the backend for the catalogue. Returns what to change in the store: nothing if a
// newer request has been made since, or if the products are exactly the same (so pages
// aren't redrawn for no reason).
async function fetchCatalog(): Promise<Partial<CatalogState>> {
  const request = ++requests;
  lastAsked = Date.now();
  const response = await fetch("/api/shop/catalog/");
  if (!response.ok) throw new Error(`catalogue: ${response.status}`);
  const reply = await response.text();
  if (request !== requests) return {};
  if (reply === lastReply) return { status: "ready" };
  const { products }: { products: Product[] } = JSON.parse(reply);
  lastReply = reply;
  return { status: "ready", products, photos: photosOf(products) };
}

export const useCatalog = create<CatalogState>()((set, get) => ({
  status: "loading",
  products: [],
  photos: [],
  // Fetch the catalogue from the backend. Used on start-up, and by "Try again".
  load: async () => {
    if (get().status !== "loading") set({ status: "loading" });
    try {
      set(await fetchCatalog());
    } catch {
      set({ status: "error" });
    }
  },
  // If the check fails (e.g. no signal for a moment), the current products stay.
  refresh: async (maxAge = 0) => {
    if (get().status === "loading" || Date.now() - lastAsked < maxAge) return;
    try {
      const change = await fetchCatalog();
      if (change.products || get().status !== "ready") set(change);
    } catch {
      // Keep showing what we have; the next check tries again.
    }
  },
}));

// Start fetching straight away, while the rest of the site is still starting up, so
// the products are usually ready by the time a shop page needs them.
useCatalog.getState().load();

// Find a product by the slug in the page address.
export function findProduct(products: Product[], slug: string | undefined) {
  return products.find((p) => p.slug === slug);
}
