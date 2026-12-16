// A local stand-in for the Anthropic Messages API used by tests and the
// browser end-to-end check. It speaks the real wire protocol (JSON and SSE
// streaming), so the application exercises its actual SDK code path.
// It is never used by the application itself.
import http from "node:http";

/**
 * @param {(body: any, headers: http.IncomingHttpHeaders) => { json?: any, text?: string, stop_reason?: string, status?: number, error?: any }} handler
 */
export function startMockAnthropic(handler, port = 0) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "not found" } }));
        return;
      }
      const body = JSON.parse(raw || "{}");
      requests.push({ url: req.url, headers: req.headers, body });
      const out = handler(body, req.headers);
      if (out.status && out.status >= 400) {
        res.writeHead(out.status, { "content-type": "application/json", "request-id": "req_mock" });
        res.end(JSON.stringify({ type: "error", error: out.error ?? { type: "api_error", message: "mock error" } }));
        return;
      }
      const text = out.text ?? JSON.stringify(out.json);
      const stop = out.stop_reason ?? "end_turn";
      const message = {
        id: "msg_mock_" + requests.length,
        type: "message",
        role: "assistant",
        model: body.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: Math.ceil(raw.length / 4), output_tokens: 1 },
      };
      if (!body.stream) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ...message, content: [{ type: "text", text }], stop_reason: stop, usage: { ...message.usage, output_tokens: Math.ceil(text.length / 4) } }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      send("message_start", { type: "message_start", message });
      send("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } });
      send("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "sig_mock" } });
      send("content_block_stop", { type: "content_block_stop", index: 0 });
      send("content_block_start", { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } });
      for (let i = 0; i < text.length; i += 400) {
        send("content_block_delta", { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: text.slice(i, i + 400) } });
      }
      send("content_block_stop", { type: "content_block_stop", index: 1 });
      send("message_delta", { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: Math.ceil(text.length / 4) } });
      send("message_stop", { type: "message_stop" });
      res.end();
    });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => {
      const { port: p } = server.address();
      resolve({ url: `http://127.0.0.1:${p}`, requests, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

/** Extracts the <document> text from an editor request. */
export function documentOf(body) {
  const content = body.messages?.[0]?.content ?? "";
  const m = /<document>\n([\s\S]*)\n<\/document>/.exec(content);
  return m ? m[1] : "";
}

export function isReviewer(body) {
  const sys = Array.isArray(body.system) ? body.system.map((b) => b.text).join("") : String(body.system ?? "");
  return sys.includes("quality-assurance reviewer");
}
