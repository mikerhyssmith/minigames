// Checks at the Worker's front door, before a request can reach a Durable Object. Pure, so they are
// unit tested (test/server/security.test.ts).
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../shared/constants';

// A room code is ROOM_CODE_LENGTH letters of ROOM_CODE_ALPHABET; anything else is turned away here,
// before it can wake a Durable Object.
export const CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

// A browser sends Origin with a WebSocket upgrade and a cross-site POST. Only this site's own pages
// (and a page on this machine, for the Vite dev server's proxy) may open a room socket or create a
// room, so a page on another site cannot use a visitor's browser to join or flood rooms. Scripts that
// send no Origin (the bots, the e2e probe) are let through: Origin is a browser control, not a secret.
export function originAllowed(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    return false;
  }
  const url = new URL(request.url);
  if (o.host === url.host) return true;
  // A Worker reached as localhost is `wrangler dev` on someone's laptop, possibly behind a tunnel
  // that rewrites the Host header (`npm run party:tunnel`): the page's Origin is then the tunnel's
  // address and can never match. The check is for the deployed site, so let these through.
  return LOCAL.has(o.hostname) || LOCAL.has(url.hostname);
}
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

// Best-effort limits per client address, kept in this isolate's memory: free, no binding, but an
// attacker spread over many isolates or addresses gets more, so Cloudflare's own limiter is asked as well
// (wrangler.jsonc, the same numbers). They slow room-code guessing and room creation floods; they are not a wall (docs/netcode.md, "Security"). A family behind one home address
// reconnecting all at once stays far below these.
const LIMITS = { create: { perMin: 20 }, connect: { perMin: 120 } } as const;
const buckets = new Map<string, { tokens: number; at: number }>();
export function allow(kind: keyof typeof LIMITS, address: string, now = Date.now()): boolean {
  const cap = LIMITS[kind].perMin;
  const key = `${kind}|${address}`;
  const b = buckets.get(key) ?? { tokens: cap, at: now };
  b.tokens = Math.min(cap, b.tokens + ((now - b.at) * cap) / 60_000);
  b.at = now;
  buckets.set(key, b);
  if (buckets.size > 10_000) buckets.clear(); // memory bound; forgetting only loosens the limit
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

export function clientAddress(request: Request): string {
  return request.headers.get('CF-Connecting-IP') ?? 'unknown';
}

