/**
 * @module scenes/MenuScene
 *
 * In-game pause menu overlay allowing inspection of Party, Bag, Dex, Save, and Options.
 * Closing the menu resumes the underlying scene.
 */
import Phaser from 'phaser';
import { SceneManager } from '../core/SceneManager.js';

interface MenuInitData {
  readonly activeTab?: 'party' | 'bag' | 'dex' | 'save' | 'options' | undefined;
}

export class MenuScene extends Phaser.Scene {
  private activeTab = 'party';
  private sceneManager!: SceneManager;

  constructor() {
    super({ key: 'MenuScene' });
  }

  init(data: MenuInitData): void {
    this.sceneManager = SceneManager.forScene(this, 'MenuScene');
    if (data.activeTab) {
      this.activeTab = data.activeTab;
    }
  }

  create(): void {
    const { width, height } = this.cameras.main;

    // Semi-transparent backdrop overlay
    this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.7);

    // Menu container window
    this.add.rectangle(width - 150, height / 2, 240, height - 80, 0x1f2937, 0.95)
      .setStrokeStyle(2, 0x4f46e5);

    this.add
      .text(width - 150, 60, 'PAUSE MENU', {
        fontSize: '20px',
        color: '#fbbf24',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    const menuItems = ['[1] PARTY', '[2] BAG', '[3] POKEDEX', '[4] SAVE', '[5] OPTIONS', '[ESC] CLOSE'];
    menuItems.forEach((item, idx) => {
      this.add
        .text(width - 240, 110 + idx * 45, item, {
          fontSize: '16px',
          color: item.toLowerCase().includes(this.activeTab) ? '#00ff99' : '#e5e7eb',
          fontFamily: 'monospace',
        });
    });

    // Close on ESC
    this.input.keyboard?.on('keydown-ESC', () => {
      this.sceneManager.pop();
    });
  }
}
