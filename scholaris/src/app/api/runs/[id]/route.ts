import { handler, HttpError, json, type RouteCtx } from "@/lib/http";
import { getRun } from "@/lib/repo";

export const GET = handler("runs.get", async (_req: Request, ctx: RouteCtx<{ id: string }>) => {
  const run = getRun((await ctx.params).id);
  if (!run) throw new HttpError(404, "Run not found.", "not_found");
  return json({ run });
});
