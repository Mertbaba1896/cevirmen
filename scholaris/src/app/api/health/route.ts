import { authEnabled } from "@/lib/auth";
import { config } from "@/lib/config";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Configuration status for the UI. Never returns secret values. */
export async function GET() {
  return json({
    ok: true,
    credentialConfigured: config.credentialConfigured,
    model: config.model,
    reviewModel: config.reviewModel,
    serverFallbacks: config.serverFallbacks,
    maxChars: config.maxChars,
    maxUploadBytes: config.maxUploadBytes,
    authEnabled: authEnabled(),
  });
}
