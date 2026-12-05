// Made-up shop data for the tests, in the same shape the backend sends
// (see backend/shop/views.py). The tests use this instead of a real backend.
import type { Product } from "../data/products";
import type { ShopContent } from "../store/content";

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

// Two made-up delivery options: one for Kenya, one for everywhere else.
export const TEST_SHIPPING = {
  countries: ["GB", "KE"],
  optionsByCountry: { GB: [2], KE: [1] },
  options: [
    { id: 1, name: "Kenya delivery", detail: "1 to 2 days", price: 5 },
    { id: 2, name: "Worldwide", detail: "5 to 10 days", price: 30 },
  ],
};

// A paid order, as the thank-you page receives it after Paystack confirms payment.
export const TEST_CONFIRMED_ORDER = {
  number: "NS1001",
  status: "paid",
  paymentState: "paid",
  email: "ama@example.com",
  firstName: "Ama",
  items: [
    {
      name: "Quilted overshirt set",
      colorway: "Black",
      size: "M",
      quantity: 1,
      price: 280,
      image: "",
    },
  ],
  shippingName: "Kenya delivery",
  subtotal: 280,
  shipping: 5,
  total: 285,
  totalKes: 37050,
};

// The owner's site content, with the announcement bar switched on.
export const TEST_CONTENT: ShopContent = {
  welcome: {
    headline: "New Season",
    button: "Enter",
    photo: null,
    alt: "Model in the quilted set",
  },
  contact: {
    intro: "Write to us any time.",
    email: "hello@example.com",
    phone: "",
    whatsapp: "+254712345678",
    instagram: "nsorohq",
    hours: "",
  },
  policies: {
    shipping: "Orders leave in 2 days.",
    returns: "",
    privacy: "We keep your details safe.",
  },
  announcement: { text: "Free delivery in Nairobi", link: "/shop" },
};

// A shipped order, as "Track my order" receives it.
export const TEST_TRACKED_ORDER = {
  number: "NS1001",
  status: "shipped",
  placedAt: "2026-12-01T10:00:00Z",
  steps: [
    { status: "paid", at: "2026-12-01T10:00:00Z" },
    { status: "shipped", at: "2026-12-03T10:00:00Z" },
  ],
  carrier: "DHL",
  trackingNumber: "JD0001",
  shippingName: "Kenya delivery",
  items: [
    {
      name: "Quilted overshirt set",
      colorway: "Black",
      size: "M",
      quantity: 1,
      image: "",
    },
  ],
  totalKes: 37050,
};
