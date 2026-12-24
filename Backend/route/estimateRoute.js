// AI Price Estimate: a fair price for a property from similar ones on the
// site (utils/priceEstimate.js), Claude's explanation of it, and a
// suggested price for the admin's property form.
import express from "express";
import { AuthenticationError, PermissionDeniedError, RateLimitError, CredentialsError } from "@anthropic-ai/sdk";
import { authenticate, requireRole } from "../middleware/auth.js";
import { propertyModel, PROPERTY_TYPES, LISTING_TYPES } from "../model/table.js";
import { send } from "../utils/http.js";
import { str, num, isObjectId } from "../utils/validate.js";
import { resolvePlace } from "../utils/locations.js";
import { assistantEnabled } from "../utils/claude.js";
import { estimatePrice, subjectOf, explainEstimate } from "../utils/priceEstimate.js";

const estimateRoute = express.Router();
const adminOnly = [authenticate, requireRole("admin")];

const findProperty = async (id) => (isObjectId(id) ? propertyModel.findById(id) : null);

const failureMessage = (err) => {
  if (err instanceof RateLimitError) return "The AI is busy right now. Please try again in a minute.";
  if (err instanceof AuthenticationError || err instanceof PermissionDeniedError || err instanceof CredentialsError) {
    return "The AI is not set up correctly on this server.";
  }
  return "The AI couldn't explain this estimate right now. Please try again.";
};

// Public: the estimate for one property (see estimatePrice), with
// `explainable`: whether Claude can explain it on this server.
estimateRoute.get("/property/:id/price-estimate", async (req, res) => {
  const property = await findProperty(req.params.id);
  if (!property) return send(res, 404, "Property not found.");
  const estimate = await estimatePrice(subjectOf(property));
  return send(res, 200, "OK", { ...estimate, explainable: estimate.available && assistantEnabled() });
});

// Public: Claude explains the estimate in a few sentences, as { text }. Each
// answer is kept for a while, so most visitors don't cost an API call.
estimateRoute.post("/property/:id/price-estimate/explain", async (req, res) => {
  if (!assistantEnabled()) return send(res, 503, "AI explanations are not available on this server.");
  const property = await findProperty(req.params.id);
  if (!property) return send(res, 404, "Property not found.");
  const estimate = await estimatePrice(subjectOf(property));
  if (!estimate.available) return send(res, 409, estimate.message);
  try {
    const { text } = await explainEstimate(property, estimate);
    if (!text) return send(res, 502, "The AI couldn't explain this estimate. The numbers above still apply.");
    return send(res, 200, "OK", { text });
  } catch (err) {
    console.error("Price estimate explanation failed:", err?.message ?? err);
    return send(res, 503, failureMessage(err));
  }
});

// Admin: a suggested price for the property form, from what is filled in so
// far: { listingType, propertyType, state, city, area, bedrooms } and
// optionally price (to compare) and excludeId (the property being edited).
estimateRoute.post("/admin-price-estimate", adminOnly, async (req, res) => {
  const body = req.body ?? {};
  const listingType = str(body.listingType);
  const propertyType = str(body.propertyType);
  if (!LISTING_TYPES.includes(listingType) || !PROPERTY_TYPES.includes(propertyType)) {
    return send(res, 400, "Choose a listing type and a property type.");
  }
  const area = num(body.area) ?? 0;
  const bedrooms = num(body.bedrooms) ?? 0;
  const price = num(body.price) ?? 0;
  if (area < 0 || price < 0 || bedrooms < 0 || !Number.isInteger(bedrooms)) {
    return send(res, 400, "Area, bedrooms and price can't be negative, and bedrooms must be a whole number.");
  }
  const excludeId = str(body.excludeId);
  if (excludeId && !isObjectId(excludeId)) return send(res, 400, "Invalid property id.");

  // A place that isn't in India Post's directory counts as no place; with an
  // unknown city, the state alone is used.
  const state = str(body.state);
  const place = resolvePlace({ state, city: str(body.city) }).place ?? resolvePlace({ state }).place;
  const estimate = await estimatePrice({
    _id: excludeId || undefined,
    listingType,
    propertyType,
    state: place?.state ?? "",
    city: place?.city ?? "",
    area,
    bedrooms,
    price,
  });
  return send(res, 200, "OK", estimate);
});

export default estimateRoute;
