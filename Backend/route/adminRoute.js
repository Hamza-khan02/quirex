import express from "express";
import {
  propertyModel,
  buyerModel,
  userModel,
  contactModel,
  reviewModel,
  requestModel,
  wishlistModel,
  visitModel,
  viewerContext,
  findByIds,
  dealsByProperty,
  ratingSummaries,
  withStatus,
  mapPointOf,
  listerSummaries,
  findActiveLister,
  isLister,
  PROPERTY_TYPES,
  LISTING_TYPES,
  AMENITIES,
  MAX_GALLERY,
  MAX_FEATURED,
  ACCOUNT_TYPES,
  LISTER_TYPES,
} from "../model/table.js";
import { authenticate, optionalAuth, requireRole } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { deliver } from "../utils/mail.js";
import { accountVerifiedEmail } from "../utils/emails.js";
import { str, strList, num, isObjectId } from "../utils/validate.js";
import { propertyFilter, SORTS } from "../utils/propertySearch.js";
import { rupeesToDollars } from "../utils/exchangeRate.js";
import { resolvePlace, guessPlace, insideIndia, findState, findCities } from "../utils/locations.js";
import {
  getImage,
  getImages,
  saveImages,
  removeImage,
  removeImageIfUnused,
} from "../utils/upload.js";

const tooManyPhotos = `A property can have at most ${MAX_GALLERY} extra photos.`;
const tooManyFeatured = `At most ${MAX_FEATURED} properties can be featured. Take one off the featured list first.`;

// Whether featuring one more property (other than exceptId) would pass the limit.
const featuredLimitReached = async (exceptId) =>
  (await propertyModel.countDocuments({ featured: true, ...(exceptId && { _id: { $ne: exceptId } }) })) >=
  MAX_FEATURED;

// The fields that feature a property or take it off the list. A property
// that stays featured keeps its featuredAt, and so its place in the order.
const featuredFields = (featured, current) => {
  if (!featured) return { featured: false, featuredAt: null };
  return { featured: true, featuredAt: current?.featured && current.featuredAt ? current.featuredAt : new Date() };
};

const adminRoute = express.Router();
const adminOnly = [authenticate, requireRole("admin")];

// One property in API form: stored fields plus status, rating, the viewer's
// flags (saved, requested, pending request count) and its owner or agent,
// whose phone number logged-in viewers see.
const presentProperty = async (property, viewerUser) => {
  const id = String(property._id);
  const [deals, ratings, viewer, listers] = await Promise.all([
    dealsByProperty([id]),
    ratingSummaries([id]),
    viewerContext(viewerUser, [id]),
    listerSummaries([property], { withContact: Boolean(viewerUser) }),
  ]);
  return withStatus(property, deals, ratings, viewer, listers);
};

// A form field as text; numbers (from a JSON body) are accepted too.
const fieldText = (value) => (typeof value === "number" ? String(value) : str(value));

const NO_PLACE = { state: "", city: "", pincode: "" };

// Validates the property form. Returns { fields, featured, place, pin,
// listedBy } or { error }.
const readPropertyFields = (body = {}) => {
  const title = str(body.title);
  const description = str(body.description);
  const location = str(body.location);
  if (!title || !description || !location) {
    return { error: "Title, description and location are required." };
  }

  const price = num(body.price);
  if (price === undefined || price <= 0) {
    return { error: "Price must be a number greater than 0." };
  }

  const bedrooms = num(body.bedrooms) ?? 0;
  if (!Number.isInteger(bedrooms) || bedrooms < 0 || bedrooms > 50) {
    return { error: "Bedrooms must be a whole number from 0 to 50." };
  }
  const bathrooms = num(body.bathrooms) ?? 0;
  if (!Number.isInteger(bathrooms) || bathrooms < 0 || bathrooms > 50) {
    return { error: "Bathrooms must be a whole number from 0 to 50." };
  }

  const area = num(body.area);
  if (area !== undefined && area < 0) return { error: "Area cannot be negative." };

  const propertyType = str(body.propertyType) || "house";
  if (!PROPERTY_TYPES.includes(propertyType)) {
    return { error: `Property type must be one of: ${PROPERTY_TYPES.join(", ")}.` };
  }
  const listingType = str(body.listingType) || "sale";
  if (!LISTING_TYPES.includes(listingType)) {
    return { error: "Listing type must be sale or rent." };
  }

  // Sent once per ticked amenity. Not sending any clears them.
  const chosen = new Set(strList(body.amenities));
  const unknown = [...chosen].find((name) => !AMENITIES.includes(name));
  if (unknown) return { error: `Unknown amenity "${unknown}". Use: ${AMENITIES.join(", ")}.` };
  const amenities = AMENITIES.filter((name) => chosen.has(name));

  // "true" or "false". Left out, a property keeps its setting; new ones are
  // not featured.
  const featuredText = str(body.featured);
  if (featuredText && featuredText !== "true" && featuredText !== "false") {
    return { error: 'Featured must be "true" or "false".' };
  }

  // Where it is: state, city (district) and pincode, checked against India
  // Post's directory. When none of them is sent, `place` is undefined: a new
  // property's place is then guessed from its location, an update keeps it.
  let place;
  if (["state", "city", "pincode"].some((name) => body[name] !== undefined)) {
    const resolved = resolvePlace({ state: str(body.state), city: str(body.city), pincode: str(body.pincode) });
    if (resolved.error) return { error: resolved.error };
    place = resolved.place;
  }

  // The exact spot on the map: lat and lng together. Both empty removes the
  // pin; neither sent keeps it.
  let pin;
  if (body.lat !== undefined || body.lng !== undefined) {
    const latText = fieldText(body.lat);
    const lngText = fieldText(body.lng);
    if (!latText && !lngText) {
      pin = { lat: null, lng: null };
    } else {
      const lat = num(latText);
      const lng = num(lngText);
      if (lat === undefined || lng === undefined || !insideIndia(lat, lng)) {
        return { error: "The map pin must be a point in India (send lat and lng)." };
      }
      pin = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
    }
  }

  // The owner or agent account the property is listed for, or "" for the
  // site's own team (null). Left out, an update keeps it. Whether the account
  // can be used is checked by listerError.
  let listedBy;
  if (body.listedBy !== undefined) {
    listedBy = str(body.listedBy) || null;
    if (listedBy && !isObjectId(listedBy)) return { error: "Listed by must be an owner or agent account." };
  }

  return {
    fields: { title, price, bedrooms, bathrooms, area: area ?? null, propertyType, listingType, description, location, amenities },
    featured: featuredText ? featuredText === "true" : undefined,
    place,
    pin,
    listedBy,
  };
};

// Why a property can't be listed under `listedBy` (an id or null), or null
// when it can: the account must be an owner or agent that isn't blocked.
const listerError = async (listedBy) =>
  listedBy && !(await findActiveLister(listedBy))
    ? "Listed by must be an owner or agent account that isn't blocked."
    : null;

// Amenities from a query string: "parking,lift", or the parameter repeated.
// Unknown names are ignored.
const amenityQuery = (value) =>
  strList(value)
    .flatMap((part) => part.split(","))
    .map((name) => name.trim())
    .filter((name) => AMENITIES.includes(name));

const DEFAULT_PAGE_SIZE = 12;
const MAX_PAGE_SIZE = 50;

// Public: search and list properties. All query parameters are optional:
//   q            text matched against title, area, city, state, pincode
//                and description
//   location     text matched against area, city, state and pincode
//   listingType  sale | rent
//   propertyType house | flat | shop | land
//   minPrice, maxPrice, bedrooms (minimum)
//   minPriceInr, maxPriceInr   the price range in rupees instead
//   amenities    comma-separated; only properties with all of them
//   available    "true" hides sold and rented properties
//   featured     "true" shows only featured properties
//   state, city, pincode  an exact place; city also takes common names
//                ("Noida"). An unknown state or city matches nothing.
//   sort         newest | price_asc | price_desc | featured (featured first)
//   page, limit  pagination (limit at most 50)
// Responds with { items, total, page, pages, limit }. Logged-in viewers also
// get their flags on each item (see viewerContext).
// State, city and pincode from a search query, as stored: display names.
const placeQuery = (query) => {
  const stateText = str(query.state);
  const cityText = str(query.city);
  const state = stateText ? findState(stateText)?.name ?? stateText : "";
  let city = "";
  if (cityText) {
    const matches = findCities(cityText, state || undefined);
    city = matches.length === 1 ? matches[0].name : cityText;
  }
  return { state, city, pincode: str(query.pincode) };
};

// The price range of a search query: minPrice and maxPrice in dollars, or
// minPriceInr and maxPriceInr in rupees, at the rate the site shows. Given
// both, the narrower bound applies.
const priceRange = (query) => {
  const rupees = (name) => {
    const amount = num(query[name]);
    return amount === undefined ? undefined : rupeesToDollars(amount);
  };
  const bound = (values, pick) => {
    const known = values.filter((value) => value !== undefined);
    return known.length ? pick(...known) : undefined;
  };
  return {
    minPrice: bound([num(query.minPrice), rupees("minPriceInr")], Math.max),
    maxPrice: bound([num(query.maxPrice), rupees("maxPriceInr")], Math.min),
  };
};

// The filter for a search query, shared by the list and the map.
const searchFilter = async (query) => {
  const filter = propertyFilter({
    text: str(query.q),
    location: str(query.location),
    ...placeQuery(query),
    listingType: str(query.listingType),
    propertyType: str(query.propertyType),
    ...priceRange(query),
    minBedrooms: num(query.bedrooms),
    amenities: amenityQuery(query.amenities),
    featured: str(query.featured) === "true",
  });

  const deals = await dealsByProperty();
  if (str(query.available) === "true") {
    filter._id = { $nin: [...deals.keys()].filter(isObjectId) };
  }
  return { filter, deals };
};

adminRoute.get("/property-list", optionalAuth, async (req, res) => {
  const query = req.query ?? {};
  const { filter, deals } = await searchFilter(query);

  const limit = Math.min(Math.max(Math.trunc(num(query.limit) ?? DEFAULT_PAGE_SIZE), 1), MAX_PAGE_SIZE);
  const total = await propertyModel.countDocuments(filter);
  const pages = Math.max(Math.ceil(total / limit), 1);
  const page = Math.min(Math.max(Math.trunc(num(query.page) ?? 1), 1), pages);

  const properties = await propertyModel
    .find(filter)
    .sort(SORTS[str(query.sort)] ?? SORTS.newest)
    .skip((page - 1) * limit)
    .limit(limit);
  const ids = properties.map((p) => p._id);
  const [ratings, viewer, listers] = await Promise.all([
    ratingSummaries(ids),
    viewerContext(req.user, ids),
    listerSummaries(properties),
  ]);

  return send(res, 200, "Data fetched successfully.", {
    items: properties.map((property) => withStatus(property, deals, ratings, viewer, listers)),
    total,
    page,
    pages,
    limit,
  });
});

const MAX_BATCH = 12;

// Anyone: the properties matching a search (the same parameters as
// /property-list) with a point on the map each: the admin's pin, else the
// middle of the pincode, city or state (approximate). At most
// MAX_MAP_ITEMS, in the list's order. `unplaced` counts matches that have
// no known place.
const MAX_MAP_ITEMS = 500;
adminRoute.get("/property-map", async (req, res) => {
  const query = req.query ?? {};
  const { filter, deals } = await searchFilter(query);
  const total = await propertyModel.countDocuments(filter);
  const properties = await propertyModel
    .find(filter)
    .sort(SORTS[str(query.sort)] ?? SORTS.newest)
    .limit(MAX_MAP_ITEMS);
  const items = [];
  let unplaced = 0;
  for (const property of properties) {
    const mapPoint = mapPointOf(property);
    if (!mapPoint) {
      unplaced += 1;
      continue;
    }
    const deal = deals.get(String(property._id));
    items.push({
      _id: property._id,
      title: property.title,
      price: property.price,
      listingType: property.listingType,
      propertyType: property.propertyType,
      bedrooms: property.bedrooms,
      location: property.location,
      city: property.city,
      state: property.state,
      pincode: property.pincode,
      pic: property.pic,
      featured: Boolean(property.featured),
      status: deal === "rent" ? "rented" : deal ? "sold" : "available",
      mapPoint,
    });
  }
  return send(res, 200, "Data fetched successfully.", { items, total, unplaced, limited: total > MAX_MAP_ITEMS });
});

// Public: several properties by id, ?ids=a,b,c (at most 12), in the order
// asked for and in the same shape as /property-list items. Ids of deleted
// properties are left out. Used by Compare and Recently Viewed.
adminRoute.get("/property-batch", optionalAuth, async (req, res) => {
  const ids = [
    ...new Set(
      strList(req.query?.ids)
        .flatMap((part) => part.split(","))
        .map((id) => id.trim())
    ),
  ];
  if (ids.length > MAX_BATCH) return send(res, 400, `Ask for at most ${MAX_BATCH} properties at once.`);
  if (!ids.every(isObjectId)) return send(res, 400, "Invalid property id.");

  const properties = await propertyModel.find({ _id: { $in: ids } });
  const byId = new Map(properties.map((p) => [String(p._id), p]));
  const found = ids.filter((id) => byId.has(id));
  const [deals, ratings, viewer, listers] = await Promise.all([
    dealsByProperty(found),
    ratingSummaries(found),
    viewerContext(req.user, found),
    listerSummaries(properties),
  ]);
  return send(
    res,
    200,
    "Data fetched successfully.",
    found.map((id) => withStatus(byId.get(id), deals, ratings, viewer, listers))
  );
});

// Public: one property, for the detail page and the admin edit form.
adminRoute.get("/property/:id", optionalAuth, async (req, res) => {
  const { id } = req.params;
  const property = isObjectId(id) ? await propertyModel.findById(id) : null;
  if (!property) return send(res, 404, "Property not found.");
  return send(res, 200, "Data fetched successfully.", await presentProperty(property, req.user));
});

// Multipart form: the property fields, `pic` (the cover photo, required) and
// optionally `gallery`, one or more extra photos.
adminRoute.post("/add-property", adminOnly, async (req, res) => {
  const { fields, featured, place, pin, listedBy, error } = readPropertyFields(req.body);
  if (error) return send(res, 400, error);
  const badLister = await listerError(listedBy);
  if (badLister) return send(res, 400, badLister);
  if (featured && (await featuredLimitReached())) return send(res, 409, tooManyFeatured);

  const image = getImage(req, "pic");
  if (image.error) return send(res, image.status, image.error);
  if (!image.file) return send(res, 400, "Property image is required.");

  const extra = getImages(req, "gallery");
  if (extra.error) return send(res, extra.status, extra.error);
  if (extra.files.length > MAX_GALLERY) return send(res, 400, tooManyPhotos);

  if (await propertyModel.exists({ title: fields.title })) {
    return send(res, 409, "Property already exists.");
  }

  const [pic, ...gallery] = await saveImages([image.file, ...extra.files]);
  try {
    const property = await propertyModel.create({
      ...fields,
      ...(place ?? guessPlace(fields.location) ?? NO_PLACE),
      ...pin,
      ...featuredFields(featured),
      listedBy: listedBy ?? null,
      pic,
      gallery,
    });
    return send(res, 200, "Property added successfully.", await presentProperty(property, req.user));
  } catch (err) {
    await Promise.all([pic, ...gallery].map(removeImage));
    throw err;
  }
});

// Multipart form with `_id` and the property fields. Photos are optional:
//   pic            a new cover photo; without one the current one is kept
//   gallery        extra photos to add to the gallery
//   removeGallery  names of gallery photos to remove (send once per photo)
adminRoute.put("/update-property", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid property id.");

  const { fields, featured, place, pin, listedBy, error } = readPropertyFields(req.body);
  if (error) return send(res, 400, error);

  const image = getImage(req, "pic");
  if (image.error) return send(res, image.status, image.error);
  const extra = getImages(req, "gallery");
  if (extra.error) return send(res, extra.status, extra.error);

  const property = await propertyModel.findById(id);
  if (!property) return send(res, 404, "Property not found.");
  // Only a new lister is checked: a property whose lister was blocked since
  // can still be edited without choosing someone else.
  if (listedBy !== property.listedBy) {
    const badLister = await listerError(listedBy);
    if (badLister) return send(res, 400, badLister);
  }
  if (await propertyModel.exists({ title: fields.title, _id: { $ne: id } })) {
    return send(res, 409, "Another property already has this title.");
  }
  if (featured && !property.featured && (await featuredLimitReached(id))) {
    return send(res, 409, tooManyFeatured);
  }

  // Names that are not in this property's gallery are ignored.
  const toRemove = new Set(strList(req.body?.removeGallery));
  const oldGallery = [...property.gallery];
  const removed = oldGallery.filter((name) => toRemove.has(name));
  const kept = oldGallery.filter((name) => !toRemove.has(name));
  if (kept.length + extra.files.length > MAX_GALLERY) return send(res, 400, tooManyPhotos);

  const oldPic = property.pic;
  const [newPic, ...added] = image.file
    ? await saveImages([image.file, ...extra.files])
    : [null, ...(await saveImages(extra.files))];
  property.set({
    ...fields,
    ...place,
    ...pin,
    ...(featured !== undefined && featuredFields(featured, property)),
    ...(listedBy !== undefined && { listedBy }),
    pic: newPic ?? oldPic,
    gallery: [...kept, ...added],
  });
  try {
    await property.save();
  } catch (err) {
    await Promise.all([newPic, ...added].map(removeImage));
    throw err;
  }
  if (newPic) await removeImageIfUnused(oldPic);
  for (const name of removed) await removeImageIfUnused(name);

  return send(res, 200, "Property updated successfully.", await presentProperty(property, req.user));
});

// Admin: { _id, featured: true | false } puts a property on the home page's
// Featured Properties (at most MAX_FEATURED at once) or takes it off.
adminRoute.post("/admin-feature-property", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid property id.");
  const featured = req.body?.featured;
  if (typeof featured !== "boolean") return send(res, 400, "featured must be true or false.");

  const property = await propertyModel.findById(id);
  if (!property) return send(res, 404, "Property not found.");
  if (featured && !property.featured && (await featuredLimitReached(id))) {
    return send(res, 409, tooManyFeatured);
  }
  property.set(featuredFields(featured, property));
  await property.save();
  return send(
    res,
    200,
    featured ? "Property featured on the home page." : "Property taken off the featured list.",
    await presentProperty(property, req.user)
  );
});

adminRoute.get("/admin-dashboard", adminOnly, async (req, res) => {
  const deals = await dealsByProperty();
  // Only deals whose property still exists count towards sold/rented.
  const takenProperties = await propertyModel.find(
    { _id: { $in: [...deals.keys()].filter(isObjectId) } },
    "_id"
  );
  const takenTypes = takenProperties.map((p) => deals.get(String(p._id)));
  const soldProperties = takenTypes.filter((type) => type !== "rent").length;
  const rentedProperties = takenTypes.length - soldProperties;

  const [
    totalProperties,
    totalUsers,
    blockedUsers,
    totalListers,
    unverifiedListers,
    totalEnquiries,
    unreadEnquiries,
    totalReviews,
    pendingRequests,
    pendingVisits,
    latestDeals,
    latestEnquiries,
  ] = await Promise.all([
    propertyModel.countDocuments(),
    // Every account but the admins': buyers, owners and agents.
    userModel.countDocuments({ userType: { $in: ACCOUNT_TYPES } }),
    userModel.countDocuments({ userType: { $in: ACCOUNT_TYPES }, isBlocked: true }),
    userModel.countDocuments({ userType: { $in: LISTER_TYPES } }),
    // Owners and agents waiting for the admin to check them.
    userModel.countDocuments({ userType: { $in: LISTER_TYPES }, verified: { $ne: true }, isBlocked: { $ne: true } }),
    contactModel.countDocuments(),
    contactModel.countDocuments({ isRead: false }),
    reviewModel.countDocuments(),
    requestModel.countDocuments({ status: "pending" }),
    visitModel.countDocuments({ status: "pending", active: true }),
    // Newest first by _id, which also orders older records whose createdAt
    // values are all identical.
    buyerModel.find().sort({ _id: -1 }).limit(5),
    contactModel.find().sort({ _id: -1 }).limit(5),
  ]);

  const [properties, buyers] = await Promise.all([
    findByIds(propertyModel, latestDeals.map((d) => d.propertyId)),
    findByIds(userModel, latestDeals.map((d) => d.userId)),
  ]);

  return send(res, 200, "Data fetched successfully.", {
    counts: {
      totalProperties,
      soldProperties,
      rentedProperties,
      availableProperties: totalProperties - soldProperties - rentedProperties,
      totalUsers,
      blockedUsers,
      totalListers,
      unverifiedListers,
      totalEnquiries,
      unreadEnquiries,
      totalReviews,
      pendingRequests,
      pendingVisits,
    },
    recentSales: latestDeals.map((deal) => {
      const property = properties.get(deal.propertyId);
      return {
        _id: deal._id,
        title: property?.title ?? "Deleted property",
        price: property?.price,
        listingType: property?.listingType,
        dealType: deal.dealType ?? "sale",
        buyer: buyers.get(deal.userId)?.name ?? "Unknown buyer",
        date: deal._id.getTimestamp(),
      };
    }),
    recentEnquiries: latestEnquiries.map((enquiry) => ({
      _id: enquiry._id,
      name: enquiry.name,
      message: enquiry.message,
      isRead: enquiry.isRead,
      date: enquiry._id.getTimestamp(),
    })),
  });
});

adminRoute.get("/admin-sold-list", adminOnly, async (req, res) => {
  const deals = await buyerModel.find().sort({ _id: -1 });
  const [properties, buyers] = await Promise.all([
    findByIds(propertyModel, deals.map((d) => d.propertyId)),
    findByIds(userModel, deals.map((d) => d.userId)),
  ]);

  // Older deals can point at a deleted property or have no buyer at all.
  // They are still listed so the admin can delete them.
  const data = deals.map((deal) => {
    const property = properties.get(deal.propertyId);
    const buyer = buyers.get(deal.userId);
    return {
      _id: deal._id,
      dealType: deal.dealType ?? "sale",
      propertyId: property?._id,
      title: property?.title ?? "Deleted property",
      price: property?.price,
      listingType: property?.listingType,
      bedrooms: property?.bedrooms,
      bathrooms: property?.bathrooms,
      area: property?.area,
      location: property?.location,
      city: property?.city,
      state: property?.state,
      description: property?.description,
      pic: property?.pic,
      name: buyer?.name ?? "Unknown buyer",
      email: buyer?.email,
      contact: buyer?.contact,
    };
  });

  return send(res, 200, "Data fetched successfully.", data);
});

// Deleting a property also deletes its deal record, requests, visits, reviews
// and wishlist entries and, if nothing else uses them, its photos.
adminRoute.post("/delete-property", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid property id.");

  const property = await propertyModel.findByIdAndDelete(id);
  if (!property) return send(res, 404, "Property not found.");

  await Promise.all([
    buyerModel.deleteMany({ propertyId: id }),
    reviewModel.deleteMany({ propertyId: id }),
    requestModel.deleteMany({ propertyId: id }),
    wishlistModel.deleteMany({ propertyId: id }),
    visitModel.deleteMany({ propertyId: id }),
  ]);
  for (const name of [property.pic, ...property.gallery]) await removeImageIfUnused(name);
  return send(res, 200, "Property deleted successfully.");
});

// Deleting a deal record makes the property available again.
adminRoute.post("/delete-sold-item", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid sale record id.");

  const deal = await buyerModel.findByIdAndDelete(id);
  if (!deal) return send(res, 404, "Sale record not found.");
  return send(res, 200, "Record deleted. The property is available again.");
});

// Every account but the admins'. ?type= narrows the list: user (buyers and
// tenants), owner, agent, or lister (owners and agents). Owners and agents
// carry `listings`, how many properties are listed under them.
adminRoute.get("/admin-user-list", adminOnly, async (req, res) => {
  const type = str(req.query?.type);
  const types = !type ? ACCOUNT_TYPES : type === "lister" ? LISTER_TYPES : ACCOUNT_TYPES.includes(type) ? [type] : null;
  if (!types) return send(res, 400, "type must be user, owner, agent or lister.");

  const users = await userModel.find({ userType: { $in: types } });
  const listerIds = users.filter(isLister).map((user) => String(user._id));
  const rows = listerIds.length
    ? await propertyModel.aggregate([
        { $match: { listedBy: { $in: listerIds } } },
        { $group: { _id: "$listedBy", count: { $sum: 1 } } },
      ])
    : [];
  const listings = new Map(rows.map((row) => [row._id, row.count]));

  const data = users.map((user) =>
    isLister(user) ? { ...user.toJSON(), listings: listings.get(String(user._id)) ?? 0 } : user
  );
  return send(res, 200, "Data fetched successfully.", data);
});

// Body: { _id, isBlocked: true | false }. Buyers, owners and agents can be
// blocked; admins can't. A blocked owner's or agent's properties are shown
// as listed by the site's team until they are unblocked.
adminRoute.post("/admin-toggle-block", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  const isBlocked = req.body?.isBlocked;
  if (!isObjectId(id) || typeof isBlocked !== "boolean") {
    return send(res, 400, "A user id and isBlocked (true or false) are required.");
  }

  const user = await userModel.findOneAndUpdate(
    { _id: id, userType: { $in: ACCOUNT_TYPES } },
    { isBlocked },
    { new: true }
  );
  if (!user) return send(res, 404, "User not found.");
  return send(res, 200, isBlocked ? "User blocked." : "User unblocked.", user);
});

// Body: { _id, verified: true | false }. Marks an owner or agent as checked,
// which shows a Verified badge with their properties, or takes the badge
// away. They are emailed when they become verified.
adminRoute.post("/admin-verify-user", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  const verified = req.body?.verified;
  if (!isObjectId(id) || typeof verified !== "boolean") {
    return send(res, 400, "A user id and verified (true or false) are required.");
  }

  const user = await userModel.findOne({ _id: id, userType: { $in: LISTER_TYPES } });
  if (!user) return send(res, 404, "Owner or agent not found.");
  const newlyVerified = verified && !user.verified;
  if (verified !== user.verified) {
    user.set({ verified, verifiedAt: verified ? new Date() : null });
    await user.save();
  }
  if (newlyVerified) deliver(accountVerifiedEmail(user));
  return send(res, 200, verified ? `${user.name} is verified.` : `${user.name} is no longer verified.`, user);
});

export default adminRoute;
