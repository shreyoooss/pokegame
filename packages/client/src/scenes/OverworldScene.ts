/**
 * @module scenes/OverworldScene
 *
 * Placeholder overworld scene rendering player state and providing navigation
 * to other scenes (Menu, Dialogue, Battle) via SceneManager.
 */
import Phaser from 'phaser';
import type { GameState, DialogueId } from '@creature/shared';
import { SceneManager } from '../core/SceneManager.js';

interface OverworldInitData {
  readonly gameState?: GameState | undefined;
}

export class OverworldScene extends Phaser.Scene {
  private sceneManager!: SceneManager;
  private gameState: GameState | undefined;

  constructor() {
    super({ key: 'OverworldScene' });
  }

  init(data: OverworldInitData): void {
    this.gameState = data.gameState;
    this.sceneManager = SceneManager.forScene(this, 'OverworldScene');
  }

  create(): void {
    const { width } = this.cameras.main;

    this.add
      .text(width / 2, 40, 'OVERWORLD (Exploration)', {
        fontSize: '28px',
        color: '#00ff99',
        fontFamily: 'monospace',
      })
      .setOrigin(0.5);

    const playerName = this.gameState?.player.name ?? 'Hero';
    const money = this.gameState?.player.money ?? 0;
    const partyCount = this.gameState?.party.length ?? 0;
    const mapId = this.gameState?.player.position.mapId ?? 'town_start';
    const posX = this.gameState?.player.position.x ?? 5;
    const posY = this.gameState?.player.position.y ?? 5;

    const info = [
      `Trainer: ${playerName}`,
      `Money: $${money}`,
      `Party: ${partyCount} / 6 creatures`,
      `Map: ${mapId} (${posX}, ${posY})`,
      '',
      'Controls:',
      '[M] Open Menu (Pause & Overlay)',
      '[D] Talk / Dialogue (Pause & Overlay)',
      '[B] Encounter Battle (Pause & Overlay)',
      '[F2] Dev Content Inspector',
      '[ESC] Return to Title Screen',
    ].join('\n');

    this.add.text(40, 90, info, {
      fontSize: '18px',
      color: '#ffffff',
      fontFamily: 'monospace',
      lineSpacing: 8,
    });

    // Setup input listeners for scene transitions
    this.input.keyboard?.on('keydown-M', () => {
      this.sceneManager.push('MenuScene', { activeTab: 'party' });
    });

    this.input.keyboard?.on('keydown-D', () => {
      const dialogueId = 'intro_dialogue' as DialogueId;
      this.sceneManager.push('DialogueScene', { dialogueId });
    });

    this.input.keyboard?.on('keydown-B', () => {
      this.sceneManager.push('BattleScene', { battleType: 'wild' });
    });

    this.input.keyboard?.on('keydown-F2', () => {
      this.sceneManager.push('ContentInspectorScene');
    });

    this.input.keyboard?.on('keydown-ESC', () => {
      this.sceneManager.replace('TitleScene');
    });
  }
}
