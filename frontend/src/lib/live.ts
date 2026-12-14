// Keeping open pages up to date with changes made in the admin portal.
// - announceChange: the portal calls this after every save, and every other Nsoro tab in
//   the same browser hears it at once.
// - useLiveRefresh: a page uses this to load its data again when that happens, when the
//   visitor comes back to the tab, and once a minute while the tab is on screen (so
//   people on other devices see changes too).
import { useEffect, useRef, useState } from "react";

const CHANNEL = "nsoro-changes";
// How often a page on screen checks for changes.
const CHECK_EVERY = 60_000;
// Coming back to a tab fires several browser events at once; only the first counts.
const SETTLE = 1_000;

// The portal's sending end (very old browsers don't have BroadcastChannel; there the
// other checks still keep pages up to date).
const sender =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel(CHANNEL);

// Tell every open tab that something was changed.
export function announceChange() {
  sender?.postMessage("changed");
}

// Run `refresh` whenever the page's data may be out of date.
export function useLiveRefresh(refresh: () => void) {
  // Always call the newest version of the function without restarting the listeners.
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });

  useEffect(() => {
    let last = 0;
    // Back on screen (another tab, another app, or the browser's Back button).
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - last < SETTLE) return;
      last = Date.now();
      latest.current();
    };
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(CHANNEL);
    if (channel) channel.onmessage = () => latest.current();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    const timer = window.setInterval(onReturn, CHECK_EVERY);
    return () => {
      channel?.close();
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.clearInterval(timer);
    };
  }, []);
}

// For pages that load their data in an effect: a number that goes up whenever the data
// should be loaded again. Adding it to the effect's list re-runs the effect.
export function useLiveTick() {
  const [tick, setTick] = useState(0);
  useLiveRefresh(() => setTick((t) => t + 1));
  return tick;
}
