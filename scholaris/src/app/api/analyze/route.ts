import { config } from "@/lib/config";
import { handler, HttpError, json, parseJson } from "@/lib/http";
import { analyzeText } from "@/lib/text/analyze";
import { AnalyzeRequestSchema } from "@/lib/validation";

export const POST = handler("analyze", async (req: Request) => {
  const body = await parseJson(req, AnalyzeRequestSchema);
  if (body.text.length > config.maxChars * 3) throw new HttpError(413, "Text is too long to analyse.", "too_long");
  return json({ analysis: analyzeText(body.text, body.language, body.glossary) });
});
