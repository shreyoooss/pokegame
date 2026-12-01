/**
 * @module server/http/app
 *
 * Fastify HTTP application wiring authentication routes and character routes.
 * Exposes `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`,
 * `GET /characters`, and `POST /characters`.
 */
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { PlayerAppearanceSchema } from '@creature/shared';
import type { AuthConfig } from '../config.js';
import type { DbConnection } from '../db/connection.js';
import { CharacterRepository } from '../repositories/characterRepository.js';
import type { RepositoryError } from '../repositories/errors.js';
import { AccountService, type AuthError, type AccessTokenClaims } from '../services/accountService.js';
import { SlidingWindowRateLimiter, type RateLimitConfig } from './rateLimiter.js';

// ── Route Input Schemas ───────────────────────────────────────────────────────

const CreateCharacterBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(16)
    .regex(/^[a-zA-Z0-9_ ]+$/, 'Character name may only contain letters, digits, spaces, and _'),
  appearance: PlayerAppearanceSchema.optional(),
});

// ── App Options ───────────────────────────────────────────────────────────────

/** Dependencies and options injected into {@link buildHttpApp}. */
export interface HttpAppOptions {
  readonly db: DbConnection;
  readonly authConfig: AuthConfig;
  readonly authRateLimit?: RateLimitConfig | undefined;
}

// ── Error HTTP Mapping ────────────────────────────────────────────────────────

function sendAuthError(reply: FastifyReply, error: AuthError): FastifyReply {
  switch (error.code) {
    case 'ERR_VALIDATION':
      return reply.status(400).send({ error });
    case 'ERR_INVALID_CREDENTIALS':
    case 'ERR_TOKEN_EXPIRED':
    case 'ERR_TOKEN_INVALID':
      return reply.status(401).send({ error });
    case 'ERR_ACCOUNT_BANNED':
      return reply.status(403).send({ error });
    case 'ERR_USERNAME_TAKEN':
    case 'ERR_EMAIL_TAKEN':
      return reply.status(409).send({ error });
    case 'ERR_RATE_LIMITED':
      return reply
        .header('Retry-After', String(error.retryAfterSec))
        .status(429)
        .send({ error });
    case 'ERR_DB_FAILURE':
      return reply.status(500).send({ error });
  }
}

function sendRepoError(reply: FastifyReply, error: RepositoryError): FastifyReply {
  switch (error.code) {
    case 'ERR_VALIDATION':
      return reply.status(400).send({ error });
    case 'ERR_NOT_FOUND':
      return reply.status(404).send({ error });
    case 'ERR_UNIQUE_CONSTRAINT':
    case 'ERR_CONFLICT':
      return reply.status(409).send({ error });
    case 'ERR_CORRUPT_DATA':
    case 'ERR_DB_FAILURE':
      return reply.status(500).send({ error });
  }
}

function extractBearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1];
}

// ── App Factory ───────────────────────────────────────────────────────────────

/**
 * Constructs a configured Fastify HTTP app with auth and character routes.
 *
 * @param options - Injected database connection, auth configuration, and rate limits.
 */
export function buildHttpApp(options: HttpAppOptions): FastifyInstance {
  const app = Fastify({ logger: false });
  const accountService = new AccountService(options.db, options.authConfig);
  const characterRepo = new CharacterRepository(options.db);
  const rateLimiter = new SlidingWindowRateLimiter(
    options.authRateLimit ?? { maxRequests: 20, windowMs: 60_000 },
  );

  function checkRateLimit(request: FastifyRequest, routeKey: string): AuthError | null {
    const decision = rateLimiter.consume(`${routeKey}:${request.ip}`);
    if (!decision.allowed) {
      return { code: 'ERR_RATE_LIMITED', retryAfterSec: decision.retryAfterSec };
    }
    return null;
  }

  function requireAuth(request: FastifyRequest, reply: FastifyReply): AccessTokenClaims | null {
    const token = extractBearerToken(request);
    if (!token) {
      void sendAuthError(reply, {
        code: 'ERR_TOKEN_INVALID',
        message: 'Missing Authorization Bearer token',
      });
      return null;
    }

    const verified = accountService.verifyAccessToken(token);
    if (!verified.ok) {
      void sendAuthError(reply, verified.error);
      return null;
    }

    return verified.value;
  }

  // ── Auth Routes ─────────────────────────────────────────────────────────────

  app.post('/auth/register', async (request, reply) => {
    const limited = checkRateLimit(request, 'register');
    if (limited) return sendAuthError(reply, limited);

    const res = await accountService.register(request.body);
    if (!res.ok) return sendAuthError(reply, res.error);
    return reply.status(201).send(res.value);
  });

  app.post('/auth/login', async (request, reply) => {
    const limited = checkRateLimit(request, 'login');
    if (limited) return sendAuthError(reply, limited);

    const res = await accountService.login(request.body);
    if (!res.ok) return sendAuthError(reply, res.error);
    return reply.status(200).send(res.value);
  });

  app.post('/auth/refresh', async (request, reply) => {
    const limited = checkRateLimit(request, 'refresh');
    if (limited) return sendAuthError(reply, limited);

    const res = await accountService.refresh(request.body);
    if (!res.ok) return sendAuthError(reply, res.error);
    return reply.status(200).send({ tokens: res.value });
  });

  // ── Character Routes ────────────────────────────────────────────────────────

  app.get('/characters', async (request, reply) => {
    const claims = requireAuth(request, reply);
    if (!claims) return reply;

    const listRes = await characterRepo.listByAccount(claims.accountId);
    if (!listRes.ok) return sendRepoError(reply, listRes.error);
    return reply.status(200).send({ characters: listRes.value });
  });

  app.post('/characters', async (request, reply) => {
    const claims = requireAuth(request, reply);
    if (!claims) return reply;

    const parsed = CreateCharacterBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendRepoError(reply, {
        code: 'ERR_VALIDATION',
        issues: parsed.error.errors.map((e) => `${e.path.join('.') || '<root>'}: ${e.message}`),
      });
    }

    const createRes = await characterRepo.create({
      accountId: claims.accountId,
      name: parsed.data.name,
      appearance: parsed.data.appearance,
    });
    if (!createRes.ok) return sendRepoError(reply, createRes.error);

    return reply.status(201).send({
      character: createRes.value.summary,
      state: createRes.value.state,
    });
  });

  return app;
}
