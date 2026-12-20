// What the animated parts of the UI share: durations that respect the user's wish for less
// motion, and the way menus and cards come and go.

import { cubicOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

// How long motion takes, in milliseconds. The same steps as in tokens.css, for what moves by
// code instead of by a style (styles.test.ts keeps the two alike).
/** Colour, outlines, what answers the pointer. */
export const MOTION_FAST = 150;
/** Opening and closing, coming in. */
export const MOTION_MEDIUM = 300;
/** Progress, bars that fill. */
export const MOTION_SLOW = 500;

/** The duration for a transition, or none if the user asked the system for less motion. */
export function motionDuration(milliseconds: number): number {
  const lessMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  return lessMotion ? 0 : milliseconds;
}

/** Fades an element in or out while it moves a few pixels down from above. */
export function pop(_node: Element, { duration }: { duration: number }): TransitionConfig {
  return {
    duration: motionDuration(duration),
    easing: cubicOut,
    css: (progress) =>
      `opacity: ${progress}; transform: translateY(${(progress - 1) * 6}px) scale(${0.98 + progress * 0.02})`,
  };
}

/**
 * A menu falls from the edge it hangs from: from above, or from below for one that opens
 * upwards. The edge itself is drawn by MenuPanel.
 */
export function drop(
  _node: Element,
  { duration, from = 'top' }: { duration: number; from?: 'top' | 'bottom' },
): TransitionConfig {
  return {
    duration: motionDuration(duration),
    easing: cubicOut,
    css: (progress) =>
      `opacity: ${progress}; transform-origin: ${from}; transform: scaleY(${0.85 + progress * 0.15})`,
  };
}

/** How much colour is left behind a dialog (spec 0030, SR1). */
const SATURATION_BEHIND = 0.2;

/**
 * What lies behind a dialog darkens and loses its colour, and gets both back when the dialog
 * goes.
 */
export function veil(_node: Element, { duration }: { duration: number }): TransitionConfig {
  return {
    duration: motionDuration(duration),
    easing: cubicOut,
    css: (progress) => {
      const saturation = 1 - (1 - SATURATION_BEHIND) * progress;
      return `opacity: ${progress}; backdrop-filter: saturate(${saturation}); -webkit-backdrop-filter: saturate(${saturation})`;
    },
  };
}

/** Moves an element in from the right edge of its place, or out to it. */
export function slideFromRight(
  _node: Element,
  { duration }: { duration: number },
): TransitionConfig {
  return {
    duration: motionDuration(duration),
    easing: cubicOut,
    css: (progress) => `transform: translateX(${(1 - progress) * 100}%)`,
  };
}

/**
 * Moves an element in from one side of its place, or out to it: `side` is 1 for the right
 * edge and -1 for the left one.
 */
export function slideSideways(
  _node: Element,
  { duration, side }: { duration: number; side: 1 | -1 },
): TransitionConfig {
  return {
    duration: motionDuration(duration),
    easing: cubicOut,
    css: (progress) => `transform: translateX(${(1 - progress) * 100 * side}%)`,
  };
}
