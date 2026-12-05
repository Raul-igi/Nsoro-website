// Store-wide settings in one place, so they're easy to change later.
// Everything marked TEMPLATE is a placeholder until real business details are decided.

// Delivery options and countries are set by the owner in the admin portal
// (Delivery page), and checkout reads them from the backend.

// Menu links shown when the menu opens. The Instagram link is added after these,
// from the username the owner sets in the admin portal (Site content page).
export const MENU_LINKS: { label: string; to: string; external?: boolean }[] = [
  { label: "Shop", to: "/shop" },
  { label: "Lookbook", to: "/lookbook" },
  { label: "Track my order", to: "/track" },
  { label: "Contact", to: "/contact" },
  { label: "Policies", to: "/policies" },
];
