/**
 * @module world/parser
 *
 * Pure parser for Tiled Map Editor JSON format (.tmj).
 * Extracts collision, terrain, triggers, entity spawns, and map properties.
 *
 * @assumption Handles Tiled flipped tile flags in high bits (horizontal, vertical, diagonal, hexagonal).
 * Supports both embedded tileset properties and external/inline tileset definitions.
 * Rejects maps missing any required layers ('ground', 'decor_below', 'decor_above', 'collision', 'triggers', 'entities').
 */
import type { MapId, ZoneId } from '../types/primitives.js';
import {
  TerrainType,
  PassabilityBits,
  LedgeDirectionSchema,
  MapDataSchema,
} from './types.js';
import type {
  LedgeData,
  TriggerZone,
  EntitySpawn,
  MapProperties,
  MapData,
  MapParseError,
  LedgeDirection,
} from './types.js';
import { ok, err } from '../util/result.js';
import type { Result } from '../util/result.js';

// ── Flipped tile bitmasks in Tiled ─────────────────────────────────────────────

const FLIPPED_HORIZONTALLY_FLAG = 0x80000000;
const FLIPPED_VERTICALLY_FLAG   = 0x40000000;
const FLIPPED_DIAGONALLY_FLAG   = 0x20000000;
const ROTATED_HEXAGONAL_FLAG    = 0x10000000;

const CLEAN_GID_MASK =
  ~(FLIPPED_HORIZONTALLY_FLAG |
    FLIPPED_VERTICALLY_FLAG |
    FLIPPED_DIAGONALLY_FLAG |
    ROTATED_HEXAGONAL_FLAG) >>> 0;

/** Strips Tiled transform flags to get the raw global tile ID. */
export function getCleanGid(rawGid: number): number {
  return (rawGid & CLEAN_GID_MASK) >>> 0;
}

// ── Property helpers ──────────────────────────────────────────────────────────

interface TiledProperty {
  name: string;
  type?: string;
  value: unknown;
}

function parseProperties(
  props: unknown,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (!props) return result;

  if (Array.isArray(props)) {
    for (const p of props as TiledProperty[]) {
      if (p && typeof p.name === 'string') {
        result[p.name] = p.value;
      }
    }
  } else if (typeof props === 'object') {
    Object.assign(result, props);
  }
  return result;
}

// ── Tiled Raw Structure Interfaces ────────────────────────────────────────────

interface RawTiledLayer {
  name: string;
  type: string;
  data?: number[];
  objects?: Array<{
    id: number;
    name?: string;
    type?: string;
    class?: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    point?: boolean;
    properties?: unknown;
  }>;
}

interface RawTiledTileset {
  firstgid: number;
  name?: string;
  tiles?: Array<{
    id: number;
    type?: string;
    class?: string;
    properties?: unknown;
  }>;
}

interface RawTiledMap {
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  layers?: RawTiledLayer[];
  tilesets?: RawTiledTileset[];
  properties?: unknown;
}

const REQUIRED_TILE_LAYERS = ['ground', 'decor_below', 'decor_above', 'collision'] as const;
const REQUIRED_OBJECT_LAYERS = ['triggers', 'entities'] as const;

// ── Main Parser ───────────────────────────────────────────────────────────────

/**
 * Parses raw Tiled JSON (.tmj) map content into a verified {@link MapData} runtime model.
 *
 * @param raw           - Raw parsed JSON object of the .tmj file.
 * @param mapIdFallback - Optional fallback MapId if not specified in map-level custom properties.
 */
export function parseTiledMap(
  raw: unknown,
  mapIdFallback?: MapId,
): Result<MapData, MapParseError[]> {
  const errors: MapParseError[] = [];

  if (!raw || typeof raw !== 'object') {
    return err([{ code: 'INVALID_JSON', message: 'Raw map data must be an object' }]);
  }

  const map = raw as RawTiledMap;
  const width = map.width;
  const height = map.height;
  const tileSize = map.tilewidth;

  if (!width || !height || !tileSize) {
    errors.push({
      code: 'INVALID_JSON',
      message: 'Map missing width, height, or tilewidth dimensions',
    });
  }

  // 1. Verify required layers
  const layers = map.layers ?? [];
  const layerMap = new Map<string, RawTiledLayer>();
  for (const layer of layers) {
    layerMap.set(layer.name, layer);
  }

  for (const name of REQUIRED_TILE_LAYERS) {
    const layer = layerMap.get(name);
    if (!layer || (layer.type !== 'tilelayer' && layer.type !== 'tile')) {
      errors.push({
        code: 'MISSING_LAYER',
        message: `Missing required tile layer '${name}'`,
      });
    }
  }

  for (const name of REQUIRED_OBJECT_LAYERS) {
    const layer = layerMap.get(name);
    if (!layer || (layer.type !== 'objectgroup' && layer.type !== 'object')) {
      errors.push({
        code: 'MISSING_LAYER',
        message: `Missing required object layer '${name}'`,
      });
    }
  }

  if (errors.length > 0) {
    return err(errors);
  }

  // 2. Build Tileset GID Cache
  const tilesets = [...(map.tilesets ?? [])].sort(
    (a, b) => b.firstgid - a.firstgid,
  );

  function getTileProperties(gid: number): Record<string, unknown> {
    const cleanGid = getCleanGid(gid);
    if (cleanGid === 0) return {};

    const ts = tilesets.find((t) => cleanGid >= t.firstgid);
    if (!ts || !ts.tiles) return {};

    const localId = cleanGid - ts.firstgid;
    const tileDef = ts.tiles.find((t) => t.id === localId);
    if (!tileDef) return {};

    return parseProperties(tileDef.properties);
  }

  // 3. Process Collision & Terrain Layer
  const collisionLayer = layerMap.get('collision')!;
  const collisionData = collisionLayer.data ?? [];
  const totalTiles = width * height;

  const terrain: number[] = new Array(totalTiles).fill(TerrainType.normal);
  const passability: number[] = new Array(totalTiles).fill(PassabilityBits.NONE);
  const ledges: LedgeData[] = [];

  for (let idx = 0; idx < totalTiles; idx++) {
    const x = idx % width;
    const y = Math.floor(idx / width);
    const rawGid = collisionData[idx] ?? 0;
    if (rawGid === 0) continue;

    const props = getTileProperties(rawGid);

    // Terrain classification
    if (typeof props['terrain'] === 'string') {
      const terrainStr = props['terrain'];
      if (terrainStr in TerrainType) {
        terrain[idx] = TerrainType[terrainStr as keyof typeof TerrainType];
      }
      if (terrainStr === 'water') {
        const currentPass = passability[idx] ?? 0;
        passability[idx] = currentPass | PassabilityBits.BLOCK_ALL;
      }
    }

    // Fully blocked collision
    if (props['blocked'] === true) {
      const currentPass = passability[idx] ?? 0;
      passability[idx] = currentPass | PassabilityBits.BLOCK_ALL;
    }

    // Ledge handling
    if (typeof props['ledge'] === 'string') {
      const ledgeDirParse = LedgeDirectionSchema.safeParse(props['ledge']);
      if (ledgeDirParse.success) {
        const dir: LedgeDirection = ledgeDirParse.data;
        ledges.push({ x, y, direction: dir });
        // Ledges act as full obstacles for standard walking
        const currentPass = passability[idx] ?? 0;
        passability[idx] = currentPass | PassabilityBits.BLOCK_ALL;
      }
    }
  }

  // 4. Process Triggers Object Layer
  const triggersLayer = layerMap.get('triggers')!;
  const triggers: TriggerZone[] = [];

  for (const obj of triggersLayer.objects ?? []) {
    const props = parseProperties(obj.properties);
    const type = (obj.type || obj.class || props['type']) as TriggerZone['type'];

    const gridX = Math.floor(obj.x / tileSize);
    const gridY = Math.floor(obj.y / tileSize);
    const gridWidth = Math.max(1, Math.round((obj.width || tileSize) / tileSize));
    const gridHeight = Math.max(1, Math.round((obj.height || tileSize) / tileSize));

    triggers.push({
      id: String(obj.id),
      name: obj.name ?? '',
      type,
      gridX,
      gridY,
      gridWidth,
      gridHeight,
      properties: props,
    });
  }

  // 5. Process Entities Object Layer
  const entitiesLayer = layerMap.get('entities')!;
  const entities: EntitySpawn[] = [];

  for (const obj of entitiesLayer.objects ?? []) {
    const props = parseProperties(obj.properties);
    const type = (obj.type || obj.class || props['type']) as EntitySpawn['type'];
    const entityId = String(props['entityId'] ?? obj.name ?? `entity_${obj.id}`);

    const gridX = Math.floor(obj.x / tileSize);
    const gridY = Math.floor(obj.y / tileSize);

    entities.push({
      entityId,
      type,
      gridX,
      gridY,
      properties: props,
    });
  }

  // 6. Map Properties
  const rootProps = parseProperties(map.properties);
  const mapId = (rootProps['id'] ?? rootProps['mapId'] ?? mapIdFallback ?? 'unknown_map') as MapId;

  const properties: MapProperties = {
    zoneId: (rootProps['zoneId'] ?? 'unknown_zone') as ZoneId,
    displayName: String(rootProps['displayName'] ?? mapId),
    mapType: (rootProps['mapType'] ?? 'city') as MapProperties['mapType'],
    isIndoor: Boolean(rootProps['isIndoor'] ?? false),
    musicKey: String(rootProps['musicKey'] ?? 'bgm_town'),
    weatherDefault: String(rootProps['weatherDefault'] ?? 'none'),
    allowBike: Boolean(rootProps['allowBike'] ?? true),
    allowFly: Boolean(rootProps['allowFly'] ?? true),
  };

  const mapData: MapData = {
    id: mapId,
    width,
    height,
    tileSize,
    terrain,
    passability,
    ledges,
    triggers,
    entities,
    properties,
  };

  const schemaRes = MapDataSchema.safeParse(mapData);
  if (!schemaRes.success) {
    return err(
      schemaRes.error.errors.map((e) => ({
        code: 'INVALID_PROPERTY',
        message: `${e.path.join('.')}: ${e.message}`,
      })),
    );
  }

  return ok(mapData);
}
