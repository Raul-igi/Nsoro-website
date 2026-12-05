// AnnouncementBar: a thin black strip across the very top of every shop page with the
// owner's message (e.g. "Free delivery in Nairobi"), set and switched on or off in the
// admin portal (Site content page). Tapping it follows the owner's link, if any.
// Visitors can close it with ✕; it stays closed for the rest of their visit, until
// the owner writes a different message.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useShopContent } from "../store/content";
import { CloseIcon } from "./icons";

// The bar's height. The header and page spacing move down by this much while it shows.
const HEIGHT = "2rem";

// Where the closed message is remembered for the visit (this browser tab only).
const CLOSED_KEY = "nsoro-announcement-closed";

export function AnnouncementBar() {
  const announcement = useShopContent()?.announcement ?? null;
  // The message the visitor closed this visit, if any.
  const [closed, setClosed] = useState(() =>
    sessionStorage.getItem(CLOSED_KEY),
  );
  const visible = !!announcement && announcement.text !== closed;

  // While the bar shows, tell the rest of the page how tall it is (see --announce-h in
  // index.css); put it back to 0 when it hides.
  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement.style;
    root.setProperty("--announce-h", HEIGHT);
    return () => root.setProperty("--announce-h", "0px");
  }, [visible]);

  if (!visible || !announcement) return null;

  // Close the bar and remember that for this visit.
  function close() {
    sessionStorage.setItem(CLOSED_KEY, announcement!.text);
    setClosed(announcement!.text);
  }

  const { text, link } = announcement;
  const message = <span className="truncate">{text}</span>;

  return (
    <div
      className="fixed inset-x-0 top-0 z-30 flex items-center justify-center bg-black px-12 text-xs font-medium tracking-[0.12em] text-white uppercase"
      style={{ height: HEIGHT }}
    >
      {/* The message: a link to a shop page, a link to another site (new tab), or
          plain text. Long messages are cut short with "…" rather than wrapping. */}
      {link.startsWith("/") ? (
        <Link to={link} className="flex min-w-0 hover:opacity-75">
          {message}
        </Link>
      ) : link ? (
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="flex min-w-0 hover:opacity-75"
        >
          {message}
        </a>
      ) : (
        message
      )}

      {/* Close button, at the right end, kept clear of the message. */}
      <button
        type="button"
        onClick={close}
        aria-label="Close announcement"
        className="absolute right-2 grid size-7 place-items-center rounded-full hover:bg-white/15 [&>svg]:size-3.5"
      >
        <CloseIcon />
      </button>
    </div>
  );
}
