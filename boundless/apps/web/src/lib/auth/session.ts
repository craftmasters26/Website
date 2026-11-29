import type { KV } from '../kv';
import { decrypt, encrypt, randomToken, sha256Hex } from '../security/tokens';

export interface GuildSummary { id: string; name: string; icon: string | null; owner: boolean; permissions: string }

export interface SessionData {
  userId: string;
  username: string;
  avatar: string | null;
  /** Per-session CSRF token. Sent back in the `x-csrf-token` header on every state-changing call. */
  csrf: string;
  createdAt: number;
  rotatedAt: number;
  lastSeen: number;
  lastGuildRefresh: number;
  guilds: GuildSummary[];
  /** Discord access token, encrypted. Only used to refresh the server list, and revoked on logout. */
  tokenEnc: string | null;
  tokenExpiresAt: number;
}

export const SESSION_LIMITS = {
  /** Gone after this long without a request. */
  idleSeconds: 24 * 3600,
  /** Gone after this long no matter what. */
  absoluteSeconds: 7 * 24 * 3600,
  /** The session id changes at least this often. */
  rotateSeconds: 30 * 60,
  /** The old id keeps pointing at the new one for this long, so parallel requests are not logged out. */
  rotationGraceSeconds: 60,
  /** Writes to refresh the idle timer are skipped when the last one was more recent than this. */
  touchSeconds: 5 * 60,
  guildRefreshSeconds: 5 * 60,
} as const;

export interface CreateSessionInput { userId: string; username: string; avatar: string | null; guilds: GuildSummary[]; accessToken: string | null; tokenExpiresInSeconds: number }
export interface Resolved { id: string; session: SessionData; /** Set when the id changed and the cookie must be replaced. */ rotated: boolean }

type Stored = SessionData | { movedTo: string };

const sessKey = (id: string) => `sess:${sha256Hex(id)}`;
const userKey = (userId: string) => `usess:${userId}`;
const isMoved = (v: unknown): v is { movedTo: string } => typeof v === 'object' && v !== null && typeof (v as { movedTo?: unknown }).movedTo === 'string';

/**
 * Server-side sessions: the browser only holds a random id in an httpOnly cookie. The record lives in Redis under the id's
 * hash, so a leaked Redis dump cannot be turned into working cookies. Ids rotate, and "log out everywhere" drops every id of a user.
 */
export class SessionService {
  constructor(private readonly kv: KV, private readonly secret: string, private readonly now: () => number = Date.now) {}

  async create(input: CreateSessionInput): Promise<{ id: string; session: SessionData }> {
    const t = this.now();
    const id = randomToken();
    const session: SessionData = {
      userId: input.userId, username: input.username, avatar: input.avatar, csrf: randomToken(24), createdAt: t, rotatedAt: t, lastSeen: t,
      lastGuildRefresh: t, guilds: input.guilds, tokenEnc: input.accessToken ? encrypt(this.secret, input.accessToken) : null, tokenExpiresAt: t + input.tokenExpiresInSeconds * 1000,
    };
    await this.kv.set(sessKey(id), JSON.stringify(session), SESSION_LIMITS.idleSeconds);
    await this.kv.sadd(userKey(input.userId), sha256Hex(id), SESSION_LIMITS.absoluteSeconds);
    return { id, session };
  }

  private async load(id: string): Promise<Stored | null> {
    const raw = await this.kv.get(sessKey(id));
    if (!raw) return null;
    try { return JSON.parse(raw) as Stored; } catch { return null; }
  }

  /** `rotate: false` is for server components, which cannot set cookies. */
  async resolve(id: string | undefined, opts: { rotate?: boolean } = {}): Promise<Resolved | null> {
    if (!id || id.length < 20 || id.length > 100) return null;
    const stored = await this.load(id);
    if (!stored) return null;
    if (isMoved(stored)) {
      const next = await this.load(stored.movedTo);
      return next && !isMoved(next) ? { id: stored.movedTo, session: next, rotated: true } : null;
    }
    const t = this.now();
    if (t - stored.createdAt > SESSION_LIMITS.absoluteSeconds * 1000) { await this.destroy(id); return null; }
    if (opts.rotate !== false && t - stored.rotatedAt > SESSION_LIMITS.rotateSeconds * 1000) return this.rotate(id, stored);
    if (t - stored.lastSeen > SESSION_LIMITS.touchSeconds * 1000) {
      stored.lastSeen = t;
      await this.kv.set(sessKey(id), JSON.stringify(stored), SESSION_LIMITS.idleSeconds);
    }
    return { id, session: stored, rotated: false };
  }

  private async rotate(oldId: string, session: SessionData): Promise<Resolved> {
    const t = this.now();
    const id = randomToken();
    const next: SessionData = { ...session, rotatedAt: t, lastSeen: t };
    await this.kv.set(sessKey(id), JSON.stringify(next), SESSION_LIMITS.idleSeconds);
    await this.kv.sadd(userKey(session.userId), sha256Hex(id), SESSION_LIMITS.absoluteSeconds);
    await this.kv.set(sessKey(oldId), JSON.stringify({ movedTo: id }), SESSION_LIMITS.rotationGraceSeconds);
    await this.kv.srem(userKey(session.userId), sha256Hex(oldId));
    return { id, session: next, rotated: true };
  }

  async save(id: string, session: SessionData): Promise<void> {
    await this.kv.set(sessKey(id), JSON.stringify(session), SESSION_LIMITS.idleSeconds);
  }

  /** The Discord access token for this session, or null when missing, expired or tampered with. */
  accessToken(session: SessionData): string | null {
    if (!session.tokenEnc || this.now() >= session.tokenExpiresAt) return null;
    return decrypt(this.secret, session.tokenEnc);
  }

  async destroy(id: string): Promise<void> {
    const stored = await this.load(id);
    await this.kv.del(sessKey(id));
    if (stored && !isMoved(stored)) await this.kv.srem(userKey(stored.userId), sha256Hex(id));
  }

  /** Logout everywhere: every session of this user, including ones that were just rotated. */
  async destroyAll(userId: string): Promise<number> {
    const hashes = await this.kv.smembers(userKey(userId));
    await this.kv.del(...hashes.map((h) => `sess:${h}`), userKey(userId));
    return hashes.length;
  }
}
