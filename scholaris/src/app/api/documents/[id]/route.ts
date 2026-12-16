import { handler, HttpError, json, parseJson, type RouteCtx } from "@/lib/http";
import { deleteDocument, getDocument, updateDocument } from "@/lib/repo";
import { UpdateDocumentSchema } from "@/lib/validation";

type Ctx = RouteCtx<{ id: string }>;

export const GET = handler("documents.get", async (_req: Request, ctx: Ctx) => {
  const doc = getDocument((await ctx.params).id);
  if (!doc) throw new HttpError(404, "Document not found.", "not_found");
  return json({ document: doc });
});

export const PATCH = handler("documents.update", async (req: Request, ctx: Ctx) => {
  const body = await parseJson(req, UpdateDocumentSchema);
  const doc = updateDocument((await ctx.params).id, body);
  if (!doc) throw new HttpError(404, "Document not found.", "not_found");
  return json({ document: doc });
});

export const DELETE = handler("documents.delete", async (_req: Request, ctx: Ctx) => {
  if (!deleteDocument((await ctx.params).id)) throw new HttpError(404, "Document not found.", "not_found");
  return json({ deleted: true });
});
