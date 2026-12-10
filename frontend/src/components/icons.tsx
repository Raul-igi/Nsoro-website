// Small line icons drawn in SVG. They use the current text colour, so they
// automatically match light or dark backgrounds.

// Shared props: icons are decorative, so screen readers skip them.
const base = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round" as const,
  "aria-hidden": true,
};

// A person: links to the account area.
export function PersonIcon() {
  return (
    <svg {...base} fill="currentColor" stroke="none">
      <circle cx="12" cy="7" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" />
    </svg>
  );
}

// A plus sign: opens the menu.
export function PlusIcon() {
  return (
    <svg {...base}>
      <path d="M12 4v16M4 12h16" />
    </svg>
  );
}

// A cross: closes the menu, cart or size chart.
export function CloseIcon() {
  return (
    <svg {...base}>
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  );
}

// A shopping cart (trolley): opens the cart in the site header and sits in the
// checkout page header. The two small circles are the wheels.
export function CartIcon() {
  return (
    <svg {...base} strokeWidth={1.8} strokeLinejoin="round">
      <path d="M3 4h2.5l2.2 11h10.6l2-8H6.3" />
      <circle cx="9" cy="19" r="1.4" />
      <circle cx="17" cy="19" r="1.4" />
    </svg>
  );
}

// Three lines (the "hamburger"): opens the menu.
export function MenuIcon() {
  return (
    <svg {...base} width={22} height={22} strokeWidth={1.8}>
      <path d="M3 6h18M3 12h18M3 18h18" />
    </svg>
  );
}

// A small downward arrow: marks a dropdown (e.g. the country picker at checkout).
export function ChevronDownIcon() {
  return (
    <svg {...base} width={16} height={16} strokeWidth={2}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// A left-and-right arrow: hints that something (like the size chart table) can be
// swiped sideways to see more.
export function SwipeIcon() {
  return (
    <svg {...base} width={16} height={16} strokeWidth={2}>
      <path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4" />
    </svg>
  );
}
