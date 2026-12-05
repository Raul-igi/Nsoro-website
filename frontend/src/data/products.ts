// Product catalogue and photo list, using Nsoro's studio campaign photos
// (from Media/NSORO 2.0). The pictures are real; the product NAMES, PRICES, SIZES and
// SIZE CHARTS are still TEMPLATE values until the real ones are supplied. Later this
// list will come from the Django backend, managed in the admin portal.

// A size label, e.g. "M" for clothes or "EU 42" for shoes.
export type Size = string;

// One colour version of a product: its own pictures and its own page background.
export interface Colorway {
  id: string;
  name: string;
  swatch: string; // the little colour dot shown on the product page
  background: string; // the colour the whole page turns when this item is shown
  images: string[]; // photo ids (see photoUrl) in the order they appear on the product page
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
  price: number;
  sizes: Size[]; // empty list means one size only
  colorways: Colorway[];
  sizeChart?: SizeChartRow[];
}

// Every photo exists in /public/photos in four widths, so each place on the site can
// download only as much as it shows:
// - "sm" 640px wide (cart, thumbnails), "md" 900px (gallery tiles),
// - "lg" 1280px (product pages, the opened photo), "xl" 1800px (welcome page only).
export type PhotoSize = "sm" | "md" | "lg" | "xl";
export function photoUrl(id: string, size: PhotoSize = "lg") {
  return `/photos/${id}${size === "lg" ? "" : `-${size}`}.webp`;
}

// The "srcset" list for a photo: lets the browser pick the smallest file that still
// looks sharp at the size the photo is shown on that screen.
export function photoSrcSet(id: string) {
  return `${photoUrl(id, "sm")} 640w, ${photoUrl(id, "md")} 900w, ${photoUrl(id, "lg")} 1280w`;
}

// The catalogue itself: the three looks from the studio shoot.
export const PRODUCTS: Product[] = [
  {
    slug: "quilted-set",
    name: "Quilted overshirt set", // TEMPLATE name
    description:
      "Black quilted overshirt with a tan contrast collar, worn with wide-leg trousers. Sold as a set.", // TEMPLATE
    price: 280, // TEMPLATE price
    sizes: ["XS", "S", "M", "L", "XL", "XXL"],
    colorways: [
      {
        id: "black",
        name: "Black",
        swatch: "#1c1c1e",
        // Deep red, taken from the rug and lamp in the photos.
        background: "#5a1a1f",
        // Front on the sofa, standing side view, lounging, then two close details.
        images: ["ED248546", "ED248515", "ED248538", "ED248508", "ED248554"],
        soldOutSizes: ["XXL"],
      },
    ],
    // TEMPLATE measurements.
    sizeChart: [
      {
        label: "Overshirt chest",
        values: ["60 cm", "63 cm", "66 cm", "69 cm", "72 cm", "75 cm"],
      },
      {
        label: "Overshirt length",
        values: ["74 cm", "76 cm", "78 cm", "80 cm", "82 cm", "84 cm"],
      },
      {
        label: "Trouser waist",
        values: ["72 cm", "76 cm", "80 cm", "84 cm", "88 cm", "92 cm"],
      },
    ],
  },
  {
    slug: "two-tone-shirt",
    name: "Two-tone shirt", // TEMPLATE name
    description:
      "Brown long-sleeve shirt with a tan pocket and pointed collar, shown with pleated trousers.", // TEMPLATE
    price: 150, // TEMPLATE price
    sizes: ["XS", "S", "M", "L", "XL", "XXL"],
    colorways: [
      {
        id: "brown",
        name: "Brown",
        swatch: "#7a5a3e",
        background: "#6b4e36",
        // Seated, side view, then the close-up of the hem and trousers.
        images: ["ED248587", "ED248563", "ED248577"],
        soldOutSizes: ["XS"],
      },
    ],
    // TEMPLATE measurements.
    sizeChart: [
      {
        label: "Chest",
        values: ["52 cm", "55 cm", "58 cm", "61 cm", "64 cm", "67 cm"],
      },
      {
        label: "Length",
        values: ["72 cm", "74 cm", "76 cm", "78 cm", "80 cm", "82 cm"],
      },
    ],
  },
  {
    slug: "denim-suit",
    name: "Denim suit", // TEMPLATE name
    description:
      "Double-breasted denim blazer with matching tailored shorts, sold as a set.", // TEMPLATE
    price: 240, // TEMPLATE price
    sizes: ["XS", "S", "M", "L", "XL", "XXL"],
    colorways: [
      {
        id: "denim",
        name: "Denim",
        swatch: "#3b5f86",
        background: "#2f5a7a",
        // Full front, closer front, over-the-shoulder portrait, then the back.
        images: ["ED248595", "ED248600", "ED248607", "ED248609"],
        soldOutSizes: ["XXL"],
      },
    ],
    // TEMPLATE measurements.
    sizeChart: [
      {
        label: "Blazer chest",
        values: ["52 cm", "55 cm", "58 cm", "61 cm", "64 cm", "67 cm"],
      },
      {
        label: "Blazer length",
        values: ["72 cm", "74 cm", "76 cm", "78 cm", "80 cm", "82 cm"],
      },
      {
        label: "Shorts waist",
        values: ["72 cm", "76 cm", "80 cm", "84 cm", "88 cm", "92 cm"],
      },
    ],
  },
];

// The page colour used before a page picks its own: a deep, near-black charcoal that
// suits the studio photos.
export const DEFAULT_BACKGROUND = "#1a1a1c";

// Find a product by the slug in the page address.
export function findProduct(slug: string | undefined) {
  return PRODUCTS.find((p) => p.slug === slug);
}

// One campaign photo: its file id, a description for screen readers, and the product
// it shows (so the gallery can link each photo to the piece in it).
export interface Photo {
  id: string;
  alt: string;
  product: Product;
}

// Helper to build a photo entry from its id, the product slug and its description.
function photo(id: string, slug: string, alt: string): Photo {
  return { id, alt, product: findProduct(slug)! };
}

// Every campaign photo, in the order of the shoot. Used by the shop gallery and the
// lookbook.
export const PHOTOS: Photo[] = [
  photo("ED248508", "quilted-set", "Close-up of the black quilted overshirt sleeve and hand"),
  photo("ED248511", "quilted-set", "Wide black trousers and brown suede shoes on a red rug"),
  photo("ED248515", "quilted-set", "Side view of the model standing in the black quilted set"),
  photo("ED248518", "quilted-set", "Model lounging on a black leather sofa beside a red lamp"),
  photo("ED248523", "quilted-set", "Model leaning back on the sofa in the quilted overshirt"),
  photo("ED248525", "quilted-set", "Model stretched across the leather sofa, arms spread"),
  photo("ED248526", "quilted-set", "Profile of the model resting an arm on the sofa"),
  photo("ED248529", "quilted-set", "Model on the leather sofa beside a red lamp and a carved side table"),
  photo("ED248538", "quilted-set", "Model seated with legs apart beside the red lamp"),
  photo("ED248543", "quilted-set", "Model lying back on the sofa, eyes closed, tan collar showing"),
  photo("ED248546", "quilted-set", "Model seated front-on on the black sofa over a red rug"),
  photo("ED248554", "quilted-set", "Close-up of the wide black trousers and shoes on the rug"),
  photo("ED248563", "two-tone-shirt", "Side view of the model in the brown two-tone shirt"),
  photo("ED248577", "two-tone-shirt", "Close-up of the pleated trousers and the brown shirt hem"),
  photo("ED248587", "two-tone-shirt", "Model seated on a woven bench in the brown shirt and dark trousers"),
  photo("ED248595", "denim-suit", "Model in the denim suit and orange shoes beside a potted plant"),
  photo("ED248600", "denim-suit", "Model in the double-breasted denim blazer and shorts beside a tall plant"),
  photo("ED248607", "denim-suit", "Close portrait over the shoulder in the denim blazer"),
  photo("ED248609", "denim-suit", "Back view of the denim suit beside a potted plant"),
];
