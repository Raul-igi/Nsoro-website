// HomePage (shown at /shop): the photo gallery wall.
// Photos sit on a dark wall of rounded tiles. MAIN_PHOTOS_ONLY (below) picks between
// two versions: just the main photo of each piece, shown once, or every photo on an
// endless wall. On the endless wall, visitors drag (or flick, or scroll with a
// trackpad) in any direction:
// - sideways the wall never ends: it keeps repeating to the left and right;
// - up and down it has a top and a bottom. Pulling past either end stretches a little
//   and springs back, like scrolling past the end of a page on a phone.
// Photos drift gently inside their frames as the wall moves, which gives
// a sense of depth. Tapping a photo grows it to fill the screen, with the piece's
// name, price and a button to its product page.
//
// Built for speed (see the performance notes in memory / README):
// - Only enough columns to cover the screen (plus a margin) exist. When a column leaves
//   the left or right edge it wraps around to the other side, so the wall looks endless
//   sideways while the page holds only a few dozen tiles.
// - While moving, tiles are positioned directly (not by React re-rendering), once per
//   screen refresh, using only "transform", which the graphics chip handles cheaply.
// - Each tile picks the smallest photo file that looks sharp at its size.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Link } from "react-router";
import { CloseIcon } from "../components/icons";
import { photoSrcSet, useCatalog, type Photo } from "../data/products";
import { usePrice } from "../store/currency";
import { shade } from "../lib/color";
import { useMediaQuery } from "../lib/useMediaQuery";
import { useUi } from "../store/ui";

// What the wall shows:
// - true: only the main (first) photo of each product colour, each one once, in a
//   centred group that moves up and down only;
// - false: every photo, repeated so the wall never ends sideways.
const MAIN_PHOTOS_ONLY = true;

// The wall's own colour: near-black, like a dark gallery wall.
const WALL_COLOUR = "#121213";

// How the wall is measured. Phones get bigger tiles (about two across), computers
// smaller ones (about four across), with a small gap between them.
interface Layout {
  tileW: number; // tile width in pixels
  tileH: number; // tile height (photos are 4:5, so 1.25 x the width)
  gap: number;
  cellW: number; // tile plus gap: the distance from one tile to the next
  cellH: number;
  cols: number; // how many columns and rows of tiles exist
  rows: number;
  width: number; // the width of one full sideways repeat of the wall
  height: number; // the wall's full height, from its top edge to its bottom edge
}

// Space kept clear above the wall's top (for the header) and below its bottom.
const TOP_SPACE = 88;
const BOTTOM_SPACE = 24;

// Work out the tile sizes for a screen. There are always enough columns to cover the
// screen plus one spare on each side, so a column wrapping from one edge to the other
// always does so off-screen. There are enough rows for every photo to appear, and for
// the wall to be at least a little taller than the screen so there's something to scroll.
function measure(viewW: number, viewH: number, photoCount: number): Layout {
  const phone = viewW < 640;
  if (MAIN_PHOTOS_ONLY) return measureOnce(viewW, photoCount, phone);
  const tileW = Math.round(
    phone ? viewW * 0.56 : Math.min(Math.max(viewW * 0.24, 220), 420),
  );
  const tileH = Math.round(tileW * 1.25);
  const gap = phone ? 8 : 12;
  const cellW = tileW + gap;
  const cellH = tileH + gap;
  const cols = Math.max(6, Math.ceil(viewW / cellW) + 2);
  const rows = Math.max(
    Math.ceil(photoCount / cols) + 1,
    Math.ceil(viewH / cellH) + 1,
  );
  return {
    tileW,
    tileH,
    gap,
    cellW,
    cellH,
    cols,
    rows,
    width: cols * cellW,
    // The rows, minus the last gap, plus the half tile the lowered columns stick out.
    height: rows * cellH - gap + cellH / 2,
  };
}

// The same measurements when each photo appears only once: as many columns as fit
// between the side margins (two on phones), and just enough rows for the photos.
function measureOnce(
  viewW: number,
  photoCount: number,
  phone: boolean,
): Layout {
  const margin = phone ? 16 : 32;
  const gap = phone ? 8 : 12;
  const room = viewW - margin * 2;
  const tileW = Math.round(
    phone ? (room - gap) / 2 : Math.min(Math.max(viewW * 0.24, 220), 420),
  );
  const tileH = Math.round(tileW * 1.25);
  const cellW = tileW + gap;
  const cellH = tileH + gap;
  const fitting = phone ? 2 : Math.floor((room + gap) / cellW);
  const cols = Math.min(photoCount, fitting);
  const rows = Math.ceil(photoCount / cols);
  // The second column hangs half a tile lower, so it only adds to the height when the
  // last row reaches that column.
  const inLastRow = photoCount - (rows - 1) * cols;
  return {
    tileW,
    tileH,
    gap,
    cellW,
    cellH,
    cols,
    rows,
    width: cols * cellW - gap,
    height: rows * cellH - gap + (inLastRow > 1 ? cellH / 2 : 0),
  };
}

// How far up and down the wall may be moved. "max" shows the wall's top just under the
// header; "min" shows its bottom just above the screen's bottom edge. (If the whole wall
// fits on the screen, it just sits in the middle of the space below the header.)
function verticalLimits(layout: Layout, viewH: number) {
  const max = TOP_SPACE;
  const min = viewH - BOTTOM_SPACE - layout.height;
  if (min > max) {
    const middle = (min + max) / 2;
    return { min: middle, max: middle };
  }
  return { min, max };
}

// Keep a number between a lowest and a highest value.
function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

// Keep a number inside 0..size, wrapping round like a clock (works for negatives too).
function wrap(value: number, size: number) {
  return ((value % size) + size) % size;
}

// Which photo goes in which tile. Stepping through the photos several at a time (7, or
// the nearest smaller step that still reaches every photo) spreads them out, so the same
// look (or the same photo) rarely sits right next to itself. The first product's main
// photo goes in the first tile, which starts centred at the top.
function greatestCommonDivisor(a: number, b: number): number {
  return b ? greatestCommonDivisor(b, a % b) : a;
}
function photoForTile(tile: number, photoCount: number) {
  // Each photo shown once: simply keep the shop's own product order.
  if (MAIN_PHOTOS_ONLY) return tile;
  let step = 7;
  while (step > 1 && greatestCommonDivisor(step, photoCount) !== 1) step--;
  return (tile * step) % photoCount;
}

// Physics for the flick: how quickly a released wall slows down (per 16 ms frame),
// and the speed at which it is considered stopped.
const FRICTION = 0.94;
const STOP_SPEED = 0.02; // pixels per millisecond
// Pulling past the top or bottom: the wall follows the finger only this much (it
// feels like stretching), and on release it springs back this much of the way per frame.
const STRETCH = 0.35;
const SPRING = 0.18;
// A press that moves less than this many pixels is a tap (opens the photo), not a drag.
const TAP_DISTANCE = 6;
// How far a photo drifts inside its frame (as a share of the frame), for the depth effect.
const DRIFT = 0.05;

// The page: waits for the catalogue (usually already loaded), then shows the wall.
export function HomePage() {
  const { status, photos: allPhotos, load } = useCatalog();

  // The photos for the wall: just each colour's first (main) photo, or all of them.
  // Remembered between renders, so the wall isn't rebuilt for no reason.
  const photos = useMemo(
    () =>
      MAIN_PHOTOS_ONLY
        ? allPhotos.filter((p) => p.image === p.colorway.images[0])
        : allPhotos,
    [allPhotos],
  );

  // Something went wrong loading the products: say so, with a way to try again.
  if (status === "error") {
    return (
      <main className="grid min-h-dvh place-items-center px-4 text-center">
        <h1 className="sr-only">Nsoro shop</h1>
        <div>
          <p>The shop couldn&apos;t load. Check your connection.</p>
          <button
            type="button"
            onClick={load}
            className="mt-4 underline underline-offset-4"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }
  // Still loading: just the dark wall colour for a moment (no spinner flash).
  if (status === "loading") {
    return <main aria-busy="true" className="min-h-dvh" />;
  }
  // Nothing published yet.
  if (!photos.length) {
    return (
      <main className="grid min-h-dvh place-items-center px-4 text-center">
        <h1 className="sr-only">Nsoro shop</h1>
        <p>New pieces are coming soon.</p>
      </main>
    );
  }
  return <GalleryWall photos={photos} />;
}

// The wall itself, the "drag to explore" hint, and the opened photo.
function GalleryWall({ photos }: { photos: Photo[] }) {
  const setBackground = useUi((s) => s.setBackground);
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const formatPrice = usePrice();

  // The wall's measurements, re-worked out when the window changes size.
  const [layout, setLayout] = useState(() =>
    measure(window.innerWidth, window.innerHeight, photos.length),
  );
  // The photo opened full screen (its number in `photos`) and where its tile was on
  // screen, so the photo can grow out of (and shrink back into) that tile.
  const [opened, setOpened] = useState<{
    index: number;
    from: DOMRect | null;
  } | null>(null);
  // Whether there is anything to drag to: not when every photo already fits on screen.
  const { min: lowest, max: highest } = verticalLimits(
    layout,
    window.innerHeight,
  );
  const canExplore = !MAIN_PHOTOS_ONLY || lowest < highest;
  // Whether the visitor has moved the wall yet (hides the hint once they have).
  const [explored, setExplored] = useState(false);

  // Everything that changes many times a second lives in refs (not React state), so
  // changing it doesn't make React rebuild the page.
  const frameRef = useRef<HTMLElement | null>(null);
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const offset = useRef({ x: 0, y: 0 }); // how far the wall has been moved
  const velocity = useRef({ x: 0, y: 0 }); // flick speed, pixels per ms
  const frameRequest = useRef(0); // the pending screen-refresh update, if any
  const lastFrame = useRef(0); // time of the previous coasting frame
  const dragged = useRef(false); // true if the current press turned into a drag
  const press = useRef<{
    id: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
    t: number;
  } | null>(null);

  // The wall uses the dark gallery colour, and the page stays still underneath it
  // (no pull-to-refresh or trackpad "back" swipe while dragging). Both are undone on leave.
  useEffect(() => {
    setBackground(WALL_COLOUR);
    const root = document.documentElement;
    root.style.overscrollBehavior = "none";
    return () => {
      root.style.overscrollBehavior = "";
    };
  }, [setBackground]);

  // Re-measure the wall when the window is resized or a phone is rotated.
  useEffect(() => {
    const onResize = () =>
      setLayout(measure(window.innerWidth, window.innerHeight, photos.length));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [photos.length]);

  // The tiles: one per column and row, each with its photo. The first tile showing a
  // given photo is the "real" one; repeats are skipped by screen readers and the Tab
  // key, so each photo is announced once.
  const tiles = useMemo(() => {
    const seen = new Set<number>();
    const list: { col: number; row: number; photo: number; repeat: boolean }[] =
      [];
    for (let row = 0; row < layout.rows; row++) {
      for (let col = 0; col < layout.cols; col++) {
        // Each photo shown once: leave the rest of the last row empty.
        if (MAIN_PHOTOS_ONLY && list.length === photos.length) break;
        const photo = photoForTile(row * layout.cols + col, photos.length);
        list.push({ col, row, photo, repeat: seen.has(photo) });
        seen.add(photo);
      }
    }
    return list;
  }, [layout, photos.length]);

  // Place every tile for the wall's current offset. Sideways, each tile wraps to the far
  // side once it's a whole tile past an edge; up and down, the wall simply moves. Odd columns sit half a tile lower than even
  // ones, so the wall reads as a staggered collage rather than a plain grid.
  // The photo inside each tile is nudged a little against its position on screen, so
  // photos seem to sit slightly behind the wall (the depth "drift").
  const draw = useCallback(() => {
    const { cellW, cellH, tileW, tileH, width } = layout;
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;
    tiles.forEach((tile, i) => {
      const el = tileRefs.current[i];
      if (!el) return;
      const stagger = tile.col % 2 ? cellH / 2 : 0;
      // Shown once, the columns stay centred; otherwise they wrap round endlessly.
      const x = MAIN_PHOTOS_ONLY
        ? (viewW - width) / 2 + tile.col * cellW
        : wrap(tile.col * cellW + offset.current.x + cellW, width) - cellW;
      const y = tile.row * cellH + stagger + offset.current.y;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const img = imgRefs.current[i];
      if (img && !reduceMotion) {
        // -1 at the left/top edge of the screen, +1 at the right/bottom edge.
        const fromCentreX = (x + tileW / 2 - viewW / 2) / viewW;
        const fromCentreY = (y + tileH / 2 - viewH / 2) / viewH;
        img.style.transform = `translate3d(${-fromCentreX * DRIFT * 100}%, ${-fromCentreY * DRIFT * 100}%, 0) scale(1.12)`;
      }
    });
  }, [layout, tiles, reduceMotion]);

  // The wall's current up/down limits (see verticalLimits).
  const limits = useCallback(
    () => verticalLimits(layout, window.innerHeight),
    [layout],
  );

  // Start at the top of the wall with the first tile centred sideways, and re-place
  // everything whenever the layout changes (keeping the wall within its top and
  // bottom). Runs before the browser paints, so nothing jumps.
  const placed = useRef(false);
  useLayoutEffect(() => {
    const { min, max } = limits();
    if (!placed.current) {
      offset.current = { x: (window.innerWidth - layout.tileW) / 2, y: max };
      placed.current = true;
    }
    offset.current.y = clamp(offset.current.y, min, max);
    draw();
  }, [draw, layout, limits]);

  // Move the wall by some pixels and redraw on the next screen refresh (at most once
  // per refresh, however many movements arrive in between).
  // Up and down, a finger drag ("stretch") can pull a little past the top or bottom,
  // with resistance; the wheel and trackpad simply stop at the ends.
  const moveBy = useCallback(
    (dx: number, dy: number, stretch: boolean) => {
      const { min, max } = limits();
      const y = offset.current.y;
      offset.current.x += dx;
      if (!stretch) offset.current.y = clamp(y + dy, min, max);
      else if (y > max || y < min) offset.current.y = y + dy * STRETCH;
      else offset.current.y = y + dy;
      cancelAnimationFrame(frameRequest.current);
      frameRequest.current = requestAnimationFrame(draw);
    },
    [draw, limits],
  );

  // After a release: keep the wall gliding, slowing a little each frame until it stops.
  // If it's past the top or bottom (pulled there, or carried there by a flick), the
  // up/down glide stops and the wall springs back to the edge instead.
  // (A named function, so each frame can ask for the next one by name.)
  const coast = useCallback(
    function coastFrame(now: number) {
      const dt = Math.min(48, now - lastFrame.current || 16);
      lastFrame.current = now;
      const v = velocity.current;
      const { min, max } = limits();
      offset.current.x += v.x * dt;
      offset.current.y += v.y * dt;
      const slow = FRICTION ** (dt / 16);
      v.x *= slow;
      v.y *= slow;
      // Past an end: drop the up/down speed and ease back towards the edge.
      const edge = clamp(offset.current.y, min, max);
      const overshoot = offset.current.y - edge;
      if (overshoot) {
        v.y = 0;
        offset.current.y =
          Math.abs(overshoot) < 0.5
            ? edge
            : edge + overshoot * (1 - SPRING) ** (dt / 16);
      }
      draw();
      if (Math.hypot(v.x, v.y) > STOP_SPEED || offset.current.y !== edge) {
        frameRequest.current = requestAnimationFrame(coastFrame);
      }
    },
    [draw, limits],
  );

  // Glide the wall smoothly by a set distance (keyboard arrows, focusing a tile),
  // stopping at the top or bottom of the wall.
  const glideBy = useCallback(
    (dx: number, wantedDy: number) => {
      cancelAnimationFrame(frameRequest.current);
      const start = { ...offset.current };
      const { min, max } = limits();
      const dy = clamp(start.y + wantedDy, min, max) - start.y;
      const began = performance.now();
      const duration = reduceMotion ? 1 : 450;
      const step = (now: number) => {
        const t = Math.min(1, (now - began) / duration);
        const eased = 1 - (1 - t) ** 3; // fast start, gentle landing
        offset.current = { x: start.x + dx * eased, y: start.y + dy * eased };
        draw();
        if (t < 1) frameRequest.current = requestAnimationFrame(step);
      };
      frameRequest.current = requestAnimationFrame(step);
    },
    [draw, reduceMotion, limits],
  );

  // Stop any running animation when leaving the page.
  useEffect(() => () => cancelAnimationFrame(frameRequest.current), []);

  // Press down (finger, mouse or pen): stop any glide and remember where it started.
  // The movement and release are followed on the whole window, so a drag keeps working
  // even if the pointer slides over the header.
  function onPointerDown(e: ReactPointerEvent) {
    if (e.button !== 0 || opened) return;
    cancelAnimationFrame(frameRequest.current);
    velocity.current = { x: 0, y: 0 };
    dragged.current = false;
    press.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
    };
  }

  // Follow the pointer while it's pressed, and let go into a glide when it's released.
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const p = press.current;
      if (!p || e.pointerId !== p.id) return;
      // Only becomes a drag after a few pixels, so a slightly shaky tap still opens.
      if (
        !dragged.current &&
        Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > TAP_DISTANCE
      ) {
        dragged.current = true;
        frameRef.current?.classList.add("is-dragging");
        setExplored(true);
      }
      if (!dragged.current) return;
      // Measure the speed from the previous position, smoothing out jitter.
      const now = performance.now();
      const dt = Math.max(1, now - p.t);
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      velocity.current = {
        x: velocity.current.x * 0.3 + (dx / dt) * 0.7,
        y: velocity.current.y * 0.3 + (dy / dt) * 0.7,
      };
      p.x = e.clientX;
      p.y = e.clientY;
      p.t = now;
      moveBy(dx, dy, true);
    };
    const onUp = (e: PointerEvent) => {
      const p = press.current;
      if (!p || e.pointerId !== p.id) return;
      press.current = null;
      frameRef.current?.classList.remove("is-dragging");
      // Forget the drag just after this release, once the browser has sent (and
      // openTile has ignored) the click that follows it, so the next tap or Enter
      // key press opens a photo again.
      window.setTimeout(() => {
        dragged.current = false;
      }, 0);
      // Glide on if the pointer was still moving just before it was released;
      // otherwise stand still (the glide also springs the wall back if it was pulled
      // past the top or bottom).
      if (!dragged.current) return;
      if (performance.now() - p.t >= 80) velocity.current = { x: 0, y: 0 };
      lastFrame.current = performance.now();
      frameRequest.current = requestAnimationFrame(coast);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [moveBy, coast]);

  // Mouse wheel and two-finger trackpad scrolling move the wall too: sideways endlessly,
  // up and down until the top or bottom.
  // (Added by hand because React's own wheel listener isn't allowed to stop the page
  // from scrolling or the browser from going "back" on a sideways swipe.)
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (e: WheelEvent) => {
      if (opened) return;
      e.preventDefault();
      cancelAnimationFrame(frameRequest.current);
      // Shift + wheel on a plain mouse moves sideways.
      const sideways = e.shiftKey && !e.deltaX;
      moveBy(
        -(sideways ? e.deltaY : e.deltaX),
        sideways ? 0 : -e.deltaY,
        false,
      );
      setExplored(true);
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [moveBy, opened]);

  // Keyboard: arrow keys glide the wall one tile at a time.
  useEffect(() => {
    if (opened) return;
    const onKey = (e: KeyboardEvent) => {
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [layout.cellW, 0],
        ArrowRight: [-layout.cellW, 0],
        ArrowUp: [0, layout.cellH],
        ArrowDown: [0, -layout.cellH],
      };
      const move = moves[e.key];
      if (!move) return;
      e.preventDefault();
      glideBy(move[0], move[1]);
      setExplored(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layout, glideBy, opened]);

  // Tabbing to a tile that's partly off-screen glides the wall to bring it into view.
  function onTileFocus(i: number) {
    const rect = tileRefs.current[i]?.getBoundingClientRect();
    if (!rect) return;
    const margin = 80;
    let dx = 0;
    let dy = 0;
    if (rect.left < margin) dx = margin - rect.left;
    else if (rect.right > window.innerWidth - margin)
      dx = window.innerWidth - margin - rect.right;
    if (rect.top < margin) dy = margin - rect.top;
    else if (rect.bottom > window.innerHeight - margin)
      dy = window.innerHeight - margin - rect.bottom;
    if (dx || dy) glideBy(dx, dy);
  }

  // A tap (not a drag) on a tile opens its photo, growing out of the tile.
  function openTile(i: number) {
    if (dragged.current) return;
    const rect = tileRefs.current[i]?.getBoundingClientRect() ?? null;
    setOpened({ index: tiles[i].photo, from: rect });
  }

  // Pointing at a tile softly tints the wall with that piece's colour (mouse only).
  function tint(photo: Photo) {
    if (press.current) return;
    setBackground(shade(photo.colorway.background, -0.55));
  }

  return (
    <>
      <h1 className="sr-only">Nsoro shop</h1>

      {/* The wall: a fixed full-screen frame that hides everything outside the screen.
          touch-none tells phones not to scroll or zoom here, because we move the wall
          ourselves. It sits above the coloured background (z-[1]) and under the header. */}
      <main
        ref={frameRef}
        onPointerDown={onPointerDown}
        aria-label="Photo gallery. Drag or use the arrow keys to explore."
        className="gallery-wall fixed inset-0 z-[1] touch-none overflow-hidden select-none"
      >
        {/* One wrapper for all tiles, so they can shrink back together while dragging. */}
        <div className="gallery-tiles absolute inset-0">
          {tiles.map((tile, i) => {
            const photo = photos[tile.photo];
            const label = `${photo.product.name} / ${formatPrice(photo.product.price)}`;
            return (
              // The tile's position is set by draw() above, not here, so React never
              // resets it. Its size comes from the layout.
              <div
                key={`${tile.col}-${tile.row}`}
                ref={(el) => {
                  tileRefs.current[i] = el;
                }}
                className="absolute top-0 left-0 will-change-transform"
                style={{ width: layout.tileW, height: layout.tileH }}
                aria-hidden={tile.repeat || undefined}
              >
                {/* The tile itself: a button that opens the photo. It fades and grows
                    in when the page opens, the middle tiles first (delay by distance). */}
                <button
                  type="button"
                  tabIndex={tile.repeat ? -1 : undefined}
                  onClick={() => openTile(i)}
                  onFocus={() => onTileFocus(i)}
                  onMouseEnter={() => tint(photo)}
                  aria-label={`${photo.alt}. ${label}`}
                  className="gallery-tile group relative block size-full overflow-hidden rounded-[14px] bg-white/5"
                  style={{
                    animationDelay: `${Math.min(tile.col + tile.row, 8) * 60}ms`,
                  }}
                >
                  {/* The photo, a little larger than its frame so it has room to drift. */}
                  <img
                    ref={(el) => {
                      imgRefs.current[i] = el;
                    }}
                    src={photo.image.medium}
                    srcSet={photoSrcSet(photo.image)}
                    sizes={`${layout.tileW}px`}
                    alt=""
                    draggable={false}
                    decoding="async"
                    // The tiles near the middle load first; the rest follow.
                    fetchPriority={tile.col + tile.row < 3 ? "high" : "low"}
                    className="pointer-events-none size-full object-cover will-change-transform"
                  />

                  {/* Name and price, shown while pointed at or focused (computers). */}
                  <span className="pointer-events-none absolute inset-x-3 bottom-3 translate-y-1 font-mono text-[0.75rem] text-white uppercase opacity-0 transition duration-300 [text-shadow:0_1px_8px_rgb(0_0_0/0.6)] group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                    {label}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </main>

      {/* A small hint at the bottom until the visitor first moves the wall (never
          shown when all the photos already fit on the screen). */}
      <p
        aria-hidden="true"
        className={`glass pointer-events-none fixed bottom-6 left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-2 font-mono text-[0.75rem] uppercase transition-opacity duration-500 ${
          explored || !canExplore ? "opacity-0" : "opacity-100"
        }`}
      >
        Drag to explore
      </p>

      {/* The opened photo. */}
      {opened && (
        <PhotoViewer
          photos={photos}
          index={opened.index}
          from={opened.from}
          reduceMotion={reduceMotion}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  );
}

// PhotoViewer: one photo filling the screen, grown out of the tile that was tapped.
// Shows the piece's name and price with a button to its product page; the arrows (or
// keyboard) step through the other photos, and Escape, the X or a tap outside closes it.
function PhotoViewer({
  photos,
  index: startIndex,
  from,
  reduceMotion,
  onClose,
}: {
  photos: Photo[];
  index: number;
  from: DOMRect | null;
  reduceMotion: boolean;
  onClose: () => void;
}) {
  const setBackground = useUi((s) => s.setBackground);
  const [index, setIndex] = useState(startIndex);
  const [closing, setClosing] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const formatPrice = usePrice();
  const photo = photos[index];
  const product = photo.product;
  const colorway = photo.colorway;

  // The page takes the colour of the piece in the photo.
  useEffect(() => {
    setBackground(shade(colorway.background, -0.35));
  }, [colorway.background, setBackground]);

  // The transform that makes the big photo sit exactly over the tile it came from.
  // ("FLIP": draw the photo at its final place, then start it shrunk over the tile.)
  function overTile() {
    const img = imgRef.current;
    if (!img || !from) return "";
    const to = img.getBoundingClientRect();
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    return `translate(${dx}px, ${dy}px) scale(${from.width / to.width})`;
  }

  // Opening: start the photo over its tile, then on the next frame let it glide to
  // full size. Runs before the first paint, so the photo never flashes at full size.
  useLayoutEffect(() => {
    const img = imgRef.current;
    if (!img || reduceMotion) return;
    img.style.transition = "none";
    img.style.transform = overTile();
    img.getBoundingClientRect(); // makes the browser apply the starting position now
    requestAnimationFrame(() => {
      img.style.transition = "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)";
      img.style.transform = "";
    });
    // Runs once on purpose: only the first photo grows out of its tile.
  }, []);

  // Closing: the photo shrinks back into its tile (if it's still the photo that was
  // tapped), the dark layer fades, and then the viewer is removed.
  const close = useCallback(() => {
    setClosing(true);
    const img = imgRef.current;
    if (img && !reduceMotion && index === startIndex) {
      img.style.transition = "transform 380ms cubic-bezier(0.4, 0, 0.2, 1)";
      img.style.transform = overTile();
    }
    window.setTimeout(onClose, reduceMotion ? 0 : 380);
    // overTile only reads refs and the starting tile.
  }, [index, startIndex, onClose, reduceMotion]);

  // Step to the next or previous photo, looping round at the ends.
  const step = useCallback(
    (by: number) => {
      setIndex((i) => (i + by + photos.length) % photos.length);
    },
    [photos.length],
  );

  // Keyboard: Escape closes, left and right arrows move between photos.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, step]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={photo.alt}
      onClick={close}
      className={`gallery-viewer fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-black/85 px-4 pt-20 pb-6 sm:pt-6 ${
        closing ? "is-closing" : ""
      }`}
    >
      {/* The photo. Clicks on it don't close the viewer. Keyed by photo so stepping to
          another one swaps it with a quick fade instead of the grow animation. */}
      <img
        key={photo.id}
        ref={imgRef}
        src={photo.image.large}
        srcSet={photoSrcSet(photo.image)}
        sizes="(max-width: 639px) 92vw, 70vh"
        alt={photo.alt}
        onClick={(e) => e.stopPropagation()}
        // The width is fixed from the screen size (the height follows from the 4:5
        // shape), so the photo has its final size before it has even downloaded, which
        // the grow animation needs. Until the sharp version arrives, the smaller copy
        // the tile already downloaded shows underneath, so it never appears empty.
        style={{ backgroundImage: `url(${photo.image.medium})` }}
        className={`aspect-[4/5] h-auto w-[min(92vw,calc((100dvh-13rem)*0.8))] rounded-[14px] bg-cover bg-center object-cover sm:w-[min(70vw,calc((100dvh-9rem)*0.8))] ${
          index === startIndex ? "" : "gallery-fade-in"
        }`}
      />

      {/* The piece in the photo: name and price, and a button to its product page. */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="gallery-info flex w-full max-w-[min(92vw,560px)] items-center justify-between gap-4 text-white"
      >
        <div className="min-w-0 font-mono text-[0.8125rem] uppercase">
          <p className="truncate">{product.name}</p>
          <p className="opacity-70">{formatPrice(product.price)}</p>
        </div>
        <Link
          to={`/product/${product.slug}?color=${colorway.id}`}
          className="btn-white shrink-0 px-6"
        >
          View piece
        </Link>
      </div>

      {/* Close, previous and next buttons. */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          close();
        }}
        aria-label="Close photo"
        className="glass absolute top-4 right-4 z-10 grid size-10 place-items-center rounded-full text-white sm:top-6 sm:right-6"
      >
        <CloseIcon />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          step(-1);
        }}
        aria-label="Previous photo"
        className="glass absolute top-1/2 left-3 grid size-10 -translate-y-1/2 place-items-center rounded-full text-xl text-white sm:left-6"
      >
        ‹
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          step(1);
        }}
        aria-label="Next photo"
        className="glass absolute top-1/2 right-3 grid size-10 -translate-y-1/2 place-items-center rounded-full text-xl text-white sm:right-6"
      >
        ›
      </button>
    </div>
  );
}
