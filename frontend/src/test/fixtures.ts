// Made-up shop data for the tests, in the same shape the backend sends
// (see backend/shop/views.py). The tests use this instead of a real backend.
import type { Product } from "../data/products";

// A photo entry with made-up file addresses.
function image(name: string, alt: string) {
  return {
    small: `/media/test/${name}-small.webp`,
    medium: `/media/test/${name}-medium.webp`,
    large: `/media/test/${name}-large.webp`,
    alt,
  };
}

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

// Three products like the real starter catalogue.
export const TEST_PRODUCTS: Product[] = [
  {
    slug: "quilted-set",
    name: "Quilted overshirt set",
    description: "Black quilted overshirt with wide-leg trousers.",
    price: 280,
    sizes: SIZES,
    sizeChart: [{ label: "Chest", values: SIZES.map(() => "60 cm") }],
    colorways: [
      {
        id: "1",
        name: "Black",
        swatch: "#1c1c1e",
        background: "#5a1a1f",
        images: [
          image("q1", "Model seated front-on on the black sofa"),
          image("q2", "Side view of the model standing"),
        ],
        soldOutSizes: ["XXL"],
      },
    ],
  },
  {
    slug: "two-tone-shirt",
    name: "Two-tone shirt",
    description: "Brown shirt with a tan pocket.",
    price: 150,
    sizes: SIZES,
    sizeChart: null,
    colorways: [
      {
        id: "2",
        name: "Brown",
        swatch: "#7a5a3e",
        background: "#6b4e36",
        images: [image("t1", "Model seated on a woven bench")],
        soldOutSizes: ["XS"],
      },
    ],
  },
  {
    slug: "denim-suit",
    name: "Denim suit",
    description: "Double-breasted denim blazer with shorts.",
    price: 240,
    sizes: SIZES,
    sizeChart: null,
    colorways: [
      {
        id: "3",
        name: "Denim",
        swatch: "#3b5f86",
        background: "#2f5a7a",
        images: [
          image("d1", "Model in the denim suit beside a plant"),
          image("d2", "Closer view of the denim blazer"),
          image("d3", "Portrait over the shoulder"),
          image("d4", "Back view of the denim suit"),
        ],
        soldOutSizes: ["XXL"],
      },
    ],
  },
];

// The currency reply: a visitor in Kenya, with two rates.
export const TEST_CURRENCY = {
  country: "KE",
  currency: "KES",
  rates: { USD: 1, KES: 130 },
  updated: "2026-12-05T00:00:00Z",
};
