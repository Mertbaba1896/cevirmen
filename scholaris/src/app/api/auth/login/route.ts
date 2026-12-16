import { z } from "zod";
import { authEnabled, createSessionToken, passwordMatches, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { handler, HttpError, json, parseJson } from "@/lib/http";
import { clientKey, rateLimit } from "@/lib/ratelimit";

export const POST = handler("auth.login", async (req: Request) => {
  if (!authEnabled()) return json({ ok: true });
  const limited = rateLimit(`login:${clientKey(req)}`, 10, 5 * 60_000);
  if (!limited.ok) throw new HttpError(429, "Too many attempts. Try again later.", "rate_limited");
  const { password } = await parseJson(req, z.object({ password: z.string().max(500) }));
  if (!(await passwordMatches(password))) throw new HttpError(401, "Incorrect password.", "unauthorized");
  const res = json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(), sessionCookieOptions);
  return res;
});
