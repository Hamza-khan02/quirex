// Property search shared by the listing page (/property-list) and the AI
// assistant's search tool, so both find exactly the same properties.
import { PROPERTY_TYPES, LISTING_TYPES } from "../model/table.js";
import { escapeRegex } from "./validate.js";
import { findCities } from "./locations.js";

export const SORTS = {
  newest: { _id: -1 },
  // Featured properties first (most recently featured first), then newest.
  featured: { featured: -1, featuredAt: -1, _id: -1 },
  price_asc: { price: 1, _id: -1 },
  price_desc: { price: -1, _id: -1 },
};

// MongoDB filter for a search. Every criterion is optional and must already
// be validated by the caller: strings trimmed, numbers finite, amenities
// known names, places as display names (utils/locations.js).
//   text         one phrase, matched against the title, area, city, state,
//                pincode and description
//   location     matched against the area, city, state and pincode; a city's
//                common name ("Noida", "Bangalore") also finds its district
//   state, city, pincode   that exact place
//   listingType  sale | rent
//   propertyType house | flat | shop | land
//   minPrice, maxPrice, minBedrooms
//   amenities    only properties that have all of them
//   featured     true: only featured properties
export const propertyFilter = ({
  text,
  location,
  state,
  city,
  pincode,
  listingType,
  propertyType,
  minPrice,
  maxPrice,
  minBedrooms,
  amenities = [],
  featured = false,
} = {}) => {
  const filter = {};
  const anyOf = (fields, pattern) => fields.map((field) => ({ [field]: pattern }));
  const all = [];
  if (text) {
    const pattern = new RegExp(escapeRegex(text), "i");
    all.push({ $or: anyOf(["title", "location", "city", "state", "pincode", "description"], pattern) });
  }
  if (location) {
    const pattern = new RegExp(escapeRegex(location), "i");
    const cities = findCities(location).map((found) => ({ state: found.state, city: found.name }));
    all.push({ $or: [...anyOf(["location", "city", "state", "pincode"], pattern), ...cities] });
  }
  if (all.length) filter.$and = all;
  if (state) filter.state = state;
  if (city) filter.city = city;
  if (pincode) filter.pincode = pincode;
  if (LISTING_TYPES.includes(listingType)) filter.listingType = listingType;
  if (PROPERTY_TYPES.includes(propertyType)) filter.propertyType = propertyType;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.price = {};
    if (minPrice !== undefined) filter.price.$gte = minPrice;
    if (maxPrice !== undefined) filter.price.$lte = maxPrice;
  }
  if (minBedrooms !== undefined) filter.bedrooms = { $gte: minBedrooms };
  if (amenities.length) filter.amenities = { $all: amenities };
  if (featured) filter.featured = true;
  return filter;
};
