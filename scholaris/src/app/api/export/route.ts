import { contentDisposition, renderDocx, renderPdf, renderTxt } from "@/lib/export/render";
import { handler, HttpError, parseJson } from "@/lib/http";
import { ExportRequestSchema } from "@/lib/validation";

const TYPES = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
} as const;

/**
 * Accepts JSON (programmatic use) or a same-origin form POST (browser downloads:
 * lets the browser take the UTF-8 filename from Content-Disposition, which keeps
 * Turkish and German characters in file names).
 */
export const POST = handler("export", async (req: Request) => {
  let input;
  if ((req.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded")) {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin) throw new HttpError(403, "Cross-origin export is not allowed.", "forbidden");
    const form = await req.formData();
    const parsed = ExportRequestSchema.safeParse(Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])));
    if (!parsed.success) throw new HttpError(400, "Invalid export request.", "validation");
    input = parsed.data;
  } else {
    input = await parseJson(req, ExportRequestSchema);
  }
  const { title, text, format, language } = input;
  const body =
    format === "docx" ? await renderDocx(title, text, language) : format === "pdf" ? await renderPdf(title, text) : renderTxt(text);
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": TYPES[format], "Content-Disposition": contentDisposition(title, format), "Cache-Control": "no-store" },
  });
});
