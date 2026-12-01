/**
 * @module scenes/DialogueScene
 *
 * Modal dialogue box overlay rendering NPC/narrative speech.
 */
import Phaser from 'phaser';
import type { DialogueId, NpcId } from '@creature/shared';
import { SceneManager } from '../core/SceneManager.js';

interface DialogueInitData {
  readonly dialogueId?: DialogueId | undefined;
  readonly npcId?: NpcId | undefined;
}

export class DialogueScene extends Phaser.Scene {
  private dialogueId = 'default_dialogue';
  private sceneManager!: SceneManager;

  constructor() {
    super({ key: 'DialogueScene' });
  }

  init(data: DialogueInitData): void {
    this.sceneManager = SceneManager.forScene(this, 'DialogueScene');
    if (data.dialogueId) {
      this.dialogueId = data.dialogueId;
    }
  }

  create(): void {
    const { width, height } = this.cameras.main;

    // Dim background slightly
    this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.4);

    // Dialogue box at bottom
    const boxHeight = 140;
    this.add
      .rectangle(width / 2, height - boxHeight / 2 - 20, width - 60, boxHeight, 0x18181b, 0.95)
      .setStrokeStyle(3, 0x38bdf8);

    this.add
      .text(50, height - boxHeight + 10, `[Dialogue: ${this.dialogueId}]`, {
        fontSize: '14px',
        color: '#38bdf8',
        fontFamily: 'monospace',
      });

    this.add
      .text(
        50,
        height - boxHeight + 40,
        'Welcome to the world of creatures!\nPress [SPACE] or [ESC] to dismiss dialogue.',
        {
          fontSize: '18px',
          color: '#ffffff',
          fontFamily: 'monospace',
          lineSpacing: 6,
        },
      );

    const closeDialogue = (): void => {
      this.sceneManager.pop();
    };

    this.input.keyboard?.on('keydown-SPACE', closeDialogue);
    this.input.keyboard?.on('keydown-ESC', closeDialogue);
  }
}
