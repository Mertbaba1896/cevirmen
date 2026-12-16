import { handler, json, parseJson } from "@/lib/http";
import { createDocument, listDocuments } from "@/lib/repo";
import { CreateDocumentSchema } from "@/lib/validation";

export const GET = handler("documents.list", async () => json({ documents: listDocuments() }));

export const POST = handler("documents.create", async (req: Request) => {
  const body = await parseJson(req, CreateDocumentSchema);
  return json({ document: createDocument(body) }, 201);
});
