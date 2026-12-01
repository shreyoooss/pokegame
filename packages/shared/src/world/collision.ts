/**
 * @module world/collision
 *
 * Immutable runtime collision grid and spatial query engine.
 * Decouples static map layout from dynamic entity occupancy.
 */
import {
  TerrainType,
  PassabilityBits,
  DIRECTION_OFFSETS,
} from './types.js';
import type {
  Direction,
  LedgeData,
  TriggerZone,
  EntitySpawn,
  MapData,
  EntityRef,
  CanEnterOptions,
  CanEnterResult,
} from './types.js';

/**
 * Immutable grid query engine for map terrain, passability, ledges, triggers, and entities.
 */
export class CollisionGrid {
  readonly #mapData: MapData;
  readonly #ledgeMap: Map<string, LedgeData>;

  constructor(mapData: MapData) {
    this.#mapData = mapData;
    this.#ledgeMap = new Map();
    for (const ledge of mapData.ledges) {
      this.#ledgeMap.set(`${ledge.x},${ledge.y}`, ledge);
    }
  }

  /** Map width in tiles. */
  get width(): number {
    return this.#mapData.width;
  }

  /** Map height in tiles. */
  get height(): number {
    return this.#mapData.height;
  }

  /** Tile dimension in pixels (typically 16). */
  get tileSize(): number {
    return this.#mapData.tileSize;
  }

  /** The raw parsed MapData. */
  get mapData(): MapData {
    return this.#mapData;
  }

  // ── Basic coordinate queries ───────────────────────────────────────────────

  /** Checks if a grid coordinate is within map boundaries. */
  isInBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.#mapData.width && y >= 0 && y < this.#mapData.height;
  }

  /** Computes 1D array index from 2D coordinates. Returns -1 if out of bounds. */
  indexOf(x: number, y: number): number {
    if (!this.isInBounds(x, y)) return -1;
    return y * this.#mapData.width + x;
  }

  /** Returns the terrain type at the given grid coordinate. */
  getTerrain(x: number, y: number): TerrainType {
    const idx = this.indexOf(x, y);
    if (idx === -1) return TerrainType.none;
    const t = this.#mapData.terrain[idx];
    return t !== undefined ? (t as TerrainType) : TerrainType.none;
  }

  /** Returns the passability bitmask at the given grid coordinate. */
  getPassability(x: number, y: number): number {
    const idx = this.indexOf(x, y);
    if (idx === -1) return PassabilityBits.BLOCK_ALL;
    const p = this.#mapData.passability[idx];
    return p !== undefined ? p : PassabilityBits.BLOCK_ALL;
  }

  /** Returns ledge data at the given coordinate, or undefined if not a ledge. */
  getLedge(x: number, y: number): LedgeData | undefined {
    return this.#ledgeMap.get(`${x},${y}`);
  }

  // ── Movement queries ────────────────────────────────────────────────────────

  /**
   * Resolves whether an actor at (fromX, fromY) can enter an adjacent tile in `dir`.
   *
   * Checks boundaries, dynamic occupancy overlay, ledges, water/surf options,
   * and static obstacle bitmasks.
   *
   * @param fromX     - Starting grid X coordinate.
   * @param fromY     - Starting grid Y coordinate.
   * @param dir       - Direction of movement.
   * @param opts      - Ability flags (canSurf, canClimb, isBiking).
   * @param occupancy - Optional dynamic occupancy map (keyed by `"x,y"`).
   */
  canEnter(
    fromX: number,
    fromY: number,
    dir: Direction,
    opts: CanEnterOptions = {},
    occupancy?: Map<string, EntityRef>,
  ): CanEnterResult {
    const [dx, dy] = DIRECTION_OFFSETS[dir];
    const toX = fromX + dx;
    const toY = fromY + dy;

    // 1. Boundary check
    if (!this.isInBounds(toX, toY)) {
      return { allowed: false, reason: 'OUT_OF_BOUNDS' };
    }

    // 2. Dynamic entity occupancy check
    if (occupancy && occupancy.has(`${toX},${toY}`)) {
      return { allowed: false, reason: 'ENTITY' };
    }

    // 3. Ledge check
    const targetLedge = this.getLedge(toX, toY);
    if (targetLedge) {
      if (targetLedge.direction !== dir) {
        return { allowed: false, reason: 'LEDGE_WRONG_DIR' };
      }

      // Valid jump over ledge: verify the landing tile
      const landX = toX + dx;
      const landY = toY + dy;

      if (!this.isInBounds(landX, landY)) {
        return { allowed: false, reason: 'OUT_OF_BOUNDS' };
      }
      if (occupancy && occupancy.has(`${landX},${landY}`)) {
        return { allowed: false, reason: 'ENTITY' };
      }

      const landPassability = this.getPassability(landX, landY);
      if (landPassability & PassabilityBits.BLOCK_ALL) {
        return { allowed: false, reason: 'BLOCKED' };
      }

      const landTerrain = this.getTerrain(landX, landY);
      if (landTerrain === TerrainType.water && !opts.canSurf) {
        return { allowed: false, reason: 'WATER' };
      }

      return { allowed: true };
    }

    // 4. Terrain capability check (Water / Surf)
    const terrain = this.getTerrain(toX, toY);
    if (terrain === TerrainType.water) {
      if (!opts.canSurf) {
        return { allowed: false, reason: 'WATER' };
      }
      // If surfing, water is traversable as long as no obstacle is placed on top
      return { allowed: true };
    }

    // 5. Static obstacle passability bitmask
    const pass = this.getPassability(toX, toY);
    if (pass & PassabilityBits.BLOCK_ALL) {
      return { allowed: false, reason: 'BLOCKED' };
    }

    return { allowed: true };
  }

  /**
   * Calculates the landing destination coordinate if a ledge jump can be made
   * from (x, y) moving in `dir`.
   *
   * @param x   - Current grid X coordinate before the jump.
   * @param y   - Current grid Y coordinate before the jump.
   * @param dir - Direction facing the ledge.
   * @returns Landing coordinate { x, y } if a valid ledge jump exists, else null.
   */
  resolveLedgeJump(
    x: number,
    y: number,
    dir: Direction,
  ): { readonly x: number; readonly y: number } | null {
    const [dx, dy] = DIRECTION_OFFSETS[dir];
    const ledgeX = x + dx;
    const ledgeY = y + dy;

    const ledge = this.getLedge(ledgeX, ledgeY);
    if (!ledge || ledge.direction !== dir) {
      return null;
    }

    const landX = ledgeX + dx;
    const landY = ledgeY + dy;

    if (!this.isInBounds(landX, landY)) {
      return null;
    }

    const landPass = this.getPassability(landX, landY);
    if (landPass & PassabilityBits.BLOCK_ALL) {
      return null;
    }

    return { x: landX, y: landY };
  }

  // ── Spatial Object Queries ──────────────────────────────────────────────────

  /**
   * Returns all triggers containing the grid coordinate (x, y).
   */
  getTriggersAt(x: number, y: number): readonly TriggerZone[] {
    return this.#mapData.triggers.filter(
      (trig) =>
        x >= trig.gridX &&
        x < trig.gridX + trig.gridWidth &&
        y >= trig.gridY &&
        y < trig.gridY + trig.gridHeight,
    );
  }

  /**
   * Returns all entity spawn definitions placed at grid coordinate (x, y).
   */
  getEntitiesAt(x: number, y: number): readonly EntitySpawn[] {
    return this.#mapData.entities.filter(
      (ent) => ent.gridX === x && ent.gridY === y,
    );
  }
}
