import { describe, it, expect, vi } from 'vitest';
import { createEventBus } from './eventBus.js';
import type { GameEventMap } from './eventBus.js';
import type { MapId } from '../types/primitives.js';

describe('EventBus', () => {
  it('registers on listeners and delivers emitted payloads', () => {
    const bus = createEventBus<GameEventMap>();
    const received: Array<{ fromX: number; toX: number }> = [];

    const unsubscribe = bus.on('player.moved', (event) => {
      received.push({ fromX: event.fromX, toX: event.toX });
    });

    bus.emit('player.moved', {
      fromX: 1,
      fromY: 2,
      toX: 1,
      toY: 3,
      facing: 'down',
      mapId: 'town_start' as MapId,
    });

    expect(received).toEqual([{ fromX: 1, toX: 1 }]);

    unsubscribe();
    bus.emit('player.moved', {
      fromX: 1,
      fromY: 3,
      toX: 1,
      toY: 4,
      facing: 'down',
      mapId: 'town_start' as MapId,
    });

    // Unsubscribed -> not received
    expect(received).toHaveLength(1);
  });

  it('unregisters listener via off', () => {
    const bus = createEventBus<GameEventMap>();
    const calls: string[] = [];

    const listener = (event: { outcome: string }): void => {
      calls.push(event.outcome);
    };

    bus.on('battle.ended', listener);
    bus.emit('battle.ended', { outcome: 'win' });
    expect(calls).toEqual(['win']);

    bus.off('battle.ended', listener);
    bus.emit('battle.ended', { outcome: 'loss' });
    expect(calls).toEqual(['win']);
  });

  it('executes once listeners exactly once and unbinds', () => {
    const bus = createEventBus<GameEventMap>();
    const count = vi.fn();

    bus.once('battle.started', count);

    bus.emit('battle.started', { battleType: 'wild' });
    bus.emit('battle.started', { battleType: 'trainer', opponentId: 'rival' });

    expect(count).toHaveBeenCalledTimes(1);
    expect(bus.listenerCount('battle.started')).toBe(0);
  });

  it('isolates listener errors so other listeners still execute without throwing', () => {
    const bus = createEventBus<GameEventMap>();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const firstListener = vi.fn();
    const throwingListener = vi.fn(() => {
      throw new Error('Listener explosion!');
    });
    const secondListener = vi.fn();

    bus.on('clock.tick', firstListener);
    bus.on('clock.tick', throwingListener);
    bus.on('clock.tick', secondListener);

    expect(() => {
      bus.emit('clock.tick', { dayCount: 1, minuteOfDay: 500, timeOfDay: 'day' });
    }).not.toThrow();

    expect(firstListener).toHaveBeenCalledTimes(1);
    expect(throwingListener).toHaveBeenCalledTimes(1);
    expect(secondListener).toHaveBeenCalledTimes(1);

    consoleErrorSpy.mockRestore();
  });
});
