// Floating: makes elements drift as if they rest on water, with a slow swell passing
// underneath. Used by the shop's photo wall while the visitor isn't touching anything,
// and by the logo on the welcome page.
//
// Built to be light: the browser's own animation system moves the finished pictures on
// the graphics chip (only "translate" and "rotate"), so no code runs on each frame and
// nothing is redrawn.

// How long one rise (or fall) takes, and one tilt. They differ, so the movement never
// looks like it's repeating.
const RISE_MS = 3400;
const TILT_MS = 4700;
// How long the photos take to settle when the visitor touches the page.
const SETTLE_MS = 450;
// A smooth in-and-out curve, like a wave. It starts from standing still.
const WAVE = "cubic-bezier(0.37, 0, 0.63, 1)";
// The strongest tilt, in degrees.
const TILT = 1.4;

// One thing to float, and where it is in the swell.
export interface Floater {
  element: HTMLElement;
  delay: number; // when the swell reaches it, in milliseconds
  rise: number; // how far it's lifted, in pixels
  side: 1 | -1; // which way it tilts
}

// What can be done with things that are floating.
export interface Floating {
  hold: (element: HTMLElement) => void; // settle just this one (the others go on)
  release: (element: HTMLElement) => void; // let it float again
  settle: () => void; // settle everything, for good
}

// Start floating everything in the list, except `held` (the one under the mouse, if any).
export function startFloating(
  floaters: Floater[],
  held: HTMLElement | null,
): Floating {
  // The running animations of each thing that's floating right now.
  const running = new Map<HTMLElement, Animation[]>();

  // Set one floating.
  const lift = ({ element, delay, rise, side }: Floater) => {
    // (Browsers too old for these animations: the photos simply stay still.)
    if (typeof element.animate !== "function" || running.has(element)) return;
    const repeat = {
      delay,
      easing: WAVE,
      iterations: Infinity,
      direction: "alternate" as const,
    };
    running.set(element, [
      element.animate(
        { translate: ["0px 0px", `${side * rise * 0.25}px ${-rise}px`] },
        { ...repeat, duration: RISE_MS },
      ),
      element.animate(
        { rotate: ["0deg", `${side * TILT}deg`] },
        { ...repeat, duration: TILT_MS },
      ),
    ]);
  };

  // Let some of them glide from where they are back to their own place, so nothing
  // jumps. Reads where all of them are first, then changes them (mixing the two is slow).
  const land = (elements: HTMLElement[]) => {
    const places = elements.map((element) => {
      const { translate, rotate } = getComputedStyle(element);
      return {
        translate: translate === "none" ? "0px 0px" : translate,
        rotate: rotate === "none" ? "0deg" : rotate,
      };
    });
    elements.forEach((element, i) => {
      running.get(element)?.forEach((animation) => animation.cancel());
      running.delete(element);
      element.animate([places[i], { translate: "0px 0px", rotate: "0deg" }], {
        duration: SETTLE_MS,
        easing: "ease-out",
      });
    });
  };

  floaters.filter(({ element }) => element !== held).forEach(lift);

  return {
    hold: (element) => {
      if (running.has(element)) land([element]);
    },
    // It waits until it has finished settling before it rises again.
    release: (element) => {
      const floater = floaters.find((f) => f.element === element);
      if (floater) lift({ ...floater, delay: SETTLE_MS });
    },
    settle: () => land([...running.keys()]),
  };
}
