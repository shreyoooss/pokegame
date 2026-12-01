/**
 * @module scenes/BattleScene
 *
 * Turn-based battle scene state.
 * Pushed over exploration or replaces when an encounter begins.
 */
import Phaser from 'phaser';
import { SceneManager } from '../core/SceneManager.js';

interface BattleInitData {
  readonly battleType?: 'wild' | 'trainer' | undefined;
  readonly opponentId?: string | undefined;
}

export class BattleScene extends Phaser.Scene {
  private battleType: 'wild' | 'trainer' = 'wild';
  private sceneManager!: SceneManager;

  constructor() {
    super({ key: 'BattleScene' });
  }

  init(data: BattleInitData): void {
    this.sceneManager = SceneManager.forScene(this, 'BattleScene');
    if (data.battleType) {
      this.battleType = data.battleType;
    }
  }

  create(): void {
    const { width, height } = this.cameras.main;

    // Battle background
    this.add.rectangle(width / 2, height / 2, width, height, 0x111827);

    this.add
      .text(width / 2, 80, `BATTLE ARENA (${this.battleType.toUpperCase()})`, {
        fontSize: '28px',
        color: '#f87171',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height / 2, 'A wild creature appeared!\n\n[ESC] or [R] to Run / Return to Overworld', {
        fontSize: '18px',
        color: '#ffffff',
        fontFamily: 'monospace',
        align: 'center',
      })
      .setOrigin(0.5);

    const finishBattle = (): void => {
      this.sceneManager.pop();
    };

    this.input.keyboard?.on('keydown-ESC', finishBattle);
    this.input.keyboard?.on('keydown-R', finishBattle);
  }
}
