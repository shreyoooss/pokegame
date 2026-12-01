/**
 * @module items/inventory
 *
 * Immutable inventory model and pure operations for managing items across bag pockets.
 *
 * @assumption Enforces stack limits per item (e.g. 99 for general items, 1 for key items).
 * Slot overflow creates an additional slot until the pocket capacity limit is reached.
 * Pocket limits are configurable (key items default to unlimited, other pockets default to 40).
 */
import type { ItemId } from '../types/primitives.js';
import type { Pocket } from '../schemas/item.js';
import type { GameRegistry } from '../state/registry.js';
import { ok, err } from '../util/result.js';
import type { Result } from '../util/result.js';

// ── Types ─────────────────────────────────────────────────────────────────────

/** A single inventory slot storing a quantity of a specific item. */
export interface InventorySlot {
  readonly itemId: ItemId;
  readonly qty: number;
}

/** Full player inventory state. */
export interface Inventory {
  readonly pockets: Record<Pocket, readonly InventorySlot[]>;
  readonly money: number;
  readonly schemaVersion: 1;
}

/** Configurable slot limits per pocket. */
export type PocketLimits = Partial<Record<Pocket, number>>;

/** Default pocket slot limits: key items unlimited, all other pockets 40 slots. */
export const DEFAULT_POCKET_LIMITS: Record<Pocket, number> = {
  key: Infinity,
  battle: 40,
  catching: 40,
  medicine: 40,
  misc: 40,
  tm: 40,
};

/** Error conditions for inventory operations. */
export type InventoryError =
  | { readonly code: 'ERR_ITEM_NOT_FOUND'; readonly itemId: ItemId }
  | { readonly code: 'ERR_INSUFFICIENT_QTY'; readonly itemId: ItemId; readonly requested: number; readonly available: number }
  | { readonly code: 'ERR_POCKET_FULL'; readonly pocket: Pocket }
  | { readonly code: 'ERR_INSUFFICIENT_MONEY'; readonly cost: number; readonly available: number }
  | { readonly code: 'ERR_INVALID_PARAM'; readonly message: string };

// ── Constructors ─────────────────────────────────────────────────────────────

/** Creates an empty player inventory. */
export function createEmptyInventory(): Inventory {
  return {
    pockets: {
      key: [],
      battle: [],
      catching: [],
      medicine: [],
      misc: [],
      tm: [],
    },
    money: 0,
    schemaVersion: 1,
  };
}

// ── Pure queries ──────────────────────────────────────────────────────────────

/**
 * Counts the total quantity of a given item across all pockets.
 */
export function countItem(inventory: Inventory, itemId: ItemId): number {
  let count = 0;
  for (const pocket of Object.values(inventory.pockets)) {
    for (const slot of pocket) {
      if (slot.itemId === itemId) {
        count += slot.qty;
      }
    }
  }
  return count;
}

/**
 * Returns true if the inventory holds at least `qty` of the specified item.
 */
export function hasItem(inventory: Inventory, itemId: ItemId, qty = 1): boolean {
  if (qty <= 0) return true;
  return countItem(inventory, itemId) >= qty;
}

/**
 * Checks whether the player can afford a specific monetary cost.
 */
export function canAfford(inventory: Inventory, amount: number): boolean {
  return amount >= 0 && inventory.money >= amount;
}

// ── Pure mutators ─────────────────────────────────────────────────────────────

/**
 * Adds a quantity of an item to the inventory, respecting stack limits and pocket capacities.
 *
 * Never mutates input.
 *
 * @param inventory - Current inventory.
 * @param itemId    - Item to add.
 * @param qty       - Quantity to add (must be > 0).
 * @param registry  - GameRegistry to look up item pocket and stackLimit.
 * @param limits    - Configurable pocket limits (defaults to {@link DEFAULT_POCKET_LIMITS}).
 */
export function addItem(
  inventory: Inventory,
  itemId: ItemId,
  qty: number,
  registry: GameRegistry,
  limits: PocketLimits = DEFAULT_POCKET_LIMITS,
): Result<Inventory, InventoryError> {
  if (qty <= 0) {
    return err({ code: 'ERR_INVALID_PARAM', message: 'Quantity must be positive' });
  }

  const itemRes = registry.getItem(itemId);
  if (!itemRes.ok) {
    return err({ code: 'ERR_ITEM_NOT_FOUND', itemId });
  }

  const item = itemRes.value;
  const pocket = item.pocket;
  const stackLimit = item.stackLimit;
  const maxSlots = limits[pocket] ?? DEFAULT_POCKET_LIMITS[pocket];

  // Clone slots array for this pocket
  const slots: InventorySlot[] = inventory.pockets[pocket].map((s) => ({ ...s }));
  let remaining = qty;

  // 1. Fill existing slots that are not yet full
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot !== undefined && slot.itemId === itemId && slot.qty < stackLimit) {
      const space = stackLimit - slot.qty;
      const add = Math.min(space, remaining);
      slots[i] = { itemId, qty: slot.qty + add };
      remaining -= add;
      if (remaining === 0) break;
    }
  }

  // 2. If quantity remains, create new slots
  if (remaining > 0) {
    const neededSlots = Math.ceil(remaining / stackLimit);
    if (slots.length + neededSlots > maxSlots) {
      return err({ code: 'ERR_POCKET_FULL', pocket });
    }

    while (remaining > 0) {
      const add = Math.min(stackLimit, remaining);
      slots.push({ itemId, qty: add });
      remaining -= add;
    }
  }

  const newPockets: Record<Pocket, readonly InventorySlot[]> = {
    ...inventory.pockets,
    [pocket]: slots,
  };

  return ok({
    ...inventory,
    pockets: newPockets,
  });
}

/**
 * Removes a quantity of an item from the inventory.
 *
 * Removes items starting from the last stack to keep inventory tidy.
 * Never mutates input.
 *
 * @param inventory - Current inventory.
 * @param itemId    - Item to remove.
 * @param qty       - Quantity to remove (must be > 0).
 */
export function removeItem(
  inventory: Inventory,
  itemId: ItemId,
  qty: number,
): Result<Inventory, InventoryError> {
  if (qty <= 0) {
    return err({ code: 'ERR_INVALID_PARAM', message: 'Quantity must be positive' });
  }

  const totalAvailable = countItem(inventory, itemId);
  if (totalAvailable < qty) {
    return err({
      code: 'ERR_INSUFFICIENT_QTY',
      itemId,
      requested: qty,
      available: totalAvailable,
    });
  }

  let remainingToRemove = qty;
  const newPockets = { ...inventory.pockets } as Record<Pocket, readonly InventorySlot[]>;

  // Search each pocket for the item
  for (const [pocketName, slotList] of Object.entries(inventory.pockets)) {
    const pocket = pocketName as Pocket;
    if (!slotList.some((s) => s.itemId === itemId)) continue;

    const modifiedSlots: InventorySlot[] = [];
    // Process backwards to consume the newest/last stacks first
    const reversed = [...slotList].reverse();

    for (const slot of reversed) {
      if (slot.itemId === itemId && remainingToRemove > 0) {
        if (slot.qty <= remainingToRemove) {
          remainingToRemove -= slot.qty;
          // Slot is completely consumed, omit from modifiedSlots
        } else {
          modifiedSlots.push({ itemId: slot.itemId, qty: slot.qty - remainingToRemove });
          remainingToRemove = 0;
        }
      } else {
        modifiedSlots.push(slot);
      }
    }

    newPockets[pocket] = modifiedSlots.reverse();
    if (remainingToRemove === 0) break;
  }

  return ok({
    ...inventory,
    pockets: newPockets,
  });
}

// ── Money operations ──────────────────────────────────────────────────────────

/**
 * Deducts money from the player's wallet.
 *
 * Never mutates input.
 */
export function spendMoney(
  inventory: Inventory,
  amount: number,
): Result<Inventory, InventoryError> {
  if (amount < 0) {
    return err({ code: 'ERR_INVALID_PARAM', message: 'Amount must be non-negative' });
  }
  if (inventory.money < amount) {
    return err({
      code: 'ERR_INSUFFICIENT_MONEY',
      cost: amount,
      available: inventory.money,
    });
  }
  return ok({
    ...inventory,
    money: inventory.money - amount,
  });
}

/**
 * Adds money to the player's wallet.
 *
 * Never mutates input.
 */
export function addMoney(
  inventory: Inventory,
  amount: number,
): Result<Inventory, InventoryError> {
  if (amount < 0) {
    return err({ code: 'ERR_INVALID_PARAM', message: 'Amount must be non-negative' });
  }
  return ok({
    ...inventory,
    money: inventory.money + amount,
  });
}

// ── Pocket sorting ────────────────────────────────────────────────────────────

/**
 * Sorts items in a specific pocket.
 *
 * - `name`: alphabetically by item display name (retrieved from GameRegistry).
 * - `qty`: descending order of stack quantity.
 * - `recent`: leaves current insertion order unchanged.
 *
 * Never mutates input.
 */
export function sortPocket(
  inventory: Inventory,
  pocket: Pocket,
  by: 'name' | 'qty' | 'recent',
  registry: GameRegistry,
): Result<Inventory, InventoryError> {
  if (by === 'recent') {
    return ok(inventory);
  }

  const slots = [...inventory.pockets[pocket]];

  if (by === 'qty') {
    slots.sort((a, b) => b.qty - a.qty);
  } else if (by === 'name') {
    slots.sort((a, b) => {
      const itemA = registry.getItem(a.itemId);
      const itemB = registry.getItem(b.itemId);
      const nameA = itemA.ok ? itemA.value.name : a.itemId;
      const nameB = itemB.ok ? itemB.value.name : b.itemId;
      return nameA.localeCompare(nameB);
    });
  }

  return ok({
    ...inventory,
    pockets: {
      ...inventory.pockets,
      [pocket]: slots,
    },
  });
}
