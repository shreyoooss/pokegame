/**
 * @module BootScene
 *
 * BootScene is the initial entry scene.
 * Confirms engine initialization and transitions to TitleScene.
 */
import Phaser from 'phaser';
import { SceneManager } from '../core/SceneManager.js';

/** Initial boot scene – boots systems and navigates to the title screen. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  create(): void {
    const sceneManager = SceneManager.forScene(this, 'BootScene');
    const { width, height } = this.cameras.main;

    this.add
      .text(width / 2, height / 2 - 20, 'Boot OK', {
        fontSize: '36px',
        color: '#00ff99',
        fontFamily: 'monospace',
        stroke: '#003322',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height / 2 + 30, 'Press SPACE or Click to Enter', {
        fontSize: '16px',
        color: '#888888',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    let transitioned = false;
    const proceed = (): void => {
      if (transitioned) return;
      transitioned = true;
      sceneManager.replace('TitleScene');
    };

    this.input.keyboard?.once('keydown-SPACE', proceed);
    this.input.keyboard?.once('keydown-ENTER', proceed);
    this.input.once('pointerdown', proceed);

    // Auto-advance after 500ms if no input
    this.time.delayedCall(500, proceed);
  }
}
