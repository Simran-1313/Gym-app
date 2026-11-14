import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  ReduceMotion,
  SlideInDown,
  SlideOutDown,
} from 'react-native-reanimated';

/**
 * The app's motion system. Springs for direct-manipulation feedback live in
 * MOTION (theme.ts, `withSpring(v, MOTION.press)`); everything that
 * *presents* something — sheets, scrims, content appearing — uses the timed
 * presets here, so every drawer and every fade moves on the same clock.
 *
 * Every preset follows the device's Reduce Motion setting.
 */

/** Durations in ms. Exits run shorter than entrances: leaving should feel decisive. */
export const DURATION = {
  /** Small state changes: a chip selecting, a checkmark, a label swap. */
  fast: 150,
  /** Content appearing or disappearing in place. */
  base: 220,
  /** Bottom sheets / drawers sliding in. */
  sheetIn: 260,
  sheetOut: 200,
} as const;

export const EASING = {
  /** Decelerate into rest — anything arriving. */
  enter: Easing.out(Easing.cubic),
  /** Accelerate away — anything leaving. */
  exit: Easing.in(Easing.cubic),
  /** Both ends eased — loops and back-and-forth. */
  standard: Easing.inOut(Easing.ease),
} as const;

/**
 * Bottom sheets: a plain timed slide, no spring and no overshoot. The sheet
 * comes up, stops, and goes back down.
 */
export const SHEET_ENTER = SlideInDown.duration(DURATION.sheetIn)
  .easing(EASING.enter)
  .reduceMotion(ReduceMotion.System);
export const SHEET_EXIT = SlideOutDown.duration(DURATION.sheetOut)
  .easing(EASING.exit)
  .reduceMotion(ReduceMotion.System);

/** The dimming scrim behind a sheet, timed with it. */
export const SCRIM_ENTER = FadeIn.duration(DURATION.base).reduceMotion(ReduceMotion.System);
export const SCRIM_EXIT = FadeOut.duration(DURATION.sheetOut).reduceMotion(ReduceMotion.System);

/** Content swapping in place (loaded data replacing a skeleton, a new tab's body). */
export const CONTENT_ENTER = FadeIn.duration(DURATION.base).reduceMotion(ReduceMotion.System);
export const CONTENT_EXIT = FadeOut.duration(DURATION.fast).reduceMotion(ReduceMotion.System);

/** List items / cards arriving: a short rise, staggered by the caller with `.delay()`. */
export const ITEM_ENTER = FadeInDown.duration(DURATION.base)
  .easing(EASING.enter)
  .reduceMotion(ReduceMotion.System);
