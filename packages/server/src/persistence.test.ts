import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  produceState,
  addCreatureToParty,
  swapPartyOrder,
  depositToBox,
  setFlag,
  type CreatureInstance,
  type GameState,
  type ItemId,
  type MapId,
  type MoveId,
  type NatureId,
  type QuestId,
  type SpeciesId,
} from '@creature/shared';
import { loadConfig, type AuthConfig } from './config.js';
import { createDatabase, isUniqueConstraintError, type DbConnection } from './db/connection.js';
import { CharacterRepository } from './repositories/characterRepository.js';
import { buildHttpApp } from './http/app.js';

function makeCreature(
  uid: string,
  speciesId = 'chikorita',
  level = 5,
): CreatureInstance {
  return {
    uid,
    speciesId: speciesId as SpeciesId,
    nickname: null,
    level,
    exp: 125,
    nature: 'adamant' as NatureId,
    abilitySlot: 'primary',
    gender: 'male',
    isShiny: false,
    ivs: { hp: 15, atk: 20, def: 15, spa: 10, spd: 15, spe: 25 },
    evs: { hp: 0, atk: 4, def: 0, spa: 0, spd: 0, spe: 0 },
    currentHp: 22,
    status: null,
    statusCounter: 0,
    moves: [{ moveId: 'tackle' as MoveId, pp: 35, maxPp: 35, ppUps: 0 }],
    friendship: 70,
    heldItemId: null,
    originalTrainerId: 'trainer_1',
    caughtBallId: 'poke_ball' as ItemId,
    metLocationId: null,
    metLevel: level,
    schemaVersion: 1,
  };
}

describe('Server Persistence, Auth & HTTP Integration (SQLite :memory:)', () => {
  let db: DbConnection;
  let authConfig: AuthConfig;

  beforeEach(async () => {
    const cfg = loadConfig({
      DB_DRIVER: 'sqlite',
      SQLITE_PATH: ':memory:',
      JWT_ACCESS_SECRET: 'test_access_secret_32_characters_ok',
      JWT_REFRESH_SECRET: 'test_refresh_secret_32_characters_o',
    });
    authConfig = cfg.auth;
    db = createDatabase(cfg.db);
    await db.migrate();
  });

  afterEach(async () => {
    await db.close();
  });

  it('registers, logs in, refreshes JWT, creates character, saves full GameState, and loads deepEqual', async () => {
    const app = buildHttpApp({ db, authConfig });
    const repo = new CharacterRepository(db);

    try {
      // 1. Register account
      const regRes = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          username: 'AshKetchum',
          email: 'ash@pallet.town',
          password: 'pikachu_strong_password',
        },
      });
      expect(regRes.statusCode).toBe(201);
      const regBody = regRes.json<{
        account: { id: string; username: string; email: string };
        tokens: { accessToken: string; refreshToken: string; expiresInSec: number };
      }>();
      expect(regBody.account.username).toBe('AshKetchum');
      expect(regBody.tokens.expiresInSec).toBe(900);

      // Verify password stored with argon2id hash
      const accountRow = await db.session.findAccountById(regBody.account.id);
      expect(accountRow?.passwordHash.startsWith('$argon2id$')).toBe(true);

      // Duplicate username rejected with 409
      const dupRes = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          username: 'AshKetchum',
          email: 'other@pallet.town',
          password: 'another_password_123',
        },
      });
      expect(dupRes.statusCode).toBe(409);

      // 2. Login
      const badLogin = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { usernameOrEmail: 'AshKetchum', password: 'wrong' },
      });
      expect(badLogin.statusCode).toBe(401);

      const loginRes = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { usernameOrEmail: 'ash@pallet.town', password: 'pikachu_strong_password' },
      });
      expect(loginRes.statusCode).toBe(200);
      const loginTokens = loginRes.json<{ tokens: { accessToken: string; refreshToken: string } }>()
        .tokens;

      // 3. Refresh JWT
      const refreshRes = await app.inject({
        method: 'POST',
        url: '/auth/refresh',
        payload: { refreshToken: loginTokens.refreshToken },
      });
      expect(refreshRes.statusCode).toBe(200);
      const refreshedAccess = refreshRes.json<{ tokens: { accessToken: string } }>().tokens
        .accessToken;

      // 4. Unauthenticated GET /characters fails; authenticated POST + GET /characters succeeds
      const unauthChars = await app.inject({ method: 'GET', url: '/characters' });
      expect(unauthChars.statusCode).toBe(401);

      const createCharRes = await app.inject({
        method: 'POST',
        url: '/characters',
        headers: { authorization: `Bearer ${refreshedAccess}` },
        payload: {
          name: 'Red',
          appearance: { spriteKey: 'hero_red', hairColor: 'black' },
        },
      });
      expect(createCharRes.statusCode).toBe(201);
      const createdBody = createCharRes.json<{
        character: { id: string; name: string };
        state: GameState;
      }>();
      const characterId = createdBody.character.id;

      const listCharsRes = await app.inject({
        method: 'GET',
        url: '/characters',
        headers: { authorization: `Bearer ${refreshedAccess}` },
      });
      expect(listCharsRes.statusCode).toBe(200);
      expect(listCharsRes.json<{ characters: Array<{ id: string }> }>().characters).toHaveLength(1);

      // 5. Modify full GameState (party, storage box, inventory, quests, flags, dex, clock) and save
      let state = createdBody.state;
      const expectedVersion = state.meta.updatedAt;

      const c1 = makeCreature('11111111-1111-4111-8111-111111111111', 'chikorita', 7);
      const c2 = makeCreature('22222222-2222-4222-8222-222222222222', 'cyndaquil', 8);
      const c3 = makeCreature('33333333-3333-4333-8333-333333333333', 'totodile', 9);

      const add1 = addCreatureToParty(state, c1);
      expect(add1.ok).toBe(true);
      if (!add1.ok) return;
      state = add1.value.state;

      const add2 = addCreatureToParty(state, c2);
      expect(add2.ok).toBe(true);
      if (!add2.ok) return;
      state = add2.value.state;

      const add3 = addCreatureToParty(state, c3);
      expect(add3.ok).toBe(true);
      if (!add3.ok) return;
      state = add3.value.state;

      // Deposit 3rd creature into Box 2, Slot 5
      const dep = depositToBox(state, 2, 2, 5);
      expect(dep.ok).toBe(true);
      if (!dep.ok) return;
      state = dep.value;

      const flagRes = setFlag(state, 'met_professor', true);
      expect(flagRes.ok).toBe(true);
      if (!flagRes.ok) return;
      state = flagRes.value;

      state = produceState(state, (draft) => {
        draft.player.position.mapId = 'route_1' as MapId;
        draft.player.position.x = 12;
        draft.player.position.y = 18;
        draft.player.position.facing = 'right';
        draft.player.money = 4250;
        draft.player.playTimeSec = 3600;
        (draft.player.badges as string[]).push('boulder_badge');

        draft.inventory = {
          pockets: {
            key: [{ itemId: 'bicycle' as ItemId, qty: 1 }],
            battle: [],
            catching: [{ itemId: 'poke_ball' as ItemId, qty: 10 }],
            medicine: [{ itemId: 'potion' as ItemId, qty: 5 }],
            misc: [],
            tm: [],
          },
          money: 4250,
          schemaVersion: 1,
        };

        draft.quests['starter_errand' as QuestId] = {
          status: 'active',
          objectiveProgress: { talk_to_prof: 1, catch_creature: 3 },
        };

        draft.dex['pikachu' as SpeciesId] = 'seen';
        draft.worldClock = { dayCount: 2, minuteOfDay: 915 };
        draft.rngState = 987654;
      });

      const saveRes = await repo.save(characterId, state, expectedVersion);
      expect(saveRes.ok).toBe(true);
      if (!saveRes.ok) return;

      const loadRes = await repo.load(characterId);
      expect(loadRes.ok).toBe(true);
      if (!loadRes.ok) return;

      expect(loadRes.value).toEqual(saveRes.value);

      // 6. Diff-based swap + item deletion + quest completion round-trip
      const swapRes = swapPartyOrder(loadRes.value, 0, 1);
      expect(swapRes.ok).toBe(true);
      if (!swapRes.ok) return;

      const mutatedAgain = produceState(swapRes.value, (draft) => {
        draft.inventory = {
          ...draft.inventory,
          pockets: {
            ...draft.inventory.pockets,
            catching: [], // removed poke_ball
            medicine: [{ itemId: 'potion' as ItemId, qty: 2 }], // decreased qty
          },
        };
        draft.quests['starter_errand' as QuestId] = {
          status: 'completed',
          objectiveProgress: { talk_to_prof: 1, catch_creature: 5 },
        };
      });

      const saveRes2 = await repo.save(
        characterId,
        mutatedAgain,
        loadRes.value.meta.updatedAt,
      );
      expect(saveRes2.ok).toBe(true);
      if (!saveRes2.ok) return;

      const loadRes2 = await repo.load(characterId);
      expect(loadRes2.ok).toBe(true);
      if (!loadRes2.ok) return;

      expect(loadRes2.value).toEqual(saveRes2.value);
      expect(loadRes2.value.party[0]?.speciesId).toBe('cyndaquil');
      expect(loadRes2.value.party[1]?.speciesId).toBe('chikorita');
    } finally {
      await app.close();
    }
  });

  it('enforces unique-slot constraints on (owner, party_slot) and (owner, box_index, box_slot)', async () => {
    const repo = new CharacterRepository(db);
    const accountId = crypto.randomUUID();
    const now = new Date();
    await db.session.insertAccount({
      id: accountId,
      username: 'SlotTester',
      email: 'slots@example.com',
      passwordHash: 'hash',
      createdAt: now,
      lastLoginAt: null,
      isBanned: false,
    });

    const charRes = await repo.create({ accountId, name: 'SlotChar' });
    expect(charRes.ok).toBe(true);
    if (!charRes.ok) return;
    const characterId = charRes.value.summary.id;

    // Insert party slot 0
    await db.session.insertCreatures([
      {
        uid: crypto.randomUUID(),
        ownerCharacterId: characterId,
        location: 'party',
        partySlot: 0,
        boxIndex: null,
        boxSlot: null,
        data: makeCreature('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        speciesId: 'chikorita',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    // Duplicate (owner, party_slot=0) must violate unique index
    let partyErr: unknown;
    try {
      await db.session.insertCreatures([
        {
          uid: crypto.randomUUID(),
          ownerCharacterId: characterId,
          location: 'party',
          partySlot: 0,
          boxIndex: null,
          boxSlot: null,
          data: makeCreature('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
          speciesId: 'chikorita',
          createdAt: now,
          updatedAt: now,
        },
      ]);
    } catch (e) {
      partyErr = e;
    }
    expect(isUniqueConstraintError(partyErr)).toBe(true);

    // Multiple box creatures with partySlot=NULL succeed; duplicate (owner, box_index=0, box_slot=3) fails
    await db.session.insertCreatures([
      {
        uid: crypto.randomUUID(),
        ownerCharacterId: characterId,
        location: 'box',
        partySlot: null,
        boxIndex: 0,
        boxSlot: 3,
        data: makeCreature('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
        speciesId: 'cyndaquil',
        createdAt: now,
        updatedAt: now,
      },
      {
        uid: crypto.randomUUID(),
        ownerCharacterId: characterId,
        location: 'box',
        partySlot: null,
        boxIndex: 0,
        boxSlot: 4,
        data: makeCreature('dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
        speciesId: 'cyndaquil',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    let boxErr: unknown;
    try {
      await db.session.insertCreatures([
        {
          uid: crypto.randomUUID(),
          ownerCharacterId: characterId,
          location: 'box',
          partySlot: null,
          boxIndex: 0,
          boxSlot: 3,
          data: makeCreature('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'),
          speciesId: 'totodile',
          createdAt: now,
          updatedAt: now,
        },
      ]);
    } catch (e) {
      boxErr = e;
    }
    expect(isUniqueConstraintError(boxErr)).toBe(true);
  });

  it('detects concurrent-save conflicts via optimistic locking on updated_at', async () => {
    const repo = new CharacterRepository(db);
    const accountId = crypto.randomUUID();
    const now = new Date();
    await db.session.insertAccount({
      id: accountId,
      username: 'ConcurrencyTester',
      email: 'concurrent@example.com',
      passwordHash: 'hash',
      createdAt: now,
      lastLoginAt: null,
      isBanned: false,
    });

    const charRes = await repo.create({ accountId, name: 'ConcurrentChar' });
    expect(charRes.ok).toBe(true);
    if (!charRes.ok) return;
    const characterId = charRes.value.summary.id;

    const initialLoad = await repo.load(characterId);
    expect(initialLoad.ok).toBe(true);
    if (!initialLoad.ok) return;

    const writerA = produceState(initialLoad.value, (draft) => {
      draft.player.money = 5000;
    });
    const writerB = produceState(initialLoad.value, (draft) => {
      draft.player.money = 9000;
    });

    // Race both concurrent saves sharing the same stale updatedAt
    const [resA, resB] = await Promise.all([
      repo.save(characterId, writerA),
      repo.save(characterId, writerB),
    ]);

    const successes = [resA, resB].filter((r) => r.ok);
    const failures = [resA, resB].filter((r) => !r.ok);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    const errRes = failures[0];
    if (errRes && !errRes.ok) {
      expect(errRes.error.code).toBe('ERR_CONFLICT');
    }
  });

  it('rejects invalid GameState writes and returns typed ERR_CORRUPT_DATA on invalid DB data', async () => {
    const repo = new CharacterRepository(db);
    const accountId = crypto.randomUUID();
    const now = new Date();
    await db.session.insertAccount({
      id: accountId,
      username: 'ValidationTester',
      email: 'validate@example.com',
      passwordHash: 'hash',
      createdAt: now,
      lastLoginAt: null,
      isBanned: false,
    });

    const charRes = await repo.create({ accountId, name: 'ValidateChar' });
    expect(charRes.ok).toBe(true);
    if (!charRes.ok) return;
    const characterId = charRes.value.summary.id;

    // 1. Invalid GameState write (EV sum > 510)
    const badCreature = {
      ...makeCreature('ffffffff-ffff-4fff-8fff-ffffffffffff'),
      evs: { hp: 252, atk: 252, def: 252, spa: 0, spd: 0, spe: 0 },
    };
    const invalidState = produceState(charRes.value.state, (draft) => {
      (draft.party as CreatureInstance[]).push(badCreature);
    });

    const writeRes = await repo.save(characterId, invalidState);
    expect(writeRes.ok).toBe(false);
    if (!writeRes.ok) {
      expect(writeRes.error.code).toBe('ERR_VALIDATION');
    }

    // 2. Corrupt creature JSONB row directly in DB -> load returns ERR_CORRUPT_DATA without throwing
    const corruptUid = crypto.randomUUID();
    await db.session.insertCreatures([
      {
        uid: corruptUid,
        ownerCharacterId: characterId,
        location: 'party',
        partySlot: 0,
        boxIndex: null,
        boxSlot: null,
        data: { broken: true } as unknown as CreatureInstance,
        speciesId: 'missingno',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const loadRes = await repo.load(characterId);
    expect(loadRes.ok).toBe(false);
    if (!loadRes.ok) {
      expect(loadRes.error.code).toBe('ERR_CORRUPT_DATA');
      if (loadRes.error.code === 'ERR_CORRUPT_DATA') {
        expect(loadRes.error.field).toContain(`creatures[${corruptUid}].data`);
      }
    }
  });

  it('enforces auth rate limiting returning 429 and ERR_RATE_LIMITED', async () => {
    const app = buildHttpApp({
      db,
      authConfig,
      authRateLimit: { maxRequests: 2, windowMs: 60_000 },
    });

    try {
      await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { usernameOrEmail: 'nobody', password: 'pw' },
      });
      await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { usernameOrEmail: 'nobody', password: 'pw' },
      });

      const limitedRes = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { usernameOrEmail: 'nobody', password: 'pw' },
      });
      expect(limitedRes.statusCode).toBe(429);
      expect(limitedRes.headers['retry-after']).toBeDefined();
      expect(limitedRes.json<{ error: { code: string } }>().error.code).toBe('ERR_RATE_LIMITED');
    } finally {
      await app.close();
    }
  });
});
