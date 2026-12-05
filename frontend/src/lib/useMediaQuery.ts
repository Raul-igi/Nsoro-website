// useMediaQuery: tells a component whether a screen condition is true right now,
// e.g. "is this a touch screen?", and updates it if the condition changes
// (for example when a window is resized or a phone is rotated).
import { useSyncExternalStore } from "react";

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    // Listen for the browser telling us the condition changed.
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    // Read the current answer (true or false).
    () => window.matchMedia(query).matches,
  );
}

// The screens that get the touch layout of the product page (pictures side by side,
// swiped left and right):
// - devices that can't hover (phones and tablets with no mouse), or
// - very narrow windows (phone-sized), where the stacked layout gets cramped.
// Everything else (computers with a mouse) gets the stacked pictures.
export const SCROLL_SHOP_QUERY = "(hover: none), (max-width: 639px)";
