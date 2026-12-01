import { describe, it, expect } from 'vitest';
import { ok, err, isOk, isErr, mapOk, mapErr } from './result.js';
import type { Result } from './result.js';

describe('ok()', () => {
  it('creates an Ok result with the given value', () => {
    const r = ok(42);
    expect(r.ok).toBe(true);
    expect(r.value).toBe(42);
  });

  it('works with complex types', () => {
    const r = ok({ x: 1, y: 2 });
    expect(r.ok).toBe(true);
    expect(r.value).toEqual({ x: 1, y: 2 });
  });
});

describe('err()', () => {
  it('creates an Err result with the given error', () => {
    const r = err('oops');
    expect(r.ok).toBe(false);
    expect(r.error).toBe('oops');
  });
});

describe('isOk()', () => {
  it('returns true for Ok results', () => {
    expect(isOk(ok(1))).toBe(true);
  });

  it('returns false for Err results', () => {
    expect(isOk(err('x'))).toBe(false);
  });

  it('narrows the type to Ok', () => {
    const r = ok('hello');
    if (isOk(r)) {
      expect(r.value.toUpperCase()).toBe('HELLO');
    } else {
      throw new Error('Expected Ok');
    }
  });
});

describe('isErr()', () => {
  it('returns true for Err results', () => {
    expect(isErr(err(404))).toBe(true);
  });

  it('returns false for Ok results', () => {
    expect(isErr(ok(0))).toBe(false);
  });
});

describe('mapOk()', () => {
  it('transforms the value on Ok', () => {
    const r = mapOk(ok(5), (n) => n * 2);
    expect(r).toEqual(ok(10));
  });

  it('passes through Err unchanged', () => {
    const input: Result<number, string> = err('bad');
    const r = mapOk(input, (n: number) => n * 2);
    expect(r).toEqual(err('bad'));
  });
});

describe('mapErr()', () => {
  it('transforms the error on Err', () => {
    const r = mapErr(err(404), (code) => `HTTP ${code}`);
    expect(r).toEqual(err('HTTP 404'));
  });

  it('passes through Ok unchanged', () => {
    const input: Result<number, number> = ok(1);
    const r = mapErr(input, (e: number) => `err:${e}`);
    expect(r).toEqual(ok(1));
  });
});
