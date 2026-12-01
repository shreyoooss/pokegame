/**
 * @module scenes/TitleScene
 *
 * Title screen offering "New Game" and "Continue" options.
 * Detects existing save in local storage and transitions to OverworldScene.
 */
import Phaser from 'phaser';
import {
  createNewGameState,
  createRng,
  createEmptyRegistry,
  serializeSave,
  deserializeSave,
} from '@creature/shared';
import type { GameState } from '@creature/shared';
import { SceneManager } from '../core/SceneManager.js';
import { LocalStorageSaveStorage } from '../storage/LocalStorageSaveStorage.js';

export class TitleScene extends Phaser.Scene {
  private readonly storage = new LocalStorageSaveStorage();
  private existingSave: GameState | null = null;
  private sceneManager!: SceneManager;

  constructor() {
    super({ key: 'TitleScene' });
  }

  create(): void {
    this.sceneManager = SceneManager.forScene(this, 'TitleScene');
    const { width, height } = this.cameras.main;

    // Check for existing save in slot1
    const readResult = this.storage.read('slot1');
    if (readResult.ok) {
      const parsed = deserializeSave(readResult.value);
      if (parsed.ok) {
        this.existingSave = parsed.value;
      }
    }

    // Title text
    this.add
      .text(width / 2, height / 3, 'CREATURE RPG', {
        fontSize: '48px',
        color: '#ffdd55',
        fontFamily: 'monospace',
        stroke: '#442200',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height / 3 + 55, 'Turn-Based Adventure', {
        fontSize: '18px',
        color: '#aaaaaa',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    // Option 1: New Game
    const newGameText = this.add
      .text(width / 2, height / 2 + 40, '[1] NEW GAME', {
        fontSize: '24px',
        color: '#00ff99',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });

    newGameText.on('pointerdown', () => this.startNewGame());

    // Option 2: Continue
    const continueColor = this.existingSave ? '#33ccff' : '#666666';
    const continueLabel = this.existingSave
      ? `[2] CONTINUE (${this.existingSave.player.name})`
      : '[2] CONTINUE (No Save)';

    const continueText = this.add
      .text(width / 2, height / 2 + 85, continueLabel, {
        fontSize: '24px',
        color: continueColor,
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    if (this.existingSave) {
      continueText.setInteractive({ useHandCursor: true });
      continueText.on('pointerdown', () => this.continueGame());
    }

    // Keyboard navigation
    this.input.keyboard?.on('keydown-ONE', () => this.startNewGame());
    if (this.existingSave) {
      this.input.keyboard?.on('keydown-TWO', () => this.continueGame());
    }
    this.input.keyboard?.on('keydown-F2', () => {
      this.sceneManager.push('ContentInspectorScene');
    });
  }

  private startNewGame(): void {
    const rng = createRng(Date.now());
    const registry = createEmptyRegistry();

    const newGameState = createNewGameState('Hero', rng, registry);
    this.storage.write('slot1', serializeSave(newGameState));

    this.sceneManager.replace('OverworldScene', { gameState: newGameState });
  }

  private continueGame(): void {
    if (this.existingSave) {
      this.sceneManager.replace('OverworldScene', { gameState: this.existingSave });
    }
  }
}
