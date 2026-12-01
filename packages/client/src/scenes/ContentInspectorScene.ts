/**
 * @module scenes/ContentInspectorScene
 *
 * Dev-only Phaser scene (toggled via F2) listing all species from the loaded
 * `GameRegistry` with a sprite placeholder, base stats, types, and a live
 * `calcAllStats` preview at an adjustable level.
 */
import Phaser from 'phaser';
import {
  calcAllStats,
  type CreatureInstance,
  type CreatureType,
  type GameRegistry,
  type ItemId,
  type MoveId,
  type NatureId,
  type Species,
} from '@creature/shared';
import { SceneManager } from '../core/SceneManager.js';
import { loadClientContent, type LoadedClientContent } from '../core/ContentLoader.js';

const CONTENT_REGISTRY_KEY = 'loadedClientContent';

const TYPE_COLORS: Record<CreatureType, number> = {
  normal: 0xa8a77a,
  fire: 0xee8130,
  water: 0x6390f0,
  grass: 0x7ac74c,
  electric: 0xf7d02c,
  ice: 0x96d9d6,
  fighting: 0xc22e28,
  poison: 0xa33ea1,
  ground: 0xe2bf65,
  flying: 0xa98ff3,
  psychic: 0xf95587,
  bug: 0xa6b91a,
  rock: 0xb6a136,
  ghost: 0x735797,
  dragon: 0x6f35fc,
  dark: 0x705746,
  steel: 0xb7b7ce,
  fairy: 0xd685ad,
};

/** Dev-only inspector for browsing species and previewing `calcAllStats`. */
export class ContentInspectorScene extends Phaser.Scene {
  private sceneManager!: SceneManager;
  private registryData: GameRegistry | null = null;
  private speciesList: Species[] = [];
  private selectedIndex = 0;
  private previewLevel = 50;

  private statusText: Phaser.GameObjects.Text | null = null;
  private listTexts: Phaser.GameObjects.Text[] = [];
  private detailText: Phaser.GameObjects.Text | null = null;
  private spriteBox: Phaser.GameObjects.Rectangle | null = null;
  private spriteLabel: Phaser.GameObjects.Text | null = null;

  constructor() {
    super({ key: 'ContentInspectorScene' });
  }

  init(): void {
    this.sceneManager = SceneManager.forScene(this, 'ContentInspectorScene');
  }

  create(): void {
    const { width, height } = this.cameras.main;

    // Backdrop
    this.add.rectangle(width / 2, height / 2, width, height, 0x0f172a, 0.96);

    this.add
      .text(24, 18, 'DEV CONTENT INSPECTOR [F2 / ESC Close]', {
        fontSize: '20px',
        color: '#38bdf8',
        fontFamily: 'monospace',
      });

    this.statusText = this.add.text(24, 48, 'Loading content.bundle.json...', {
      fontSize: '14px',
      color: '#94a3b8',
      fontFamily: 'monospace',
    });

    // Keyboard controls
    this.input.keyboard?.on('keydown-F2', () => this.sceneManager.pop());
    this.input.keyboard?.on('keydown-ESC', () => this.sceneManager.pop());
    this.input.keyboard?.on('keydown-UP', () => this.moveSelection(-1));
    this.input.keyboard?.on('keydown-DOWN', () => this.moveSelection(1));
    this.input.keyboard?.on('keydown-LEFT', () => this.adjustLevel(-1));
    this.input.keyboard?.on('keydown-RIGHT', () => this.adjustLevel(1));

    // Level buttons
    const lvlDown = this.add
      .text(440, 20, '[-Lv]', { fontSize: '16px', color: '#facc15', fontFamily: 'monospace' })
      .setInteractive({ useHandCursor: true });
    lvlDown.on('pointerdown', () => this.adjustLevel(-5));

    const lvlUp = this.add
      .text(500, 20, '[+Lv]', { fontSize: '16px', color: '#facc15', fontFamily: 'monospace' })
      .setInteractive({ useHandCursor: true });
    lvlUp.on('pointerdown', () => this.adjustLevel(5));

    void this.bootstrapContent();
  }

  private async bootstrapContent(): Promise<void> {
    try {
      const cached = this.game.registry.get(CONTENT_REGISTRY_KEY) as
        | LoadedClientContent
        | undefined;
      const loaded = cached ?? (await loadClientContent());
      if (!cached) {
        this.game.registry.set(CONTENT_REGISTRY_KEY, loaded);
      }

      this.registryData = loaded.registry;
      this.speciesList = Array.from(loaded.registry.allSpecies()).sort(
        (a, b) => a.dexNumber - b.dexNumber,
      );

      this.statusText?.setText(
        `Bundle OK | hash=${loaded.hash.slice(0, 12)} | ${this.speciesList.length} species | [UP/DOWN] Species  [LEFT/RIGHT] Level`,
      );

      this.buildListAndDetailViews();
      this.renderSelection();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.statusText?.setColor('#f87171').setText(`Load failed: ${message}`);
    }
  }

  private buildListAndDetailViews(): void {
    this.listTexts.forEach((t) => t.destroy());
    this.listTexts = [];

    this.speciesList.forEach((sp, idx) => {
      const row = this.add
        .text(24, 86 + idx * 34, `#${String(sp.dexNumber).padStart(3, '0')} ${sp.name}`, {
          fontSize: '16px',
          color: '#cbd5e1',
          fontFamily: 'monospace',
        })
        .setInteractive({ useHandCursor: true });

      row.on('pointerdown', () => {
        this.selectedIndex = idx;
        this.renderSelection();
      });
      this.listTexts.push(row);
    });

    this.spriteBox = this.add
      .rectangle(380, 140, 140, 96, 0x334155)
      .setStrokeStyle(2, 0xe2e8f0);
    this.spriteLabel = this.add
      .text(380, 140, '', {
        fontSize: '13px',
        color: '#ffffff',
        fontFamily: 'monospace',
        align: 'center',
      })
      .setOrigin(0.5);

    this.detailText = this.add.text(310, 205, '', {
      fontSize: '15px',
      color: '#f8fafc',
      fontFamily: 'monospace',
      lineSpacing: 6,
    });
  }

  private moveSelection(delta: number): void {
    if (this.speciesList.length === 0) return;
    this.selectedIndex =
      (this.selectedIndex + delta + this.speciesList.length) % this.speciesList.length;
    this.renderSelection();
  }

  private adjustLevel(delta: number): void {
    this.previewLevel = Math.max(1, Math.min(100, this.previewLevel + delta));
    this.renderSelection();
  }

  private renderSelection(): void {
    if (!this.registryData || this.speciesList.length === 0) return;
    const sp = this.speciesList[this.selectedIndex];
    if (!sp) return;

    this.listTexts.forEach((row, idx) => {
      row.setColor(idx === this.selectedIndex ? '#00ff99' : '#cbd5e1');
    });

    const primaryType = sp.types[0] ?? 'normal';
    this.spriteBox?.setFillStyle(TYPE_COLORS[primaryType] ?? 0x475569);
    this.spriteLabel?.setText(`${sp.name}\n[${sp.spriteKey}]`);

    const previewMoveId = (sp.learnset[0]?.moveId ?? 'quick_strike') as MoveId;
    const previewInstance: CreatureInstance = {
      uid: '00000000-0000-4000-8000-000000000001',
      speciesId: sp.id,
      nickname: null,
      level: this.previewLevel,
      exp: 0,
      nature: 'hardy' as NatureId,
      abilitySlot: 'primary',
      gender: sp.genderRatio === -1 ? 'none' : 'male',
      isShiny: false,
      ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
      evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      currentHp: 1,
      status: null,
      statusCounter: 0,
      moves: [{ moveId: previewMoveId, pp: 35, maxPp: 35, ppUps: 0 }],
      friendship: 70,
      heldItemId: null,
      originalTrainerId: 'inspector',
      caughtBallId: 'poke_ball' as ItemId,
      metLocationId: null,
      metLevel: this.previewLevel,
      schemaVersion: 1,
    };

    const computed = calcAllStats(previewInstance, this.registryData);
    const bst =
      sp.baseStats.hp +
      sp.baseStats.atk +
      sp.baseStats.def +
      sp.baseStats.spa +
      sp.baseStats.spd +
      sp.baseStats.spe;

    const evoStr =
      sp.evolutions.length > 0
        ? sp.evolutions.map((e) => `${e.to} (${e.method.kind})`).join(', ')
        : 'Final Stage';

    this.detailText?.setText([
      `Name:      ${sp.name} (${sp.id})`,
      `Types:     ${sp.types.join(' / ')}`,
      `Ability:   ${sp.abilities.primary}${sp.abilities.secondary ? ` | ${sp.abilities.secondary}` : ''}`,
      `Evolve ->  ${evoStr}`,
      `Base (BST ${bst}):`,
      `  HP:${sp.baseStats.hp} ATK:${sp.baseStats.atk} DEF:${sp.baseStats.def} SPA:${sp.baseStats.spa} SPD:${sp.baseStats.spd} SPE:${sp.baseStats.spe}`,
      '',
      `calcAllStats Preview @ Lv.${this.previewLevel} (Hardy, 15 IV, 0 EV):`,
      `  HP:  ${computed.hp}`,
      `  ATK: ${computed.atk}   DEF: ${computed.def}`,
      `  SPA: ${computed.spa}   SPD: ${computed.spd}`,
      `  SPE: ${computed.spe}`,
    ]);
  }
}
