import express from "express";
import { AuthenticationError, PermissionDeniedError, RateLimitError, CredentialsError } from "@anthropic-ai/sdk";
import { optionalAuth } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { str } from "../utils/validate.js";
import { assistantEnabled } from "../utils/claude.js";
import { runAssistant } from "../utils/assistant.js";

const assistantRoute = express.Router();

// Messages of a conversation the assistant reads (older ones are dropped).
// Together with the lengths below, this caps what one question costs.
const MAX_MESSAGES = 12;
const MAX_QUESTION = 1000;
// The assistant's own earlier replies, as the browser sends them back.
const MAX_REPLY = 4000;

// Reads { messages: [{ role: "user" | "assistant", content }] }. Returns
// { history } or { error }. Only text is accepted, so a browser can never
// send tool results or other content of its own.
const readHistory = (messages) => {
  if (!Array.isArray(messages) || messages.length === 0) return { error: "Send the conversation as a list of messages." };
  const history = [];
  for (const message of messages.slice(-MAX_MESSAGES)) {
    const role = message?.role;
    const content = str(message?.content);
    if (role === "user") {
      if (!content) return { error: "A message cannot be empty." };
      if (content.length > MAX_QUESTION) return { error: `A message can be at most ${MAX_QUESTION} characters.` };
      history.push({ role, content });
    } else if (role === "assistant") {
      // A reply that failed has no text; the conversation goes on without it.
      if (content) history.push({ role, content: content.slice(0, MAX_REPLY) });
    } else {
      return { error: 'Each message needs a role of "user" or "assistant".' };
    }
  }
  // The conversation starts with the visitor and ends with their question.
  while (history[0]?.role === "assistant") history.shift();
  if (history.at(-1)?.role !== "user") return { error: "The last message must be your question." };
  return { history };
};

const failureMessage = (err) => {
  if (err instanceof RateLimitError) return "The assistant is busy right now. Please try again in a minute.";
  if (err instanceof AuthenticationError || err instanceof PermissionDeniedError || err instanceof CredentialsError) {
    return "The AI assistant is not set up correctly on this server.";
  }
  return "The assistant could not answer right now. Please try again.";
};

// Public: whether the chat window should be shown.
assistantRoute.get("/assistant/status", (req, res) =>
  send(res, 200, "OK", { enabled: assistantEnabled() })
);

// Public (signed-in visitors get answers that know it): ask the assistant.
// Errors in the request get the usual JSON reply. Otherwise the answer
// streams back as newline-delimited JSON events (see runAssistant), ending
// with { type: "done" } or { type: "error", message }.
assistantRoute.post("/assistant/chat", optionalAuth, async (req, res) => {
  if (!assistantEnabled()) return send(res, 503, "The AI assistant is not available on this server.");
  const { history, error } = readHistory(req.body?.messages);
  if (error) return send(res, 400, error);

  res.status(200);
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  // Stops proxies such as nginx from holding the stream back.
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  // The visitor closed the chat or the page: stop paying for the answer.
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controller.abort();
  });
  const emit = (event) => {
    if (!res.writableEnded && !controller.signal.aborted) res.write(`${JSON.stringify(event)}\n`);
  };

  try {
    await runAssistant({ history, user: req.user, signal: controller.signal, emit });
    emit({ type: "done" });
  } catch (err) {
    if (!controller.signal.aborted) {
      console.error("AI assistant failed:", err?.message ?? err);
      emit({ type: "error", message: failureMessage(err) });
    }
  }
  res.end();
});

export default assistantRoute;
