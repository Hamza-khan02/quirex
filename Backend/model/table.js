import mongoose from "mongoose";
import { isObjectId } from "../utils/validate.js";
import { placePoint } from "../utils/locations.js";

export const PROPERTY_TYPES = ["house", "flat", "shop", "land"];
export const LISTING_TYPES = ["sale", "rent"];
// Facilities a property can have. Stored in this order.
export const AMENITIES = [
  "parking",
  "lift",
  "power-backup",
  "security",
  "gym",
  "pool",
  "garden",
  "furnished",
  "air-conditioning",
  "pet-friendly",
];

// Kinds of account. "user" buys and rents; "owner" owns properties listed on
// the site; "agent" lists properties for others; "admin" runs the site.
// Owners and agents are the "listers": a property can be listed under one of
// them, and buyers then contact them directly.
export const LISTER_TYPES = ["owner", "agent"];
export const ACCOUNT_TYPES = ["user", ...LISTER_TYPES];
export const isLister = (user) => LISTER_TYPES.includes(user?.userType);

const userSchema = new mongoose.Schema(
  {
    name: { type: String },
    email: { type: String },
    // select: false keeps the hash out of every query result. Login asks for
    // it explicitly with .select('+password').
    password: { type: String, select: false },
    contact: { type: String },
    address: { type: String },
    profile: { type: String },
    userType: { type: String, default: "user" },
    // Agents only, both optional: the agency they work for and their RERA
    // registration number, which the admin can check before verifying them.
    agency: { type: String },
    reraNumber: { type: String },
    // Owners and agents: set by the admin after checking who they are, and
    // shown to buyers as a Verified badge. Changing the name, agency or RERA
    // number takes it away until the admin checks again.
    verified: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
    // Blocked users cannot log in, and their existing sessions stop working.
    isBlocked: { type: Boolean, default: false },
    // Password reset by email: the SHA-256 of the emailed token (never the
    // token itself), when it stops working, and when the last email went.
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
    resetRequestedAt: { type: Date, select: false },
    // When the password was last reset. Logins from before then stop
    // working (whole seconds, like the tokens' issue times).
    passwordChangedAt: { type: Date, select: false },
  },
  {
    timestamps: true,
    // Never send a password or reset details in an API response, even if
    // they were selected.
    toJSON: {
      transform: (_doc, ret) => {
        for (const secret of ["password", "resetTokenHash", "resetTokenExpires", "resetRequestedAt", "passwordChangedAt"]) {
          delete ret[secret];
        }
        return ret;
      },
    },
  }
);

export const userModel = mongoose.model("users", userSchema);

const propertySchema = new mongoose.Schema(
  {
    title: { type: String },
    // Sale price, or the monthly rent when listingType is "rent".
    price: { type: Number },
    // Size in square feet. Optional.
    area: { type: Number },
    bedrooms: { type: Number, default: 0 },
    bathrooms: { type: Number, default: 0 },
    propertyType: { type: String, enum: PROPERTY_TYPES, default: "house" },
    listingType: { type: String, enum: LISTING_TYPES, default: "sale" },
    description: { type: String },
    // Where it is: the area, street or landmark ("Baner, near the IT park"),
    // and the state, city (district) and pincode from India Post's directory
    // (utils/locations.js), stored with their display names.
    location: { type: String },
    state: { type: String, default: "" },
    city: { type: String, default: "" },
    pincode: { type: String, default: "" },
    // The exact spot, when the admin pinned it on the map.
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    amenities: { type: [String], enum: AMENITIES, default: [] },
    // The cover photo, shown on cards and first on the detail page.
    pic: { type: String },
    // More photos for the detail page's gallery, stored like `pic`.
    gallery: { type: [String], default: [] },
    // Picked by the admin for the home page's Featured Properties.
    // featuredAt orders them, most recently featured first.
    featured: { type: Boolean, default: false },
    featuredAt: { type: Date, default: null },
    // The owner or agent account the admin listed this property for, or
    // null when the site's own team lists it. Buyers can call or message the
    // lister directly.
    listedBy: { type: String, default: null },
  },
  { timestamps: true }
);

propertySchema.index({ state: 1, city: 1, pincode: 1 });
propertySchema.index({ listedBy: 1 });

export const propertyModel = mongoose.model("properties", propertySchema);

// Most extra photos one property can have, besides its cover photo.
export const MAX_GALLERY = 8;

// Most properties featured at once: the home page shows eight.
export const MAX_FEATURED = 8;

// A completed deal: a property bought (dealType "sale") or rented ("rent").
const buyerSchema = new mongoose.Schema(
  {
    userId: { type: String },
    // unique: a property can only be taken once, even when two requests
    // arrive at the same moment.
    propertyId: { type: String, unique: true },
    dealType: { type: String, enum: LISTING_TYPES, default: "sale" },
  },
  { timestamps: true }
);

export const buyerModel = mongoose.model("buyers", buyerSchema);

// Messages sent from the Contact Us page, optionally about one property.
const contactSchema = new mongoose.Schema(
  {
    name: { type: String },
    email: { type: String },
    message: { type: String },
    propertyId: { type: String },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const contactModel = mongoose.model("contacts", contactSchema);

const reviewSchema = new mongoose.Schema(
  {
    propertyId: { type: String },
    userId: { type: String },
    rating: { type: Number, min: 1, max: 5 },
    comment: { type: String },
  },
  { timestamps: true }
);
// One review per user per property; posting again updates it.
reviewSchema.index({ propertyId: 1, userId: 1 }, { unique: true });

export const reviewModel = mongoose.model("reviews", reviewSchema);

export const REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"];

// A user's request to buy or rent a property. The admin approves one request
// (which creates the deal) or rejects it.
const requestSchema = new mongoose.Schema(
  {
    userId: { type: String },
    propertyId: { type: String },
    dealType: { type: String, enum: LISTING_TYPES },
    status: { type: String, enum: REQUEST_STATUSES, default: "pending" },
    // Optional reason shown to the user when a request is rejected.
    note: { type: String },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);
// A user can have only one pending request per property. Approved, rejected
// and cancelled requests don't count, so the user can ask again later.
requestSchema.index(
  { userId: 1, propertyId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);

export const requestModel = mongoose.model("requests", requestSchema);

const wishlistSchema = new mongoose.Schema(
  {
    userId: { type: String },
    propertyId: { type: String },
  },
  { timestamps: true }
);
wishlistSchema.index({ userId: 1, propertyId: 1 }, { unique: true });

export const wishlistModel = mongoose.model("wishlists", wishlistSchema);

export const VISIT_STATUSES = ["pending", "confirmed", "declined", "cancelled"];
// Times a visit can start, in the property's local time.
export const VISIT_SLOTS = ["10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"];

// A user's request to see a property in person. The admin confirms or
// declines it; the user can cancel it.
const visitSchema = new mongoose.Schema(
  {
    userId: { type: String },
    propertyId: { type: String },
    // Day of the visit as "YYYY-MM-DD" and start time as "HH:MM". Kept as
    // text so the day never shifts with time zones.
    date: { type: String },
    slot: { type: String },
    // Optional message from the user, for example who is coming.
    message: { type: String },
    status: { type: String, enum: VISIT_STATUSES, default: "pending" },
    // Optional note from the admin, shown to the user.
    note: { type: String },
    decidedAt: { type: Date },
    // True while the visit is pending or confirmed and its day has not
    // passed. The unique indexes below only look at active visits.
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
// One active visit per user per property...
visitSchema.index(
  { userId: 1, propertyId: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);
// ...and one active visit per property per time slot, so two people are
// never booked for the same property at the same time.
visitSchema.index(
  { propertyId: 1, date: 1, slot: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);

export const visitModel = mongoose.model("visits", visitSchema);

// A message from a user to the owner or agent of a property. The sender's
// name, email and phone are copied in when it is sent, so the lister keeps
// them even if the sender changes their profile later.
const messageSchema = new mongoose.Schema(
  {
    propertyId: { type: String },
    toUserId: { type: String },
    fromUserId: { type: String },
    name: { type: String },
    email: { type: String },
    contact: { type: String },
    message: { type: String },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);
messageSchema.index({ toUserId: 1, _id: -1 });

export const messageModel = mongoose.model("messages", messageSchema);

// Loads documents by id and returns them as a Map keyed by the id string.
// Invalid ids (older records can hold undefined) are skipped.
export const findByIds = async (model, ids) => {
  const validIds = [...new Set(ids)].filter(isObjectId);
  const docs = await model.find({ _id: { $in: validIds } });
  return new Map(docs.map((doc) => [String(doc._id), doc]));
};

// Map of propertyId -> "sale" | "rent" for properties that have been taken.
// Pass ids to limit the lookup; older deals without a dealType were sales.
export const dealsByProperty = async (propertyIds) => {
  const filter = propertyIds ? { propertyId: { $in: propertyIds.map(String) } } : {};
  const deals = await buyerModel.find(filter, "propertyId dealType");
  return new Map(deals.map((deal) => [deal.propertyId, deal.dealType ?? "sale"]));
};

// Map of propertyId -> { average, count } from the reviews collection.
export const ratingSummaries = async (propertyIds) => {
  const rows = await reviewModel.aggregate([
    { $match: { propertyId: { $in: propertyIds.map(String) } } },
    { $group: { _id: "$propertyId", average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  return new Map(
    rows.map((row) => [row._id, { average: Math.round(row.average * 10) / 10, count: row.count }])
  );
};

// What the person looking at a list of properties should see about them:
// for a user, which ones they saved and which they have a pending request
// for; for an admin, how many pending requests each one has.
export const viewerContext = async (user, propertyIds) => {
  const ids = propertyIds.map(String);
  if (user?.userType === "user") {
    const userId = String(user._id);
    const [saved, requested] = await Promise.all([
      wishlistModel.find({ userId, propertyId: { $in: ids } }, "propertyId"),
      requestModel.find({ userId, propertyId: { $in: ids }, status: "pending" }, "propertyId"),
    ]);
    return {
      saved: new Set(saved.map((s) => s.propertyId)),
      requested: new Set(requested.map((r) => r.propertyId)),
    };
  }
  if (user?.userType === "admin") {
    const rows = await requestModel.aggregate([
      { $match: { propertyId: { $in: ids }, status: "pending" } },
      { $group: { _id: "$propertyId", count: { $sum: 1 } } },
    ]);
    return { pendingCounts: new Map(rows.map((row) => [row._id, row.count])) };
  }
  return {};
};

// What buyers see about the owner or agent a property is listed under. The
// phone number is only included for logged-in viewers (withContact).
export const listerSummary = (user, { withContact = false } = {}) => {
  const isAgent = user.userType === "agent";
  return {
    _id: String(user._id),
    name: user.name,
    type: user.userType,
    agency: isAgent ? user.agency || "" : "",
    reraNumber: isAgent ? user.reraNumber || "" : "",
    profile: user.profile || "",
    verified: Boolean(user.verified),
    memberSince: user.createdAt ?? null,
    ...(withContact && { contact: user.contact || "" }),
  };
};

// The account a property can be listed under: an owner or agent that isn't
// blocked. Null for anything else.
export const findActiveLister = (id) =>
  isObjectId(id) ? userModel.findOne({ _id: id, userType: { $in: LISTER_TYPES }, isBlocked: { $ne: true } }) : null;

// Map of lister id -> listerSummary for the given properties. A property
// listed by the site's team, or by an account that is now blocked, has no
// entry and is shown as listed by the team.
export const listerSummaries = async (properties, options) => {
  const ids = [...new Set(properties.map((p) => p.listedBy).filter(isObjectId))];
  if (!ids.length) return new Map();
  const users = await userModel.find({ _id: { $in: ids }, userType: { $in: LISTER_TYPES }, isBlocked: { $ne: true } });
  return new Map(users.map((user) => [String(user._id), listerSummary(user, options)]));
};

// Where to show a property on the map: its pin when the admin set one, else
// the middle of its pincode, city or state ({ approximate: true }). Null
// when it has no known place.
export const mapPointOf = (property) => {
  if (Number.isFinite(property.lat) && Number.isFinite(property.lng)) {
    return { lat: property.lat, lng: property.lng, approximate: false, level: "pin" };
  }
  return placePoint({ state: property.state, city: property.city, pincode: property.pincode });
};

// A property as the API returns it: the stored fields plus whether it is
// still available, its rating summary, the viewer flags above and who it is
// listed by (`lister`, from listerSummaries; null for the site's team).
export const withStatus = (property, deals, ratings, viewer = {}, listers = new Map()) => {
  const id = String(property._id);
  const deal = deals.get(id);
  return {
    ...property.toJSON(),
    mapPoint: mapPointOf(property),
    status: deal === "rent" ? "rented" : deal ? "sold" : "available",
    isSold: Boolean(deal),
    rating: ratings.get(id) ?? { average: 0, count: 0 },
    isSaved: viewer.saved?.has(id) ?? false,
    hasPendingRequest: viewer.requested?.has(id) ?? false,
    pendingRequests: viewer.pendingCounts?.get(id) ?? 0,
    lister: listers.get(property.listedBy) ?? null,
  };
};
