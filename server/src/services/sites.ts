// Sites (buildings) and the per-user sessions at them.
//
// A user types a site name. The same name, spelled the same after normalization, resumes their
// earlier session there at once. A close-but-different spelling is only suggested ("did you mean
// XYZ Tower?"), because dropping someone into another building's history is worse than one tap.
import { randomUUID } from "node:crypto";
import { db, tx } from "../db.js";
import type { ChatSource, Lang } from "../store.js";

// ---------- name matching ----------

const SYNONYMS: Record<string, string> = {
  bldg: "building", bld: "building", bldng: "building",
  apt: "apartment", apts: "apartment", appt: "apartment", apartments: "apartment",
  soc: "society", socy: "society",
  twr: "tower", towers: "tower",
  cmplx: "complex", complx: "complex",
  hsg: "housing",
};
/** Words that describe the kind of place, not which one: ignored when looking for near matches. */
const GENERIC = new Set(["the", "building", "apartment", "society", "tower", "complex", "residency", "heights", "plaza", "housing", "and"]);

/** Lowercase, punctuation to spaces, common abbreviations spelled out. Keeps Gujarati / Hindi letters and their vowel signs. */
export function normalizeSiteName(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => SYNONYMS[w] ?? w)
    .join(" ");
}

const core = (normalized: string) => normalized.split(" ").filter((w) => !GENERIC.has(w)).join(" ") || normalized;

function trigrams(s: string): Map<string, number> {
  const padded = `  ${s} `;
  const m = new Map<string, number>();
  for (let i = 0; i < padded.length - 2; i++) {
    const g = padded.slice(i, i + 3);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** Dice coefficient over character trigrams, 0..1. */
function dice(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = trigrams(a);
  const tb = trigrams(b);
  let common = 0;
  let total = 0;
  for (const [g, n] of ta) {
    common += Math.min(n, tb.get(g) ?? 0);
    total += n;
  }
  for (const n of tb.values()) total += n;
  return (2 * common) / total;
}

/** How alike two normalized names are. "XYZ" vs "XYZ Building" scores high but is still only a suggestion. */
export function siteSimilarity(a: string, b: string): number {
  const ca = core(a);
  const cb = core(b);
  if (ca === cb) return 0.95;
  return Math.max(dice(a, b), dice(ca, cb), dice(a.replace(/ /g, ""), b.replace(/ /g, "")));
}

const SUGGEST_AT = 0.55;

// ---------- records ----------

export interface Site {
  id: string;
  name: string;
  docId: string | null;
  createdAt: string;
}

export interface Session {
  id: string;
  siteId: string;
  siteName: string;
  docId: string | null;
  summary: string;
  createdAt: string;
  lastActiveAt: string;
  messageCount: number;
  lastMessage: string;
}

export interface Message {
  id: string;
  seq: number;
  role: "user" | "assistant";
  content: string;
  lang: Lang;
  sources?: ChatSource[];
  createdAt: string;
}

type SiteRow = { id: string; display_name: string; normalized_name: string; doc_id: string | null; created_at: string };
const toSite = (r: SiteRow): Site => ({ id: r.id, name: r.display_name, docId: r.doc_id, createdAt: r.created_at });

type SessionRow = {
  id: string; site_id: string; display_name: string; doc_id: string | null; summary: string;
  created_at: string; last_active_at: string; message_count: number; last_message: string | null;
};
const toSession = (r: SessionRow): Session => ({
  id: r.id,
  siteId: r.site_id,
  siteName: r.display_name,
  docId: r.doc_id,
  summary: r.summary,
  createdAt: r.created_at,
  lastActiveAt: r.last_active_at,
  messageCount: r.message_count,
  lastMessage: (r.last_message ?? "").slice(0, 120),
});

type MessageRow = { id: string; seq: number; role: "user" | "assistant"; content: string; lang: Lang; sources: string | null; created_at: string };
const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  seq: r.seq,
  role: r.role,
  content: r.content,
  lang: r.lang,
  ...(r.sources ? { sources: JSON.parse(r.sources) as ChatSource[] } : {}),
  createdAt: r.created_at,
});

const SESSION_SELECT = `
  SELECT s.id, s.site_id, t.display_name, s.doc_id, s.summary, s.created_at, s.last_active_at,
         (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS message_count,
         (SELECT content FROM messages m WHERE m.session_id = s.id ORDER BY seq DESC LIMIT 1) AS last_message
  FROM sessions s JOIN sites t ON t.id = s.site_id`;

export function getSite(id: string): Site | undefined {
  const r = db.prepare(`SELECT * FROM sites WHERE id = ?`).get(id) as SiteRow | undefined;
  return r && toSite(r);
}

function findExact(normalized: string): SiteRow | undefined {
  return (db.prepare(`SELECT * FROM sites WHERE normalized_name = ?`).get(normalized) ??
    db.prepare(`SELECT t.* FROM site_aliases a JOIN sites t ON t.id = a.site_id WHERE a.alias_normalized = ?`).get(normalized)) as
    | SiteRow
    | undefined;
}

export interface SiteCandidate extends Site {
  score: number;
  /** This user's session there, if they have been there before. */
  session?: { id: string; lastActiveAt: string; messageCount: number };
}

function candidatesFor(userId: string, normalized: string, limit = 3): SiteCandidate[] {
  const rows = db.prepare(`SELECT * FROM sites`).all() as SiteRow[];
  const aliases = db.prepare(`SELECT alias_normalized, site_id FROM site_aliases`).all() as { alias_normalized: string; site_id: string }[];
  const best = new Map<string, number>();
  for (const r of rows) best.set(r.id, siteSimilarity(normalized, r.normalized_name));
  for (const a of aliases) best.set(a.site_id, Math.max(best.get(a.site_id) ?? 0, siteSimilarity(normalized, a.alias_normalized)));
  return rows
    .map((r) => ({ ...toSite(r), score: Math.round((best.get(r.id) ?? 0) * 100) / 100 }))
    .filter((c) => c.score >= SUGGEST_AT)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((c) => ({ ...c, session: sessionStub(userId, c.id) }));
}

function sessionStub(userId: string, siteId: string) {
  const s = db
    .prepare(`SELECT id, last_active_at, (SELECT COUNT(*) FROM messages m WHERE m.session_id = sessions.id) AS n FROM sessions WHERE user_id = ? AND site_id = ?`)
    .get(userId, siteId) as { id: string; last_active_at: string; n: number } | undefined;
  return s ? { id: s.id, lastActiveAt: s.last_active_at, messageCount: s.n } : undefined;
}

function createSite(name: string, normalized: string, userId: string): Site {
  const id = randomUUID();
  db.prepare(`INSERT INTO sites (id, display_name, normalized_name, created_by, created_at) VALUES (?, ?, ?, ?, ?)`).run(
    id, name, normalized, userId, new Date().toISOString(),
  );
  return getSite(id)!;
}

function addAlias(siteId: string, normalized: string) {
  const site = db.prepare(`SELECT normalized_name FROM sites WHERE id = ?`).get(siteId) as { normalized_name: string } | undefined;
  if (!site || site.normalized_name === normalized) return;
  // A spelling already taken by another site stays with that site.
  if (db.prepare(`SELECT 1 FROM sites WHERE normalized_name = ?`).get(normalized)) return;
  db.prepare(`INSERT OR IGNORE INTO site_aliases (alias_normalized, site_id) VALUES (?, ?)`).run(normalized, siteId);
}

/** The user's session at the site, created on first visit. A new session starts with the site's manual. */
function sessionAt(userId: string, site: Site): Session {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO sessions (id, user_id, site_id, doc_id, created_at, last_active_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, site_id) DO NOTHING`,
  ).run(randomUUID(), userId, site.id, site.docId, now, now);
  return toSession(db.prepare(`${SESSION_SELECT} WHERE s.user_id = ? AND s.site_id = ?`).get(userId, site.id) as SessionRow);
}

export type ResolveResult =
  | { match: "exact" | "new" | "confirmed"; site: Site; session: Session; resumed: boolean; messages: Message[] }
  | { match: "suggest"; candidates: SiteCandidate[] };

/**
 * What the app calls after the user types a site name.
 *   { name }                  exact match resumes, near matches are suggested, otherwise a new site
 *   { name, createNew: true } the user said "none of these": always a new site
 *   { siteId, name? }         the user picked a suggestion; their spelling is kept as an alias
 */
export function resolveSite(userId: string, input: { name?: string; siteId?: string; createNew?: boolean }): ResolveResult {
  return tx(() => {
    const name = String(input.name ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 120);
    const normalized = normalizeSiteName(name);

    if (input.siteId) {
      const site = getSite(input.siteId);
      if (!site) throw Object.assign(new Error("Site not found"), { status: 404 });
      if (normalized) addAlias(site.id, normalized);
      return opened("confirmed", userId, site);
    }
    if (!normalized) throw Object.assign(new Error("Enter the site name"), { status: 400 });

    const exact = findExact(normalized);
    if (exact) return opened("exact", userId, toSite(exact));
    if (!input.createNew) {
      const candidates = candidatesFor(userId, normalized);
      if (candidates.length) return { match: "suggest", candidates };
    }
    return opened("new", userId, createSite(name, normalized, userId));
  });
}

function opened(match: "exact" | "new" | "confirmed", userId: string, site: Site): ResolveResult {
  const session = sessionAt(userId, site);
  touchSession(session.id);
  return { match, site, session, resumed: session.messageCount > 0, messages: listMessages(session.id, { limit: 20 }) };
}

/** Sites for the picker: the user's own sites first (most recent), then others whose name matches q. */
export function searchSites(userId: string, q: string, limit = 20) {
  const normalized = normalizeSiteName(q);
  const mine = db
    .prepare(`SELECT t.*, s.id AS session_id, s.last_active_at FROM sessions s JOIN sites t ON t.id = s.site_id WHERE s.user_id = ? ORDER BY s.last_active_at DESC`)
    .all(userId) as (SiteRow & { session_id: string; last_active_at: string })[];
  const mineIds = new Set(mine.map((r) => r.id));
  const others = normalized ? (db.prepare(`SELECT * FROM sites`).all() as SiteRow[]).filter((r) => !mineIds.has(r.id)) : [];
  const score = (r: SiteRow) => (normalized ? Math.max(r.normalized_name.includes(normalized) ? 0.9 : 0, siteSimilarity(normalized, r.normalized_name)) : 1);
  const out = [
    ...mine.map((r) => ({ ...toSite(r), visited: true, lastActiveAt: r.last_active_at, score: score(r) })),
    ...others.map((r) => ({ ...toSite(r), visited: false, lastActiveAt: null as string | null, score: score(r) })),
  ].filter((r) => r.score >= (normalized ? 0.4 : 0));
  if (normalized) out.sort((a, b) => b.score - a.score || Number(b.visited) - Number(a.visited));
  return out.slice(0, limit).map(({ score: _s, ...r }) => r);
}

// ---------- sessions ----------

export function listSessions(userId: string): Session[] {
  return (db.prepare(`${SESSION_SELECT} WHERE s.user_id = ? ORDER BY s.last_active_at DESC`).all(userId) as SessionRow[]).map(toSession);
}

/** The session, only if it belongs to this user. */
export function getSession(userId: string, sessionId: string): Session | undefined {
  const r = db.prepare(`${SESSION_SELECT} WHERE s.id = ? AND s.user_id = ?`).get(sessionId, userId) as SessionRow | undefined;
  return r && toSession(r);
}

export function touchSession(sessionId: string) {
  db.prepare(`UPDATE sessions SET last_active_at = ? WHERE id = ?`).run(new Date().toISOString(), sessionId);
}

/** Pick the manual a session is answered from. The first manual chosen at a site becomes that site's default for everyone. */
export function setSessionDoc(session: Session, docId: string | null) {
  db.prepare(`UPDATE sessions SET doc_id = ? WHERE id = ?`).run(docId, session.id);
  if (docId) db.prepare(`UPDATE sites SET doc_id = ? WHERE id = ? AND doc_id IS NULL`).run(docId, session.siteId);
}

/** Messages oldest first. `before` (a seq number) pages backwards through older messages. */
export function listMessages(sessionId: string, { before, limit = 50 }: { before?: number; limit?: number } = {}): Message[] {
  const rows = (
    before
      ? db.prepare(`SELECT * FROM messages WHERE session_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?`).all(sessionId, before, limit)
      : db.prepare(`SELECT * FROM messages WHERE session_id = ? ORDER BY seq DESC LIMIT ?`).all(sessionId, limit)
  ) as MessageRow[];
  return rows.reverse().map(toMessage);
}

export function appendMessages(sessionId: string, msgs: Omit<Message, "seq">[]): Message[] {
  return tx(() => {
    const { last } = db.prepare(`SELECT COALESCE(MAX(seq), 0) AS last FROM messages WHERE session_id = ?`).get(sessionId) as { last: number };
    const insert = db.prepare(`INSERT INTO messages (id, session_id, seq, role, content, lang, sources, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    const out = msgs.map((m, i) => {
      const seq = last + i + 1;
      insert.run(m.id, sessionId, seq, m.role, m.content, m.lang, m.sources?.length ? JSON.stringify(m.sources) : null, m.createdAt);
      return { ...m, seq };
    });
    db.prepare(`UPDATE sessions SET last_active_at = ? WHERE id = ?`).run(msgs[msgs.length - 1]?.createdAt ?? new Date().toISOString(), sessionId);
    return out;
  });
}
