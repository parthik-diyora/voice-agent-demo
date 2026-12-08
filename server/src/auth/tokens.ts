// Access tokens are short-lived HS256 JWTs; refresh tokens are random strings stored hashed in
// SQLite and replaced on every use. A refresh token that is used twice means it was copied, so
// every token of that user is revoked.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { db, tx } from "../db.js";

const secret = config.sdk.jwtSecret || randomBytes(32).toString("hex");
export const usingRandomSecret = !config.sdk.jwtSecret;

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const sign = (data: string) => createHmac("sha256", secret).update(data).digest("base64url");
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export interface AccessClaims {
  sub: string;
  name: string;
  iat: number;
  exp: number;
}

export function signAccessToken(user: { id: string; name: string }): { token: string; expiresAt: number } {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + config.sdk.accessTtlSec;
  const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64(JSON.stringify({ sub: user.id, name: user.name, iat, exp } satisfies AccessClaims));
  return { token: `${head}.${body}.${sign(`${head}.${body}`)}`, expiresAt: exp * 1000 };
}

/** The claims of a valid, unexpired token; null otherwise. */
export function verifyAccessToken(token: string): AccessClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts;
  const want = Buffer.from(sign(`${head}.${body}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const header = JSON.parse(Buffer.from(head, "base64url").toString());
    if (header.alg !== "HS256") return null;
    const claims = JSON.parse(Buffer.from(body, "base64url").toString()) as AccessClaims;
    if (typeof claims.sub !== "string" || typeof claims.exp !== "number") return null;
    if (claims.exp * 1000 <= Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

export function issueRefreshToken(userId: string, deviceId?: string): { token: string; expiresAt: number } {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + config.sdk.refreshTtlDays * 86_400_000);
  db.prepare(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, device_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(randomUUID(), userId, sha256(token), deviceId ?? null, now.toISOString(), expires.toISOString());
  return { token, expiresAt: expires.getTime() };
}

type TokenRow = { id: string; user_id: string; device_id: string | null; expires_at: string; revoked_at: string | null };

/**
 * Swap a refresh token for a new one. Returns the user id, or null when the token is unknown,
 * expired or already used (reuse also revokes all of that user's tokens).
 */
export function rotateRefreshToken(token: string): { userId: string; refresh: { token: string; expiresAt: number } } | null {
  return tx(() => {
    const row = db.prepare(`SELECT id, user_id, device_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?`).get(sha256(token)) as
      | TokenRow
      | undefined;
    if (!row) return null;
    const now = new Date().toISOString();
    if (row.revoked_at) {
      db.prepare(`UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).run(now, row.user_id);
      console.warn(`[auth] refresh token reused for user ${row.user_id}; all their sessions were signed out`);
      return null;
    }
    if (row.expires_at <= now) return null;
    const refresh = issueRefreshToken(row.user_id, row.device_id ?? undefined);
    const next = db.prepare(`SELECT id FROM refresh_tokens WHERE token_hash = ?`).get(sha256(refresh.token)) as { id: string };
    db.prepare(`UPDATE refresh_tokens SET revoked_at = ?, replaced_by = ? WHERE id = ?`).run(now, next.id, row.id);
    return { userId: row.user_id, refresh };
  });
}

export function revokeRefreshToken(token: string) {
  db.prepare(`UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`).run(new Date().toISOString(), sha256(token));
}

/** Compare two secrets in constant time (hashing first gives both the same length). */
export function sameSecret(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}
