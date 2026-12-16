/**
 * Optional access gate. When SCHOLARIS_ACCESS_PASSWORD is set, every page and
 * API route requires a session cookie signed with SCHOLARIS_SESSION_SECRET.
 * Uses Web Crypto only, so it runs in the proxy as well as in route handlers.
 */
export const SESSION_COOKIE = "scholaris_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 14;

const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  let bin = "";
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function authEnabled(): boolean {
  return Boolean(process.env.SCHOLARIS_ACCESS_PASSWORD);
}

function secret(): string {
  const s = process.env.SCHOLARIS_SESSION_SECRET ?? "";
  if (s.length < 32) throw new Error("SCHOLARIS_SESSION_SECRET must be at least 32 characters when a password is set.");
  return s;
}

export async function createSessionToken(): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SEC;
  const payload = `v1.${exp}`;
  return `${payload}.${await hmac(secret(), payload)}`;
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  try {
    return timingSafeEqual(parts[2], await hmac(secret(), `${parts[0]}.${parts[1]}`));
  } catch {
    return false;
  }
}

export async function passwordMatches(candidate: string): Promise<boolean> {
  const expected = process.env.SCHOLARIS_ACCESS_PASSWORD ?? "";
  if (!expected) return false;
  // Compare HMACs so timing does not depend on the password's content or length.
  const k = "scholaris-password-compare";
  return timingSafeEqual(await hmac(k, candidate), await hmac(k, expected));
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production" && process.env.SCHOLARIS_INSECURE_COOKIE !== "true",
  path: "/",
  maxAge: MAX_AGE_SEC,
};
