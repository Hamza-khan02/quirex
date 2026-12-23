import express from "express";
import { propertyModel } from "../model/table.js";
import { send } from "../utils/http.js";
import { str, num } from "../utils/validate.js";
import {
  listStates,
  findState,
  findCity,
  pincodePlaces,
  presentPincode,
  searchPlaces,
  PINCODE_PATTERN,
} from "../utils/locations.js";

// India's states, cities (districts) and pincodes for the location pickers,
// each with how many properties the site has there (`listings`), so search
// forms can show where there is something to find. Public.
const locationRoute = express.Router();

const fetched = "Data fetched successfully.";
const UNKNOWN_STATE = "Unknown state. Choose one of India's states or union territories.";
// Most area names /locations/localities gives.
const MAX_LOCALITIES = 200;

// Properties per value of `field` among those matching `match`.
const countBy = async (field, match = {}) => {
  const rows = await propertyModel.aggregate([
    { $match: match },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id, row.count]));
};

// [{ name, listings, lat, lng }] for every state and union territory.
locationRoute.get("/locations/states", async (req, res) => {
  const counts = await countBy("state");
  return send(
    res,
    200,
    fetched,
    listStates().map((state) => ({ name: state.name, listings: counts.get(state.name) ?? 0, lat: state.lat, lng: state.lng }))
  );
});

// ?state=Maharashtra: [{ name, aka, listings, lat, lng }], its districts.
// `aka` holds common names, e.g. ["Noida"] for Gautam Buddha Nagar.
locationRoute.get("/locations/cities", async (req, res) => {
  const state = findState(str(req.query?.state));
  if (!state) return send(res, 404, UNKNOWN_STATE);
  const counts = await countBy("city", { state: state.name });
  return send(
    res,
    200,
    fetched,
    state.cities.map((city) => ({ name: city.name, aka: city.aka, listings: counts.get(city.name) ?? 0, lat: city.lat, lng: city.lng }))
  );
});

// ?state=Maharashtra&city=Pune: [{ pincode, areas, listings, lat, lng }].
// `areas` are the post offices' names.
locationRoute.get("/locations/pincodes", async (req, res) => {
  const state = findState(str(req.query?.state));
  if (!state) return send(res, 404, UNKNOWN_STATE);
  const city = findCity(state.name, str(req.query?.city));
  if (!city) return send(res, 404, `Unknown city or district of ${state.name}.`);
  const counts = await countBy("pincode", { state: state.name, city: city.name });
  return send(
    res,
    200,
    fetched,
    city.pincodes.map((entry) => ({
      pincode: entry.pincode,
      areas: entry.areas,
      listings: counts.get(entry.pincode) ?? 0,
      lat: entry.lat,
      lng: entry.lng,
    }))
  );
});

// ?state=Maharashtra&city=Pune: [{ name, listings }], the area names
// written on the site's properties there ("Baner Road"), most listed first,
// so area search can suggest names that find something. Both are optional;
// a city counts only with its state.
locationRoute.get("/locations/localities", async (req, res) => {
  const match = {};
  const stateText = str(req.query?.state);
  if (stateText) {
    const state = findState(stateText);
    if (!state) return send(res, 404, UNKNOWN_STATE);
    match.state = state.name;
    const cityText = str(req.query?.city);
    if (cityText) {
      const city = findCity(state.name, cityText);
      if (!city) return send(res, 404, `Unknown city or district of ${state.name}.`);
      match.city = city.name;
    }
  }
  // Names that differ only in letter case or spaces around them count once,
  // under the spelling added first.
  const rows = await propertyModel.aggregate([
    { $match: match },
    { $sort: { _id: 1 } },
    { $project: { name: { $trim: { input: { $ifNull: ["$location", ""] } } } } },
    { $match: { name: { $ne: "" } } },
    { $group: { _id: { $toLower: "$name" }, name: { $first: "$name" }, count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: MAX_LOCALITIES },
  ]);
  return send(res, 200, fetched, rows.map((row) => ({ name: row.name, listings: row.count })));
});

// Where a pincode is: [{ pincode, state, city, areas, lat, lng }], one entry
// per district it serves (most serve one).
locationRoute.get("/locations/pincode/:pincode", (req, res) => {
  const pincode = str(req.params.pincode);
  if (!PINCODE_PATTERN.test(pincode)) return send(res, 400, "Pincode must be 6 digits and cannot start with 0.");
  const places = pincodePlaces(pincode);
  if (!places.length) return send(res, 404, `Pincode ${pincode} was not found in India Post's directory.`);
  return send(res, 200, fetched, places.map(presentPincode));
});

// ?q=baner (at least 2 characters; digits search pincodes from 3): places
// whose name matches, each with its `listings`. Places that have properties
// come first; otherwise the best match: cities, states, then areas and
// pincodes. ?limit= up to 20 (default 10).
locationRoute.get("/locations/search", async (req, res) => {
  const q = str(req.query?.q);
  if (q.length > 60) return send(res, 400, "Search text can be at most 60 characters.");
  const limit = Math.min(Math.max(Math.trunc(num(req.query?.limit) ?? 10), 1), 20);
  // More than asked for, so places with properties that rank lower in the
  // name match can still make the list.
  const results = searchPlaces(q, Math.max(limit * 4, 40));
  if (!results.length) return send(res, 200, fetched, []);

  const rows = await propertyModel.aggregate([
    { $group: { _id: { state: "$state", city: "$city", pincode: "$pincode" }, count: { $sum: 1 } } },
  ]);
  const listings = (result) =>
    rows
      .filter(
        ({ _id }) =>
          _id.state === result.state &&
          (result.type === "state" || _id.city === result.city) &&
          (result.type === "state" || result.type === "city" || _id.pincode === result.pincode)
      )
      .reduce((total, row) => total + row.count, 0);
  const counted = results.map((result, rank) => ({ result: { ...result, listings: listings(result) }, rank }));
  counted.sort((a, b) => Number(b.result.listings > 0) - Number(a.result.listings > 0) || a.rank - b.rank);
  return send(res, 200, fetched, counted.slice(0, limit).map(({ result }) => result));
});

export default locationRoute;
