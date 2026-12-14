// LookbookPage: every photo of every published product (the same photos the shop
// gallery uses, from the catalogue), in a clean grid like contact prints.
// Hovering a photo names the piece in it.
// Clicking a photo opens it large; the arrows or keyboard move between photos.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { CloseIcon } from "../components/icons";
import { photoSrcSet, useCatalog } from "../data/products";
import { useUi } from "../store/ui";

export function LookbookPage() {
  const setBackground = useUi((s) => s.setBackground);
  // Every photo of every published product (from the catalogue).
  const photos = useCatalog((s) => s.photos);
  // Which photo is open large, or null when none is. It's remembered by its id and then
  // looked up, so if its product is archived meanwhile, the large view simply closes.
  const [openId, setOpenId] = useState<string | null>(null);
  const position = photos.findIndex((p) => p.id === openId);
  const open = position === -1 ? null : position;

  // The lookbook sits on the same near-black as the gallery wall.
  useEffect(() => {
    setBackground("#121213");
  }, [setBackground]);

  // Keyboard controls while a photo is open: Escape closes, arrows move.
  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenId(null);
      if (e.key === "ArrowRight")
        setOpenId(photos[(open + 1) % photos.length].id);
      if (e.key === "ArrowLeft")
        setOpenId(photos[(open - 1 + photos.length) % photos.length].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, photos]);

  return (
    <main className="px-4 pt-[calc(7rem+var(--announce-h))] pb-20 sm:px-8 sm:pt-[calc(8rem+var(--announce-h))]">
      {/* Title and a short line, with a way back into the shop. */}
      <header className="mb-10 max-w-xl">
        <h1 className="text-4xl font-bold uppercase [font-stretch:125%] sm:text-5xl">
          Lookbook
        </h1>
        <p className="mt-3 text-[0.9375rem] opacity-85">
          Three looks, shot in the studio: the quilted overshirt set, the
          two-tone shirt and the denim suit.{" "}
          <Link to="/shop" className="underline underline-offset-4">
            Shop the pieces
          </Link>
        </p>
      </header>

      {/* The photos in 2, 3 or 4 columns depending on screen width. All photos share
          the same 4:5 shape, so a plain grid lines them up neatly. */}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
        {photos.map((p, index) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setOpenId(p.id)}
              className="group relative block w-full overflow-hidden rounded-[14px]"
              aria-label={`Open photo: ${p.alt}`}
            >
              <img
                // The browser picks the smallest copy that's sharp at the grid size.
                src={p.image.small}
                srcSet={photoSrcSet(p.image)}
                sizes="(min-width: 1024px) 24vw, (min-width: 640px) 32vw, 48vw"
                alt={p.alt}
                // Only the first rows load right away; the rest load as you scroll.
                loading={index < 8 ? "eager" : "lazy"}
                decoding="async"
                width={640}
                height={800}
                className="aspect-[4/5] h-auto w-full object-cover transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:transition-none"
              />
              {/* The piece in the photo, shown while pointed at (computers). */}
              <span className="pointer-events-none absolute inset-x-3 bottom-3 text-left font-mono text-[0.75rem] text-white uppercase opacity-0 transition-opacity duration-300 [text-shadow:0_1px_8px_rgb(0_0_0/0.6)] group-hover:opacity-100 group-focus-visible:opacity-100">
                {p.product.name}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {/* The large view of one photo, over a dark frosted layer. */}
      {open !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={photos[open].alt}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setOpenId(null)}
        >
          <img
            src={photos[open].image.large}
            alt={photos[open].alt}
            className="max-h-full max-w-full rounded-[14px] object-contain"
            onClick={(e) => e.stopPropagation()}
          />

          {/* Close, previous and next buttons. */}
          <button
            type="button"
            onClick={() => setOpenId(null)}
            aria-label="Close photo"
            className="glass absolute top-4 right-4 grid size-10 place-items-center rounded-full text-white"
          >
            <CloseIcon />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenId(photos[(open - 1 + photos.length) % photos.length].id);
            }}
            aria-label="Previous photo"
            className="glass absolute left-4 grid size-10 place-items-center rounded-full text-xl text-white"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenId(photos[(open + 1) % photos.length].id);
            }}
            aria-label="Next photo"
            className="glass absolute right-4 grid size-10 place-items-center rounded-full text-xl text-white"
          >
            ›
          </button>
        </div>
      )}
    </main>
  );
}
