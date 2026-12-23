// A stand-in for the Claude Messages API, used by the assistant's API and
// browser tests. The server's SDK is pointed at it with ANTHROPIC_BASE_URL,
// so no API key, network or money is needed.
//
// Each request is answered by the next scripted reply (fake.script(...)).
// A reply is a function of the request body that returns one of:
//   { content: [blocks], stop_reason }   streamed back like the real API
//   { status, errorType, message }       an API error
//   { hang: true }                       starts a reply and never finishes it;
//                                        fake.hanging / fake.cancelled count
//                                        these and the ones the caller closed
// Helpers below build the common replies. Every request is recorded in
// fake.requests as { path, headers, body }.
import http from "node:http";

export const text = (value) => ({ content: [{ type: "text", text: value }], stop_reason: "end_turn" });

let nextToolId = 0;
export const toolUse = (name, input) => ({ type: "tool_use", id: `toolu_fake_${++nextToolId}`, name, input });

// A reply that calls tools: callTools(["search_properties", {...}], ...)
export const callTools = (...calls) => ({
  content: calls.map(([name, input]) => toolUse(name, input)),
  stop_reason: "tool_use",
});

// The tool_result blocks the last request sent back, parsed, by tool name.
export const toolResults = (body) => {
  const calls = new Map();
  for (const message of body.messages) {
    if (message.role !== "assistant" || !Array.isArray(message.content)) continue;
    for (const block of message.content) if (block.type === "tool_use") calls.set(block.id, block.name);
  }
  const last = body.messages.at(-1);
  return (Array.isArray(last.content) ? last.content : [])
    .filter((block) => block.type === "tool_result")
    .map((block) => {
      let data = block.content;
      try {
        data = JSON.parse(block.content);
      } catch {
        // Error results are plain text.
      }
      return { name: calls.get(block.tool_use_id), isError: Boolean(block.is_error), data };
    });
};

const pieces = (value, size) => {
  const parts = [];
  for (let i = 0; i < value.length; i += size) parts.push(value.slice(i, i + size));
  return parts.length ? parts : [""];
};

const streamMessage = (res, body, { content, stop_reason: stopReason }) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  send("message_start", {
    message: {
      id: `msg_fake_${Date.now()}`,
      type: "message",
      role: "assistant",
      model: body.model,
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 25, output_tokens: 1 },
    },
  });
  content.forEach((block, index) => {
    if (block.type === "text") {
      send("content_block_start", { index, content_block: { type: "text", text: "" } });
      for (const part of pieces(block.text, 12)) {
        send("content_block_delta", { index, delta: { type: "text_delta", text: part } });
      }
    } else if (block.type === "tool_use") {
      send("content_block_start", { index, content_block: { ...block, input: {} } });
      for (const part of pieces(JSON.stringify(block.input), 10)) {
        send("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: part } });
      }
    } else if (block.type === "thinking") {
      send("content_block_start", { index, content_block: { type: "thinking", thinking: "", signature: "" } });
      send("content_block_delta", { index, delta: { type: "signature_delta", signature: block.signature ?? "sig" } });
    } else {
      send("content_block_start", { index, content_block: block });
    }
    send("content_block_stop", { index });
  });
  send("message_delta", { delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 20 } });
  send("message_stop", {});
  res.end();
};

export const startFakeClaude = () =>
  new Promise((resolve) => {
    const fake = { requests: [], replies: [], hanging: 0, cancelled: 0 };
    fake.script = (...replies) => {
      fake.replies = replies;
      fake.requests = [];
    };
    const server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) {
          res.writeHead(404, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "Not found" } }));
        }
        const body = JSON.parse(raw);
        fake.requests.push({ path: req.url, headers: req.headers, body });
        const next = fake.replies.shift();
        const reply = next ? next(body) : text("(no scripted reply)");
        if (reply.hang) {
          fake.hanging += 1;
          res.on("close", () => (fake.cancelled += 1));
          res.writeHead(200, { "Content-Type": "text/event-stream" });
          return res.write(
            `event: message_start\ndata: ${JSON.stringify({
              type: "message_start",
              message: { id: "msg_slow", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } },
            })}\n\n`
          );
        }
        if (reply.status) {
          res.writeHead(reply.status, { "Content-Type": "application/json" });
          return res.end(
            JSON.stringify({ type: "error", error: { type: reply.errorType, message: reply.message } })
          );
        }
        streamMessage(res, body, reply);
      });
    });
    server.listen(0, "127.0.0.1", () => {
      fake.url = `http://127.0.0.1:${server.address().port}`;
      fake.close = () => {
        server.closeAllConnections();
        server.close();
      };
      resolve(fake);
    });
  });
