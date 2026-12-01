import { describe, it, expect } from 'vitest';
import { AbilitySchema } from './ability.js';

const validAbility = {
  id: 'blaze',
  name: 'Blaze',
  description: 'Powers up Fire-type moves in a pinch.',
  hooks: [
    { event: 'on_before_move', handlerId: 'blaze_handler' },
  ],
} as const;

describe('AbilitySchema', () => {
  it('parses a valid ability', () => {
    const result = AbilitySchema.safeParse(validAbility);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.id).toBe('blaze');
      expect(result.data.hooks).toHaveLength(1);
    }
  });

  it('allows an ability with no hooks', () => {
    const result = AbilitySchema.safeParse({ ...validAbility, hooks: [] });
    expect(result.success).toBe(true);
  });

  it('allows multiple hooks with different events', () => {
    const result = AbilitySchema.safeParse({
      ...validAbility,
      hooks: [
        { event: 'on_switch_in', handlerId: 'intimidate_handler' },
        { event: 'on_end_turn',  handlerId: 'poison_heal' },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects an ID with spaces', () => {
    const result = AbilitySchema.safeParse({ ...validAbility, id: 'blaze ability' });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown hook event', () => {
    const result = AbilitySchema.safeParse({
      ...validAbility,
      hooks: [{ event: 'on_unknown_event', handlerId: 'x' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a hook with an empty handlerId', () => {
    const result = AbilitySchema.safeParse({
      ...validAbility,
      hooks: [{ event: 'on_switch_in', handlerId: '' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty name', () => {
    const result = AbilitySchema.safeParse({ ...validAbility, name: '' });
    expect(result.success).toBe(false);
  });
});
