import { handler, HttpError, json, parseJson, type RouteCtx } from "@/lib/http";
import { getDocument, getRun, insertVersion, listVersions, updateDocument } from "@/lib/repo";
import { CreateVersionSchema } from "@/lib/validation";

type Ctx = RouteCtx<{ id: string }>;

export const GET = handler("versions.list", async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  if (!getDocument(id)) throw new HttpError(404, "Document not found.", "not_found");
  return json({ versions: listVersions(id) });
});

/** Stores a new immutable version and makes it the document's working text. */
export const POST = handler("versions.create", async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = await parseJson(req, CreateVersionSchema);
  if (!getDocument(id)) throw new HttpError(404, "Document not found.", "not_found");
  if (body.runId) {
    const run = getRun(body.runId);
    if (!run || run.documentId !== id) throw new HttpError(400, "Run does not belong to this document.");
  }
  const label = body.label ?? (body.kind === "merged" ? "Reviewed changes applied" : body.kind === "import" ? "Imported file" : "Manual snapshot");
  const version = insertVersion(id, body.kind, body.text, label, body.runId ?? null);
  const document = updateDocument(id, { draftText: body.text });
  return json({ version, document }, 201);
});
