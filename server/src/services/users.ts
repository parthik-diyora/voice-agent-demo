import { randomUUID } from "node:crypto";
import { db } from "../db.js";

export interface User {
  id: string;
  name: string;
  phone: string | null;
  preferredLang: string | null;
  createdAt: string;
  lastLoginAt: string;
}

type Row = { id: string; name: string; phone: string | null; preferred_lang: string | null; created_at: string; last_login_at: string };
const toUser = (r: Row): User => ({
  id: r.id,
  name: r.name,
  phone: r.phone,
  preferredLang: r.preferred_lang,
  createdAt: r.created_at,
  lastLoginAt: r.last_login_at,
});

/** Digits only, keeping a leading "+"; null when there are too few digits to be a phone number. */
export function normalizePhone(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  const digits = s.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return (s.startsWith("+") ? "+" : "") + digits;
}

export const cleanName = (raw: unknown) => String(raw ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, 80);

/**
 * The same person logging in again gets the same account: matched by phone when given, else by
 * name (case and spacing ignored). Two people with the same name should therefore give a phone.
 */
export function findOrCreateUser(name: string, phone: string | null): User {
  const identity = phone ? `phone:${phone}` : `name:${name.toLowerCase()}`;
  const now = new Date().toISOString();
  const found = db.prepare(`SELECT * FROM users WHERE identity_key = ?`).get(identity) as Row | undefined;
  if (found) {
    // "ravi patel" typed again keeps "Ravi Patel"; a phone user who types a new name gets it.
    const keep = found.name.toLowerCase() === name.toLowerCase() ? found.name : name;
    db.prepare(`UPDATE users SET name = ?, last_login_at = ? WHERE id = ?`).run(keep, now, found.id);
    return toUser({ ...found, name: keep, last_login_at: now });
  }
  const id = randomUUID();
  db.prepare(
    `INSERT INTO users (id, name, phone, identity_key, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, name, phone, identity, now, now);
  return getUser(id)!;
}

export function getUser(id: string): User | undefined {
  const r = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as Row | undefined;
  return r && toUser(r);
}

export function setPreferredLang(id: string, lang: string | null) {
  db.prepare(`UPDATE users SET preferred_lang = ? WHERE id = ?`).run(lang, id);
}
