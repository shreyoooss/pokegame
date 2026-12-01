/**
 * @module state/worldClock
 *
 * Pure functions for the in-game day/night world clock.
 * Advance delta times, compute time of day ('dawn' | 'day' | 'dusk' | 'night'),
 * and dispatch 'clock.tick' events at each in-game minute change.
 *
 * @assumption Default time scale: 1 real second (1000 ms) = 1 in-game minute.
 * 1 day = 1440 in-game minutes (24 hours * 60 minutes).
 */
import type { WorldClock } from './types.js';
import type { EventBus, GameEventMap } from './eventBus.js';

// ── Time of Day ───────────────────────────────────────────────────────────────

/** Discrete time periods representing ambient light and encounter modifiers. */
export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';

/** Configurable minute-of-day thresholds for time periods. */
export interface TimeOfDayConfig {
  /** Minute of day when dawn starts (inclusive, e.g. 300 = 05:00). */
  readonly dawnStartMinute: number;
  /** Minute of day when day starts (inclusive, e.g. 420 = 07:00). */
  readonly dayStartMinute: number;
  /** Minute of day when dusk starts (inclusive, e.g. 1080 = 18:00). */
  readonly duskStartMinute: number;
  /** Minute of day when night starts (inclusive, e.g. 1200 = 20:00). */
  readonly nightStartMinute: number;
}

/** Default boundaries: Dawn 05:00–06:59, Day 07:00–17:59, Dusk 18:00–19:59, Night 20:00–04:59. */
export const DEFAULT_TIME_OF_DAY_CONFIG: TimeOfDayConfig = {
  dawnStartMinute: 300,  // 05:00
  dayStartMinute: 420,   // 07:00
  duskStartMinute: 1080, // 18:00
  nightStartMinute: 1200,// 20:00
};

/**
 * Computes the discrete time of day based on the clock's minute of day (0..1439).
 *
 * @param clock - In-game clock state.
 * @param config - Threshold configuration (defaults to {@link DEFAULT_TIME_OF_DAY_CONFIG}).
 */
export function getTimeOfDay(
  clock: WorldClock,
  config: TimeOfDayConfig = DEFAULT_TIME_OF_DAY_CONFIG,
): TimeOfDay {
  const m = clock.minuteOfDay;
  if (m >= config.dawnStartMinute && m < config.dayStartMinute) {
    return 'dawn';
  }
  if (m >= config.dayStartMinute && m < config.duskStartMinute) {
    return 'day';
  }
  if (m >= config.duskStartMinute && m < config.nightStartMinute) {
    return 'dusk';
  }
  return 'night';
}

// ── Clock Advance ─────────────────────────────────────────────────────────────

/** Result of advancing the world clock. */
export interface AdvanceClockResult {
  readonly clock: WorldClock;
  readonly minutesPassed: number;
}

/** Options for advanceClock. */
export interface AdvanceClockOptions {
  /** Event bus on which 'clock.tick' will be emitted for each minute that passes. */
  readonly bus?: EventBus<GameEventMap>;
  /** Custom time of day boundary config. */
  readonly config?: TimeOfDayConfig;
}

/**
 * Pure function that advances the in-game clock based on real-world elapsed time (ms).
 * Accumulates sub-minute milliseconds cleanly without loss across frames.
 *
 * @param clock - Current clock state.
 * @param realDeltaMs - Real-world elapsed milliseconds since last update.
 * @param timeScale - Speed multiplier (1.0 = 1 real second is 1 in-game minute; 2.0 = twice as fast).
 * @param options - Optional event bus for 'clock.tick' emission and time-of-day config.
 */
export function advanceClock(
  clock: WorldClock,
  realDeltaMs: number,
  timeScale = 1.0,
  options?: AdvanceClockOptions,
): AdvanceClockResult & WorldClock {
  if (realDeltaMs <= 0) {
    return {
      clock,
      minutesPassed: 0,
      dayCount: clock.dayCount,
      minuteOfDay: clock.minuteOfDay,
      subMinuteMs: clock.subMinuteMs ?? 0,
    };
  }

  const effectiveScale = timeScale > 0 ? timeScale : 1.0;
  // 1 real second (1000 ms) = 1 in-game minute at scale 1.0
  const msPerMinute = 1000 / effectiveScale;

  const currentSubMs = clock.subMinuteMs ?? 0;
  const totalMs = currentSubMs + realDeltaMs;

  const minutesPassed = Math.floor(totalMs / msPerMinute);
  const remainingSubMs = totalMs % msPerMinute;

  if (minutesPassed === 0) {
    const nextClock: WorldClock = {
      dayCount: clock.dayCount,
      minuteOfDay: clock.minuteOfDay,
      subMinuteMs: remainingSubMs,
    };
    return {
      clock: nextClock,
      minutesPassed: 0,
      dayCount: nextClock.dayCount,
      minuteOfDay: nextClock.minuteOfDay,
      subMinuteMs: remainingSubMs,
    };
  }

  const totalMinutes = clock.minuteOfDay + minutesPassed;
  const daysElapsed = Math.floor(totalMinutes / 1440);
  const newMinuteOfDay = totalMinutes % 1440;
  const newDayCount = clock.dayCount + daysElapsed;

  const nextClock: WorldClock = {
    dayCount: newDayCount,
    minuteOfDay: newMinuteOfDay,
    subMinuteMs: remainingSubMs,
  };

  // Emit 'clock.tick' for each minute step if bus was provided
  if (options?.bus) {
    const config = options.config ?? DEFAULT_TIME_OF_DAY_CONFIG;
    for (let step = 1; step <= minutesPassed; step++) {
      const stepTotalMin = clock.minuteOfDay + step;
      const stepDay = clock.dayCount + Math.floor(stepTotalMin / 1440);
      const stepMin = stepTotalMin % 1440;
      const tod = getTimeOfDay({ dayCount: stepDay, minuteOfDay: stepMin }, config);

      options.bus.emit('clock.tick', {
        dayCount: stepDay,
        minuteOfDay: stepMin,
        timeOfDay: tod,
      });
    }
  }

  return {
    clock: nextClock,
    minutesPassed,
    dayCount: nextClock.dayCount,
    minuteOfDay: nextClock.minuteOfDay,
    subMinuteMs: remainingSubMs,
  };
}

/** Alias for advanceClock matching the prompt specification `advance(clock, realDeltaMs, timeScale)`. */
export const advance = advanceClock;
