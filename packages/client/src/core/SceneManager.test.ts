import { describe, it, expect, vi } from 'vitest';
import type Phaser from 'phaser';
import { SceneManager } from './SceneManager.js';
import type { DialogueId } from '@creature/shared';

function createMockScenePlugin(): {
  plugin: Phaser.Scenes.ScenePlugin;
  pause: ReturnType<typeof vi.fn>;
  launch: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
} {
  const pause = vi.fn();
  const launch = vi.fn();
  const stop = vi.fn();
  const resume = vi.fn();
  const start = vi.fn();

  const plugin = {
    pause,
    launch,
    stop,
    resume,
    start,
  } as unknown as Phaser.Scenes.ScenePlugin;

  return { plugin, pause, launch, stop, resume, start };
}

describe('SceneManager', () => {
  it('supports replace for BootScene -> TitleScene -> OverworldScene flow', () => {
    const mock = createMockScenePlugin();
    const manager = new SceneManager(mock.plugin, { key: 'BootScene' });

    expect(manager.getCurrentSceneKey()).toBe('BootScene');

    manager.replace('TitleScene');
    expect(mock.stop).toHaveBeenCalledWith('BootScene');
    expect(mock.start).toHaveBeenCalledWith('TitleScene', undefined);
    expect(manager.getCurrentSceneKey()).toBe('TitleScene');
    expect(manager.getStack()).toHaveLength(1);

    manager.replace('OverworldScene', { spawnX: 5, spawnY: 5 });
    expect(mock.stop).toHaveBeenCalledWith('TitleScene');
    expect(mock.start).toHaveBeenCalledWith('OverworldScene', { spawnX: 5, spawnY: 5 });
    expect(manager.getCurrentSceneKey()).toBe('OverworldScene');
    expect(manager.getStack()).toHaveLength(1);
  });

  it('pauses underlying scene on push and resumes it on pop', () => {
    const mock = createMockScenePlugin();
    const manager = new SceneManager(mock.plugin, { key: 'OverworldScene' });

    manager.push('MenuScene', { activeTab: 'party' });
    expect(mock.pause).toHaveBeenCalledWith('OverworldScene');
    expect(mock.launch).toHaveBeenCalledWith('MenuScene', { activeTab: 'party' });
    expect(manager.getCurrentSceneKey()).toBe('MenuScene');
    expect(manager.isInStack('OverworldScene')).toBe(true);
    expect(manager.getStack()).toHaveLength(2);

    const dialogueId = 'intro_npc' as DialogueId;
    manager.push('DialogueScene', { dialogueId });
    expect(mock.pause).toHaveBeenCalledWith('MenuScene');
    expect(mock.launch).toHaveBeenCalledWith('DialogueScene', { dialogueId });
    expect(manager.getStack()).toHaveLength(3);

    const popped1 = manager.pop();
    expect(popped1?.key).toBe('DialogueScene');
    expect(mock.stop).toHaveBeenCalledWith('DialogueScene');
    expect(mock.resume).toHaveBeenCalledWith('MenuScene');
    expect(manager.getCurrentSceneKey()).toBe('MenuScene');

    const popped2 = manager.pop();
    expect(popped2?.key).toBe('MenuScene');
    expect(mock.stop).toHaveBeenCalledWith('MenuScene');
    expect(mock.resume).toHaveBeenCalledWith('OverworldScene');
    expect(manager.getCurrentSceneKey()).toBe('OverworldScene');
  });

  it('refuses to pop the root scene', () => {
    const mock = createMockScenePlugin();
    const manager = new SceneManager(mock.plugin, { key: 'OverworldScene' });

    const popped = manager.pop();
    expect(popped).toBeUndefined();
    expect(manager.getCurrentSceneKey()).toBe('OverworldScene');
    expect(mock.stop).not.toHaveBeenCalled();
  });
});
