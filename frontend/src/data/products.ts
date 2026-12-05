// The shop's catalogue: every published product, read from the backend (managed in
// the admin portal at /admin). It's fetched once, as soon as the site starts, and kept
// in a small shared store so every page can use it.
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
}

export const useCatalog = create<CatalogState>()((set, get) => ({
  status: "loading",
  products: [],
  photos: [],
  // Fetch the catalogue from the backend. Used on start-up, and by "Try again".
  load: async () => {
    if (get().status !== "loading") set({ status: "loading" });
    try {
      const response = await fetch("/api/shop/catalog/");
      if (!response.ok) throw new Error(`catalogue: ${response.status}`);
      const data: { products: Product[] } = await response.json();
      set({
        status: "ready",
        products: data.products,
        photos: photosOf(data.products),
      });
    } catch {
      set({ status: "error" });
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
