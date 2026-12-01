/**
 * @module main
 *
 * Client entry point – boots Phaser and registers all scene state machine scenes.
 *
 * @assumption The Phaser.Game instance is exported as a named export (not a
 * default export) per project rules.
 */
import Phaser from 'phaser';
import { VERSION } from '@creature/shared';
import { BootScene } from './scenes/BootScene.js';
import { TitleScene } from './scenes/TitleScene.js';
import { OverworldScene } from './scenes/OverworldScene.js';
import { BattleScene } from './scenes/BattleScene.js';
import { MenuScene } from './scenes/MenuScene.js';
import { DialogueScene } from './scenes/DialogueScene.js';
import { CutsceneScene } from './scenes/CutsceneScene.js';
import { MapScene } from './scenes/MapScene.js';
import { ContentInspectorScene } from './scenes/ContentInspectorScene.js';

// Confirm workspace link is working at boot time.
console.info(`[@creature/shared] linked ✓  VERSION=${VERSION}`);

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 800,
  height: 600,
  backgroundColor: '#1a1a2e',
  scene: [
    BootScene,
    TitleScene,
    OverworldScene,
    BattleScene,
    MenuScene,
    DialogueScene,
    CutsceneScene,
    MapScene,
    ContentInspectorScene,
  ],
  parent: document.body,
};

/** The main Phaser game instance. Created once at application startup. */
export const game = new Phaser.Game(config);
