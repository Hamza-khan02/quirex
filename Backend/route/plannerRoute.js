// AI Home Planner (utils/homePlanner.js): a concept floor plan for an empty
// plot or flat. Logged-in visitors only, as each plan is a paid Claude call.
import express from "express";
import { AuthenticationError, PermissionDeniedError, RateLimitError, CredentialsError } from "@anthropic-ai/sdk";
import { authenticate } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { getImage } from "../utils/upload.js";
import { assistantEnabled } from "../utils/claude.js";
import { readPlanRequest, designPlan } from "../utils/homePlanner.js";

const plannerRoute = express.Router();

// The image types Claude reads.
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

const failureMessage = (err) => {
  if (err instanceof RateLimitError) return "The AI is busy right now. Please try again in a minute.";
  if (err instanceof AuthenticationError || err instanceof PermissionDeniedError || err instanceof CredentialsError) {
    return "The AI is not set up correctly on this server.";
  }
  return "The AI couldn't design this home right now. Please try again.";
};

// Multipart form (or JSON without a photo): { kind, width, depth, facing,
// floors, bedrooms, bathrooms, extras (sent once per extra), style, budget,
// vastu, notes, photo? }. Returns { plan }.
plannerRoute.post("/home-planner", authenticate, async (req, res) => {
  if (!assistantEnabled()) return send(res, 503, "The AI Home Planner is not available on this server.");
  const { request, error } = readPlanRequest(req.body ?? {});
  if (error) return send(res, 400, error);
  const photo = getImage(req, "photo");
  if (photo.error) return send(res, photo.status, photo.error);
  if (photo.file && !PHOTO_TYPES.includes(photo.file.mimetype)) {
    return send(res, 400, "The photo must be a JPG, PNG, WEBP or GIF image.");
  }

  // The visitor left the page: stop paying for the plan.
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controller.abort();
  });
  try {
    const result = await designPlan(request, photo.file, controller.signal);
    if (result.refused) return send(res, 502, "The AI declined to design this home. Please change the details and try again.");
    if (result.failed) {
      return send(res, 502, "The AI couldn't make a plan that fits. Please try again, or change the size or the rooms.");
    }
    return send(res, 200, "OK", { plan: result.plan });
  } catch (err) {
    if (controller.signal.aborted) return undefined;
    console.error("Home plan failed:", err?.message ?? err);
    return send(res, 503, failureMessage(err));
  }
});

export default plannerRoute;
