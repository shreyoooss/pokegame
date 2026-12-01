/**
 * @module core/SceneManager
 *
 * Explicit scene state machine managing a stack of Phaser scenes.
 * Supports push (pauses lower scene), pop (resumes previous scene), and replace.
 * Transition payloads are strongly typed.
 */
import type Phaser from 'phaser';
import type { MapId, DialogueId, NpcId, GameState } from '@creature/shared';

// ── Scene Key & Payloads ──────────────────────────────────────────────────────

/** Recognised scene keys for stack navigation. */
export type SceneKey =
  | 'BootScene'
  | 'TitleScene'
  | 'OverworldScene'
  | 'BattleScene'
  | 'MenuScene'
  | 'DialogueScene'
  | 'CutsceneScene'
  | 'MapScene'
  | 'ContentInspectorScene';

/** Strongly-typed payload parameters passed during scene transitions. */
export interface ScenePayloadMap {
  readonly BootScene: undefined;
  readonly TitleScene: undefined;
  readonly OverworldScene: {
    readonly mapId?: MapId | undefined;
    readonly spawnX?: number | undefined;
    readonly spawnY?: number | undefined;
    readonly gameState?: GameState | undefined;
  } | undefined;
  readonly BattleScene: {
    readonly battleType: 'wild' | 'trainer';
    readonly opponentId?: string | undefined;
  };
  readonly MenuScene: {
    readonly activeTab?: 'party' | 'bag' | 'dex' | 'save' | 'options' | undefined;
  } | undefined;
  readonly DialogueScene: {
    readonly dialogueId: DialogueId;
    readonly npcId?: NpcId | undefined;
  };
  readonly CutsceneScene: {
    readonly cutsceneId: string;
  };
  readonly MapScene: {
    readonly mapId?: MapId | undefined;
  } | undefined;
  readonly ContentInspectorScene: undefined;
}

/** Entry in the scene stack. */
export interface SceneStackEntry<K extends SceneKey = SceneKey> {
  readonly key: K;
  readonly payload?: ScenePayloadMap[K] | undefined;
}

const SCENE_MANAGER_REGISTRY_KEY = 'sceneManager';

// ── SceneManager ──────────────────────────────────────────────────────────────

/**
 * Manages the client-side active scene stack.
 * Ensures underlying scenes are paused when a child overlay (such as Menu or Dialogue)
 * is pushed, and resumed when the overlay is popped.
 */
export class SceneManager {
  private readonly scenePlugin: Phaser.Scenes.ScenePlugin;
  private readonly stack: SceneStackEntry[] = [];

  /**
   * @param scenePlugin - Phaser scene plugin used to launch/pause/resume/stop/start scenes.
   * @param initialEntry - Optional initial active scene already running at stack root.
   */
  constructor(scenePlugin: Phaser.Scenes.ScenePlugin, initialEntry?: SceneStackEntry) {
    this.scenePlugin = scenePlugin;
    if (initialEntry) {
      this.stack.push(initialEntry);
    }
  }

  /**
   * Retrieves the SceneManager attached to the Phaser.Game registry, or creates and
   * registers one seeded with the caller's scene key.
   *
   * @param scene - Current Phaser scene.
   * @param seedKey - Scene key to seed as stack root if no SceneManager exists yet.
   */
  static forScene(scene: Phaser.Scene, seedKey: SceneKey): SceneManager {
    const existing = scene.game.registry.get(SCENE_MANAGER_REGISTRY_KEY) as
      | SceneManager
      | undefined;
    if (existing) {
      return existing;
    }
    const created = new SceneManager(scene.scene, { key: seedKey });
    scene.game.registry.set(SCENE_MANAGER_REGISTRY_KEY, created);
    return created;
  }

  /**
   * Pushes a new scene onto the stack.
   * Pauses the current scene beneath it, and launches the new scene.
   *
   * @param key - Destination scene key.
   * @param payload - Typed transition data payload.
   */
  push<K extends SceneKey>(key: K, payload?: ScenePayloadMap[K]): void {
    const current = this.stack[this.stack.length - 1];
    if (current) {
      this.scenePlugin.pause(current.key);
    }

    this.stack.push({ key, payload });
    this.scenePlugin.launch(key, payload as object | undefined);
  }

  /**
   * Pops the current scene from the top of the stack and stops it.
   * Resumes the underlying scene if one exists.
   * Root scene cannot be popped.
   */
  pop(): SceneStackEntry | undefined {
    if (this.stack.length <= 1) {
      return undefined;
    }

    const popped = this.stack.pop();
    if (!popped) {
      return undefined;
    }

    this.scenePlugin.stop(popped.key);

    const newTop = this.stack[this.stack.length - 1];
    if (newTop) {
      this.scenePlugin.resume(newTop.key);
    }

    return popped;
  }

  /**
   * Replaces the current top scene with a new scene.
   * The previous top scene is stopped.
   *
   * @param key - Replacement scene key.
   * @param payload - Typed transition data payload.
   */
  replace<K extends SceneKey>(key: K, payload?: ScenePayloadMap[K]): void {
    const current = this.stack.pop();
    if (current) {
      this.scenePlugin.stop(current.key);
    }

    this.stack.push({ key, payload });
    this.scenePlugin.start(key, payload as object | undefined);
  }

  /** Returns an immutable copy of the current stack. */
  getStack(): readonly SceneStackEntry[] {
    return [...this.stack];
  }

  /** Returns the active scene key at the top of the stack. */
  getCurrentSceneKey(): SceneKey | undefined {
    return this.stack[this.stack.length - 1]?.key;
  }

  /** Checks if a scene key is currently in the stack. */
  isInStack(key: SceneKey): boolean {
    return this.stack.some((entry) => entry.key === key);
  }
}
