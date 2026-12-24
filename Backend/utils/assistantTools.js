// The tools the AI assistant can call. Each one only reads data: the
// assistant can search and explain listings, but it never books, buys or
// changes anything. Visitors do that themselves on the property page.
import mongoose from "mongoose";
import {
  propertyModel,
  dealsByProperty,
  ratingSummaries,
  PROPERTY_TYPES,
  LISTING_TYPES,
  AMENITIES,
} from "../model/table.js";
import { isObjectId } from "./validate.js";
import { propertyFilter, SORTS } from "./propertySearch.js";
import { estimatePrice, subjectOf } from "./priceEstimate.js";

const MAX_RESULTS = 8;
const DEFAULT_RESULTS = 5;
const MAX_DESCRIPTION = 2000;

const roundMoney = (amount) => Math.round(amount * 100) / 100;

const statusOf = (deals, id) => {
  const deal = deals.get(id);
  return deal === "rent" ? "rented" : deal ? "sold" : "available";
};

// A property as the assistant sees it: what it needs to answer questions and
// the link to the property's page.
const summary = (property, deals, ratings) => {
  const id = String(property._id);
  return {
    id,
    url: `/property/${id}`,
    title: property.title,
    price: property.price,
    listing_type: property.listingType,
    property_type: property.propertyType,
    location: property.location,
    city: property.city || null,
    state: property.state || null,
    pincode: property.pincode || null,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    area_sqft: property.area ?? null,
    amenities: property.amenities ?? [],
    status: statusOf(deals, id),
    featured: Boolean(property.featured),
    rating: ratings.get(id) ?? { average: 0, count: 0 },
  };
};

// A small card for the chat window, for a property linked in a reply.
export const propertyCard = (property, deals) => {
  const id = String(property._id);
  return {
    _id: id,
    title: property.title,
    price: property.price,
    listingType: property.listingType,
    propertyType: property.propertyType,
    location: property.location,
    city: property.city ?? "",
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    area: property.area ?? null,
    pic: property.pic ?? "",
    status: statusOf(deals, id),
  };
};

// Ids of properties that were sold or rented, to leave them out. As
// ObjectIds, because aggregation pipelines don't convert strings.
const takenIds = (deals) =>
  [...deals.keys()].filter(isObjectId).map((id) => new mongoose.Types.ObjectId(id));

const searchProperties = async (input) => {
  const filter = propertyFilter({
    text: input.text?.trim(),
    location: input.location?.trim(),
    listingType: input.listing_type,
    propertyType: input.property_type,
    minPrice: input.min_price,
    maxPrice: input.max_price,
    minBedrooms: input.min_bedrooms,
    amenities: input.amenities ?? [],
  });
  const deals = await dealsByProperty();
  if (!input.include_unavailable) filter._id = { $nin: takenIds(deals) };

  const limit = input.limit ?? DEFAULT_RESULTS;
  const [total, properties] = await Promise.all([
    propertyModel.countDocuments(filter),
    propertyModel.find(filter).sort(SORTS[input.sort] ?? SORTS.newest).limit(limit),
  ]);
  const ratings = await ratingSummaries(properties.map((p) => p._id));
  return {
    total_matches: total,
    showing: properties.length,
    properties: properties.map((property) => summary(property, deals, ratings)),
  };
};

const getPropertyDetails = async ({ property_id: id }) => {
  const property = isObjectId(id) ? await propertyModel.findById(id) : null;
  if (!property) return { error: "No property has that id. Search again to find the right one." };
  const [deals, ratings] = await Promise.all([dealsByProperty([id]), ratingSummaries([id])]);
  const description = property.description ?? "";
  return {
    ...summary(property, deals, ratings),
    description:
      description.length > MAX_DESCRIPTION ? `${description.slice(0, MAX_DESCRIPTION)}…` : description,
    photos: (property.pic ? 1 : 0) + (property.gallery?.length ?? 0),
    listed_on: property.createdAt ? property.createdAt.toISOString().slice(0, 10) : null,
  };
};

// The same maths as the EMI calculator on the property page.
const calculateEmi = ({
  price,
  down_payment_percent: downPaymentPercent = 20,
  annual_interest_rate: yearlyRate = 8.5,
  years = 20,
}) => {
  const principal = price * (1 - downPaymentPercent / 100);
  const months = years * 12;
  const monthlyRate = yearlyRate / 12 / 100;
  const emi =
    monthlyRate > 0
      ? (principal * monthlyRate * (1 + monthlyRate) ** months) / ((1 + monthlyRate) ** months - 1)
      : principal / months;
  return {
    price,
    down_payment_percent: downPaymentPercent,
    down_payment: roundMoney(price - principal),
    loan_amount: roundMoney(principal),
    annual_interest_rate: yearlyRate,
    years,
    monthly_emi: roundMoney(emi),
    total_interest: roundMoney(emi * months - principal),
    total_payment: roundMoney(emi * months),
  };
};

// The price estimate of the property page (priceEstimate.js), for the
// assistant: prices in US dollars, for rentals per month.
const estimatePriceTool = async ({ property_id: id }) => {
  const property = isObjectId(id) ? await propertyModel.findById(id) : null;
  if (!property) return { error: "No property has that id. Search again to find the right one." };
  const estimate = await estimatePrice(subjectOf(property));
  const about = { property_id: id, url: `/property/${id}`, title: property.title, listing_type: property.listingType };
  if (!estimate.available) return { ...about, estimate_available: false, reason: estimate.message };
  const perSqFt = estimate.perSqFt;
  return {
    ...about,
    estimate_available: true,
    asking_price: estimate.price,
    estimated_price: { low: estimate.low, middle: estimate.mid, high: estimate.high },
    price_per_sqft: perSqFt && { low: perSqFt.low, middle: perSqFt.mid, high: perSqFt.high, asking: perSqFt.asking },
    verdict: estimate.verdict && `${estimate.verdict} the usual range`,
    difference_from_middle_percent: estimate.difference,
    based_on: estimate.basis,
    confidence: estimate.confidence,
    similar_properties: estimate.similar.map((p) => ({
      id: p._id,
      url: `/property/${p._id}`,
      title: p.title,
      price: p.price,
      area_sqft: p.area,
      bedrooms: p.bedrooms,
      price_per_sqft: p.perSqFt,
      status: p.status,
    })),
    note: "An estimate from similar listings on this site, not a professional valuation.",
  };
};

const MAX_LOCATIONS = 25;

const marketOverview = async ({ listing_type: listingType }) => {
  const deals = await dealsByProperty();
  const scope = LISTING_TYPES.includes(listingType) ? { listingType } : {};
  const available = { ...scope, _id: { $nin: takenIds(deals) } };
  const [total, availableCount, byType, locations] = await Promise.all([
    propertyModel.countDocuments(scope),
    propertyModel.countDocuments(available),
    propertyModel.aggregate([
      { $match: available },
      { $group: { _id: "$propertyType", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    propertyModel.aggregate([
      { $match: available },
      {
        $group: {
          _id: { location: "$location", listingType: "$listingType" },
          available: { $sum: 1 },
          min_price: { $min: "$price" },
          max_price: { $max: "$price" },
        },
      },
      { $sort: { available: -1, "_id.location": 1 } },
      { $limit: MAX_LOCATIONS },
    ]),
  ]);
  return {
    listings: total,
    available_listings: availableCount,
    available_by_property_type: Object.fromEntries(byType.map((row) => [row._id, row.count])),
    locations: locations.map((row) => ({
      location: row._id.location,
      listing_type: row._id.listingType,
      available: row.available,
      min_price: row.min_price,
      max_price: row.max_price,
    })),
  };
};

// Tool definitions sent to Claude, in a fixed order (changing the list
// changes the cached prompt). eager_input_streaming lets inputs stream as
// they are written; the API then no longer checks them against the schema,
// so checkInput below does.
export const TOOLS = [
  {
    definition: {
      name: "search_properties",
      description:
        "Search the property listings on this website. Every filter is optional and they all " +
        "combine. Returns the number of matches and up to `limit` of them, newest first unless " +
        "`sort` says otherwise. Sold and rented listings are left out unless include_unavailable is true.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: {
          text: {
            type: "string",
            maxLength: 100,
            description: 'A phrase matched against the title, location and description, e.g. "sea view".',
          },
          location: {
            type: "string",
            maxLength: 100,
            description:
              'A place: an area, city, state or pincode, e.g. "Baner", "Pune", "Maharashtra" or "411045". Common city names such as "Noida", "Gurgaon" or "Bangalore" work too.',
          },
          listing_type: { type: "string", enum: LISTING_TYPES },
          property_type: { type: "string", enum: PROPERTY_TYPES },
          min_price: {
            type: "number",
            minimum: 0,
            description: "US dollars. For rentals this is the monthly rent.",
          },
          max_price: {
            type: "number",
            minimum: 0,
            description: "US dollars. For rentals this is the monthly rent.",
          },
          min_bedrooms: { type: "integer", minimum: 0, maximum: 50 },
          amenities: {
            type: "array",
            items: { type: "string", enum: AMENITIES },
            description: "Only listings that have all of these.",
          },
          include_unavailable: { type: "boolean", description: "Also return sold and rented listings." },
          sort: { type: "string", enum: Object.keys(SORTS) },
          limit: { type: "integer", minimum: 1, maximum: MAX_RESULTS, description: `Default ${DEFAULT_RESULTS}.` },
        },
        additionalProperties: false,
      },
    },
    status: "Searching listings…",
    run: searchProperties,
  },
  {
    definition: {
      name: "get_property_details",
      description:
        "Full details of one listing: description, amenities, size, rating, status and number of photos. " +
        "Use an id returned by search_properties.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: { property_id: { type: "string", maxLength: 24 } },
        required: ["property_id"],
        additionalProperties: false,
      },
    },
    status: "Reading the listing…",
    run: getPropertyDetails,
  },
  {
    definition: {
      name: "calculate_emi",
      description:
        "Monthly home-loan payment (EMI) for a purchase price, using the same formula as the site's EMI " +
        "calculator. Defaults: 20% down payment, 8.5% yearly interest, 20 years.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: {
          price: { type: "number", minimum: 1, maximum: 10_000_000_000, description: "US dollars." },
          down_payment_percent: { type: "number", minimum: 0, maximum: 90 },
          annual_interest_rate: { type: "number", minimum: 0, maximum: 30, description: "Percent per year." },
          years: { type: "integer", minimum: 1, maximum: 30 },
        },
        required: ["price"],
        additionalProperties: false,
      },
    },
    status: "Working out the EMI…",
    run: calculateEmi,
  },
  {
    definition: {
      name: "market_overview",
      description:
        "What is listed on the site: number of listings, available listings by property type, and the " +
        "locations with the most available listings with their price range.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: { listing_type: { type: "string", enum: LISTING_TYPES } },
        additionalProperties: false,
      },
    },
    status: "Looking at the market…",
    run: marketOverview,
  },
  {
    definition: {
      name: "estimate_price",
      description:
        "A fair price for one listing, worked out from similar listings on this site (same listing and " +
        "property type, in the same city or else the same state), and whether its asking price is below, " +
        "within or above the usual range. Use it when the visitor asks if a price is fair, good or too high, " +
        "or what a property is worth. Use an id returned by search_properties.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: { property_id: { type: "string", maxLength: 24 } },
        required: ["property_id"],
        additionalProperties: false,
      },
    },
    status: "Estimating the price…",
    run: estimatePriceTool,
  },
];

export const TOOL_DEFINITIONS = TOOLS.map((tool) => tool.definition);
export const toolNamed = (name) => TOOLS.find((tool) => tool.definition.name === name);

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const checkValue = (rule, value) => {
  switch (rule.type) {
    case "string":
      if (typeof value !== "string") return "must be text.";
      if (rule.maxLength !== undefined && value.length > rule.maxLength) {
        return `must be at most ${rule.maxLength} characters.`;
      }
      break;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return "must be a number.";
      break;
    case "integer":
      if (!Number.isInteger(value)) return "must be a whole number.";
      break;
    case "boolean":
      if (typeof value !== "boolean") return "must be true or false.";
      break;
    case "array": {
      if (!Array.isArray(value)) return "must be a list.";
      for (const item of value) {
        const problem = checkValue(rule.items, item);
        if (problem) return `has an item that ${problem}`;
      }
      return null;
    }
  }
  if (rule.enum && !rule.enum.includes(value)) return `must be one of: ${rule.enum.join(", ")}.`;
  if (rule.minimum !== undefined && value < rule.minimum) return `must be at least ${rule.minimum}.`;
  if (rule.maximum !== undefined && value > rule.maximum) return `must be at most ${rule.maximum}.`;
  return null;
};

// Checks a tool input against the parts of JSON Schema the tools above use.
// Optional fields sent as null count as left out. Returns { input } or
// { problem }.
export const checkInput = (schema, raw) => {
  if (!isPlainObject(raw)) return { problem: "The input must be a JSON object." };
  const input = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== null));
  for (const key of Object.keys(input)) {
    if (!(key in schema.properties)) return { problem: `Unknown field "${key}".` };
  }
  for (const key of schema.required ?? []) {
    if (input[key] === undefined) return { problem: `"${key}" is required.` };
  }
  for (const [key, value] of Object.entries(input)) {
    const problem = checkValue(schema.properties[key], value);
    if (problem) return { problem: `"${key}" ${problem}` };
  }
  return { input };
};

// Cards for the properties a reply links to, in the order they are linked.
// Ids that match no property (for example made up) are left out.
export const cardsForReply = async (text, max = 6) => {
  const ids = [...new Set([...text.matchAll(/\/property\/([a-f\d]{24})\b/gi)].map((m) => m[1].toLowerCase()))]
    .slice(0, max);
  if (!ids.length) return [];
  const [properties, deals] = await Promise.all([
    propertyModel.find({ _id: { $in: ids } }),
    dealsByProperty(ids),
  ]);
  const byId = new Map(properties.map((p) => [String(p._id), p]));
  return ids.filter((id) => byId.has(id)).map((id) => propertyCard(byId.get(id), deals));
};
