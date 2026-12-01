/**
 * @module world/types
 *
 * Types, bitmasks, and Zod schemas for tile-based maps, terrain, collision,
 * triggers, and entity spawns.
 *
 * @assumption Bitmasks represent entry blockage into a tile from adjacent cardinal directions:
 *   - Bit 0: BLOCK_NORTH (cannot move South into this tile from the North edge)
 *   - Bit 1: BLOCK_EAST  (cannot move West into this tile from the East edge)
 *   - Bit 2: BLOCK_SOUTH (cannot move North into this tile from the South edge)
 *   - Bit 3: BLOCK_WEST  (cannot move East into this tile from the West edge)
 *   - Bit 4: BLOCK_ALL   (completely solid obstacle, e.g. trees, walls, solid buildings)
 */
import { z } from 'zod';
import { MapIdSchema, ZoneIdSchema } from '../types/primitives.js';

// ── Cardinal Direction ────────────────────────────────────────────────────────

export const DirectionSchema = z.enum(['up', 'down', 'left', 'right']);
export type Direction = z.infer<typeof DirectionSchema>;

/** Grid delta offsets for each direction [dx, dy]. */
export const DIRECTION_OFFSETS: Record<Direction, readonly [number, number]> = {
  up:    [0, -1],
  down:  [0, 1],
  left:  [-1, 0],
  right: [1, 0],
};

/** The opposite cardinal direction. */
export const OPPOSITE_DIRECTION: Record<Direction, Direction> = {
  up:    'down',
  down:  'up',
  left:  'right',
  right: 'left',
};

// ── Terrain Type ──────────────────────────────────────────────────────────────

export enum TerrainType {
  none       = 0,
  normal     = 1,
  water      = 2,
  grass      = 3,
  tall_grass = 4,
  ice        = 5,
  cave       = 6,
}

export const TerrainTypeSchema = z.nativeEnum(TerrainType);

// ── Passability Bitmasks ──────────────────────────────────────────────────────

export const PassabilityBits = {
  NONE:        0,
  BLOCK_NORTH: 1 << 0, // entry from North edge blocked (moving 'down')
  BLOCK_EAST:  1 << 1, // entry from East edge blocked (moving 'left')
  BLOCK_SOUTH: 1 << 2, // entry from South edge blocked (moving 'up')
  BLOCK_WEST:  1 << 3, // entry from West edge blocked (moving 'right')
  BLOCK_ALL:   1 << 4, // fully blocked / solid obstacle
} as const;

// ── Ledges ────────────────────────────────────────────────────────────────────

export const LedgeDirectionSchema = z.enum(['down', 'up', 'left', 'right']);
export type LedgeDirection = z.infer<typeof LedgeDirectionSchema>;

export const LedgeDataSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  direction: LedgeDirectionSchema,
});
export type LedgeData = z.infer<typeof LedgeDataSchema>;

// ── Triggers ──────────────────────────────────────────────────────────────────

export const TriggerTypeSchema = z.enum([
  'warp',
  'script',
  'encounter_zone',
  'sign',
  'zone_enter',
]);
export type TriggerType = z.infer<typeof TriggerTypeSchema>;

export const TriggerZoneSchema = z.object({
  id:         z.string(),
  name:       z.string(),
  type:       TriggerTypeSchema,
  gridX:      z.number().int().min(0),
  gridY:      z.number().int().min(0),
  gridWidth:  z.number().int().min(1),
  gridHeight: z.number().int().min(1),
  properties: z.record(z.unknown()),
});
export type TriggerZone = z.infer<typeof TriggerZoneSchema>;

// ── Entities ──────────────────────────────────────────────────────────────────

export const EntityTypeSchema = z.enum([
  'npc',
  'item_pickup',
  'door',
  'trainer',
]);
export type EntityType = z.infer<typeof EntityTypeSchema>;

export const EntitySpawnSchema = z.object({
  entityId:   z.string().min(1),
  type:       EntityTypeSchema,
  gridX:      z.number().int().min(0),
  gridY:      z.number().int().min(0),
  properties: z.record(z.unknown()),
});
export type EntitySpawn = z.infer<typeof EntitySpawnSchema>;

// ── Map Properties ────────────────────────────────────────────────────────────

export const MapPropertiesSchema = z.object({
  zoneId:         ZoneIdSchema,
  displayName:    z.string().min(1),
  mapType:        z.enum(['city', 'route', 'interior', 'cave']),
  isIndoor:       z.boolean(),
  musicKey:       z.string(),
  weatherDefault: z.string().default('none'),
  allowBike:      z.boolean().default(true),
  allowFly:       z.boolean().default(true),
});
export type MapProperties = z.infer<typeof MapPropertiesSchema>;

// ── MapData ───────────────────────────────────────────────────────────────────

export const MapDataSchema = z.object({
  id:          MapIdSchema,
  width:       z.number().int().positive(),
  height:      z.number().int().positive(),
  tileSize:    z.number().int().positive(),
  terrain:     z.array(z.number().int()),
  passability: z.array(z.number().int()),
  ledges:      z.array(LedgeDataSchema),
  triggers:    z.array(TriggerZoneSchema),
  entities:    z.array(EntitySpawnSchema),
  properties:  MapPropertiesSchema,
});
export type MapData = z.infer<typeof MapDataSchema>;

// ── Collision Query Types ─────────────────────────────────────────────────────

/** Dynamic entity reference present in an occupancy overlay. */
export interface EntityRef {
  readonly id: string;
  readonly kind: 'player' | 'npc' | 'trainer' | 'obstacle';
}

/** Options provided to canEnter queries. */
export interface CanEnterOptions {
  readonly canSurf?: boolean;
  readonly canClimb?: boolean;
  readonly isBiking?: boolean;
}

/** Result of checking entry into a tile. */
export type CanEnterResult =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason:
        | 'OUT_OF_BOUNDS'
        | 'BLOCKED'
        | 'WATER'
        | 'LEDGE_WRONG_DIR'
        | 'ENTITY';
    };

/** Parser error describing schema or layer problems. */
export interface MapParseError {
  readonly code:
    | 'MISSING_LAYER'
    | 'INVALID_JSON'
    | 'UNKNOWN_TILESET'
    | 'INVALID_PROPERTY';
  readonly message: string;
}
