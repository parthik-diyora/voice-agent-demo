// Keeps the user's tokens: loads them at start, refreshes the access token shortly before it
// expires, saves every change, and tells listeners when the user signs in or out.
import { DocVoiceError } from "./errors.js";
import type { TokenStorage } from "./storage.js";
import type { AuthSession, User } from "./types.js";

export type AuthState = { status: "signed_in"; user: User } | { status: "signed_out" };
export type AuthListener = (state: AuthState) => void;

/** Refresh this long before the access token expires, so a request never carries an expired one. */
const EARLY_MS = 60_000;

export class TokenManager {
  private session: AuthSession | null = null;
  private loaded: Promise<void> | null = null;
  private refreshing: Promise<AuthSession> | null = null;
  private listeners = new Set<AuthListener>();

  constructor(
    private storage: TokenStorage,
    private key: string,
    /** Calls POST /auth/refresh. Throws DocVoiceError. */
    private refreshCall: (refreshToken: string) => Promise<AuthSession>,
  ) {}

  /** Load the saved sign-in once. Safe to call many times. */
  load(): Promise<void> {
    this.loaded ??= (async () => {
      try {
        const raw = await this.storage.getItem(this.key);
        const saved = raw ? (JSON.parse(raw) as AuthSession) : null;
        if (saved?.refreshToken && saved.refreshTokenExpiresAt > Date.now()) this.session = saved;
        else if (raw) await this.storage.removeItem(this.key);
      } catch {
        this.session = null;
      }
    })();
    return this.loaded;
  }

  /** The current refresh token, for signing out on the server. */
  get refreshToken(): string | null {
    return this.session?.refreshToken ?? null;
  }

  get user(): User | null {
    return this.session?.user ?? null;
  }

  get state(): AuthState {
    return this.session ? { status: "signed_in", user: this.session.user } : { status: "signed_out" };
  }

  onChange(listener: AuthListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async set(session: AuthSession): Promise<void> {
    await this.load();
    this.session = session;
    await this.storage.setItem(this.key, JSON.stringify(session));
    this.emit();
  }

  async clear(): Promise<void> {
    await this.load();
    const had = !!this.session;
    this.session = null;
    this.refreshing = null;
    await this.storage.removeItem(this.key);
    if (had) this.emit();
  }

  /** Update the stored user (after PATCH /me) without touching the tokens. */
  async setUser(user: User): Promise<void> {
    if (!this.session) return;
    await this.set({ ...this.session, user });
  }

  /** A valid access token, refreshed first if it is about to expire. */
  async accessToken(): Promise<string> {
    await this.load();
    const s = this.session;
    if (!s) throw new DocVoiceError("Not signed in", 401, "signed_out");
    if (s.accessTokenExpiresAt - EARLY_MS > Date.now()) return s.accessToken;
    return (await this.refresh()).accessToken;
  }

  /**
   * Swap the refresh token for new tokens. Concurrent callers share one request: the server
   * replaces the refresh token on every use and treats a second use as theft.
   */
  refresh(): Promise<AuthSession> {
    this.refreshing ??= (async () => {
      await this.load();
      const s = this.session;
      if (!s) throw new DocVoiceError("Not signed in", 401, "signed_out");
      try {
        const next = await this.refreshCall(s.refreshToken);
        await this.set(next);
        return next;
      } catch (e) {
        // Rejected by the server: the user has to sign in again. Offline: keep the tokens.
        if (e instanceof DocVoiceError && e.status === 401) {
          await this.clear();
          throw new DocVoiceError("Please sign in again", 401, "signed_out");
        }
        throw e;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  private emit() {
    const state = this.state;
    for (const l of this.listeners) {
      try {
        l(state);
      } catch (e) {
        console.error("[docvoice] auth listener failed", e);
      }
    }
  }
}
