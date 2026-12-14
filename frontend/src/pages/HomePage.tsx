// HomePage (shown at /shop): the photo gallery wall.
// The main photo of each piece, shown once, in a centred, staggered group on a dark
// wall. The photos answer to the visitor's hands:
// - pinching with two fingers (or scrolling with a mouse) shrinks the group a little,
//   loosening the photos like prints on a table, and brings it back;
// - dragging moves it. Each photo follows at its own pace, so the group stretches and
//   gathers again, then glides and settles back into place when let go.
// When nobody touches the page for a moment, the photos float as if on water.
//   Pointing at one with a mouse, or holding a finger on it, stops just that one.
// Tapping a photo grows it to fill the screen, with the piece's name, price and a
// button to its product page.
//
// Built for speed (see the performance notes in memory / README):
// - Photos are moved directly (not by React re-rendering), once per screen refresh,
//   using only "transform", which the graphics chip handles cheaply.
// - This animation only runs while something is moving, then stops completely. (The
//   floating is done by the browser itself, see lib/floating.ts.)
// - Only photos on or near the screen are moved and downloaded, so it stays quick with
//   hundreds of products.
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
import { startFloating, type Floating } from "../lib/floating";
import { useMediaQuery } from "../lib/useMediaQuery";
import { useUi } from "../store/ui";

// The wall's own colour: near-black, like a dark gallery wall.
const WALL_COLOUR = "#121213";

// Space kept clear above the wall's top (for the header) and below its bottom.
const TOP_SPACE = 88;
const BOTTOM_SPACE = 24;

// How far the group can be zoomed: from its normal size (100%) down to 80%. It's there
// to play with, not to look at details (tapping a photo does that).
const MIN_ZOOM = 0.8;
const MAX_ZOOM = 1;
// Zooming can pull this much past those ends before it springs back, like elastic.
const ZOOM_STRETCH = 1.12;

// Loose prints: as the group is zoomed out, the photos drift apart and tilt, like
// prints dropped on a table, and straighten up again on the way back.
// The photos take turns with these tilts (in degrees, reached at the smallest zoom).
const TILTS = [-5, 4, 3, -4];
// How much of the zoom the spaces between photos follow (less than 1 = drifting apart).
const SPREAD = 0.55;
// While dragged, photos that trail behind also lean: degrees per pixel, and the most.
const LEAN = 0.06;
const MAX_LEAN = 6;

// Physics for the flick: how much speed is kept per 16 ms frame, normally and once
// the group has been thrown past its resting place.
const FRICTION = 0.94;
const EDGE_FRICTION = 0.8;
// How much of the way back to its resting place the group springs per frame.
const SPRING = 0.1;
// Pulling past the resting place gets harder the further it goes; at this many pixels
// the group follows at half the finger's speed.
const STRETCH = 100;
// How quickly each photo catches up with the hand (share of the way per frame). The
// photos take turns with these, so some trail behind others and the group feels alive.
const FOLLOW = [0.32, 0.17, 0.23];
// A press that moves less than this many pixels is a tap (opens the photo), not a drag.
const TAP_DISTANCE = 6;
// How far a photo drifts inside its frame (as a share of the frame), for depth.
const DRIFT = 0.05;

// Touch screens: holding a finger still on a photo is like pointing at it with a mouse.
// After the first time the photo is brought forward (the others fade back a little);
// from the second, lifting the finger doesn't open the photo, as it was only a look.
const HOLD_MS = 200;
const LOOK_MS = 500;

// How long the page must be left alone before the photos start to float.
const IDLE_MS = 1000;
// How high they're lifted: a share of a photo's height, up to the size of the gap between
// photos on computers, so they don't cover each other.
const FLOAT_RISE = 0.05;
const MAX_FLOAT_RISE = 12;
// How long the swell takes to travel one column across, and one row down.
const SWELL_ACROSS = 350;
const SWELL_DOWN = 450;

// How the wall is measured.
interface Layout {
  tileW: number; // tile width in pixels
  tileH: number; // tile height (photos are 4:5, so 1.25 x the width)
  cellW: number; // tile plus gap: the distance from one tile to the next
  cellH: number;
  width: number; // the size of the whole group of photos
  height: number;
  viewW: number; // the size of the screen it was measured for
  viewH: number;
  margin: number; // space kept clear at the sides
  fits: boolean; // whether every photo is on screen at once (no scrolling needed)
  // The middle of each tile, measured from the middle of the group.
  tiles: { x: number; y: number }[];
}

// Work out the tile sizes and places for a screen. Every second column hangs half a
// tile lower, so it reads as a staggered collage, not a plain grid.
// 1. First try to show every photo at once: of all possible numbers of columns, take
//    the one that gives the biggest photos (never bigger than the normal size).
// 2. If that would make them too small to enjoy, use the normal size instead, and the
//    visitor scrolls through the rows.
function measure(viewW: number, viewH: number, photoCount: number): Layout {
  const phone = viewW < 640;
  const margin = phone ? 16 : 32;
  const gap = phone ? 8 : 12;
  const roomX = viewW - margin * 2;
  const roomY = viewH - TOP_SPACE - BOTTOM_SPACE;
  // The normal (biggest) and the smallest acceptable width of a photo.
  const normalW = Math.floor(
    phone ? (roomX - gap) / 2 : Math.min(Math.max(viewW * 0.24, 220), 420),
  );
  const smallestW = phone ? 125 : 200;

  // How many rows tall the group is with some number of columns. The lowered column
  // adds half a row, but only when the last row reaches it.
  const rowsFor = (cols: number) => {
    const rows = Math.ceil(photoCount / cols);
    const inLastRow = photoCount - (rows - 1) * cols;
    return rows + (inLastRow > 1 ? 0.5 : 0);
  };

  // Step 1: the number of columns that shows every photo at the biggest size.
  let cols = 1;
  let tileW = 0;
  for (let c = 1; c <= photoCount; c++) {
    const widthLimit = (roomX + gap) / c - gap;
    const heightLimit = ((roomY + gap) / rowsFor(c) - gap) / 1.25;
    const size = Math.floor(Math.min(normalW, widthLimit, heightLimit));
    if (size >= tileW) {
      cols = c;
      tileW = size;
    }
  }
  // Step 2: too small, so normal size and scrolling.
  const fits = tileW >= smallestW;
  if (!fits) {
    tileW = normalW;
    cols = clamp(Math.floor((roomX + gap) / (tileW + gap)), 1, photoCount);
  }

  const tileH = Math.floor(tileW * 1.25);
  const cellW = tileW + gap;
  const cellH = tileH + gap;
  const width = cols * cellW - gap;
  const height = rowsFor(cols) * cellH - gap;
  // The place of each photo, row by row, in the shop's own product order.
  const tiles = Array.from({ length: photoCount }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      x: col * cellW + tileW / 2 - width / 2,
      y: row * cellH + (col % 2 ? cellH / 2 : 0) + tileH / 2 - height / 2,
    };
  });
  return {
    tileW,
    tileH,
    cellW,
    cellH,
    width,
    height,
    viewW,
    viewH,
    margin,
    fits,
    tiles,
  };
}

// Where the group is: how far it's moved from the middle, and how much it's zoomed.
interface View {
  x: number;
  y: number;
  zoom: number;
}

// How much the distances between photos are scaled at a given zoom (see SPREAD).
function spacing(zoom: number) {
  return 1 + (zoom - 1) * SPREAD;
}

// How far from the middle the group may rest at a given zoom. It's 0 while the group
// fits on the screen (it always settles in the middle), and grows once it's bigger than
// the screen, so every edge can be reached.
function reach(layout: Layout, zoom: number) {
  const roomX = layout.viewW - layout.margin * 2;
  const roomY = layout.viewH - TOP_SPACE - BOTTOM_SPACE;
  return {
    x: Math.max(0, (layout.width * spacing(zoom) - roomX) / 2),
    y: Math.max(0, (layout.height * spacing(zoom) - roomY) / 2),
  };
}

// The point the group is centred on: the middle of the space below the header.
function centreOf(layout: Layout) {
  return {
    x: layout.viewW / 2,
    y: (TOP_SPACE + layout.viewH - BOTTOM_SPACE) / 2,
  };
}

// Keep a number between a lowest and a highest value.
function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

// Move a position by a finger's movement, with resistance past the resting range.
function pull(value: number, by: number, range: number) {
  const past = Math.max(0, Math.abs(value) - range);
  return value + by / (1 + past / STRETCH);
}

// The page: waits for the catalogue (usually already loaded), then shows the wall.
export function HomePage() {
  const { status, photos: allPhotos, load } = useCatalog();

  // The photos for the wall: just each colour's first (main) photo.
  // Remembered between renders, so the wall isn't rebuilt for no reason.
  const photos = useMemo(
    () => allPhotos.filter((p) => p.image === p.colorway.images[0]),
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
  // The key is the list of photos: when a piece is added or archived while the page is
  // open, the wall is rebuilt for the new set (its tile places, and any opened photo,
  // belong to the old one).
  return <GalleryWall key={photos.map((p) => p.id).join()} photos={photos} />;
}

// The wall itself and the opened photo.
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

  // Everything that changes many times a second lives in refs (not React state), so
  // changing it doesn't make React rebuild the page.
  const frameRef = useRef<HTMLElement | null>(null);
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);
  const imgRefs = useRef<(HTMLImageElement | null)[]>([]);
  const target = useRef<View>({ x: 0, y: 0, zoom: 1 }); // where the group is heading
  const followers = useRef<View[]>([]); // where each photo has got to so far
  const nearRef = useRef<boolean[]>([]); // which photos are on or near the screen
  // How many photos (from the top) have been needed so far; only these are downloaded.
  const loadedRef = useRef(0);
  const [loaded, setLoaded] = useState(0);
  const velocity = useRef({ x: 0, y: 0 }); // flick speed, pixels per ms
  const frameRequest = useRef(0); // the pending screen-refresh update (0 = at rest)
  const lastFrame = useRef(0); // time of the previous frame
  const dragged = useRef(false); // true if the current press turned into a drag
  // Every finger (or mouse button) currently pressed, and where it was last seen.
  const fingers = useRef(
    new Map<number, { x: number; y: number; t: number }>(),
  );
  const pressStart = useRef({ x: 0, y: 0 });

  // The photos while they float (null while they don't), and the one under the mouse or
  // a resting finger.
  const floating = useRef<Floating | null>(null);
  const pointedAt = useRef<HTMLElement | null>(null);
  // The photo a finger is held on: since when, and the timer that brings it forward.
  const held = useRef<{ piece: HTMLElement; since: number; timer: number }>(
    null,
  );
  // Taps are ignored until this moment (just after a long look, see LOOK_MS).
  const ignoreTapsUntil = useRef(0);

  // The finger was lifted, or started to drag or pinch: the photo joins the others again.
  const endHold = useCallback(() => {
    if (!held.current) return;
    const { piece, timer } = held.current;
    held.current = null;
    window.clearTimeout(timer);
    piece.classList.remove("is-held");
    const element = piece.firstElementChild as HTMLElement;
    if (pointedAt.current === element) pointedAt.current = null;
    floating.current?.release(element);
  }, []);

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
    // The screen may already have changed while the page was loading, before anyone was
    // listening (e.g. a phone turned sideways), so check once now.
    if (
      window.innerWidth !== layout.viewW ||
      window.innerHeight !== layout.viewH
    )
      onResize();
    return () => window.removeEventListener("resize", onResize);
  }, [photos.length, layout.viewW, layout.viewH]);

  // Put every photo where its follower has got to. The picture inside each frame is
  // also nudged a little against its position on screen, so it seems to sit slightly
  // behind the wall (the depth "drift").
  // While moving, photos well off the screen are left alone (they stay parked where they
  // went out of view). `everything` places those too: on opening, and once at rest, so
  // the Tab key can find them.
  const draw = useCallback(
    (everything: boolean) => {
      const centre = centreOf(layout);
      let furthest = loadedRef.current;
      layout.tiles.forEach((tile, i) => {
        const el = tileRefs.current[i];
        const at = followers.current[i];
        if (!el || !at) return;
        // The middle of the tile, measured from the middle of the wall.
        const x = tile.x * spacing(at.zoom) + at.x;
        const y = tile.y * spacing(at.zoom) + at.y;
        const middle = centre.y + y;
        // Within two screens' height of the top: time to start downloading it. Photos are
        // in row order, so everything before it is loaded as well.
        if (middle < layout.viewH * 2) furthest = Math.max(furthest, i + 1);
        // On screen, or less than a photo's height away from it?
        const near =
          middle > -layout.tileH && middle < layout.viewH + layout.tileH;
        if (near !== nearRef.current[i]) {
          nearRef.current[i] = near;
          el.classList.toggle("is-near", near);
        } else if (!near && !everything) return;
        const left = centre.x + x - layout.tileW / 2;
        const top = centre.y + y - layout.tileH / 2;
        // The tilt: none at normal size, more as it's zoomed out, plus a lean while the
        // photo is trailing behind the hand.
        let tilt = 0;
        if (!reduceMotion) {
          const loose = clamp((1 - at.zoom) / (1 - MIN_ZOOM), 0, 1.5);
          // Trailing up or down leans neighbours opposite ways, so scrolling ruffles them.
          const side = Math.sign(TILTS[i % TILTS.length]);
          const behind =
            (target.current.x - at.x + (target.current.y - at.y) * side) * LEAN;
          tilt =
            TILTS[i % TILTS.length] * loose +
            clamp(behind, -MAX_LEAN, MAX_LEAN);
        }
        el.style.transform = `translate3d(${left}px, ${top}px, 0) rotate(${tilt}deg) scale(${at.zoom})`;
        const img = imgRefs.current[i];
        if (img && !reduceMotion) {
          // Limited to the room the slightly enlarged picture has inside its frame.
          const driftX =
            clamp((-x / layout.viewW) * DRIFT, -DRIFT, DRIFT) * 100;
          const driftY =
            clamp((-y / layout.viewH) * DRIFT, -DRIFT, DRIFT) * 100;
          img.style.transform = `translate3d(${driftX}%, ${driftY}%, 0) scale(1.12)`;
        }
      });
      // Let React add the newly needed photos (only when there are some).
      if (furthest > loadedRef.current) {
        loadedRef.current = furthest;
        setLoaded(furthest);
      }
    },
    [layout, reduceMotion],
  );

  // One step of the movement, run on each screen refresh until everything is at rest.
  // (A named function, so each frame can ask for the next one by name.)
  const animate = useCallback(
    function frame(now: number) {
      const steps = clamp((now - lastFrame.current) / 16, 0.1, 3);
      lastFrame.current = now;
      const to = target.current;
      const v = velocity.current;
      let moving = fingers.current.size > 0 && dragged.current;

      // Nobody is holding the group: let it glide on, and spring back if it's past
      // its resting range or zoomed too far.
      if (!fingers.current.size) {
        const spring = 1 - (1 - SPRING) ** steps;
        to.zoom += (clamp(to.zoom, MIN_ZOOM, MAX_ZOOM) - to.zoom) * spring;
        const range = reach(layout, to.zoom);
        for (const axis of ["x", "y"] as const) {
          to[axis] += v[axis] * steps * 16;
          const rest = clamp(to[axis], -range[axis], range[axis]);
          const past = to[axis] - rest;
          v[axis] *= (past ? EDGE_FRICTION : FRICTION) ** steps;
          to[axis] -= past * spring;
          if (Math.abs(past) > 0.1 || Math.abs(v[axis]) > 0.02) moving = true;
        }
      }

      // Each photo goes part of the way to where the group is heading, at its own pace.
      followers.current.forEach((at, i) => {
        const pace = reduceMotion
          ? 1
          : 1 - (1 - FOLLOW[i % FOLLOW.length]) ** steps;
        at.x += (to.x - at.x) * pace;
        at.y += (to.y - at.y) * pace;
        at.zoom += (to.zoom - at.zoom) * pace;
        if (
          Math.abs(to.x - at.x) > 0.1 ||
          Math.abs(to.y - at.y) > 0.1 ||
          Math.abs(to.zoom - at.zoom) > 0.0005
        )
          moving = true;
      });
      draw(!moving);

      // Carry on next frame, or stop. At rest the "is-moving" mark comes off, which
      // lets the browser redraw the photos sharp at their new size.
      if (moving) {
        frameRequest.current = requestAnimationFrame(frame);
      } else {
        frameRequest.current = 0;
        frameRef.current?.classList.remove("is-moving");
      }
    },
    [draw, layout, reduceMotion],
  );

  // Start the movement, if it isn't already running.
  const wake = useCallback(() => {
    if (frameRequest.current) return;
    lastFrame.current = performance.now();
    frameRef.current?.classList.add("is-moving");
    frameRequest.current = requestAnimationFrame(animate);
  }, [animate]);

  // Zoom by some factor while keeping the point under the fingers (or mouse) in place.
  const zoomAt = useCallback(
    (factor: number, pointX: number, pointY: number) => {
      const to = target.current;
      const centre = centreOf(layout);
      const zoom = clamp(
        to.zoom * factor,
        MIN_ZOOM / ZOOM_STRETCH,
        MAX_ZOOM * ZOOM_STRETCH,
      );
      const ratio = spacing(zoom) / spacing(to.zoom);
      to.x = pointX - centre.x - (pointX - centre.x - to.x) * ratio;
      to.y = pointY - centre.y - (pointY - centre.y - to.y) * ratio;
      to.zoom = zoom;
    },
    [layout],
  );

  // Move the group by a set distance, stopping at its edges (keys, Tab).
  const slideBy = useCallback(
    (dx: number, dy: number) => {
      const to = target.current;
      const range = reach(layout, to.zoom);
      velocity.current = { x: 0, y: 0 };
      to.x = clamp(to.x + dx, -range.x, range.x);
      to.y = clamp(to.y + dy, -range.y, range.y);
      wake();
    },
    [layout, wake],
  );

  // Place everything when the page opens (at the top of the wall) and whenever the
  // layout changes. Runs before the browser paints, so nothing jumps. The clean-up
  // stops any running movement, also when leaving the page.
  const placed = useRef(false);
  useLayoutEffect(() => {
    const to = target.current;
    const range = reach(layout, to.zoom);
    to.x = clamp(to.x, -range.x, range.x);
    to.y = placed.current ? clamp(to.y, -range.y, range.y) : range.y;
    placed.current = true;
    velocity.current = { x: 0, y: 0 };
    followers.current = layout.tiles.map(() => ({ ...to }));
    draw(true);
    return () => {
      cancelAnimationFrame(frameRequest.current);
      frameRequest.current = 0;
    };
  }, [draw, layout]);

  // A finger (or the mouse) goes down: stop any glide and remember where it is.
  // The movement and release are followed on the whole window, so a drag keeps working
  // even if the pointer slides over the header.
  function onPointerDown(e: ReactPointerEvent) {
    if (e.button !== 0 || opened || fingers.current.size >= 2) return;
    velocity.current = { x: 0, y: 0 };
    if (!fingers.current.size) {
      dragged.current = false;
      pressStart.current = { x: e.clientX, y: e.clientY };
    } else {
      // A second finger means a pinch, never a tap.
      dragged.current = true;
      endHold();
    }
    fingers.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
    });
  }

  // Follow the fingers while they're down, and let go into a glide on release.
  useEffect(() => {
    const down = fingers.current;
    const onMove = (e: PointerEvent) => {
      const finger = down.get(e.pointerId);
      if (!finger) return;
      const to = target.current;
      const range = reach(layout, to.zoom);

      // Two fingers: the change in distance between them zooms, and the movement of
      // the point halfway between them drags the group along.
      if (down.size === 2) {
        const other = [...down.entries()].find(
          ([id]) => id !== e.pointerId,
        )![1];
        const before = Math.hypot(finger.x - other.x, finger.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        to.x += (e.clientX - finger.x) / 2;
        to.y += (e.clientY - finger.y) / 2;
        zoomAt(
          Math.max(after, 1) / Math.max(before, 1),
          (e.clientX + other.x) / 2,
          (e.clientY + other.y) / 2,
        );
        finger.x = e.clientX;
        finger.y = e.clientY;
        finger.t = performance.now();
        wake();
        return;
      }

      // One finger: only becomes a drag after a few pixels, so a slightly shaky tap
      // still opens the photo.
      if (!dragged.current) {
        const start = pressStart.current;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < TAP_DISTANCE)
          return;
        dragged.current = true;
        endHold();
        frameRef.current?.classList.add("is-dragging");
      }
      // Measure the speed from the previous position, smoothing out jitter.
      const now = performance.now();
      const dt = Math.max(1, now - finger.t);
      const dx = e.clientX - finger.x;
      const dy = e.clientY - finger.y;
      velocity.current = {
        x: velocity.current.x * 0.3 + (dx / dt) * 0.7,
        y: velocity.current.y * 0.3 + (dy / dt) * 0.7,
      };
      finger.x = e.clientX;
      finger.y = e.clientY;
      finger.t = now;
      to.x = pull(to.x, dx, range.x);
      to.y = pull(to.y, dy, range.y);
      wake();
    };
    const onUp = (e: PointerEvent) => {
      const finger = down.get(e.pointerId);
      if (!finger) return;
      down.delete(e.pointerId);
      // Glide on only if the finger was still moving just before it was lifted.
      // (Lifting one finger of a pinch leaves the other one dragging.)
      if (down.size || performance.now() - finger.t >= 80)
        velocity.current = { x: 0, y: 0 };
      if (down.size) return;
      frameRef.current?.classList.remove("is-dragging");
      // A long look at one photo: lifting the finger shouldn't open it.
      if (held.current && performance.now() - held.current.since > LOOK_MS)
        ignoreTapsUntil.current = performance.now() + 400;
      endHold();
      // Forget the drag just after this release, once the browser has sent (and
      // openTile has ignored) the click that follows it, so the next tap or Enter
      // key press opens a photo again.
      window.setTimeout(() => {
        dragged.current = false;
      }, 0);
      wake();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [endHold, layout, wake, zoomAt]);

  // Mouse wheel and trackpad. Pinching on a trackpad always zooms (browsers report it
  // as a wheel movement with Ctrl held). Plain scrolling zooms too while all the photos
  // fit on the screen; once there are more than fit, it scrolls through them instead.
  // (Added by hand because React's own wheel listener isn't allowed to stop the page
  // from scrolling or the browser from going "back" on a sideways swipe.)
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (e: WheelEvent) => {
      if (opened) return;
      e.preventDefault();
      // Some mice count in lines of text rather than pixels.
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || layout.fits) {
        const amount = clamp(e.deltaY * unit, -100, 100);
        const strength = e.ctrlKey ? 0.01 : 0.002;
        velocity.current = { x: 0, y: 0 };
        zoomAt(Math.exp(-amount * strength), e.clientX, e.clientY);
        wake();
      } else {
        // Past the top or bottom it gives a little, then springs back.
        const to = target.current;
        const range = reach(layout, to.zoom);
        velocity.current = { x: 0, y: 0 };
        to.x = pull(to.x, -e.deltaX * unit, range.x);
        to.y = pull(to.y, -e.deltaY * unit, range.y);
        wake();
      }
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [layout, opened, wake, zoomAt]);

  // Keyboard: arrow keys move one tile at a time, + and - zoom.
  useEffect(() => {
    if (opened) return;
    const onKey = (e: KeyboardEvent) => {
      // Leave the browser's own shortcuts (such as Ctrl and +) alone.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [layout.cellW, 0],
        ArrowRight: [-layout.cellW, 0],
        ArrowUp: [0, layout.cellH],
        ArrowDown: [0, -layout.cellH],
      };
      const zooms: Record<string, number> = {
        "+": 1.2,
        "=": 1.2,
        "-": 1 / 1.2,
      };
      const move = moves[e.key];
      const zoom = zooms[e.key];
      if (!move && !zoom) return;
      e.preventDefault();
      if (zoom) {
        const centre = centreOf(layout);
        zoomAt(zoom, centre.x, centre.y);
        wake();
      } else {
        slideBy(move[0], move[1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layout, opened, slideBy, wake, zoomAt]);

  // Floating: after a short while without any touch, scroll, press or key, the photos on
  // screen start to float; the first sign of the visitor settles them again. Just moving
  // a mouse or resting a finger doesn't: then only that photo settles (see onPoint and
  // onHold below).
  // Not while a photo is open, the tab is hidden, or for people who asked for less motion.
  useEffect(() => {
    if (opened || reduceMotion) return;
    let timer = 0;

    const float = () => {
      // Still held, or still gliding: wait a little longer.
      if (fingers.current.size || frameRequest.current) {
        timer = window.setTimeout(float, IDLE_MS);
        return;
      }
      // Only the photos on or near the screen. The swell reaches each one a moment
      // after its neighbours, depending on how far across and down it is.
      const shown = layout.tiles.flatMap((tile, i) => {
        const element = tileRefs.current[i]?.firstElementChild;
        if (!nearRef.current[i] || !(element instanceof HTMLElement)) return [];
        return [{ element, tile, i }];
      });
      const left = Math.min(...shown.map(({ tile }) => tile.x));
      const top = Math.min(...shown.map(({ tile }) => tile.y));
      floating.current = startFloating(
        shown.map(({ element, tile, i }) => ({
          element,
          delay:
            ((tile.x - left) / layout.cellW) * SWELL_ACROSS +
            ((tile.y - top) / layout.cellH) * SWELL_DOWN,
          rise: Math.min(layout.tileH * FLOAT_RISE, MAX_FLOAT_RISE),
          side: i % 2 ? 1 : -1,
        })),
        pointedAt.current,
      );
    };

    // Any sign of the visitor: settle, and start waiting again.
    const onActivity = (e?: Event) => {
      // Not a reason to stop them all: a mouse moving with no button pressed, or a
      // finger resting on the screen (until it drags or pinches).
      if (e instanceof PointerEvent) {
        if (e.pointerType === "mouse") {
          if (e.type === "pointermove" && !e.buttons) return;
        } else if (floating.current && !dragged.current) return;
      }
      floating.current?.settle();
      floating.current = null;
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(float, IDLE_MS);
    };
    const signs = [
      "pointerdown",
      "pointermove",
      "pointerup",
      "wheel",
      "keydown",
    ];
    signs.forEach((sign) =>
      window.addEventListener(sign, onActivity, { passive: true }),
    );
    document.addEventListener("visibilitychange", onActivity);
    onActivity();
    return () => {
      floating.current?.settle();
      floating.current = null;
      window.clearTimeout(timer);
      signs.forEach((sign) => window.removeEventListener(sign, onActivity));
      document.removeEventListener("visibilitychange", onActivity);
    };
  }, [layout, opened, reduceMotion]);

  // The mouse moves onto a photo (it settles, so it's easy to look at and click) or off
  // it again (it goes back to floating with the others). Fingers don't count.
  function onPoint(e: ReactPointerEvent<HTMLElement>, over: boolean) {
    if (e.pointerType !== "mouse") return;
    const element = e.currentTarget.firstElementChild as HTMLElement;
    pointedAt.current = over ? element : null;
    if (over) floating.current?.hold(element);
    else floating.current?.release(element);
  }

  // A finger rests on a photo: the same as pointing at it with a mouse. If the finger then
  // moves, it's a drag after all (see endHold).
  function onHold(e: ReactPointerEvent<HTMLElement>) {
    if (e.pointerType === "mouse" || fingers.current.size || opened) return;
    const piece = e.currentTarget;
    const element = piece.firstElementChild as HTMLElement;
    pointedAt.current = element;
    floating.current?.hold(element);
    held.current = {
      piece,
      since: performance.now(),
      timer: window.setTimeout(() => piece.classList.add("is-held"), HOLD_MS),
    };
  }

  // Tabbing to a tile that's partly off-screen moves the wall to bring it into view.
  function onTileFocus(i: number) {
    // A press also focuses the tile; the wall must not move under the finger then.
    if (fingers.current.size) return;
    const rect = tileRefs.current[i]?.getBoundingClientRect();
    if (!rect) return;
    let dx = 0;
    let dy = 0;
    if (rect.left < layout.margin) dx = layout.margin - rect.left;
    else if (rect.right > layout.viewW - layout.margin)
      dx = layout.viewW - layout.margin - rect.right;
    if (rect.top < TOP_SPACE) dy = TOP_SPACE - rect.top;
    else if (rect.bottom > layout.viewH - BOTTOM_SPACE)
      dy = layout.viewH - BOTTOM_SPACE - rect.bottom;
    if (dx || dy) slideBy(dx, dy);
  }

  // A tap (not a drag) on a tile opens its photo, growing out of the tile.
  function openTile(i: number) {
    if (dragged.current || performance.now() < ignoreTapsUntil.current) return;
    // The middle of the tile as it is on screen, at its own size without the tilt.
    const rect = tileRefs.current[i]?.getBoundingClientRect();
    const zoom = followers.current[i]?.zoom ?? 1;
    const w = layout.tileW * zoom;
    const h = layout.tileH * zoom;
    const from = rect
      ? new DOMRect(
          rect.left + (rect.width - w) / 2,
          rect.top + (rect.height - h) / 2,
          w,
          h,
        )
      : null;
    setOpened({ index: i, from });
  }

  // Pointing at a tile softly tints the wall with that piece's colour (mouse only).
  function tint(photo: Photo) {
    if (fingers.current.size) return;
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
        aria-label="Photo gallery. Drag to move, pinch or use the plus and minus keys to zoom."
        className="gallery-wall fixed inset-0 z-[1] touch-none overflow-hidden select-none"
      >
        {/* One wrapper for all tiles, so they can shrink back together while dragging. */}
        <div className="gallery-tiles absolute inset-0">
          {photos.map((photo, i) => {
            const label = `${photo.product.name} / ${formatPrice(photo.product.price)}`;
            return (
              // The tile's position is set by draw() above, not here, so React never
              // resets it. Its size comes from the layout.
              <div
                key={photo.id}
                ref={(el) => {
                  tileRefs.current[i] = el;
                }}
                onPointerDown={onHold}
                onPointerEnter={(e) => onPoint(e, true)}
                onPointerLeave={(e) => onPoint(e, false)}
                className="gallery-piece absolute top-0 left-0"
                style={{ width: layout.tileW, height: layout.tileH }}
              >
                {/* The tile itself: a button that opens the photo. The tiles fade and
                    grow in one after another when the page opens. */}
                <button
                  type="button"
                  onClick={() => openTile(i)}
                  onFocus={() => onTileFocus(i)}
                  onMouseEnter={() => tint(photo)}
                  aria-label={`${photo.alt}. ${label}`}
                  className="gallery-tile relative block size-full rounded-[14px]"
                  style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
                >
                  {/* The frame: cuts the photo, its grain and its name to one shape with
                      smooth, rounded edges (see .gallery-frame in index.css). */}
                  <span className="gallery-frame relative block size-full bg-white/5">
                    {/* The photo, a little larger than its frame so it has room to drift. */}
                    <img
                      ref={(el) => {
                        imgRefs.current[i] = el;
                      }}
                      // Nothing to download until the photo is nearly in view.
                      src={i < loaded ? photo.image.medium : undefined}
                      srcSet={i < loaded ? photoSrcSet(photo.image) : undefined}
                      sizes={`${layout.tileW}px`}
                      alt=""
                      draggable={false}
                      decoding="async"
                      // The first photos load first; the rest follow.
                      fetchPriority={i < 4 ? "high" : "low"}
                      className="pointer-events-none size-full object-cover"
                    />

                    {/* Name and price: always shown on phones and tablets; on computers,
                      shown while pointed at or focused (see .gallery-label). */}
                    <span className="gallery-label">
                      <span className="gallery-label-name">
                        {photo.product.name}
                      </span>
                      <span className="gallery-label-slash"> / </span>
                      <span>{formatPrice(photo.product.price)}</span>
                    </span>
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </main>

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
