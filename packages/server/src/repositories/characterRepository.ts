/**
 * @module server/repositories/characterRepository
 *
 * Transactional repository for persisting and reconstructing shared `GameState`
 * records across PostgreSQL and SQLite tables.
 *
 * @assumption `load` and `save` return `Result<GameState, RepositoryError>` so invalid/corrupt
 * database payloads and optimistic concurrency conflicts return typed errors rather than crashing
 * callers, consistent with the monorepo Result convention.
 */
import crypto from 'node:crypto';
import type {
  GameState,
  PlayerAppearance,
  CreatureInstance,
  QuestProgress,
  InventorySlot,
  Pocket,
  StorageBox,
  QuestId,
  SpeciesId,
  ItemId,
  MapId,
} from '@creature/shared';
import {
  ok,
  err,
  type Result,
  GameStateSchema,
  PlayerAppearanceSchema,
  FlagsRecordSchema,
  DexRecordSchema,
  WorldClockSchema,
  CreatureInstanceSchema,
  QuestProgressSchema,
  PocketSchema,
  InventorySchema,
  createNewGameState,
  createRng,
  createEmptyRegistry,
} from '@creature/shared';
import { z } from 'zod';
import {
  isUniqueConstraintError,
  type DbConnection,
  type DbSession,
  type CharacterRow,
  type CreatureRow,
  type NewCreatureRow,
  type NewInventoryItemRow,
  type NewQuestRow,
} from '../db/connection.js';
import type { RepositoryError } from './errors.js';

// ── Public Summary / Creation Types ───────────────────────────────────────────

/** Lightweight character summary returned when listing characters for an account. */
export interface CharacterSummary {
  readonly id: string;
  readonly accountId: string;
  readonly name: string;
  readonly mapId: string;
  readonly playTimeSec: number;
  readonly updatedAt: number;
}

/** Input parameters for creating a brand-new character. */
export interface CreateCharacterInput {
  readonly accountId: string;
  readonly name: string;
  readonly appearance?: PlayerAppearance | undefined;
  readonly rngSeed?: number | undefined;
}

/** Result payload returned upon character creation. */
export interface CreateCharacterOutput {
  readonly summary: CharacterSummary;
  readonly state: GameState;
}

// ── Schemas for JSONB Columns ─────────────────────────────────────────────────

const BadgesArraySchema = z.array(z.string());
const BoxNamesArraySchema = z.array(z.string().min(1).max(20));

const DEFAULT_BOX_COUNT = 12;
const DEFAULT_BOX_SLOTS = 30;

function formatZodIssues(error: z.ZodError): string[] {
  return error.errors.map((e) => `${e.path.join('.') || '<root>'}: ${e.message}`);
}

function stableJsonEquals(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ── Helper: Desired Creature Extraction ───────────────────────────────────────

interface DesiredCreature {
  readonly uid: string;
  readonly location: 'party' | 'box';
  readonly partySlot: number | null;
  readonly boxIndex: number | null;
  readonly boxSlot: number | null;
  readonly data: CreatureInstance;
}

function collectDesiredCreatures(state: GameState): DesiredCreature[] {
  const result: DesiredCreature[] = [];

  state.party.forEach((creature, index) => {
    result.push({
      uid: creature.uid,
      location: 'party',
      partySlot: index,
      boxIndex: null,
      boxSlot: null,
      data: creature,
    });
  });

  state.storage.boxes.forEach((box, boxIndex) => {
    box.slots.forEach((creature, boxSlot) => {
      if (creature !== null) {
        result.push({
          uid: creature.uid,
          location: 'box',
          partySlot: null,
          boxIndex,
          boxSlot,
          data: creature,
        });
      }
    });
  });

  return result;
}

// ── Repository ────────────────────────────────────────────────────────────────

/**
 * Transactional persistence repository mapping normalized SQL tables
 * (`characters`, `creatures`, `inventory_items`, `quests`, `audit_log`)
 * to and from the shared {@link GameState}.
 */
export class CharacterRepository {
  private readonly db: DbConnection;

  /**
   * @param db - Active database connection (PostgreSQL or SQLite).
   */
  constructor(db: DbConnection) {
    this.db = db;
  }

  /**
   * Lists character summaries belonging to an account.
   *
   * @param accountId - Owner account UUID.
   */
  async listByAccount(accountId: string): Promise<Result<readonly CharacterSummary[], RepositoryError>> {
    try {
      const rows = await this.db.session.listCharactersByAccountId(accountId);
      return ok(
        rows.map((r) => ({
          id: r.id,
          accountId: r.accountId,
          name: r.name,
          mapId: r.mapId,
          playTimeSec: r.playTimeSec,
          updatedAt: r.updatedAt.getTime(),
        })),
      );
    } catch (error) {
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Failed to list characters',
      });
    }
  }

  /**
   * Creates a new character initialized via {@link createNewGameState} and persists it
   * in a single transaction alongside an `audit_log` entry.
   *
   * @param input - Owner account ID, unique character name, and optional appearance.
   */
  async create(
    input: CreateCharacterInput,
  ): Promise<Result<CreateCharacterOutput, RepositoryError>> {
    const characterId = crypto.randomUUID();
    const seed = input.rngSeed ?? crypto.randomInt(1, 2_147_483_647);
    const rng = createRng(seed);
    const registry = createEmptyRegistry();

    const initialState = createNewGameState(
      input.name,
      rng,
      registry,
      input.appearance !== undefined
        ? { playerId: characterId, appearance: input.appearance }
        : { playerId: characterId },
    );

    const validated = GameStateSchema.safeParse(initialState);
    if (!validated.success) {
      return err({ code: 'ERR_VALIDATION', issues: formatZodIssues(validated.error) });
    }

    const state = validated.data;
    const createdAt = new Date(state.meta.createdAt);
    const updatedAt = new Date(state.meta.updatedAt);

    try {
      await this.db.withTransaction(async (tx) => {
        await tx.insertCharacter({
          id: characterId,
          accountId: input.accountId,
          name: input.name,
          appearance: state.player.appearance,
          mapId: state.player.position.mapId,
          posX: state.player.position.x,
          posY: state.player.position.y,
          facing: state.player.position.facing,
          money: state.player.money,
          playTimeSec: state.player.playTimeSec,
          badges: [...state.player.badges],
          flags: state.flags,
          dex: state.dex,
          worldClock: state.worldClock,
          rngState: state.rngState,
          boxNames: state.storage.boxes.map((b) => b.name),
          metaVersion: state.meta.version,
          createdAt,
          updatedAt,
        });

        await tx.insertAuditLog({
          id: crypto.randomUUID(),
          characterId,
          action: 'character.created',
          payload: { name: input.name, accountId: input.accountId },
          createdAt,
        });
      });

      return ok({
        summary: {
          id: characterId,
          accountId: input.accountId,
          name: input.name,
          mapId: state.player.position.mapId,
          playTimeSec: state.player.playTimeSec,
          updatedAt: updatedAt.getTime(),
        },
        state,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return err({
          code: 'ERR_UNIQUE_CONSTRAINT',
          field: 'name',
          message: `Character name '${input.name}' is already taken`,
        });
      }
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Failed to create character',
      });
    }
  }

  /**
   * Loads and assembles a complete, Zod-validated {@link GameState} for the given character.
   * Returns a typed `ERR_CORRUPT_DATA` error if any stored JSONB column fails schema validation.
   *
   * @param characterId - Target character UUID.
   */
  async load(characterId: string): Promise<Result<GameState, RepositoryError>> {
    try {
      const charRow = await this.db.session.findCharacterById(characterId);
      if (!charRow) {
        return err({ code: 'ERR_NOT_FOUND', entity: 'character', id: characterId });
      }

      const [creatureRows, itemRows, questRows] = await Promise.all([
        this.db.session.listCreaturesByOwner(characterId, ['party', 'box']),
        this.db.session.listInventoryItems(characterId),
        this.db.session.listQuests(characterId),
      ]);

      return this.assembleGameState(charRow, creatureRows, itemRows, questRows);
    } catch (error) {
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Failed to load character state',
      });
    }
  }

  /**
   * Saves a {@link GameState} inside one atomic transaction using diff-based upserts
   * and an optimistic concurrency check against `characters.updated_at`.
   *
   * @param characterId - Target character UUID.
   * @param state - Desired `GameState` to persist (validated against `GameStateSchema` first).
   * @param expectedUpdatedAt - Optional explicit version timestamp (defaults to `state.meta.updatedAt`).
   */
  async save(
    characterId: string,
    state: GameState,
    expectedUpdatedAt?: number,
  ): Promise<Result<GameState, RepositoryError>> {
    // Validate entire GameState (and all embedded JSONB structures) before touching DB
    const validated = GameStateSchema.safeParse(state);
    if (!validated.success) {
      return err({ code: 'ERR_VALIDATION', issues: formatZodIssues(validated.error) });
    }

    const validState = validated.data;
    const expectedMs = expectedUpdatedAt ?? validState.meta.updatedAt;
    const expectedDate = new Date(expectedMs);

    try {
      const txResult = await this.db.withTransaction<Result<GameState, RepositoryError>>(
        async (tx) => {
          const existingChar = await tx.findCharacterById(characterId);
          if (!existingChar) {
            return err({ code: 'ERR_NOT_FOUND', entity: 'character', id: characterId });
          }

          const actualMs = existingChar.updatedAt.getTime();
          if (actualMs !== expectedMs) {
            return err({
              code: 'ERR_CONFLICT',
              characterId,
              expectedUpdatedAt: expectedMs,
              actualUpdatedAt: actualMs,
            });
          }

          const nextUpdatedAtMs = Math.max(Date.now(), actualMs + 1);
          const nextUpdatedAtDate = new Date(nextUpdatedAtMs);

          const updated = await tx.updateCharacterIfVersionMatches(characterId, expectedDate, {
            name: validState.player.name,
            appearance: validState.player.appearance,
            mapId: validState.player.position.mapId,
            posX: validState.player.position.x,
            posY: validState.player.position.y,
            facing: validState.player.position.facing,
            money: validState.player.money,
            playTimeSec: validState.player.playTimeSec,
            badges: [...validState.player.badges],
            flags: validState.flags,
            dex: validState.dex,
            worldClock: validState.worldClock,
            rngState: validState.rngState,
            boxNames: validState.storage.boxes.map((b) => b.name),
            metaVersion: validState.meta.version,
            updatedAt: nextUpdatedAtDate,
          });

          if (!updated) {
            return err({
              code: 'ERR_CONFLICT',
              characterId,
              expectedUpdatedAt: expectedMs,
              actualUpdatedAt: actualMs,
            });
          }

          await this.diffUpsertCreatures(tx, characterId, validState, nextUpdatedAtDate);
          await this.diffUpsertInventory(tx, characterId, validState);
          await this.diffUpsertQuests(tx, characterId, validState);

          const nextState: GameState = {
            ...validState,
            meta: {
              ...validState.meta,
              updatedAt: nextUpdatedAtMs,
            },
          };

          return ok(nextState);
        },
      );

      return txResult;
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return err({
          code: 'ERR_UNIQUE_CONSTRAINT',
          field: 'slot',
          message: error instanceof Error ? error.message : 'Unique slot constraint violation',
        });
      }
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Failed to save character state',
      });
    }
  }

  /**
   * Records an entry in the character `audit_log` table.
   *
   * @param characterId - Target character UUID.
   * @param action - Event/action identifier (e.g. `'trade.completed'`).
   * @param payload - Arbitrary JSON-serializable audit payload.
   */
  async recordAuditEvent(
    characterId: string,
    action: string,
    payload: Record<string, unknown>,
  ): Promise<Result<void, RepositoryError>> {
    try {
      await this.db.session.insertAuditLog({
        id: crypto.randomUUID(),
        characterId,
        action,
        payload,
        createdAt: new Date(),
      });
      return ok(undefined);
    } catch (error) {
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Failed to write audit log',
      });
    }
  }

  // ── Private Helpers ─────────────────────────────────────────────────────────

  private async diffUpsertCreatures(
    tx: DbSession,
    characterId: string,
    state: GameState,
    now: Date,
  ): Promise<void> {
    const existingRows = await tx.listCreaturesByOwner(characterId, ['party', 'box']);
    const existingByUid = new Map<string, CreatureRow>(existingRows.map((r) => [r.uid, r]));

    const desiredList = collectDesiredCreatures(state);
    const desiredUids = new Set(desiredList.map((d) => d.uid));

    // 1. Delete creatures removed from both party and boxes
    const toDelete: string[] = [];
    for (const row of existingRows) {
      if (!desiredUids.has(row.uid)) {
        toDelete.push(row.uid);
      }
    }
    await tx.deleteCreaturesByUids(toDelete);

    // 2. Partition remaining desired creatures into changed updates and brand-new inserts
    const toUpdate: DesiredCreature[] = [];
    const toInsert: NewCreatureRow[] = [];

    for (const desired of desiredList) {
      const prev = existingByUid.get(desired.uid);
      if (!prev) {
        toInsert.push({
          uid: desired.uid,
          ownerCharacterId: characterId,
          location: desired.location,
          partySlot: desired.partySlot,
          boxIndex: desired.boxIndex,
          boxSlot: desired.boxSlot,
          data: desired.data,
          speciesId: desired.data.speciesId,
          createdAt: now,
          updatedAt: now,
        });
        continue;
      }

      const slotChanged =
        prev.location !== desired.location ||
        prev.partySlot !== desired.partySlot ||
        prev.boxIndex !== desired.boxIndex ||
        prev.boxSlot !== desired.boxSlot;
      const dataChanged = !stableJsonEquals(prev.data, desired.data);

      if (slotChanged || dataChanged) {
        toUpdate.push(desired);
      }
    }

    // Clear slots first on rows whose position changed to avoid transient unique collisions during swaps
    const slotChangedUids = toUpdate
      .filter((d) => {
        const prev = existingByUid.get(d.uid);
        return (
          prev !== undefined &&
          (prev.location !== d.location ||
            prev.partySlot !== d.partySlot ||
            prev.boxIndex !== d.boxIndex ||
            prev.boxSlot !== d.boxSlot)
        );
      })
      .map((d) => d.uid);

    if (slotChangedUids.length > 0) {
      await tx.clearCreatureSlotsByUids(slotChangedUids, now);
    }

    for (const d of toUpdate) {
      await tx.updateCreature(d.uid, {
        location: d.location,
        partySlot: d.partySlot,
        boxIndex: d.boxIndex,
        boxSlot: d.boxSlot,
        data: d.data,
        speciesId: d.data.speciesId,
        updatedAt: now,
      });
    }

    await tx.insertCreatures(toInsert);
  }

  private async diffUpsertInventory(
    tx: DbSession,
    characterId: string,
    state: GameState,
  ): Promise<void> {
    const existingRows = await tx.listInventoryItems(characterId);
    const existingByItem = new Map(existingRows.map((r) => [r.itemId, r]));

    // Aggregate quantities per item_id across pockets to match pk(character_id, item_id)
    const desiredMap = new Map<string, { readonly pocket: Pocket; readonly qty: number }>();
    const pocketKeys = PocketSchema.options;
    for (const pocket of pocketKeys) {
      const slots = state.inventory.pockets[pocket];
      for (const slot of slots) {
        const prev = desiredMap.get(slot.itemId);
        desiredMap.set(slot.itemId, {
          pocket,
          qty: (prev?.qty ?? 0) + slot.qty,
        });
      }
    }

    const toDelete: string[] = [];
    for (const row of existingRows) {
      if (!desiredMap.has(row.itemId)) {
        toDelete.push(row.itemId);
      }
    }
    await tx.deleteInventoryItems(characterId, toDelete);

    const toInsert: NewInventoryItemRow[] = [];
    for (const [itemId, desired] of desiredMap.entries()) {
      const prev = existingByItem.get(itemId);
      if (!prev) {
        toInsert.push({
          characterId,
          itemId,
          pocket: desired.pocket,
          qty: desired.qty,
        });
      } else if (prev.qty !== desired.qty || prev.pocket !== desired.pocket) {
        await tx.updateInventoryItem(characterId, itemId, desired.pocket, desired.qty);
      }
    }
    await tx.insertInventoryItems(toInsert);
  }

  private async diffUpsertQuests(
    tx: DbSession,
    characterId: string,
    state: GameState,
  ): Promise<void> {
    const existingRows = await tx.listQuests(characterId);
    const existingByQuest = new Map(existingRows.map((r) => [r.questId, r]));
    const desiredEntries = Object.entries(state.quests) as Array<[QuestId, QuestProgress]>;
    const desiredIds = new Set(desiredEntries.map(([id]) => id as string));

    const toDelete: string[] = [];
    for (const row of existingRows) {
      if (!desiredIds.has(row.questId)) {
        toDelete.push(row.questId);
      }
    }
    await tx.deleteQuests(characterId, toDelete);

    const toInsert: NewQuestRow[] = [];
    for (const [questId, quest] of desiredEntries) {
      const prev = existingByQuest.get(questId);
      if (!prev) {
        toInsert.push({
          characterId,
          questId,
          status: quest.status,
          progress: quest.objectiveProgress,
        });
      } else if (
        prev.status !== quest.status ||
        !stableJsonEquals(prev.progress, quest.objectiveProgress)
      ) {
        await tx.updateQuest(characterId, questId, quest.status, quest.objectiveProgress);
      }
    }
    await tx.insertQuests(toInsert);
  }

  private assembleGameState(
    charRow: CharacterRow,
    creatureRows: readonly CreatureRow[],
    itemRows: readonly { itemId: string; pocket: string; qty: number }[],
    questRows: readonly { questId: string; status: string; progress: unknown }[],
  ): Result<GameState, RepositoryError> {
    const appearanceRes = PlayerAppearanceSchema.safeParse(charRow.appearance);
    if (!appearanceRes.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'characters.appearance',
        issues: formatZodIssues(appearanceRes.error),
      });
    }

    const badgesRes = BadgesArraySchema.safeParse(charRow.badges);
    if (!badgesRes.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'characters.badges',
        issues: formatZodIssues(badgesRes.error),
      });
    }

    const flagsRes = FlagsRecordSchema.safeParse(charRow.flags);
    if (!flagsRes.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'characters.flags',
        issues: formatZodIssues(flagsRes.error),
      });
    }

    const dexRes = DexRecordSchema.safeParse(charRow.dex);
    if (!dexRes.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'characters.dex',
        issues: formatZodIssues(dexRes.error),
      });
    }

    const clockRes = WorldClockSchema.safeParse(charRow.worldClock);
    if (!clockRes.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'characters.world_clock',
        issues: formatZodIssues(clockRes.error),
      });
    }

    const boxNamesRes = BoxNamesArraySchema.safeParse(charRow.boxNames);
    if (!boxNamesRes.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'characters.box_names',
        issues: formatZodIssues(boxNamesRes.error),
      });
    }

    const boxNames =
      boxNamesRes.data.length > 0
        ? boxNamesRes.data
        : Array.from({ length: DEFAULT_BOX_COUNT }, (_, i) => `Box ${i + 1}`);

    const boxes: Array<{ name: string; slots: Array<CreatureInstance | null> }> = boxNames.map(
      (name) => ({
        name,
        slots: new Array<CreatureInstance | null>(DEFAULT_BOX_SLOTS).fill(null),
      }),
    );

    const partySlots: Array<{ slot: number; creature: CreatureInstance }> = [];

    for (const row of creatureRows) {
      const creatureRes = CreatureInstanceSchema.safeParse(row.data);
      if (!creatureRes.success) {
        return err({
          code: 'ERR_CORRUPT_DATA',
          field: `creatures[${row.uid}].data`,
          issues: formatZodIssues(creatureRes.error),
        });
      }

      if (row.location === 'party') {
        if (row.partySlot === null || row.partySlot < 0 || row.partySlot >= 6) {
          return err({
            code: 'ERR_CORRUPT_DATA',
            field: `creatures[${row.uid}].party_slot`,
            issues: [`Invalid party slot: ${String(row.partySlot)}`],
          });
        }
        partySlots.push({ slot: row.partySlot, creature: creatureRes.data });
      } else if (row.location === 'box') {
        const bIdx = row.boxIndex;
        const sIdx = row.boxSlot;
        const targetBox = bIdx !== null ? boxes[bIdx] : undefined;
        if (
          bIdx === null ||
          sIdx === null ||
          targetBox === undefined ||
          sIdx < 0 ||
          sIdx >= targetBox.slots.length
        ) {
          return err({
            code: 'ERR_CORRUPT_DATA',
            field: `creatures[${row.uid}].box_slot`,
            issues: [`Invalid box position: (${String(bIdx)}, ${String(sIdx)})`],
          });
        }
        targetBox.slots[sIdx] = creatureRes.data;
      }
    }

    partySlots.sort((a, b) => a.slot - b.slot);
    const party = partySlots.map((p) => p.creature);

    // Reconstruct pockets
    const pocketsMutable: Record<Pocket, InventorySlot[]> = {
      key: [],
      battle: [],
      catching: [],
      medicine: [],
      misc: [],
      tm: [],
    };

    for (const row of itemRows) {
      const pocketRes = PocketSchema.safeParse(row.pocket);
      if (!pocketRes.success) {
        return err({
          code: 'ERR_CORRUPT_DATA',
          field: `inventory_items[${row.itemId}].pocket`,
          issues: formatZodIssues(pocketRes.error),
        });
      }
      pocketsMutable[pocketRes.data].push({
        itemId: row.itemId as ItemId,
        qty: row.qty,
      });
    }

    const inventoryRes = InventorySchema.safeParse({
      pockets: pocketsMutable,
      money: charRow.money,
      schemaVersion: 1,
    });
    if (!inventoryRes.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'inventory_items',
        issues: formatZodIssues(inventoryRes.error),
      });
    }

    const questsRecord: Record<QuestId, QuestProgress> = {};
    for (const qRow of questRows) {
      const questRes = QuestProgressSchema.safeParse({
        status: qRow.status,
        objectiveProgress: qRow.progress,
      });
      if (!questRes.success) {
        return err({
          code: 'ERR_CORRUPT_DATA',
          field: `quests[${qRow.questId}]`,
          issues: formatZodIssues(questRes.error),
        });
      }
      questsRecord[qRow.questId as QuestId] = questRes.data;
    }

    const rawState: GameState = {
      player: {
        id: charRow.id,
        name: charRow.name,
        appearance: appearanceRes.data,
        position: {
          mapId: charRow.mapId as MapId,
          x: charRow.posX,
          y: charRow.posY,
          facing: charRow.facing,
        },
        money: charRow.money,
        playTimeSec: charRow.playTimeSec,
        badges: badgesRes.data,
      },
      party,
      storage: {
        boxes: boxes as readonly StorageBox[],
      },
      inventory: inventoryRes.data,
      flags: flagsRes.data,
      quests: questsRecord as Record<QuestId, QuestProgress>,
      dex: dexRes.data as Record<SpeciesId, 'seen' | 'caught'>,
      worldClock: clockRes.data,
      rngState: charRow.rngState,
      meta: {
        createdAt: charRow.createdAt.getTime(),
        updatedAt: charRow.updatedAt.getTime(),
        version: charRow.metaVersion,
      },
      schemaVersion: 1,
    };

    const fullValidation = GameStateSchema.safeParse(rawState);
    if (!fullValidation.success) {
      return err({
        code: 'ERR_CORRUPT_DATA',
        field: 'game_state',
        issues: formatZodIssues(fullValidation.error),
      });
    }

    return ok(fullValidation.data);
  }
}
