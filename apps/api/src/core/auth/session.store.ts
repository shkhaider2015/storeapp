import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { REDIS } from '../redis/redis.module';
import { type Audience, randomToken, sha256 } from './auth.constants';

/**
 * Sessions and rotating refresh tokens in Redis (docs/01-architecture.md §5).
 *
 * A session is a token family: `sess:{id}` (hash: userId, aud, current, prev, rotatedAt,
 * expiresAt) with an absolute expiry. Each refresh token maps to its session through
 * `rt:{sha256(token)}`; only hashes are stored. Refreshing replaces the session's current
 * token. Presenting a replaced token again means it was copied, so the whole session is
 * revoked (theft detection), except within a short grace window, where it is a race
 * between two tabs of the same browser and is only refused. `sess:user:{aud}:{userId}`
 * lists a user's sessions so they can all be revoked at once.
 */
const KEY = {
  session: (id: string) => `sess:${id}`,
  token: (hash: string) => `rt:${hash}`,
  user: (aud: Audience, userId: string) => `sess:user:${aud}:${userId}`,
};

/** Concurrent refreshes from two tabs within this window are refused, not treated as theft. */
export const REFRESH_RACE_GRACE_MS = 10_000;

// KEYS[1] = rt:{hash}. ARGV: hash, newHash, nowMs, graceMs, aud.
const ROTATE = `
local sid = redis.call('GET', KEYS[1])
if not sid then return {'invalid'} end
local skey = 'sess:' .. sid
local s = redis.call('HMGET', skey, 'current', 'prev', 'rotatedAt', 'userId', 'aud', 'expiresAt')
if not s[1] or s[5] ~= ARGV[5] then return {'invalid'} end
if tonumber(s[6]) <= tonumber(ARGV[3]) then return {'invalid'} end
if s[1] == ARGV[1] then
  redis.call('HSET', skey, 'current', ARGV[2], 'prev', ARGV[1], 'rotatedAt', ARGV[3])
  redis.call('SET', 'rt:' .. ARGV[2], sid, 'PXAT', s[6])
  return {'ok', sid, s[4], s[5], s[6]}
end
if s[2] == ARGV[1] and tonumber(ARGV[3]) - tonumber(s[3]) <= tonumber(ARGV[4]) then
  return {'race', sid, s[4], s[5]}
end
redis.call('DEL', skey)
redis.call('SREM', 'sess:user:' .. s[5] .. ':' .. s[4], sid)
return {'reuse', sid, s[4], s[5]}`;

// KEYS[1] = sess:user:{aud}:{userId}. Deletes every session of the user.
const REVOKE_ALL = `
local ids = redis.call('SMEMBERS', KEYS[1])
for _, id in ipairs(ids) do redis.call('DEL', 'sess:' .. id) end
redis.call('DEL', KEYS[1])
return #ids`;

export interface NewSession {
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}

export type RotateResult =
  | { status: 'ok'; sessionId: string; userId: string; refreshToken: string; expiresAt: Date }
  | { status: 'race' | 'reuse'; sessionId: string; userId: string }
  | { status: 'invalid' };

@Injectable()
export class SessionStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async create(
    aud: Audience,
    userId: string,
    ttlMs: number,
    now = Date.now(),
  ): Promise<NewSession> {
    const sessionId = randomUUID();
    const refreshToken = randomToken();
    const hash = sha256(refreshToken);
    const expiresAt = now + ttlMs;
    const userKey = KEY.user(aud, userId);
    await this.redis
      .multi()
      .hset(KEY.session(sessionId), {
        userId,
        aud,
        current: hash,
        prev: '',
        rotatedAt: String(now),
        expiresAt: String(expiresAt),
      })
      .pexpireat(KEY.session(sessionId), expiresAt)
      .set(KEY.token(hash), sessionId, 'PXAT', expiresAt)
      .sadd(userKey, sessionId)
      // The index lives as long as the newest session.
      .pexpire(userKey, ttlMs, 'GT')
      .pexpire(userKey, ttlMs, 'NX')
      .exec();
    return { sessionId, refreshToken, expiresAt: new Date(expiresAt) };
  }

  /** Swaps a refresh token of this audience for a new one in the same session. */
  async rotate(aud: Audience, refreshToken: string, now = Date.now()): Promise<RotateResult> {
    const hash = sha256(refreshToken);
    const next = randomToken();
    const result = (await this.redis.eval(
      ROTATE,
      1,
      KEY.token(hash),
      hash,
      sha256(next),
      now,
      REFRESH_RACE_GRACE_MS,
      aud,
    )) as string[];
    const [status, sessionId, userId, , expiresAt] = result;
    if (status === 'ok') {
      return {
        status,
        sessionId: sessionId!,
        userId: userId!,
        refreshToken: next,
        expiresAt: new Date(Number(expiresAt)),
      };
    }
    if (status === 'race' || status === 'reuse') {
      return { status, sessionId: sessionId!, userId: userId! };
    }
    return { status: 'invalid' };
  }

  /** The session a refresh token belongs to, without rotating it. */
  async find(
    aud: Audience,
    refreshToken: string,
  ): Promise<{ sessionId: string; userId: string } | null> {
    const sessionId = await this.redis.get(KEY.token(sha256(refreshToken)));
    if (!sessionId) return null;
    const session = await this.redis.hgetall(KEY.session(sessionId));
    return session.userId && session.aud === aud ? { sessionId, userId: session.userId } : null;
  }

  async exists(sessionId: string): Promise<boolean> {
    return (await this.redis.exists(KEY.session(sessionId))) === 1;
  }

  async revoke(aud: Audience, userId: string, sessionId: string): Promise<void> {
    await this.redis
      .multi()
      .del(KEY.session(sessionId))
      .srem(KEY.user(aud, userId), sessionId)
      .exec();
  }

  /** Ends every session of the user; their access tokens stop working on the next request. */
  async revokeAll(aud: Audience, userId: string): Promise<number> {
    return (await this.redis.eval(REVOKE_ALL, 1, KEY.user(aud, userId))) as number;
  }
}
