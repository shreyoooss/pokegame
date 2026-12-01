/**
 * @module scenes/MapScene
 *
 * Phaser Scene responsible for loading, rendering, and debugging a Tiled map.
 * Visual rendering delegates to TiledAdapter while all spatial and collision
 * queries delegate to @creature/shared CollisionGrid.
 *
 * Pressing F1 toggles the visual debug overlay.
 */
import Phaser from 'phaser';
import type { MapId } from '@creature/shared';
import {
  parseTiledMap,
  CollisionGrid,
  TerrainType,
  PassabilityBits,
} from '@creature/shared';
import { TiledAdapter, LayerDepths } from '../world/TiledAdapter.js';

export interface MapSceneInitData {
  readonly mapId: MapId;
  readonly mapJson: unknown;
  readonly tilesetImageKey?: string;
}

export class MapScene extends Phaser.Scene {
  private collisionGrid: CollisionGrid | null = null;
  private debugGraphics: Phaser.GameObjects.Graphics | null = null;
  private isDebugVisible = false;
  private f1Key: Phaser.Input.Keyboard.Key | null = null;

  constructor() {
    super({ key: 'MapScene' });
  }

  create(data: MapSceneInitData): void {
    if (!data.mapJson) {
      console.warn('[MapScene] No mapJson provided, skipping map instantiation');
      return;
    }

    // 1. Parse using @creature/shared pure parser
    const parseRes = parseTiledMap(data.mapJson, data.mapId);
    if (!parseRes.ok) {
      console.error('[MapScene] Failed to parse map data:', parseRes.error);
      return;
    }

    this.collisionGrid = new CollisionGrid(parseRes.value);

    // 2. Load and build visual layers via TiledAdapter if tilemap data is registered in cache
    const tilemap = this.make.tilemap({
      tileWidth: this.collisionGrid.tileSize,
      tileHeight: this.collisionGrid.tileSize,
      width: this.collisionGrid.width,
      height: this.collisionGrid.height,
    });

    const tilesetKey = data.tilesetImageKey ?? 'tileset_default';
    TiledAdapter.createRenderLayers(tilemap, tilesetKey);

    // 3. Create Debug Overlay Graphics
    this.debugGraphics = this.add.graphics();
    this.debugGraphics.setDepth(LayerDepths.DEBUG);
    this.debugGraphics.setVisible(false);

    // 4. Setup F1 toggle
    if (this.input.keyboard) {
      this.f1Key = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F1);
      this.f1Key.on('down', () => {
        this.toggleDebugOverlay();
      });
    }

    this.renderDebugOverlay();
  }

  /** Toggles display of the debug overlay visualizing collision and terrain. */
  toggleDebugOverlay(): void {
    this.isDebugVisible = !this.isDebugVisible;
    if (this.debugGraphics) {
      this.debugGraphics.setVisible(this.isDebugVisible);
    }
  }

  /** Redraws all debug shapes onto the debug graphics layer. */
  private renderDebugOverlay(): void {
    if (!this.debugGraphics || !this.collisionGrid) return;

    this.debugGraphics.clear();
    const ts = this.collisionGrid.tileSize;
    const width = this.collisionGrid.width;
    const height = this.collisionGrid.height;

    // 1. Draw tile passability & terrain
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pass = this.collisionGrid.getPassability(x, y);
        const terrain = this.collisionGrid.getTerrain(x, y);
        const px = x * ts;
        const py = y * ts;

        // Blocked tiles: semi-transparent red
        if (pass & PassabilityBits.BLOCK_ALL) {
          this.debugGraphics.fillStyle(0xff0000, 0.4);
          this.debugGraphics.fillRect(px, py, ts, ts);
        }

        // Water terrain: semi-transparent blue
        if (terrain === TerrainType.water) {
          this.debugGraphics.fillStyle(0x0088ff, 0.4);
          this.debugGraphics.fillRect(px, py, ts, ts);
        }

        // Tall grass: semi-transparent green
        if (terrain === TerrainType.tall_grass) {
          this.debugGraphics.fillStyle(0x00ff44, 0.3);
          this.debugGraphics.fillRect(px, py, ts, ts);
        }

        // Ice terrain: semi-transparent cyan
        if (terrain === TerrainType.ice) {
          this.debugGraphics.fillStyle(0x88ffff, 0.35);
          this.debugGraphics.fillRect(px, py, ts, ts);
        }

        // Ledges: yellow edge marker
        const ledge = this.collisionGrid.getLedge(x, y);
        if (ledge) {
          this.debugGraphics.fillStyle(0xffcc00, 0.8);
          if (ledge.direction === 'down') {
            this.debugGraphics.fillRect(px, py + ts - 4, ts, 4);
          } else if (ledge.direction === 'up') {
            this.debugGraphics.fillRect(px, py, ts, 4);
          } else if (ledge.direction === 'left') {
            this.debugGraphics.fillRect(px, py, 4, ts);
          } else if (ledge.direction === 'right') {
            this.debugGraphics.fillRect(px + ts - 4, py, 4, ts);
          }
        }
      }
    }

    // 2. Draw Trigger zones: purple outline
    this.debugGraphics.lineStyle(2, 0xbb00ff, 0.9);
    for (const trig of this.collisionGrid.mapData.triggers) {
      this.debugGraphics.strokeRect(
        trig.gridX * ts,
        trig.gridY * ts,
        trig.gridWidth * ts,
        trig.gridHeight * ts,
      );
    }

    // 3. Draw Entities: cyan outline box
    this.debugGraphics.lineStyle(2, 0x00ffff, 0.9);
    for (const ent of this.collisionGrid.mapData.entities) {
      this.debugGraphics.strokeRect(
        ent.gridX * ts + 2,
        ent.gridY * ts + 2,
        ts - 4,
        ts - 4,
      );
    }
  }

  /** Accessor to current CollisionGrid. */
  getGrid(): CollisionGrid | null {
    return this.collisionGrid;
  }
}
