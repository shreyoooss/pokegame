# Tiled Map (.tmj) Pipeline Conventions

This directory contains tilemaps exported from [Tiled Map Editor](https://www.mapeditor.org/) in JSON format (`.tmj`).
Maps are used simultaneously by:
- `@creature/shared`: parses collision, terrain, triggers, and entity spawns into a deterministic `CollisionGrid` (no rendering).
- `@creature/client`: renders visual tile layers (`ground`, `decor_below`, `decor_above`) in Phaser 3.

---

## 1. Required Map Layers

Every map must contain the following layers with exact case-sensitive names:

### Tile Layers (Visual & Collision)
1. **`ground`** (Tile Layer):
   - Base walking surfaces (grass, dirt, floorboards, paths).
   - Render depth in client: `0`.
2. **`decor_below`** (Tile Layer):
   - Flat decorations rendered *under* the player (carpets, flowers, shadows).
   - Render depth in client: `1`.
3. **`decor_above`** (Tile Layer):
   - Overhead objects rendered *above* the player sprite (tree canopies, roof eaves, arches).
   - Render depth in client: `20` (Player depth is `10`).
4. **`collision`** (Tile Layer):
   - Functional collision and terrain metadata. Not rendered in production (used for debug view only).
   - Driven by custom properties defined on tiles in the tileset (see below).

### Object Layers (Logic & Spawns)
5. **`triggers`** (Object Group):
   - Rectangles defining interactive zones (warps, scripts, encounter areas, signs).
6. **`entities`** (Object Group):
   - Points defining initial spawn positions for NPCs, items, trainers, and doors.

---

## 2. Collision & Terrain Tile Properties

Tiles placed in the `collision` layer declare their behavior using custom properties in Tiled:

| Property | Type | Values | Description |
|---|---|---|---|
| `blocked` | `bool` | `true` / `false` | Fully blocks entry from all directions (walls, obstacles, water edges). |
| `terrain` | `string` | `'normal'`, `'water'`, `'grass'`, `'tall_grass'`, `'ice'`, `'cave'` | Sets tile terrain. Water blocks walking unless Surfing. Ice triggers sliding. Tall grass triggers wild encounters. |
| `ledge` | `string` | `'down'`, `'up'`, `'left'`, `'right'` | One-way jump ledge. Allows jumping over in the specified direction; blocks entry from all other directions. |

---

## 3. Trigger Object Properties

Objects in the `triggers` layer must have a `type` property:

### `warp`
Teleports the player to a target map:
- `targetMap` (`string`): Target `MapId` (e.g. `'house_player'`).
- `targetX` (`int`): Target grid X coordinate.
- `targetY` (`int`): Target grid Y coordinate.
- `facing` (`string`, optional): `'up' | 'down' | 'left' | 'right'`.

### `encounter_zone`
Area where random creature encounters can trigger:
- `tableId` (`string`): ID of the encounter table in `@creature/content`.
- `rate` (`float` or `int`): Base encounter probability per step.

### `sign`
Readable sign or plaque:
- `textId` (`string`, optional): Dialogue key.
- `message` (`string`, optional): Direct message text.

### `script`
Custom event trigger:
- `scriptId` (`string`): Unique handler ID.

### `zone_enter`
Triggers map display title or zone change:
- `zoneId` (`string`): Branded `ZoneId`.

---

## 4. Entity Object Properties

Objects in the `entities` layer are point objects with a `type`:

| Type | Properties | Description |
|---|---|---|
| `npc` | `entityId`, `dialogueId`, `facing` | Interactive non-player character. |
| `item_pickup` | `entityId`, `itemId`, `respawns` | Overworld item ball. |
| `trainer` | `entityId`, `trainerClass`, `sightRange` | Trainer battle trigger. |
| `door` | `entityId`, `targetMap`, `targetX`, `targetY` | Animated transition door. |

---

## 5. Map-Level Custom Properties

Set on the root Map in Tiled:
- `zoneId` (`string`): e.g. `'pallet_town'`.
- `displayName` (`string`): e.g. `'Pallet Town'`.
- `mapType` (`string`): `'city' | 'route' | 'interior' | 'cave'`.
- `isIndoor` (`bool`): `true` for buildings/caves; `false` for open air.
- `musicKey` (`string`): BGM audio track key.
- `weatherDefault` (`string`): Default weather effect (e.g. `'none'`, `'rain'`).
- `allowBike` (`bool`): Whether riding a bicycle is permitted.
- `allowFly` (`bool`): Whether the Fly field move can be used here.
