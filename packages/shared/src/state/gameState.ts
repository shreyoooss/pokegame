/**
 * @module state/gameState
 *
 * Game state factory, immutable update engine (powered by Immer), typed selectors,
 * and pure operations for party and PC storage management.
 *
 * @assumption All state modifications are pure and immutable. When the 6-member party
 * fills up, newly acquired creatures automatically overflow to the first available slot
 * in PC box storage.
 */
import { produce, type Draft } from 'immer';
import type { Rng } from '../rng/rng.js';
import type { GameRegistry } from './registry.js';
import type {
  GameState,
  StorageBox,
  StateError,
  FlagValue,
  PlayerAppearance,
} from './types.js';
import type { CreatureInstance } from '../schemas/creatureInstance.js';
import type { MoveId, MapId } from '../types/primitives.js';
import type { Direction } from '../world/types.js';
import { ok, err } from '../util/result.js';
import type { Result } from '../util/result.js';
import { createEmptyInventory } from '../items/inventory.js';

// ── Options ───────────────────────────────────────────────────────────────────

/** Optional configuration parameters for initializing a new game state. */
export interface CreateGameStateOptions {
  readonly playerId?: string;
  readonly startingMapId?: MapId;
  readonly startingX?: number;
  readonly startingY?: number;
  readonly startingFacing?: Direction;
  readonly appearance?: PlayerAppearance;
  readonly startingMoney?: number;
  readonly boxCount?: number;
  readonly slotsPerBox?: number;
}

// ── Factory: createNewGameState ───────────────────────────────────────────────

/**
 * Creates a brand-new, valid {@link GameState} for a starting game session.
 *
 * @param playerName - Player's chosen display name.
 * @param rng - Initialized RNG instance (its state is recorded in the save).
 * @param _registry - Read-only game data registry (reserved for validating content IDs).
 * @param options - Optional overrides for starting map, coordinates, appearance, etc.
 */
export function createNewGameState(
  playerName: string,
  rng: Rng,
  _registry: GameRegistry,
  options?: CreateGameStateOptions,
): GameState {
  const boxCount = options?.boxCount ?? 12;
  const slotsPerBox = options?.slotsPerBox ?? 30;

  const boxes: StorageBox[] = [];
  for (let i = 1; i <= boxCount; i++) {
    const slots = new Array<CreatureInstance | null>(slotsPerBox).fill(null);
    boxes.push({
      name: `Box ${i}`,
      slots,
    });
  }

  const startingMapId = (options?.startingMapId ?? ('town_start' as MapId));
  const startingX = options?.startingX ?? 5;
  const startingY = options?.startingY ?? 5;
  const startingFacing: Direction = options?.startingFacing ?? 'down';
  const appearance: PlayerAppearance = options?.appearance ?? {
    spriteKey: 'player_default',
    skinTone: 'tone_1',
    hairColor: 'brown',
    shirtColor: 'red',
  };

  const initialMoney = options?.startingMoney ?? 3000;
  const initialInventory = createEmptyInventory();
  // Synchronize initial money with inventory
  const inventoryWithMoney = {
    ...initialInventory,
    money: initialMoney,
  };

  const playerId = options?.playerId ?? `player_${rng.int(100000, 999999)}`;
  const now = Date.now();

  return {
    player: {
      id: playerId,
      name: playerName.slice(0, 16),
      appearance,
      position: {
        mapId: startingMapId,
        x: startingX,
        y: startingY,
        facing: startingFacing,
      },
      money: initialMoney,
      playTimeSec: 0,
      badges: [],
    },
    party: [],
    storage: {
      boxes,
    },
    inventory: inventoryWithMoney,
    flags: {},
    quests: {},
    dex: {},
    worldClock: {
      dayCount: 1,
      minuteOfDay: 480, // 08:00 AM
    },
    rngState: rng.getState(),
    meta: {
      createdAt: now,
      updatedAt: now,
      version: '0.1.0',
    },
    schemaVersion: 1,
  };
}

// ── Immutable produceState ────────────────────────────────────────────────────

/**
 * Immutable state updater powered by Immer.
 * Safely executes a mutating recipe on a draft proxy and returns the new frozen state.
 *
 * @param state - Current immutable state.
 * @param recipe - Mutating recipe function that modifies the draft.
 */
export function produceState<T = GameState>(
  state: T,
  recipe: (draft: Draft<T>) => void,
): T {
  return produce(state, recipe);
}

// ── Selectors ─────────────────────────────────────────────────────────────────

/**
 * Reads a story / progress flag from state.
 *
 * @param state - Current game state.
 * @param flag - Identifier of the flag.
 * @param defaultValue - Optional fallback if flag has not been set.
 */
export function getFlag<T extends FlagValue = FlagValue>(
  state: GameState,
  flag: string,
  defaultValue?: T,
): T | undefined {
  const val = state.flags[flag];
  if (val === undefined) {
    return defaultValue;
  }
  return val as T;
}

/**
 * Sets a story or progression flag immutably.
 *
 * @param state - Current game state.
 * @param flag - Identifier of the flag.
 * @param value - New boolean, number, or string value.
 */
export function setFlag(
  state: GameState,
  flag: string,
  value: FlagValue,
): Result<GameState, StateError> {
  const trimmed = flag.trim();
  if (trimmed.length === 0) {
    return err({ code: 'ERR_INVALID_STATE', message: 'Flag identifier cannot be empty' });
  }

  const nextState = produceState(state, (draft) => {
    draft.flags[trimmed] = value;
    draft.meta.updatedAt = Date.now();
  });
  return ok(nextState);
}

/**
 * Returns the player's active party (0 to 6 creatures).
 */
export function getActiveParty(state: GameState): readonly CreatureInstance[] {
  return state.party;
}

/**
 * Returns the first healthy (currentHp > 0) member of the party, or undefined if all fainted.
 */
export function firstHealthyPartyMember(state: GameState): CreatureInstance | undefined {
  return state.party.find((c) => c.currentHp > 0);
}

/**
 * Checks whether any conscious creature in the party knows the specified move.
 */
export function partyHasMove(state: GameState, moveId: MoveId): boolean {
  return state.party.some((c) => c.moves.some((m) => m.moveId === moveId));
}

// ── Party & Storage Operations ────────────────────────────────────────────────

/** Result of adding a creature to the player's collection. */
export interface AddCreatureResult {
  readonly state: GameState;
  readonly destination: 'party' | { readonly boxIndex: number; readonly slotIndex: number };
}

/**
 * Adds a creature to the player's collection.
 * If the party has fewer than 6 creatures, it joins the party.
 * If the party is full, it automatically overflows to the first empty slot in PC box storage.
 * Also registers the species as 'caught' in the Pokédex.
 *
 * @param state - Current game state.
 * @param creature - The creature instance to add.
 */
export function addCreatureToParty(
  state: GameState,
  creature: CreatureInstance,
): Result<AddCreatureResult, StateError> {
  if (state.party.length < 6) {
    const nextState = produceState(state, (draft) => {
      // Immer allows push on draft array
      (draft.party as Draft<CreatureInstance>[]).push(creature as Draft<CreatureInstance>);
      draft.dex[creature.speciesId] = 'caught';
      draft.meta.updatedAt = Date.now();
    });
    return ok({ state: nextState, destination: 'party' });
  }

  // Party is full (6 creatures) -> overflow to storage boxes
  let foundBoxIndex = -1;
  let foundSlotIndex = -1;

  for (let b = 0; b < state.storage.boxes.length; b++) {
    const box = state.storage.boxes[b];
    if (!box) continue;
    for (let s = 0; s < box.slots.length; s++) {
      if (box.slots[s] === null) {
        foundBoxIndex = b;
        foundSlotIndex = s;
        break;
      }
    }
    if (foundBoxIndex !== -1) break;
  }

  if (foundBoxIndex === -1 || foundSlotIndex === -1) {
    return err({
      code: 'ERR_STORAGE_FULL',
      message: 'Both party and PC storage boxes are completely full',
    });
  }

  const nextState = produceState(state, (draft) => {
    const targetBox = draft.storage.boxes[foundBoxIndex];
    if (targetBox) {
      targetBox.slots[foundSlotIndex] = creature as Draft<CreatureInstance>;
    }
    draft.dex[creature.speciesId] = 'caught';
    draft.meta.updatedAt = Date.now();
  });

  return ok({
    state: nextState,
    destination: { boxIndex: foundBoxIndex, slotIndex: foundSlotIndex },
  });
}

/**
 * Swaps the positions of two creatures within the party.
 *
 * @param state - Current game state.
 * @param indexA - Zero-based index of first creature (0..party.length-1).
 * @param indexB - Zero-based index of second creature (0..party.length-1).
 */
export function swapPartyOrder(
  state: GameState,
  indexA: number,
  indexB: number,
): Result<GameState, StateError> {
  if (indexA < 0 || indexA >= state.party.length) {
    return err({ code: 'ERR_INVALID_PARTY_INDEX', index: indexA });
  }
  if (indexB < 0 || indexB >= state.party.length) {
    return err({ code: 'ERR_INVALID_PARTY_INDEX', index: indexB });
  }
  if (indexA === indexB) {
    return ok(state);
  }

  const nextState = produceState(state, (draft) => {
    const creatureA = draft.party[indexA];
    const creatureB = draft.party[indexB];
    if (creatureA && creatureB) {
      (draft.party as CreatureInstance[])[indexA] = creatureB;
      (draft.party as CreatureInstance[])[indexB] = creatureA;
    }
    draft.meta.updatedAt = Date.now();
  });
  return ok(nextState);
}

/**
 * Deposits a creature from the active party into a PC storage box.
 * Will fail if the party would become empty (player must keep at least 1 creature).
 *
 * @param state - Current game state.
 * @param partyIndex - Zero-based index in party (0..party.length-1).
 * @param boxIndex - Optional specific box index (0..boxes.length-1). If omitted, finds first empty slot.
 * @param slotIndex - Optional specific slot index (0..29). Must be specified if boxIndex is provided.
 */
export function depositToBox(
  state: GameState,
  partyIndex: number,
  boxIndex?: number,
  slotIndex?: number,
): Result<GameState, StateError> {
  if (state.party.length <= 1) {
    return err({
      code: 'ERR_PARTY_EMPTY',
      message: 'Cannot deposit the only creature in your party',
    });
  }
  if (partyIndex < 0 || partyIndex >= state.party.length) {
    return err({ code: 'ERR_INVALID_PARTY_INDEX', index: partyIndex });
  }

  let targetBoxIndex = boxIndex;
  let targetSlotIndex = slotIndex;

  if (targetBoxIndex !== undefined && targetSlotIndex !== undefined) {
    if (targetBoxIndex < 0 || targetBoxIndex >= state.storage.boxes.length) {
      return err({ code: 'ERR_INVALID_BOX_INDEX', boxIndex: targetBoxIndex });
    }
    const box = state.storage.boxes[targetBoxIndex];
    if (!box || targetSlotIndex < 0 || targetSlotIndex >= box.slots.length) {
      return err({ code: 'ERR_INVALID_SLOT_INDEX', slotIndex: targetSlotIndex });
    }
    if (box.slots[targetSlotIndex] !== null) {
      return err({
        code: 'ERR_BOX_SLOT_OCCUPIED',
        boxIndex: targetBoxIndex,
        slotIndex: targetSlotIndex,
      });
    }
  } else {
    // Search for first empty slot
    let found = false;
    for (let b = 0; b < state.storage.boxes.length; b++) {
      const box = state.storage.boxes[b];
      if (!box) continue;
      for (let s = 0; s < box.slots.length; s++) {
        if (box.slots[s] === null) {
          targetBoxIndex = b;
          targetSlotIndex = s;
          found = true;
          break;
        }
      }
      if (found) break;
    }
    if (!found || targetBoxIndex === undefined || targetSlotIndex === undefined) {
      return err({ code: 'ERR_STORAGE_FULL', message: 'All storage boxes are completely full' });
    }
  }

  const nextState = produceState(state, (draft) => {
    const party = draft.party as unknown as CreatureInstance[];
    const [deposited] = party.splice(partyIndex, 1);
    const box = draft.storage.boxes[targetBoxIndex!];
    if (box && deposited) {
      box.slots[targetSlotIndex!] = deposited as Draft<CreatureInstance>;
    }
    draft.meta.updatedAt = Date.now();
  });

  return ok(nextState);
}

/**
 * Withdraws a creature from PC storage into the active party.
 * Fails if the party already contains 6 creatures or if the box slot is empty.
 *
 * @param state - Current game state.
 * @param boxIndex - Zero-based index of box (0..boxes.length-1).
 * @param slotIndex - Zero-based index of slot (0..29).
 */
export function withdrawFromBox(
  state: GameState,
  boxIndex: number,
  slotIndex: number,
): Result<GameState, StateError> {
  if (state.party.length >= 6) {
    return err({
      code: 'ERR_PARTY_FULL',
      message: 'Party already contains maximum 6 creatures',
    });
  }
  if (boxIndex < 0 || boxIndex >= state.storage.boxes.length) {
    return err({ code: 'ERR_INVALID_BOX_INDEX', boxIndex });
  }
  const box = state.storage.boxes[boxIndex];
  if (!box || slotIndex < 0 || slotIndex >= box.slots.length) {
    return err({ code: 'ERR_INVALID_SLOT_INDEX', slotIndex });
  }
  const creature = box.slots[slotIndex];
  if (creature === null || creature === undefined) {
    return err({ code: 'ERR_BOX_SLOT_EMPTY', boxIndex, slotIndex });
  }

  const nextState = produceState(state, (draft) => {
    const targetBox = draft.storage.boxes[boxIndex];
    if (targetBox) {
      targetBox.slots[slotIndex] = null;
    }
    (draft.party as Draft<CreatureInstance>[]).push(creature as Draft<CreatureInstance>);
    draft.meta.updatedAt = Date.now();
  });

  return ok(nextState);
}
