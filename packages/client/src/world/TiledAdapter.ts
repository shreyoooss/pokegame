/**
 * @module world/TiledAdapter
 *
 * Phaser 3 integration adapter that handles map rendering from Tiled (.tmj) JSON.
 *
 * @assumption Strictly handles VISUAL rendering layers:
 *   - 'ground'       (depth 0)
 *   - 'decor_below'  (depth 1)
 *   - 'decor_above'  (depth 20, renders above the player sprite at depth 10)
 * All game logic, movement checks, triggers, and collision are decoupled and
 * driven exclusively by @creature/shared CollisionGrid.
 */
import type Phaser from 'phaser';

/** Render layers created by TiledAdapter. */
export interface TiledRenderLayers {
  readonly groundLayer: Phaser.Tilemaps.TilemapLayer | null;
  readonly decorBelowLayer: Phaser.Tilemaps.TilemapLayer | null;
  readonly decorAboveLayer: Phaser.Tilemaps.TilemapLayer | null;
}

/** Layer depth constants in Phaser. */
export const LayerDepths = {
  GROUND: 0,
  DECOR_BELOW: 1,
  PLAYER: 10,
  DECOR_ABOVE: 20,
  DEBUG: 100,
} as const;

/**
 * Adapter responsible for instantiating Phaser tilemap visual layers from a .tmj map.
 */
export class TiledAdapter {
  /**
   * Builds visual rendering layers from a Phaser tilemap.
   *
   * @param tilemap    - The loaded Phaser.Tilemaps.Tilemap instance.
   * @param tilesetKey - Texture key for the tileset image in Phaser's TextureManager.
   */
  static createRenderLayers(
    tilemap: Phaser.Tilemaps.Tilemap,
    tilesetKey: string,
  ): TiledRenderLayers {
    // Collect all tileset names declared in the Tiled JSON
    const tilesetNames = tilemap.tilesets.map((ts) => ts.name);
    const phaserTilesets: Phaser.Tilemaps.Tileset[] = [];

    for (const name of tilesetNames) {
      const added = tilemap.addTilesetImage(name, tilesetKey);
      if (added) {
        phaserTilesets.push(added);
      }
    }

    // 1. Ground layer (underneath everything)
    const groundLayer = tilemap.createLayer('ground', phaserTilesets);
    if (groundLayer) {
      groundLayer.setDepth(LayerDepths.GROUND);
    }

    // 2. Decor below layer (under the player sprite)
    const decorBelowLayer = tilemap.createLayer('decor_below', phaserTilesets);
    if (decorBelowLayer) {
      decorBelowLayer.setDepth(LayerDepths.DECOR_BELOW);
    }

    // 3. Decor above layer (overhead roofs, tree canopies above the player)
    const decorAboveLayer = tilemap.createLayer('decor_above', phaserTilesets);
    if (decorAboveLayer) {
      decorAboveLayer.setDepth(LayerDepths.DECOR_ABOVE);
    }

    return {
      groundLayer,
      decorBelowLayer,
      decorAboveLayer,
    };
  }
}
