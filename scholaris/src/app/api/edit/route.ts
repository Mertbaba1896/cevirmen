import { randomUUID } from "node:crypto";
import { config } from "@/lib/config";
import { handler, HttpError, parseJson } from "@/lib/http";
import { errorFields, log } from "@/lib/logger";
import { PipelineError, runEdit } from "@/lib/pipeline";
import { clientKey, rateLimit } from "@/lib/ratelimit";
import type { EditStreamEvent } from "@/lib/types";
import { EditRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const maxDuration = 900;

/**
 * Runs an edit and streams progress as NDJSON (one EditStreamEvent per line).
 * The final line is either {type:"done", run} or {type:"error", …}.
 */
export const POST = handler("edit", async (req: Request) => {
  const limited = rateLimit(`edit:${clientKey(req)}`, config.editsPerMinute);
  if (!limited.ok) throw new HttpError(429, `Too many edit requests. Try again in ${limited.retryAfterSec}s.`, "rate_limited");
  const input = await parseJson(req, EditRequestSchema);
  if (input.text.length > config.maxChars) {
    throw new HttpError(413, `The text exceeds the ${config.maxChars.toLocaleString()}-character limit per edit. Edit it in sections.`, "too_long");
  }
  const requestId = randomUUID();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: EditStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* client went away; the run still completes and is saved */
        }
      };
      try {
        const run = await runEdit(input, emit, requestId);
        emit({ type: "done", run });
      } catch (err) {
        if (err instanceof PipelineError) {
          emit({ type: "error", code: err.code, message: err.message, requestId });
        } else {
          log.error("edit.unhandled", { requestId, ...errorFields(err) });
          emit({ type: "error", code: "internal", message: "The edit failed unexpectedly.", requestId });
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Request-Id": requestId },
  });
});
