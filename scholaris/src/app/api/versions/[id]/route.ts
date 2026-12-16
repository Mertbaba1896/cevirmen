import { handler, HttpError, json, type RouteCtx } from "@/lib/http";
import { getVersion } from "@/lib/repo";

export const GET = handler("versions.get", async (_req: Request, ctx: RouteCtx<{ id: string }>) => {
  const version = getVersion((await ctx.params).id);
  if (!version) throw new HttpError(404, "Version not found.", "not_found");
  return json({ version });
});
