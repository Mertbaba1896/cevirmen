import { handler, HttpError, json, type RouteCtx } from "@/lib/http";
import { getDocument, listRuns } from "@/lib/repo";

export const GET = handler("runs.byDocument", async (_req: Request, ctx: RouteCtx<{ id: string }>) => {
  const { id } = await ctx.params;
  if (!getDocument(id)) throw new HttpError(404, "Document not found.", "not_found");
  return json({ runs: listRuns(id) });
});
