import { describe, it, expect, vi } from 'vitest';
import { advanceClock, getTimeOfDay, DEFAULT_TIME_OF_DAY_CONFIG } from './worldClock.js';
import { createEventBus } from './eventBus.js';
import type { GameEventMap } from './eventBus.js';
import type { WorldClock } from './types.js';

describe('WorldClock', () => {
  it('correctly maps minutes of day to discrete time periods', () => {
    // Dawn: 300 to 419 (05:00 - 06:59)
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 300 })).toBe('dawn');
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 419 })).toBe('dawn');

    // Day: 420 to 1079 (07:00 - 17:59)
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 420 })).toBe('day');
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 720 })).toBe('day');
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 1079 })).toBe('day');

    // Dusk: 1080 to 1199 (18:00 - 19:59)
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 1080 })).toBe('dusk');
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 1199 })).toBe('dusk');

    // Night: 1200 to 1439 and 0 to 299
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 1200 })).toBe('night');
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 1439 })).toBe('night');
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 0 })).toBe('night');
    expect(getTimeOfDay({ dayCount: 1, minuteOfDay: 299 })).toBe('night');
  });

  it('advances clock based on real milliseconds with default 1s = 1min scale', () => {
    const clock: WorldClock = { dayCount: 1, minuteOfDay: 480 };
    // 1000 ms real time -> 1 in-game minute
    const res = advanceClock(clock, 1000);

    expect(res.minutesPassed).toBe(1);
    expect(res.clock.minuteOfDay).toBe(481);
    expect(res.clock.dayCount).toBe(1);
  });

  it('accumulates sub-minute milliseconds across multiple frames without loss', () => {
    let clock: WorldClock = { dayCount: 1, minuteOfDay: 480, subMinuteMs: 0 };

    // 400 ms
    const res1 = advanceClock(clock, 400);
    expect(res1.minutesPassed).toBe(0);
    expect(res1.clock.minuteOfDay).toBe(480);
    expect(res1.clock.subMinuteMs).toBe(400);
    clock = res1.clock;

    // Another 600 ms -> completes 1000 ms -> 1 minute passes
    const res2 = advanceClock(clock, 600);
    expect(res2.minutesPassed).toBe(1);
    expect(res2.clock.minuteOfDay).toBe(481);
    expect(res2.clock.subMinuteMs).toBe(0);
  });

  it('handles midnight rollover from Day 1 23:59 to Day 2 00:01', () => {
    // 1439 is 23:59
    const clock: WorldClock = { dayCount: 1, minuteOfDay: 1439 };
    // 2000 ms -> 2 minutes pass
    const res = advanceClock(clock, 2000);

    expect(res.minutesPassed).toBe(2);
    expect(res.clock.dayCount).toBe(2);
    expect(res.clock.minuteOfDay).toBe(1);
    expect(getTimeOfDay(res.clock)).toBe('night');
  });

  it('emits clock.tick events on event bus for each minute that elapses', () => {
    const bus = createEventBus<GameEventMap>();
    const tickSpy = vi.fn();
    bus.on('clock.tick', tickSpy);

    const clock: WorldClock = { dayCount: 1, minuteOfDay: 418 };
    // 3000 ms -> 3 in-game minutes pass: 419 (dawn), 420 (day), 421 (day)
    advanceClock(clock, 3000, 1.0, { bus, config: DEFAULT_TIME_OF_DAY_CONFIG });

    expect(tickSpy).toHaveBeenCalledTimes(3);
    expect(tickSpy).toHaveBeenNthCalledWith(1, { dayCount: 1, minuteOfDay: 419, timeOfDay: 'dawn' });
    expect(tickSpy).toHaveBeenNthCalledWith(2, { dayCount: 1, minuteOfDay: 420, timeOfDay: 'day' });
    expect(tickSpy).toHaveBeenNthCalledWith(3, { dayCount: 1, minuteOfDay: 421, timeOfDay: 'day' });
  });
});
