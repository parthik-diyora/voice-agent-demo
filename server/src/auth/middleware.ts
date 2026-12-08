import type { RequestHandler } from "express";
import { verifyAccessToken } from "./tokens.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by requireUser on /api/v1 routes. */
      user?: { id: string; name: string };
    }
  }
}

/** Requires "Authorization: Bearer <access token>". */
export const requireUser: RequestHandler = (req, res, next) => {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  const claims = m ? verifyAccessToken(m[1].trim()) : null;
  if (!claims) return res.status(401).json({ error: "Not signed in or the token expired", code: "unauthorized" });
  req.user = { id: claims.sub, name: claims.name };
  next();
};

/** Small in-memory limiter (one server process): at most `max` requests per key per window. */
export function rateLimit({ windowMs, max }: { windowMs: number; max: number }): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (++h.count > max) {
      res.setHeader("Retry-After", Math.ceil((h.resetAt - now) / 1000));
      return res.status(429).json({ error: "Too many attempts. Try again later.", code: "rate_limited" });
    }
    next();
  };
}
