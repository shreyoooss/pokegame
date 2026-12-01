import { describe, it, expect } from 'vitest';
import { parseTiledMap } from './parser.js';
import { CollisionGrid } from './collision.js';
import { TerrainType } from './types.js';
import type { MapId } from '../types/primitives.js';

// ── Helpers to build valid raw Tiled 10x10 maps ───────────────────────────────

interface RawTestLayer {
  name: string;
  type: string;
  data?: number[];
  objects?: Array<Record<string, unknown>>;
}

function createBase10x10Map(overrides: Record<string, unknown> = {}) {
  const empty10x10 = new Array(100).fill(0);
  const layers: RawTestLayer[] = [
    { name: 'ground', type: 'tilelayer', data: new Array(100).fill(1) },
    { name: 'decor_below', type: 'tilelayer', data: [...empty10x10] },
    { name: 'decor_above', type: 'tilelayer', data: [...empty10x10] },
    { name: 'collision', type: 'tilelayer', data: [...empty10x10] },
    { name: 'triggers', type: 'objectgroup', objects: [] },
    { name: 'entities', type: 'objectgroup', objects: [] },
  ];
  return {
    width: 10,
    height: 10,
    tilewidth: 16,
    tileheight: 16,
    layers,
    tilesets: [
      {
        firstgid: 1,
        name: 'terrain_tileset',
        tiles: [
          { id: 0, properties: [{ name: 'terrain', value: 'normal' }] },
          { id: 1, properties: [{ name: 'blocked', value: true }] },
          { id: 2, properties: [{ name: 'terrain', value: 'water' }] },
          { id: 3, properties: [{ name: 'ledge', value: 'down' }] },
          { id: 4, properties: [{ name: 'ledge', value: 'up' }] },
          { id: 5, properties: [{ name: 'ledge', value: 'left' }] },
          { id: 6, properties: [{ name: 'ledge', value: 'right' }] },
        ],
      },
    ],
    properties: [
      { name: 'zoneId', value: 'test_zone' },
      { name: 'displayName', value: 'Test Map' },
      { name: 'mapType', value: 'city' },
    ],
    ...overrides,
  };
}

// ── Fixture 1: Blocked tiles, flipped GIDs, dynamic occupancy, out of bounds ──

describe('Fixture 1: Static Obstacles, Flipped GIDs & Dynamic Occupancy', () => {
  it('handles blocked tiles, flipped GID flags, and occupancy overlays', () => {
    const raw = createBase10x10Map();
    const collisionLayer = raw.layers.find((l) => l.name === 'collision');
    if (!collisionLayer || !collisionLayer.data) throw new Error();

    // Place blocked tile (local id 1 -> gid 2) at (2, 2) -> index 22
    collisionLayer.data[22] = 2;

    // Place blocked tile with horizontal + vertical flip flags at (3, 3) -> index 33
    // 0x80000000 | 0x40000000 | 2
    const flippedGid = (0x80000000 | 0x40000000 | 2) >>> 0;
    collisionLayer.data[33] = flippedGid;

    const parseRes = parseTiledMap(raw, 'map_1' as MapId);
    expect(parseRes.ok).toBe(true);
    if (!parseRes.ok) throw new Error();

    const grid = new CollisionGrid(parseRes.value);

    // Normal movement onto free tile
    expect(grid.canEnter(0, 0, 'right')).toEqual({ allowed: true });

    // Blocked tile at (2, 2)
    expect(grid.canEnter(2, 1, 'down')).toEqual({ allowed: false, reason: 'BLOCKED' });

    // Flipped GID blocked tile at (3, 3)
    expect(grid.canEnter(3, 2, 'down')).toEqual({ allowed: false, reason: 'BLOCKED' });

    // Out of bounds
    expect(grid.canEnter(0, 0, 'up')).toEqual({ allowed: false, reason: 'OUT_OF_BOUNDS' });
    expect(grid.canEnter(0, 0, 'left')).toEqual({ allowed: false, reason: 'OUT_OF_BOUNDS' });
    expect(grid.canEnter(9, 9, 'down')).toEqual({ allowed: false, reason: 'OUT_OF_BOUNDS' });

    // Dynamic occupancy overlay
    const occupancy = new Map([
      ['1,0', { id: 'npc_1', kind: 'npc' as const }],
    ]);
    expect(grid.canEnter(0, 0, 'right', {}, occupancy)).toEqual({
      allowed: false,
      reason: 'ENTITY',
    });
  });
});

// ── Fixture 2: Ledges in all 4 directions & resolveLedgeJump ───────────────────

describe('Fixture 2: Ledges in all four directions', () => {
  it('correctly validates ledge jumps, wrong directions, and resolves landings', () => {
    const raw = createBase10x10Map();
    const collisionLayer = raw.layers.find((l) => l.name === 'collision');
    if (!collisionLayer || !collisionLayer.data) throw new Error();

    // Tileset IDs:
    // id 3 -> gid 4: ledge 'down'
    // id 4 -> gid 5: ledge 'up'
    // id 5 -> gid 6: ledge 'left'
    // id 6 -> gid 7: ledge 'right'

    // Ledge 'down' at (5, 2) -> index 25
    collisionLayer.data[25] = 4;
    // Ledge 'up' at (5, 5) -> index 55
    collisionLayer.data[55] = 5;
    // Ledge 'left' at (2, 8) -> index 82
    collisionLayer.data[82] = 6;
    // Ledge 'right' at (6, 8) -> index 86
    collisionLayer.data[86] = 7;

    const parseRes = parseTiledMap(raw, 'map_2' as MapId);
    expect(parseRes.ok).toBe(true);
    if (!parseRes.ok) throw new Error();

    const grid = new CollisionGrid(parseRes.value);

    // 1. Ledge 'down' at (5, 2):
    // Jump down from (5, 1) over (5, 2) -> landing at (5, 3)
    expect(grid.canEnter(5, 1, 'down')).toEqual({ allowed: true });
    expect(grid.resolveLedgeJump(5, 1, 'down')).toEqual({ x: 5, y: 3 });
    // Moving up into the ledge from below (5, 3) is rejected
    expect(grid.canEnter(5, 3, 'up')).toEqual({ allowed: false, reason: 'LEDGE_WRONG_DIR' });
    expect(grid.resolveLedgeJump(5, 3, 'up')).toBeNull();
    // Sideways approach rejected
    expect(grid.canEnter(4, 2, 'right')).toEqual({ allowed: false, reason: 'LEDGE_WRONG_DIR' });

    // 2. Ledge 'up' at (5, 5):
    // Jump up from (5, 6) over (5, 5) -> landing at (5, 4)
    expect(grid.canEnter(5, 6, 'up')).toEqual({ allowed: true });
    expect(grid.resolveLedgeJump(5, 6, 'up')).toEqual({ x: 5, y: 4 });
    // Moving down into ledge from above is rejected
    expect(grid.canEnter(5, 4, 'down')).toEqual({ allowed: false, reason: 'LEDGE_WRONG_DIR' });

    // 3. Ledge 'left' at (2, 8):
    // Jump left from (3, 8) over (2, 8) -> landing at (1, 8)
    expect(grid.canEnter(3, 8, 'left')).toEqual({ allowed: true });
    expect(grid.resolveLedgeJump(3, 8, 'left')).toEqual({ x: 1, y: 8 });
    expect(grid.canEnter(1, 8, 'right')).toEqual({ allowed: false, reason: 'LEDGE_WRONG_DIR' });

    // 4. Ledge 'right' at (6, 8):
    // Jump right from (5, 8) over (6, 8) -> landing at (7, 8)
    expect(grid.canEnter(5, 8, 'right')).toEqual({ allowed: true });
    expect(grid.resolveLedgeJump(5, 8, 'right')).toEqual({ x: 7, y: 8 });
    expect(grid.canEnter(7, 8, 'left')).toEqual({ allowed: false, reason: 'LEDGE_WRONG_DIR' });
  });
});

// ── Fixture 3: Water/Surf, Warp Triggers, Entities, and Missing Layers ─────────

describe('Fixture 3: Water requiring surf, warp triggers, and parser validation', () => {
  it('manages water/surf logic and trigger/entity spatial queries', () => {
    const raw = createBase10x10Map();
    const collisionLayer = raw.layers.find((l) => l.name === 'collision');
    if (!collisionLayer || !collisionLayer.data) throw new Error();

    // Water tile (local id 2 -> gid 3) at (4, 4) -> index 44
    collisionLayer.data[44] = 3;

    // Triggers: add a warp trigger at (7, 7) with width 2, height 1 (pixel coords 112, 112, 32, 16)
    const triggersLayer = raw.layers.find((l) => l.name === 'triggers');
    if (!triggersLayer) throw new Error();
    triggersLayer.objects = [
      {
        id: 101,
        name: 'warp_to_lab',
        type: 'warp',
        x: 112,
        y: 112,
        width: 32,
        height: 16,
        properties: [
          { name: 'targetMap', value: 'lab_interior' },
          { name: 'targetX', value: 3 },
          { name: 'targetY', value: 7 },
        ],
      },
    ];

    // Entities: add an NPC at (2, 2)
    const entitiesLayer = raw.layers.find((l) => l.name === 'entities');
    if (!entitiesLayer) throw new Error();
    entitiesLayer.objects = [
      {
        id: 201,
        name: 'prof_oak',
        type: 'npc',
        x: 32,
        y: 32,
        properties: [{ name: 'entityId', value: 'oak_01' }],
      },
    ];

    const parseRes = parseTiledMap(raw, 'map_3' as MapId);
    expect(parseRes.ok).toBe(true);
    if (!parseRes.ok) throw new Error();

    const grid = new CollisionGrid(parseRes.value);

    // Water check without surf
    expect(grid.getTerrain(4, 4)).toBe(TerrainType.water);
    expect(grid.canEnter(4, 3, 'down', { canSurf: false })).toEqual({
      allowed: false,
      reason: 'WATER',
    });

    // Water check with surf
    expect(grid.canEnter(4, 3, 'down', { canSurf: true })).toEqual({
      allowed: true,
    });

    // Trigger zone query at (7, 7) and (8, 7)
    const triggersAt7 = grid.getTriggersAt(7, 7);
    expect(triggersAt7).toHaveLength(1);
    expect(triggersAt7[0]?.type).toBe('warp');
    expect(triggersAt7[0]?.properties['targetMap']).toBe('lab_interior');

    const triggersAt8 = grid.getTriggersAt(8, 7);
    expect(triggersAt8).toHaveLength(1);

    const triggersAt0 = grid.getTriggersAt(0, 0);
    expect(triggersAt0).toHaveLength(0);

    // Entity query at (2, 2)
    const entitiesAt2 = grid.getEntitiesAt(2, 2);
    expect(entitiesAt2).toHaveLength(1);
    expect(entitiesAt2[0]?.entityId).toBe('oak_01');
    expect(grid.getEntitiesAt(0, 0)).toHaveLength(0);
  });

  it('rejects maps missing required layers with MISSING_LAYER error', () => {
    const raw = createBase10x10Map();
    // Remove the collision layer
    raw.layers = raw.layers.filter((l) => l.name !== 'collision');

    const res = parseTiledMap(raw, 'bad_map' as MapId);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.some((e) => e.code === 'MISSING_LAYER')).toBe(true);
      expect(res.error.some((e) => e.message.includes('collision'))).toBe(true);
    }
  });
});
