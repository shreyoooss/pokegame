/**
 * @module state/eventBus
 *
 * Strongly-typed publish-subscribe EventBus with per-listener error isolation.
 * No global singleton — instances are created explicitly via `createEventBus<EventMap>()`.
 *
 * @assumption Listener errors are caught and isolated so a buggy or throwing listener
 * never prevents remaining listeners from receiving their event or crashes the caller.
 */
import type {
  SpeciesId,
  ItemId,
  MapId,
  QuestId,
  DialogueId,
  NpcId,
} from '../types/primitives.js';
import type { Direction } from '../world/types.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { Pocket } from '../schemas/item.js';

// ── Event Payload Interfaces ──────────────────────────────────────────────────

/** Emitted whenever the player completes a tile step in the world. */
export interface PlayerMovedEvent {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly facing: Direction;
  readonly mapId: MapId;
}

/** Emitted whenever the player transitions to a different map. */
export interface MapChangedEvent {
  readonly fromMapId: MapId;
  readonly toMapId: MapId;
  readonly x: number;
  readonly y: number;
  readonly facing: Direction;
}

/** Emitted when items are added to player inventory. */
export interface ItemAddedEvent {
  readonly itemId: ItemId;
  readonly qty: number;
  readonly pocket: Pocket;
}

/** Emitted when an item is consumed/used from the bag. */
export interface ItemUsedEvent {
  readonly itemId: ItemId;
  readonly targetUid?: string;
  readonly context: 'overworld' | 'battle';
}

/** Emitted when a creature is captured. */
export interface CreatureCaughtEvent {
  readonly creature: CreatureInstance;
  readonly destination: 'party' | { readonly boxIndex: number; readonly slotIndex: number };
}

/** Emitted when a creature in battle or overworld faints. */
export interface CreatureFaintedEvent {
  readonly creatureUid: string;
  readonly speciesId: SpeciesId;
}

/** Emitted when a creature gains a level. */
export interface CreatureLevelUpEvent {
  readonly creatureUid: string;
  readonly speciesId: SpeciesId;
  readonly oldLevel: number;
  readonly newLevel: number;
}

/** Emitted when a story/progression flag changes. */
export interface FlagChangedEvent {
  readonly flag: string;
  readonly oldValue: boolean | number | string | undefined;
  readonly newValue: boolean | number | string;
}

/** Emitted when a quest status or objective progress updates. */
export interface QuestUpdatedEvent {
  readonly questId: QuestId;
  readonly status: 'inactive' | 'active' | 'completed' | 'failed';
  readonly objectiveProgress: Record<string, number>;
}

/** Emitted when an NPC or script dialogue sequence begins. */
export interface DialogueStartedEvent {
  readonly dialogueId: DialogueId;
  readonly npcId?: NpcId;
}

/** Emitted when an encounter or trainer battle initiates. */
export interface BattleStartedEvent {
  readonly battleType: 'wild' | 'trainer';
  readonly opponentId?: string;
}

/** Emitted when a battle concludes. */
export interface BattleEndedEvent {
  readonly outcome: 'win' | 'loss' | 'flee' | 'draw';
}

/** Emitted at each in-game minute clock advance. */
export interface ClockTickEvent {
  readonly dayCount: number;
  readonly minuteOfDay: number;
  readonly timeOfDay: 'dawn' | 'day' | 'dusk' | 'night';
}

// ── Game Event Map ────────────────────────────────────────────────────────────

/** Map of all standard game event names to their typed payloads. */
export interface GameEventMap {
  'player.moved': PlayerMovedEvent;
  'map.changed': MapChangedEvent;
  'item.added': ItemAddedEvent;
  'item.used': ItemUsedEvent;
  'creature.caught': CreatureCaughtEvent;
  'creature.fainted': CreatureFaintedEvent;
  'creature.levelUp': CreatureLevelUpEvent;
  'flag.changed': FlagChangedEvent;
  'quest.updated': QuestUpdatedEvent;
  'dialogue.started': DialogueStartedEvent;
  'battle.started': BattleStartedEvent;
  'battle.ended': BattleEndedEvent;
  'clock.tick': ClockTickEvent;
}

// ── EventBus Interface & Implementation ───────────────────────────────────────

/** Listener function receiving a typed event payload. */
export type EventListener<T> = (payload: T) => void;

/** Strongly-typed event bus contract. */
export interface EventBus<EventMap> {
  /** Subscribes a listener to an event. Returns an unsubscribe function. */
  on<K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>): () => void;
  /** Unsubscribes a listener from an event. */
  off<K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>): void;
  /** Subscribes a one-time listener that automatically unbinds after its first call. */
  once<K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>): () => void;
  /** Emits an event with its typed payload to all active listeners in order. */
  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void;
  /** Clears all listeners for all events. */
  clear(): void;
  /** Returns the active listener count for a specific event. */
  listenerCount<K extends keyof EventMap>(event: K): number;
}

/**
 * Creates a new, isolated {@link EventBus} instance for the given event map.
 */
export function createEventBus<EventMap>(): EventBus<EventMap> {
  type AnyListener = (payload: unknown) => void;
  const listenerMap = new Map<keyof EventMap, Set<AnyListener>>();

  return {
    on<K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>): () => void {
      let set = listenerMap.get(event);
      if (!set) {
        set = new Set();
        listenerMap.set(event, set);
      }
      set.add(listener as AnyListener);

      return () => {
        set?.delete(listener as AnyListener);
        if (set && set.size === 0) {
          listenerMap.delete(event);
        }
      };
    },

    off<K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>): void {
      const set = listenerMap.get(event);
      if (set) {
        set.delete(listener as AnyListener);
        if (set.size === 0) {
          listenerMap.delete(event);
        }
      }
    },

    once<K extends keyof EventMap>(event: K, listener: EventListener<EventMap[K]>): () => void {
      let unsubscribed = false;
      const onceWrapper: AnyListener = (payload: unknown) => {
        if (unsubscribed) return;
        unsubscribed = true;
        const set = listenerMap.get(event);
        if (set) {
          set.delete(onceWrapper);
          if (set.size === 0) {
            listenerMap.delete(event);
          }
        }
        listener(payload as EventMap[K]);
      };

      let set = listenerMap.get(event);
      if (!set) {
        set = new Set();
        listenerMap.set(event, set);
      }
      set.add(onceWrapper);

      return () => {
        if (unsubscribed) return;
        unsubscribed = true;
        const s = listenerMap.get(event);
        if (s) {
          s.delete(onceWrapper);
          if (s.size === 0) {
            listenerMap.delete(event);
          }
        }
      };
    },

    emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
      const set = listenerMap.get(event);
      if (!set || set.size === 0) {
        return;
      }

      // Snapshot the listeners to allow mutations (e.g. unregistering) during emit
      const snapshot = Array.from(set);
      for (const handler of snapshot) {
        try {
          handler(payload);
        } catch (error) {
          // Error isolation: an exception inside one listener does not crash the caller
          // or prevent subsequent listeners from executing.
          console.error(`[EventBus] Uncaught error in listener for '${String(event)}':`, error);
        }
      }
    },

    clear(): void {
      listenerMap.clear();
    },

    listenerCount<K extends keyof EventMap>(event: K): number {
      return listenerMap.get(event)?.size ?? 0;
    },
  };
}
