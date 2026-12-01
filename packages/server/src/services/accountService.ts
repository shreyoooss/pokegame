/**
 * @module server/services/accountService
 *
 * Authentication and account management service using argon2id password hashing,
 * Zod input validation, JWT access/refresh tokens, and rate-limit-friendly error codes.
 */
import crypto from 'node:crypto';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { ok, err, type Result } from '@creature/shared';
import type { AuthConfig } from '../config.js';
import { isUniqueConstraintError, type DbConnection, type AccountRow } from '../db/connection.js';

// ── Input Schemas ─────────────────────────────────────────────────────────────

/** Registration request payload schema. */
export const RegisterInputSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, digits, and underscores'),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

/** Login request payload schema. */
export const LoginInputSchema = z.object({
  usernameOrEmail: z.string().trim().min(1),
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

/** Refresh token request payload schema. */
export const RefreshInputSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshInput = z.infer<typeof RefreshInputSchema>;

// ── Output & Error Types ──────────────────────────────────────────────────────

/** Sanitized public account view (never exposes password hash). */
export interface PublicAccount {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly createdAt: number;
  readonly lastLoginAt: number | null;
}

/** Issued JWT token pair. */
export interface AuthTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresInSec: number;
}

/** Authenticated result returned on registration or login. */
export interface AuthSuccess {
  readonly account: PublicAccount;
  readonly tokens: AuthTokens;
}

/** Verified access token claims. */
export interface AccessTokenClaims {
  readonly accountId: string;
  readonly username: string;
}

/** Rate-limit-friendly structured auth error union. */
export type AuthError =
  | { readonly code: 'ERR_VALIDATION'; readonly issues: readonly string[] }
  | { readonly code: 'ERR_USERNAME_TAKEN'; readonly username: string }
  | { readonly code: 'ERR_EMAIL_TAKEN'; readonly email: string }
  | { readonly code: 'ERR_INVALID_CREDENTIALS'; readonly message: string }
  | { readonly code: 'ERR_ACCOUNT_BANNED'; readonly message: string }
  | { readonly code: 'ERR_TOKEN_EXPIRED'; readonly message: string }
  | { readonly code: 'ERR_TOKEN_INVALID'; readonly message: string }
  | { readonly code: 'ERR_RATE_LIMITED'; readonly retryAfterSec: number }
  | { readonly code: 'ERR_DB_FAILURE'; readonly message: string };

// ── Internal JWT Payload Schema ───────────────────────────────────────────────

const JwtPayloadSchema = z.object({
  sub: z.string().uuid(),
  username: z.string().min(1),
  type: z.enum(['access', 'refresh']),
});

function toPublicAccount(row: AccountRow): PublicAccount {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    createdAt: row.createdAt.getTime(),
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.getTime() : null,
  };
}

function formatZodIssues(error: z.ZodError): string[] {
  return error.errors.map((e) => `${e.path.join('.') || '<root>'}: ${e.message}`);
}

// ── AccountService ────────────────────────────────────────────────────────────

/**
 * Handles player registration, credential verification, and JWT token issuance.
 */
export class AccountService {
  private readonly db: DbConnection;
  private readonly authConfig: AuthConfig;

  /**
   * @param db - Active database connection.
   * @param authConfig - JWT secrets and token lifetimes.
   */
  constructor(db: DbConnection, authConfig: AuthConfig) {
    this.db = db;
    this.authConfig = authConfig;
  }

  /**
   * Registers a new player account using argon2id password hashing and returns
   * an initial access/refresh token pair.
   *
   * @param rawInput - Unvalidated registration payload.
   */
  async register(rawInput: unknown): Promise<Result<AuthSuccess, AuthError>> {
    const parsed = RegisterInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return err({ code: 'ERR_VALIDATION', issues: formatZodIssues(parsed.error) });
    }

    const { username, email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    try {
      const existingByUsername = await this.db.session.findAccountByUsername(username);
      if (existingByUsername) {
        return err({ code: 'ERR_USERNAME_TAKEN', username });
      }

      const existingByEmail = await this.db.session.findAccountByEmail(normalizedEmail);
      if (existingByEmail) {
        return err({ code: 'ERR_EMAIL_TAKEN', email: normalizedEmail });
      }

      const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
      const now = new Date();
      const accountRow: AccountRow = {
        id: crypto.randomUUID(),
        username,
        email: normalizedEmail,
        passwordHash,
        createdAt: now,
        lastLoginAt: now,
        isBanned: false,
      };

      await this.db.session.insertAccount(accountRow);

      return ok({
        account: toPublicAccount(accountRow),
        tokens: this.issueTokens(accountRow.id, accountRow.username),
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('email')) {
          return err({ code: 'ERR_EMAIL_TAKEN', email: normalizedEmail });
        }
        return err({ code: 'ERR_USERNAME_TAKEN', username });
      }
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Account registration failed',
      });
    }
  }

  /**
   * Authenticates an existing account with username/email + password and issues
   * fresh access and refresh tokens.
   *
   * @param rawInput - Unvalidated login payload.
   */
  async login(rawInput: unknown): Promise<Result<AuthSuccess, AuthError>> {
    const parsed = LoginInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return err({ code: 'ERR_VALIDATION', issues: formatZodIssues(parsed.error) });
    }

    const { usernameOrEmail, password } = parsed.data;
    const lookupKey = usernameOrEmail.includes('@')
      ? usernameOrEmail.toLowerCase()
      : usernameOrEmail;

    try {
      const account = await this.db.session.findAccountByUsernameOrEmail(lookupKey);
      if (!account) {
        return err({
          code: 'ERR_INVALID_CREDENTIALS',
          message: 'Invalid username/email or password',
        });
      }

      const passwordValid = await argon2.verify(account.passwordHash, password);
      if (!passwordValid) {
        return err({
          code: 'ERR_INVALID_CREDENTIALS',
          message: 'Invalid username/email or password',
        });
      }

      if (account.isBanned) {
        return err({ code: 'ERR_ACCOUNT_BANNED', message: 'This account is suspended' });
      }

      const now = new Date();
      await this.db.session.updateAccountLastLogin(account.id, now);

      return ok({
        account: toPublicAccount({ ...account, lastLoginAt: now }),
        tokens: this.issueTokens(account.id, account.username),
      });
    } catch (error) {
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Login failed',
      });
    }
  }

  /**
   * Verifies a refresh token and rotates a new access + refresh token pair.
   *
   * @param rawInput - Unvalidated refresh payload.
   */
  async refresh(rawInput: unknown): Promise<Result<AuthTokens, AuthError>> {
    const parsed = RefreshInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return err({ code: 'ERR_VALIDATION', issues: formatZodIssues(parsed.error) });
    }

    const decoded = this.verifyJwt(parsed.data.refreshToken, this.authConfig.jwtRefreshSecret, 'refresh');
    if (!decoded.ok) {
      return decoded;
    }

    try {
      const account = await this.db.session.findAccountById(decoded.value.accountId);
      if (!account) {
        return err({ code: 'ERR_TOKEN_INVALID', message: 'Account no longer exists' });
      }
      if (account.isBanned) {
        return err({ code: 'ERR_ACCOUNT_BANNED', message: 'This account is suspended' });
      }

      return ok(this.issueTokens(account.id, account.username));
    } catch (error) {
      return err({
        code: 'ERR_DB_FAILURE',
        message: error instanceof Error ? error.message : 'Token refresh failed',
      });
    }
  }

  /**
   * Verifies a Bearer access token and returns its authenticated account claims.
   *
   * @param token - Raw JWT access token string.
   */
  verifyAccessToken(token: string): Result<AccessTokenClaims, AuthError> {
    return this.verifyJwt(token, this.authConfig.jwtAccessSecret, 'access');
  }

  // ── Internal JWT Helpers ────────────────────────────────────────────────────

  private issueTokens(accountId: string, username: string): AuthTokens {
    const accessToken = jwt.sign(
      { sub: accountId, username, type: 'access' },
      this.authConfig.jwtAccessSecret,
      {
        expiresIn: this.authConfig.accessTokenTtlSec,
        jwtid: crypto.randomUUID(),
      },
    );

    const refreshToken = jwt.sign(
      { sub: accountId, username, type: 'refresh' },
      this.authConfig.jwtRefreshSecret,
      {
        expiresIn: this.authConfig.refreshTokenTtlSec,
        jwtid: crypto.randomUUID(),
      },
    );

    return {
      accessToken,
      refreshToken,
      expiresInSec: this.authConfig.accessTokenTtlSec,
    };
  }

  private verifyJwt(
    token: string,
    secret: string,
    expectedType: 'access' | 'refresh',
  ): Result<AccessTokenClaims, AuthError> {
    try {
      const rawDecoded = jwt.verify(token, secret);
      const parsed = JwtPayloadSchema.safeParse(rawDecoded);
      if (!parsed.success || parsed.data.type !== expectedType) {
        return err({ code: 'ERR_TOKEN_INVALID', message: 'Invalid token claims' });
      }
      return ok({
        accountId: parsed.data.sub,
        username: parsed.data.username,
      });
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        return err({ code: 'ERR_TOKEN_EXPIRED', message: 'Token has expired' });
      }
      return err({ code: 'ERR_TOKEN_INVALID', message: 'Invalid token signature' });
    }
  }
}
