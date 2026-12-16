import "server-only";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { errorFields, log } from "./logger";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = "bad_request") {
    super(message);
  }
}

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function parseJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new HttpError(400, `Invalid request: ${first.path.join(".") || "body"} — ${first.message}`, "validation");
  }
  return parsed.data;
}

/** Wraps a route handler: consistent error shape, request id, no internal details leaked. */
export function handler<A extends unknown[]>(name: string, fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const requestId = randomUUID();
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: err.message, code: err.code, requestId }, err.status);
      }
      log.error("route.error", { route: name, requestId, ...errorFields(err) });
      return json({ error: "Internal server error.", code: "internal", requestId }, 500);
    }
  };
}

export type RouteCtx<P extends Record<string, string>> = { params: Promise<P> };
