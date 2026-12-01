/**
 * @module scenes/CutsceneScene
 *
 * Cinematic cutscene scene overlay.
 */
import Phaser from 'phaser';
import { SceneManager } from '../core/SceneManager.js';

interface CutsceneInitData {
  readonly cutsceneId?: string | undefined;
}

export class CutsceneScene extends Phaser.Scene {
  private cutsceneId = 'intro_cinematic';
  private sceneManager!: SceneManager;

  constructor() {
    super({ key: 'CutsceneScene' });
  }

  init(data: CutsceneInitData): void {
    this.sceneManager = SceneManager.forScene(this, 'CutsceneScene');
    if (data.cutsceneId) {
      this.cutsceneId = data.cutsceneId;
    }
  }

  create(): void {
    const { width, height } = this.cameras.main;

    // Black letterbox background
    this.add.rectangle(width / 2, height / 2, width, height, 0x000000);

    this.add
      .text(width / 2, height / 2 - 20, `[CUTSCENE: ${this.cutsceneId}]`, {
        fontSize: '24px',
        color: '#facc15',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height / 2 + 30, 'Press [ESC] to skip cutscene', {
        fontSize: '16px',
        color: '#9ca3af',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    this.input.keyboard?.on('keydown-ESC', () => {
      this.sceneManager.pop();
    });
  }
}
