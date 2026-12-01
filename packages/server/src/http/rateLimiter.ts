/**
 * @module server/http/rateLimiter
 *
 * Instance-scoped sliding-window rate limiter returning retry timing metadata
 * for rate-limit-friendly auth endpoints. No global mutable state.
 */

/** Configuration for a rate limit bucket. */
export interface RateLimitConfig {
  readonly maxRequests: number;
  readonly windowMs: number;
}

/** Result of evaluating a request key against the limiter. */
export type RateLimitDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly retryAfterSec: number };

/**
 * In-memory sliding-window rate limiter scoped to an HTTP server instance.
 */
export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly buckets = new Map<string, number[]>();

  /**
   * @param config - Maximum requests permitted within `windowMs`.
   */
  constructor(config: RateLimitConfig) {
    this.maxRequests = config.maxRequests;
    this.windowMs = config.windowMs;
  }

  /**
   * Records an attempt for `key` and returns whether it is permitted.
   *
   * @param key - Bucket identifier (e.g. client IP + route).
   * @param nowMs - Optional clock timestamp for deterministic tests.
   */
  consume(key: string, nowMs = Date.now()): RateLimitDecision {
    const cutoff = nowMs - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.buckets.set(key, active);
      return {
        allowed: false,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    active.push(nowMs);
    this.buckets.set(key, active);
    return { allowed: true };
  }
}
