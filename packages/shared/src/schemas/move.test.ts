import { describe, it, expect } from 'vitest';
import { MoveSchema } from './move.js';

// ── Valid fixture ──────────────────────────────────────────────────────────────

const validMove = {
  id: 'flamethrower',
  name: 'Flamethrower',
  type: 'fire',
  category: 'special',
  power: 90,
  accuracy: 100,
  pp: 15,
  priority: 0,
  target: 'single_enemy',
  flags: ['protectable'],
  critStage: 0,
  effects: [
    { kind: 'inflict_status', status: 'burn', chance: 10, target: 'target' },
  ],
} as const;

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('MoveSchema', () => {
  it('parses a valid move', () => {
    const result = MoveSchema.safeParse(validMove);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.id).toBe('flamethrower');
      expect(result.data.critStage).toBe(0); // default applied
    }
  });

  it('defaults critStage to 0 when omitted', () => {
    const { critStage: _, ...withoutCrit } = validMove;
    const result = MoveSchema.safeParse(withoutCrit);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.critStage).toBe(0);
  });

  it('allows power: null for status moves', () => {
    const result = MoveSchema.safeParse({ ...validMove, power: null, category: 'status' });
    expect(result.success).toBe(true);
  });

  it('allows accuracy: null for never-miss moves', () => {
    const result = MoveSchema.safeParse({ ...validMove, accuracy: null });
    expect(result.success).toBe(true);
  });

  it('rejects an ID containing uppercase letters', () => {
    const result = MoveSchema.safeParse({ ...validMove, id: 'Flamethrower' });
    expect(result.success).toBe(false);
  });

  it('rejects pp outside [1, 64]', () => {
    expect(MoveSchema.safeParse({ ...validMove, pp: 0 }).success).toBe(false);
    expect(MoveSchema.safeParse({ ...validMove, pp: 65 }).success).toBe(false);
  });

  it('rejects priority outside [-7, 5]', () => {
    expect(MoveSchema.safeParse({ ...validMove, priority: -8 }).success).toBe(false);
    expect(MoveSchema.safeParse({ ...validMove, priority: 6 }).success).toBe(false);
  });

  it('rejects an unknown effect kind', () => {
    const result = MoveSchema.safeParse({
      ...validMove,
      effects: [{ kind: 'unknown_effect' }],
    });
    expect(result.success).toBe(false);
  });

  it('parses all effect kinds correctly', () => {
    const effects = [
      { kind: 'damage_modifier', handlerId: 'triple_kick' },
      { kind: 'inflict_status', status: 'paralysis', chance: 30, target: 'target' },
      { kind: 'stat_stage', stat: 'atk', stages: 1, chance: 100, target: 'user' },
      { kind: 'recoil', fractionOfDamage: 0.33 },
      { kind: 'drain', fractionOfDamage: 0.5 },
      { kind: 'heal', fractionOfMaxHp: 0.5 },
      { kind: 'multi_hit', min: 2, max: 5 },
      { kind: 'flinch', chance: 20 },
      { kind: 'custom', handlerId: 'my_handler' },
    ];
    const result = MoveSchema.safeParse({ ...validMove, effects });
    expect(result.success).toBe(true);
  });

  it('rejects stat_stage with stages outside [-6, 6]', () => {
    const result = MoveSchema.safeParse({
      ...validMove,
      effects: [{ kind: 'stat_stage', stat: 'atk', stages: 7, chance: 100, target: 'user' }],
    });
    expect(result.success).toBe(false);
  });
});
