// The Claude API settings the site's AI features share: the property
// assistant (assistant.js), the explanations of price estimates
// (priceEstimate.js) and the home planner (homePlanner.js).
//
// Settings (Backend/.env):
//   ANTHROPIC_API_KEY  turns the AI features on (or ANTHROPIC_AUTH_TOKEN)
//   ASSISTANT_ENABLED  "true" for other credentials, such as an
//                      `ant auth login` profile; "false" turns them off
//   ASSISTANT_MODEL    default claude-opus-5-5; claude-haiku-5-5 costs
//                      far less per question
//   ASSISTANT_EFFORT   low (default) | medium | high: more thinks longer,
//                      costs more and answers more slowly
import Anthropic from "@anthropic-ai/sdk";

export const MODEL = process.env.ASSISTANT_MODEL?.trim() || "claude-opus-5-5";
// Models whose declined requests the API can finish with a fallback model.
// Others, such as Claude Haiku 5.5, reject the setting.
const FALLBACK_MODELS = ["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"];
export const fallbackSettings = FALLBACK_MODELS.includes(MODEL)
  ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
  : {};
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
export const EFFORT = EFFORTS.includes(process.env.ASSISTANT_EFFORT?.trim()) ? process.env.ASSISTANT_EFFORT.trim() : "low";
// Thinking counts towards this limit as well as the reply.
export const MAX_TOKENS = 16000;

export const assistantEnabled = () => {
  const flag = process.env.ASSISTANT_ENABLED?.trim().toLowerCase();
  if (flag === "false") return false;
  if (flag === "true") return true;
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());
};

// Created on first use. Reads ANTHROPIC_API_KEY (and ANTHROPIC_BASE_URL,
// which the tests point at a fake API) from the environment.
let client;
export const getClient = () => (client ??= new Anthropic({ timeout: 90_000 }));
