// The shop's editable content: welcome page, contact details, policies and the
// announcement bar, all set by the owner in the admin portal (Site content page).
//
// Speed: index.html starts fetching it the moment the page opens (before the site's
// code has even downloaded) and leaves the request in window.__nsoroContent; this
// store picks up that same request instead of asking a second time.
import { useEffect } from "react";
import { create } from "zustand";

// The content, as the backend sends it.
export interface ShopContent {
  welcome: {
    headline: string;
    button: string;
    // The owner's uploaded photo (1280px and 1800px wide), or null for the built-in one.
    photo: { large: string; xl: string } | null;
    alt: string;
  };
  contact: {
    intro: string;
    email: string;
    phone: string;
    whatsapp: string; // e.g. "+254712345678"
    instagram: string; // a username, e.g. "nsorohq"
    hours: string;
  };
  policies: { shipping: string; returns: string; privacy: string };
  // null when the owner has the bar switched off.
  announcement: { text: string; link: string } | null;
}

// Let TypeScript know about the request index.html leaves on the window.
declare global {
  interface Window {
    __nsoroContent?: Promise<ShopContent | null>;
  }
}

interface ContentState {
  // "idle": not asked for yet (the admin portal and checkout never need it).
  status: "idle" | "loading" | "ready" | "error";
  content: ShopContent | null;
  load: () => Promise<void>;
  // Check for changes quietly, keeping the current content on screen meanwhile.
  refresh: () => Promise<void>;
}

// Ask the backend for the content (null if it couldn't be loaded).
function fetchContent(): Promise<ShopContent | null> {
  return fetch("/api/shop/content/")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
}

export const useContent = create<ContentState>()((set, get) => ({
  status: "idle",
  content: null,
  // Load the content: the early request from index.html the first time, a fresh one
  // when trying again.
  load: async () => {
    set({ status: "loading" });
    const early = window.__nsoroContent;
    window.__nsoroContent = undefined;
    const content = await (early ?? fetchContent());
    set(content ? { status: "ready", content } : { status: "error" });
  },
  // Only changes the store when the content is really different.
  refresh: async () => {
    const { status } = get();
    if (status === "idle" || status === "loading") return;
    const content = await fetchContent();
    if (content && JSON.stringify(content) !== JSON.stringify(get().content))
      set({ status: "ready", content });
  },
}));

// If index.html started the request (on shop pages), pick it up straight away.
if (window.__nsoroContent) useContent.getState().load();

// For shop components: the content (null until it has loaded). If the visitor arrived
// on a page that didn't load it (e.g. checkout) and then moved to the shop, it's
// fetched now.
export function useShopContent() {
  const status = useContent((s) => s.status);
  const content = useContent((s) => s.content);
  useEffect(() => {
    if (status === "idle") useContent.getState().load();
  }, [status]);
  return content;
}

// Split owner-written text into paragraphs at blank lines (single line breaks stay
// inside a paragraph). Empty text gives no paragraphs.
export function paragraphs(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}
