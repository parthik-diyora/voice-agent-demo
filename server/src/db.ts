// SQLite database for the mobile SDK (/api/v1): users, sites, sessions and their messages.
// Uses Node's built-in node:sqlite, so nothing native has to be compiled on the server.
// The web app's own documents and conversations stay in the JSON store (store.ts).
import path from "node:path";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

fs.mkdirSync(config.dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(config.dataDir, "app.db"));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

// Each entry runs once, in order; user_version records how many have run.
const migrations: string[] = [
  `
  CREATE TABLE users (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    phone          TEXT,
    -- phone when given, else the normalized name: how a returning user is recognized.
    identity_key   TEXT NOT NULL UNIQUE,
    preferred_lang TEXT,
    created_at     TEXT NOT NULL,
    last_login_at  TEXT NOT NULL
  );

  CREATE TABLE refresh_tokens (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    device_id   TEXT,
    created_at  TEXT NOT NULL,
    expires_at  TEXT NOT NULL,
    revoked_at  TEXT,
    replaced_by TEXT
  );
  CREATE INDEX refresh_tokens_user ON refresh_tokens(user_id);

  -- Sites (buildings) are shared by the whole organization.
  CREATE TABLE sites (
    id              TEXT PRIMARY KEY,
    display_name    TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    doc_id          TEXT,
    facts           TEXT NOT NULL DEFAULT '{}',
    created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL
  );

  -- Other spellings that were confirmed to mean the same site.
  CREATE TABLE site_aliases (
    alias_normalized TEXT PRIMARY KEY,
    site_id          TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE
  );

  -- One conversation per user per site: entering the site again resumes it.
  CREATE TABLE sessions (
    id             TEXT PRIMARY KEY,
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    site_id        TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    doc_id         TEXT,
    summary        TEXT NOT NULL DEFAULT '',
    facts          TEXT NOT NULL DEFAULT '{}',
    created_at     TEXT NOT NULL,
    last_active_at TEXT NOT NULL,
    UNIQUE (user_id, site_id)
  );
  CREATE INDEX sessions_user ON sessions(user_id, last_active_at);

  CREATE TABLE messages (
    id         TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    seq        INTEGER NOT NULL,
    role       TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content    TEXT NOT NULL,
    lang       TEXT NOT NULL,
    sources    TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (session_id, seq)
  );
  `,
];

const current = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
for (let v = current; v < migrations.length; v++) {
  db.exec("BEGIN");
  try {
    db.exec(migrations[v]);
    db.exec(`PRAGMA user_version = ${v + 1}`);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/** Run fn inside one transaction. */
export function tx<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
