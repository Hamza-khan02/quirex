import { api } from "./api";
import { INDIA, ZOOM_FOR } from "./map";

// India's states, cities (districts) and pincodes for the location pickers,
// from the backend's /api/locations endpoints. Answers are kept for two
// minutes, so moving between pages doesn't ask again.
const KEEP_FOR = 2 * 60 * 1000;
const answers = new Map();

// Six digits, not starting with 0 (as the backend checks).
export const PINCODE_PATTERN = /^[1-9]\d{5}$/;

// The { code, message, data } answer to a GET; code 0 when the server could
// not be reached. Only answers that will not change soon are kept.
const load = (path) => {
  const kept = answers.get(path);
  if (kept && Date.now() - kept.at < KEEP_FOR) return kept.promise;
  const promise = api.get(path).then(
    (response) => response?.data ?? { code: 0, message: "No answer from the server." },
    () => ({ code: 0, message: "Could not reach the server. Check your connection." })
  );
  answers.set(path, { at: Date.now(), promise });
  promise.then((body) => {
    if (body.code != 200 && body.code != 404) answers.delete(path);
  });
  return promise;
};

// The list in an answer, or [] when there is none.
const list = async (path) => {
  const body = await load(path);
  return body.code == 200 && Array.isArray(body.data) ? body.data : [];
};

const query = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();

// [{ name, listings, lat, lng }]
export const getStates = () => list("/api/locations/states");

// [{ name, aka, listings, lat, lng }], the state's cities and districts.
export const getCities = (state) =>
  state ? list(`/api/locations/cities?${query({ state })}`) : Promise.resolve([]);

// [{ pincode, areas, listings, lat, lng }]
export const getPincodes = (state, city) =>
  state && city ? list(`/api/locations/pincodes?${query({ state, city })}`) : Promise.resolve([]);

// [{ name, listings }]: area names written on the site's properties there.
export const getLocalities = (state, city) => list(`/api/locations/localities?${query({ state, city })}`);

// { places: [{ pincode, state, city, areas, lat, lng }], message }: where a
// pincode is. `places` is empty, with the reason in `message`, when unknown.
export const lookupPincode = async (pincode) => {
  const body = await load(`/api/locations/pincode/${encodeURIComponent(pincode)}`);
  return body.code == 200 ? { places: body.data, message: "" } : { places: [], message: body.message };
};

// Forgets every kept answer, so the numbers of properties shown are fresh
// after a property is added or changed.
export const forgetLocations = () => answers.clear();

// "Gautam Buddha Nagar (Noida)"
export const cityLabel = (city) =>
  city?.aka?.length ? `${city.name} (${city.aka.join(", ")})` : city?.name ?? "";

// "1 property", "3 properties"
export const propertiesCount = (count) => `${count} ${count === 1 ? "property" : "properties"}`;

// The middle of the most precise place known, for centring a map:
// { lat, lng, zoom, level, name }. India as a whole when nothing is chosen.
export const placeCentre = async ({ state, city, pincode }) => {
  if (state && city && pincode) {
    const found = (await getPincodes(state, city)).find((entry) => entry.pincode === pincode);
    if (found?.lat != null) return { lat: found.lat, lng: found.lng, zoom: ZOOM_FOR.pincode, level: "pincode", name: `pincode ${pincode}` };
  }
  if (state && city) {
    const found = (await getCities(state)).find((entry) => entry.name === city);
    if (found?.lat != null) return { lat: found.lat, lng: found.lng, zoom: ZOOM_FOR.city, level: "city", name: city };
  }
  if (state) {
    const found = (await getStates()).find((entry) => entry.name === state);
    if (found?.lat != null) return { lat: found.lat, lng: found.lng, zoom: ZOOM_FOR.state, level: "state", name: state };
  }
  return { ...INDIA, level: "india", name: "India" };
};
