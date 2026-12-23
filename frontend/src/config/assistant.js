// The AI property assistant's connection to the backend, the conversation
// kept for this browser tab, and the reader for its replies.
import { getApiUrl } from "./api";
import { getToken } from "./auth";

export const SUGGESTIONS = [
  "Flats for rent under $1,500",
  "Houses for sale with parking",
  "EMI on a $300,000 home?",
  "Which areas have listings?",
];

export const MAX_QUESTION = 1000;
// Latest messages sent with each question (the server reads at most 12).
const MAX_SENT = 12;
// Messages kept when the page reloads, for this tab only.
const STORE_KEY = "assistantChat";
const MAX_STORED = 30;

export const loadChat = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY));
    return Array.isArray(saved) ? saved.filter((m) => m && typeof m.content === "string") : [];
  } catch {
    return [];
  }
};

export const saveChat = (messages) => {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-MAX_STORED)));
  } catch {
    // Storage is full or blocked: the chat just won't survive a reload.
  }
};

// Sends the conversation (text messages ending with the question) and calls
// onEvent for each event of the streamed answer: status, text, rewind,
// refusal, properties (see Backend/utils/assistant.js). Resolves when the
// answer is complete. Rejects with a message for the visitor, or with an
// AbortError when `signal` stops it.
export const askAssistant = async (messages, { signal, onEvent }) => {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const body = JSON.stringify({
    messages: messages.slice(-MAX_SENT).map(({ role, content }) => ({ role, content })),
  });

  let res;
  try {
    res = await fetch(getApiUrl("/api/assistant/chat"), { method: "POST", headers, body, signal });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("Could not reach the server. Please try again.");
  }
  // Problems with the request itself come back as the usual JSON reply.
  if (!res.headers.get("content-type")?.includes("ndjson")) {
    const reply = await res.json().catch(() => null);
    throw new Error(reply?.message || "The assistant could not answer right now. Please try again.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  const handle = (line) => {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.type === "error") throw Object.assign(new Error(event.message), { fromServer: true });
    if (event.type === "done") finished = true;
    else onEvent(event);
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop();
      lines.forEach(handle);
    }
    handle(buffer + decoder.decode());
  } catch (err) {
    if (signal?.aborted || err.fromServer) throw err;
    throw new Error("The connection was lost. Please try again.");
  }
  if (!finished) throw new Error("The answer was cut off. Please try again.");
};

// The few Markdown features the assistant is told to use: paragraphs,
// "- " and "1. " lists, **bold** and [links](/path). Returns blocks of
//   { type: "p", parts } | { type: "ul" | "ol", items: [parts] }
// where parts are { type: "text" | "bold" | "br", text } and
// { type: "link", text, href }. Nothing is ever turned into HTML.
const INLINE = /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*/g;

const inlineParts = (text) => {
  const parts = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > last) parts.push({ type: "text", text: text.slice(last, match.index) });
    if (match[1] !== undefined) parts.push({ type: "link", text: match[1], href: match[2] });
    else parts.push({ type: "bold", text: match[3] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts;
};

const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;

export const parseReply = (text) => {
  const blocks = [];
  let paragraph = null;
  for (const line of text.split("\n")) {
    const kind = BULLET.test(line) ? "ul" : NUMBERED.test(line) ? "ol" : null;
    if (kind) {
      paragraph = null;
      const item = inlineParts(line.replace(kind === "ul" ? BULLET : NUMBERED, ""));
      const previous = blocks.at(-1);
      if (previous?.type === kind) previous.items.push(item);
      else blocks.push({ type: kind, items: [item] });
    } else if (!line.trim()) {
      paragraph = null;
    } else if (paragraph) {
      paragraph.parts.push({ type: "br" }, ...inlineParts(line));
    } else {
      paragraph = { type: "p", parts: inlineParts(line) };
      blocks.push(paragraph);
    }
  }
  return blocks;
};

// Links inside the site open in the app; other web links in a new tab;
// anything else (javascript:, data:, ...) is shown as plain text.
export const linkKind = (href) => {
  if (/^\/(?!\/)/.test(href)) return "internal";
  if (/^https?:\/\//i.test(href)) return "external";
  return "none";
};
