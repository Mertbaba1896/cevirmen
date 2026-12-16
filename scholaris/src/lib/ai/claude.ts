import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { config } from "../config";
import { log } from "../logger";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export class AiError extends Error {
  constructor(
    public code: "not_configured" | "refusal" | "truncated" | "invalid_output" | "rate_limited" | "overloaded" | "api_error" | "connection",
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Credentials are resolved by the SDK from the server environment
  // (ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an `ant auth login` profile).
  client ??= new Anthropic({ maxRetries: 2, timeout: 15 * 60 * 1000 });
  return client;
}

/** Test hook: drop the cached client so env changes take effect. */
export function resetClient() {
  client = null;
}

export interface StructuredCallOptions<T> {
  model: string;
  system: string;
  user: string;
  jsonSchema: Record<string, unknown>;
  schema: z.ZodType<T>;
  effort: Effort;
  maxTokens?: number;
  label: string;
}

export interface StructuredCallResult<T> {
  data: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/**
 * One streamed Messages API call constrained to a JSON schema, validated with
 * zod. Retries once if the output does not validate.
 */
export async function structuredCall<T>(opts: StructuredCallOptions<T>): Promise<StructuredCallResult<T>> {
  let inputTokens = 0;
  let outputTokens = 0;
  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const message = await send(opts);
    inputTokens += message.usage.input_tokens + (message.usage.cache_read_input_tokens ?? 0) + (message.usage.cache_creation_input_tokens ?? 0);
    outputTokens += message.usage.output_tokens;

    if (message.stop_reason === "refusal") {
      throw new AiError("refusal", "The model declined to process this text. No changes were made.");
    }
    if (message.stop_reason === "max_tokens") {
      throw new AiError("truncated", "The response was cut off because the text is too long for a single pass. Edit the document in smaller sections.");
    }
    const text = message.content
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      lastProblem = "response was not valid JSON";
      log.warn("ai.invalid_json", { label: opts.label, attempt, length: text.length });
      continue;
    }
    const parsed = opts.schema.safeParse(json);
    if (parsed.success) {
      return { data: parsed.data, model: message.model, inputTokens, outputTokens };
    }
    lastProblem = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    log.warn("ai.schema_mismatch", { label: opts.label, attempt, problem: lastProblem });
  }
  throw new AiError("invalid_output", `The model returned an invalid result (${lastProblem}). Please try again.`);
}

type MinimalMessage = {
  model: string;
  stop_reason: string | null;
  content: Array<{ type: string; text?: string }>;
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
};

async function send<T>(opts: StructuredCallOptions<T>): Promise<MinimalMessage> {
  const c = getClient();
  const base = {
    model: opts.model,
    max_tokens: opts.maxTokens ?? 64000,
    thinking: { type: "adaptive" as const },
    system: [{ type: "text" as const, text: opts.system, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: opts.user }],
    output_config: {
      effort: opts.effort,
      format: { type: "json_schema" as const, schema: opts.jsonSchema },
    },
  };
  const started = Date.now();
  try {
    let message: MinimalMessage;
    if (config.serverFallbacks) {
      // Server-side refusal fallback: if a safety classifier declines, the API
      // re-runs the same request on a fallback model within the same call.
      const stream = c.beta.messages.stream({
        ...base,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      message = (await stream.finalMessage()) as unknown as MinimalMessage;
    } else {
      const stream = c.messages.stream(base);
      message = (await stream.finalMessage()) as unknown as MinimalMessage;
    }
    log.info("ai.call", {
      label: opts.label,
      model: message.model,
      stop: message.stop_reason,
      in: message.usage.input_tokens,
      out: message.usage.output_tokens,
      cacheRead: message.usage.cache_read_input_tokens ?? 0,
      ms: Date.now() - started,
    });
    return message;
  } catch (err) {
    throw toAiError(err);
  }
}

function toAiError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new AiError("not_configured", "The Claude API rejected the credentials. Check ANTHROPIC_API_KEY on the server.");
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new AiError("rate_limited", "The Claude API rate limit was reached. Please wait a moment and try again.");
  }
  if (err instanceof Anthropic.InternalServerError) {
    return new AiError("overloaded", "The Claude API is temporarily unavailable. Please try again shortly.");
  }
  if (err instanceof Anthropic.BadRequestError) {
    log.error("ai.bad_request", { message: err.message.slice(0, 500) });
    return new AiError("api_error", "The Claude API rejected the request. Check the model configuration (SCHOLARIS_MODEL).");
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new AiError("connection", "Could not reach the Claude API. Check the server's network connection.");
  }
  if (err instanceof Anthropic.APIError) {
    return new AiError("api_error", `The Claude API returned an error (${err.status ?? "unknown"}).`);
  }
  if (err instanceof Error && /credentials|api key|apiKey|authentication/i.test(err.message)) {
    return new AiError("not_configured", "No Claude API credentials are configured on the server. Set ANTHROPIC_API_KEY.");
  }
  return new AiError("api_error", "Unexpected error while calling the Claude API.");
}
