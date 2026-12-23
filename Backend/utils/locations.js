// India's states, districts ("cities" in the app) and pincodes, from India
// Post's All India Pincode Directory (data/india-locations.json.gz, built by
// scripts/buildLocations.js). Loaded on first use and kept in memory.
//
// Places are stored on properties with their display names:
//   state "Maharashtra", city "Pune", pincode "411045".
import fs from "node:fs";
import zlib from "node:zlib";

const DATA_FILE = new URL("../data/india-locations.json.gz", import.meta.url);

export const PINCODE_PATTERN = /^[1-9]\d{5}$/;

const key = (text) => String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");

let loaded = null;

const load = () => {
  if (loaded) return loaded;
  const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(DATA_FILE)).toString("utf8"));
  const stateByKey = new Map();
  const citiesByKey = new Map();
  const pincodes = new Map();
  const areas = [];

  const states = raw.states.map((rawState) => {
    const state = { name: rawState.name, lat: rawState.lat ?? null, lng: rawState.lng ?? null, cities: [] };
    stateByKey.set(key(state.name), state);
    state.cities = rawState.cities.map((rawCity) => {
      const city = {
        name: rawCity.name,
        aka: rawCity.aka ?? [],
        state: state.name,
        lat: rawCity.lat ?? null,
        lng: rawCity.lng ?? null,
        pincodes: [],
      };
      for (const name of [city.name, ...city.aka, ...(rawCity.match ?? [])]) {
        const list = citiesByKey.get(key(name)) ?? [];
        if (!list.includes(city)) list.push(city);
        citiesByKey.set(key(name), list);
      }
      city.pincodes = rawCity.pincodes.map(([pincode, names, lat, lng]) => {
        const entry = { pincode, areas: names, lat: lat ?? city.lat, lng: lng ?? city.lng, approximate: lat === undefined, city };
        const list = pincodes.get(pincode) ?? [];
        list.push(entry);
        pincodes.set(pincode, list);
        for (const area of names) areas.push({ key: key(area), area, entry });
        return entry;
      });
      return city;
    });
    return state;
  });

  loaded = { source: raw.source, states, stateByKey, citiesByKey, pincodes, areas };
  return loaded;
};

// Read once at startup by tests and tools that want the data ready.
export const locationData = () => load();

export const listStates = () => load().states;

export const findState = (text) => load().stateByKey.get(key(text)) ?? null;

// Cities (districts) called `text` (or by a common name, e.g. "Noida"),
// within a state when one is given.
export const findCities = (text, stateName) => {
  const list = load().citiesByKey.get(key(text)) ?? [];
  return stateName ? list.filter((city) => city.state === stateName) : list;
};

export const findCity = (stateName, text) => findCities(text, stateName)[0] ?? null;

// Where a pincode is: one entry per district it serves.
export const pincodePlaces = (pincode) => load().pincodes.get(String(pincode ?? "").trim()) ?? [];

// What a pincode entry looks like in API answers.
export const presentPincode = (entry) => ({
  pincode: entry.pincode,
  state: entry.city.state,
  city: entry.city.name,
  areas: entry.areas,
  lat: entry.lat,
  lng: entry.lng,
});

// Places matching what someone typed: cities and states by name, pincodes
// by their first digits, and areas (post office names). At most `limit`,
// best first: whole-name matches, then names that start with the text,
// then names that contain it.
export const searchPlaces = (text, limit = 10) => {
  const query = key(text);
  if (query.length < 2) return [];
  const data = load();
  const results = [];
  const seen = new Set();
  const add = (id, result) => {
    if (results.length >= limit || seen.has(id)) return;
    seen.add(id);
    results.push(result);
  };

  if (/^\d+$/.test(query)) {
    if (query.length >= 3) {
      for (const [pincode, entries] of data.pincodes) {
        if (!pincode.startsWith(query)) continue;
        for (const entry of entries) {
          add(`p:${pincode}:${entry.city.state}:${entry.city.name}`, { type: "pincode", ...presentPincode(entry), areas: entry.areas.slice(0, 5) });
        }
        if (results.length >= limit) break;
      }
    }
    return results;
  }

  const rank = (name) => (key(name) === query ? 0 : key(name).startsWith(query) ? 1 : key(name).includes(query) ? 2 : 3);

  const states = data.states.filter((s) => rank(s.name) < 3).sort((a, b) => rank(a.name) - rank(b.name));
  const cities = data.states
    .flatMap((s) => s.cities)
    .map((city) => ({ city, score: Math.min(...[city.name, ...city.aka].map(rank), ...(data.citiesByKey.get(query)?.includes(city) ? [0] : [])) }))
    .filter(({ score }) => score < 3)
    .sort((a, b) => a.score - b.score || a.city.name.localeCompare(b.city.name));
  const areas = [0, 1, 2].flatMap((score) => data.areas.filter((area) => (score === 0 ? area.key === query : score === 1 ? area.key !== query && area.key.startsWith(query) : !area.key.startsWith(query) && area.key.includes(query))).slice(0, limit));

  for (const { city, score } of cities) if (score === 0) add(`c:${city.state}:${city.name}`, { type: "city", state: city.state, city: city.name, aka: city.aka, lat: city.lat, lng: city.lng });
  for (const state of states) if (rank(state.name) === 0) add(`s:${state.name}`, { type: "state", state: state.name, lat: state.lat, lng: state.lng });
  for (const { city, score } of cities) if (score > 0) add(`c:${city.state}:${city.name}`, { type: "city", state: city.state, city: city.name, aka: city.aka, lat: city.lat, lng: city.lng });
  for (const state of states) add(`s:${state.name}`, { type: "state", state: state.name, lat: state.lat, lng: state.lng });
  for (const area of areas) {
    const { areas: _all, ...place } = presentPincode(area.entry);
    add(`a:${area.entry.pincode}:${area.entry.city.name}:${area.key}`, { type: "area", area: area.area, ...place });
  }
  return results;
};

// Checks a place sent with a property and returns it with display names:
//   { place: { state, city, pincode } } or { error }.
// Every part is optional; what is sent must exist and agree:
//   - the state must be a state or union territory of India
//   - the city must be one of the state's districts (a common name such as
//     "Noida" works too); without a state, it must be in only one state
//   - the pincode must exist and, with a state or city, be in it. Alone, it
//     fills in its state and city.
export const resolvePlace = ({ state, city, pincode } = {}) => {
  const stateText = String(state ?? "").trim();
  const cityText = String(city ?? "").trim();
  const pin = String(pincode ?? "").trim();

  let foundState = null;
  if (stateText) {
    foundState = findState(stateText);
    if (!foundState) return { error: `Unknown state "${stateText}". Choose one of India's states or union territories.` };
  }

  let foundCity = null;
  if (cityText) {
    const matches = findCities(cityText, foundState?.name);
    if (!matches.length) {
      return {
        error: foundState
          ? `"${cityText}" is not a city or district of ${foundState.name}.`
          : `Unknown city "${cityText}". Choose a district of India.`,
      };
    }
    if (matches.length > 1) {
      return { error: `"${cityText}" is in more than one state (${matches.map((c) => c.state).join(", ")}). Choose the state too.` };
    }
    foundCity = matches[0];
    foundState = foundState ?? findState(foundCity.state);
  }

  if (pin) {
    if (!PINCODE_PATTERN.test(pin)) return { error: "Pincode must be 6 digits and cannot start with 0." };
    const entries = pincodePlaces(pin);
    if (!entries.length) return { error: `Pincode ${pin} was not found in India Post's directory.` };
    const fitting = entries.filter(
      (entry) => (!foundCity || entry.city === foundCity) && (!foundState || entry.city.state === foundState.name)
    );
    if (!fitting.length) {
      const where = entries.map((entry) => `${entry.city.name}, ${entry.city.state}`).join(" or ");
      return { error: `Pincode ${pin} is in ${where}.` };
    }
    if (!foundCity && fitting.length === 1) foundCity = fitting[0].city;
    if (!foundState) foundState = findState(fitting[0].city.state);
  }

  return { place: { state: foundState?.name ?? "", city: foundCity?.name ?? "", pincode: pin } };
};

// A best guess at the place in free text such as "Pune", "Baner, Pune" or
// "Noida": the last part that names exactly one city, or a state, or a
// pincode. Returns null when nothing matches for certain.
export const guessPlace = (text) => {
  const parts = String(text ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .reverse();
  for (const part of parts) {
    if (PINCODE_PATTERN.test(part)) {
      const entries = pincodePlaces(part);
      if (entries.length === 1) return { state: entries[0].city.state, city: entries[0].city.name, pincode: part };
    }
    const cities = findCities(part);
    if (cities.length === 1) return { state: cities[0].state, city: cities[0].name, pincode: "" };
    const state = findState(part);
    if (state) return { state: state.name, city: "", pincode: "" };
  }
  return null;
};

// A point to show a place on the map: the pincode's centre, else the
// city's, else the state's. `approximate` is true unless the point is the
// pincode's own.
export const placePoint = ({ state, city, pincode } = {}) => {
  if (pincode) {
    const entry = pincodePlaces(pincode).find((e) => (!city || e.city.name === city) && (!state || e.city.state === state));
    if (entry?.lat != null) return { lat: entry.lat, lng: entry.lng, approximate: true, level: "pincode" };
  }
  if (city) {
    const found = findCity(state || undefined, city) ?? (state ? null : findCities(city)[0]);
    if (found?.lat != null) return { lat: found.lat, lng: found.lng, approximate: true, level: "city" };
  }
  if (state) {
    const found = findState(state);
    if (found?.lat != null) return { lat: found.lat, lng: found.lng, approximate: true, level: "state" };
  }
  return null;
};

// India's bounding box: a pin outside it is a mistake.
export const insideIndia = (lat, lng) => lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;
