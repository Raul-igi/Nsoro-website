// Store-wide settings in one place, so they're easy to change later.
// Everything marked TEMPLATE is a placeholder until real business details are decided.

// Delivery options and countries are set by the owner in the admin portal
// (Delivery page), and checkout reads them from the backend.

// Menu links shown when the "+" menu opens. External links open in a new tab.
export const MENU_LINKS = [
  { label: "Shop", to: "/shop" },
  { label: "Lookbook", to: "/lookbook" },
  { label: "Contact", to: "/contact" },
  { label: "Policies", to: "/policies" },
  {
    label: "Instagram",
    to: "https://www.instagram.com/nsorohq/",
    external: true,
  },
] as const;
