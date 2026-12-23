// Builds data/india-locations.json.gz: every state and union territory of
// India, its districts ("cities" in the app), their pincodes, the area
// (post office) names of each pincode and an approximate centre point for
// the map.
//
// The source is India Post's All India Pincode Directory, published on
// data.gov.in under the Government Open Data License - India. Pass the CSV
// from there (columns circlename, regionname, divisionname, officename,
// pincode, officetype, delivery, district, statename, latitude, longitude),
// or a JSON (.json or .json.gz) list of the same records:
//
//   node scripts/buildLocations.js path/to/all_india_pincode_directory.csv
//
// Re-run it when the directory changes, then restart the server.
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUTPUT = fileURLToPath(new URL("../data/india-locations.json.gz", import.meta.url));

// India's rough bounding box; coordinates outside it are mistakes.
const INSIDE_INDIA = (lat, lng) => lat >= 6.5 && lat <= 37.5 && lng >= 68 && lng <= 97.5;
// An office further than this from its district's middle is misplaced.
const MAX_KM_FROM_DISTRICT = 250;

// Common names people search by, for districts whose official name differs.
// `aka` is shown next to the name; `match` is only searched.
const DISTRICT_NAMES = {
  "KARNATAKA|BENGALURU URBAN": { aka: ["Bangalore"], match: ["Bengaluru", "Bangalore City"] },
  "HARYANA|GURUGRAM": { aka: ["Gurgaon"] },
  "GUJARAT|AHMADABAD": { aka: ["Ahmedabad"] },
  "UTTAR PRADESH|GAUTAM BUDDHA NAGAR": { aka: ["Noida"], match: ["Greater Noida"] },
  "ANDHRA PRADESH|VISAKHAPATANAM": { aka: ["Visakhapatnam"], match: ["Vizag"] },
  "ANDHRA PRADESH|Y.S.R.": { aka: ["Kadapa"], match: ["Cuddapah", "YSR Kadapa"] },
  "WEST BENGAL|24 PARAGANAS NORTH": { aka: ["North 24 Parganas"] },
  "WEST BENGAL|24 PARAGANAS SOUTH": { aka: ["South 24 Parganas"] },
  "KARNATAKA|DAKSHINA KANNADA": { aka: ["Mangaluru"], match: ["Mangalore"] },
  "KERALA|ERNAKULAM": { aka: ["Kochi"], match: ["Cochin"] },
  "ASSAM|KAMRUP METRO": { aka: ["Guwahati"] },
  "MAHARASHTRA|MUMBAI": { match: ["Bombay"] },
  "WEST BENGAL|KOLKATA": { match: ["Calcutta"] },
  "TAMIL NADU|CHENNAI": { match: ["Madras"] },
  "KERALA|THIRUVANANTHAPURAM": { match: ["Trivandrum"] },
  "KARNATAKA|MYSURU": { match: ["Mysore"] },
  "TELANGANA|HYDERABAD": { match: ["Secunderabad"] },
  // Renamed districts: the new official name is shown beside the
  // directory's.
  "MAHARASHTRA|AURANGABAD": { aka: ["Chhatrapati Sambhajinagar"] },
  "MAHARASHTRA|OSMANABAD": { aka: ["Dharashiv"] },
  "MAHARASHTRA|AHMEDNAGAR": { aka: ["Ahilyanagar"] },
  "MADHYA PRADESH|HOSHANGABAD": { aka: ["Narmadapuram"] },
  "TAMIL NADU|TUTICORIN": { aka: ["Thoothukudi"] },
  "ODISHA|SONEPUR": { aka: ["Subarnapur"] },
  "ODISHA|BALESHWAR": { aka: ["Balasore"] },
  "PUNJAB|S.A.S NAGAR": { aka: ["Mohali"] },
  "PUNJAB|SHAHID BHAGAT SINGH NAGAR": { aka: ["Nawanshahr"] },
  "UTTAR PRADESH|KHERI": { aka: ["Lakhimpur Kheri"] },
  // Spelt differently in the directory: `name` is the official spelling;
  // the directory's stays searchable.
  "UTTARAKHAND|UDAM SINGH NAGAR": { name: "Udham Singh Nagar" },
  "UTTARAKHAND|UTTAR KASHI": { name: "Uttarkashi" },
  "UTTARAKHAND|RUDRA PRAYAG": { name: "Rudraprayag" },
  "UTTAR PRADESH|SANT KABEER NAGAR": { name: "Sant Kabir Nagar" },
  "UTTAR PRADESH|KUSHI NAGAR": { name: "Kushinagar" },
  "TELANGANA|JANGOAN": { name: "Jangaon" },
  "KARNATAKA|VIJAYNAGAR": { name: "Vijayanagara" },
  // Older names still in use, found by search only.
  "KARNATAKA|KALABURAGI": { match: ["Gulbarga"] },
  "KARNATAKA|BELAGAVI": { match: ["Belgaum"] },
  "KARNATAKA|BALLARI": { match: ["Bellary"] },
  "KARNATAKA|SHIVAMOGGA": { match: ["Shimoga"] },
  "KARNATAKA|VIJAYAPURA": { match: ["Bijapur"] },
  "KARNATAKA|TUMAKURU": { match: ["Tumkur"] },
  "ODISHA|ANUGUL": { match: ["Angul"] },
  "ODISHA|KENDUJHAR": { match: ["Keonjhar"] },
  "GUJARAT|KACHCHH": { match: ["Kutch"] },
  "GUJARAT|DOHAD": { match: ["Dahod"] },
  "GUJARAT|MAHESANA": { match: ["Mehsana"] },
};

// Delhi's districts are named by direction in the directory ("SOUTH WEST");
// their official names end in "Delhi".
const DELHI_DIRECTIONS = new Set(["CENTRAL", "EAST", "NORTH", "NORTH EAST", "NORTH WEST", "SOUTH", "SOUTH EAST", "SOUTH WEST", "WEST"]);

const SMALL_WORDS = new Set(["and", "of", "the"]);

// "ANDAMAN AND NICOBAR ISLANDS" -> "Andaman and Nicobar Islands",
// "Y.S.R." stays "Y.S.R.", "KAIMUR (BHABUA)" -> "Kaimur (Bhabua)".
export const titleCase = (text) =>
  text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word, i) =>
      i > 0 && SMALL_WORDS.has(word) ? word : word.replace(/(^|[^a-z'])([a-z])/g, (_, before, letter) => before + letter.toUpperCase())
    )
    .join(" ");

const stateName = (raw) => titleCase(raw.replace(/^THE\s+/i, ""));

const districtName = (state, raw) => {
  const upper = raw.toUpperCase().trim();
  if (state === "DELHI" && DELHI_DIRECTIONS.has(upper)) return `${titleCase(upper)} Delhi`;
  return titleCase(upper);
};

// Post office names without the office type: "Kothimir B.O" -> "Kothimir",
// "Town Hall SO Mumbai" -> "Town Hall Mumbai", "CAT EXTENSION COUNTER" ->
// "Cat Extension Counter".
const OFFICE_TYPE = /(^|\s)(?:B\.O\.?|BO|S\.O\.?|SO|H\.O\.?|HO|G\.P\.O\.?|GPO|N\.D\.S\.O\.?|NDSO|E\.D\.S\.O\.?|EDSO|D\.S\.O\.?|DSO|PO|P\.O\.?)(?=\s|\)|$)/g;
export const areaName = (raw) => {
  let name = String(raw).replace(OFFICE_TYPE, "$1").replace(/\(\s*\)/g, "").replace(/\s+/g, " ").trim();
  name = name.replace(/[\s,-]+$/, "").replace(/^[\s,-]+/, "");
  if (name.length > 3 && !/[a-z]/.test(name)) name = titleCase(name);
  return name;
};

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const centre = (points) =>
  points.length ? { lat: median(points.map((p) => p.lat)), lng: median(points.map((p) => p.lng)) } : null;

const km = (a, b) => {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

const round = (n) => Math.round(n * 10000) / 10000;

// ---- Reading the source ----

// A small CSV reader: quoted fields, doubled quotes, commas and line breaks
// inside quotes.
const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
};

// Records as { office, pincode, district, state, lat, lng }.
const readSource = (file) => {
  const raw = fs.readFileSync(file);
  if (/\.csv$/i.test(file)) {
    const [header, ...rows] = parseCsv(raw.toString("utf8").replace(/^\uFEFF/, ""));
    const column = (name) => header.findIndex((h) => h.trim().toLowerCase() === name);
    const at = Object.fromEntries(["officename", "pincode", "district", "statename", "latitude", "longitude"].map((n) => [n, column(n)]));
    if (Object.values(at).some((i) => i < 0)) throw new Error(`The CSV needs the columns ${Object.keys(at).join(", ")}.`);
    return rows
      .filter((r) => r.length > 1)
      .map((r) => ({
        office: r[at.officename],
        pincode: r[at.pincode],
        district: r[at.district],
        state: r[at.statename],
        lat: Number(r[at.latitude]),
        lng: Number(r[at.longitude]),
      }));
  }
  const text = /\.gz$/i.test(file) ? zlib.gunzipSync(raw).toString("utf8") : raw.toString("utf8");
  return JSON.parse(text).map((r) => ({
    office: r.officename ?? r.o,
    pincode: String(r.pincode ?? r.p),
    district: r.district ?? r.i,
    state: r.statename ?? r.s,
    lat: Number(r.latitude ?? r.a),
    lng: Number(r.longitude ?? r.n),
  }));
};

// ---- Building ----

export const buildLocations = (records) => {
  const clean = records
    .map((r) => ({
      ...r,
      pincode: String(r.pincode ?? "").trim(),
      state: String(r.state ?? "").trim().toUpperCase(),
      district: String(r.district ?? "").trim().toUpperCase(),
      office: String(r.office ?? "").trim(),
    }))
    .filter((r) => /^[1-9]\d{5}$/.test(r.pincode));
  const known = (r) => r.state && r.state !== "NA" && r.district && r.district !== "NA";

  // Offices without a state or district take their pincode's, when the
  // pincode belongs to exactly one district elsewhere in the directory.
  const pinPlaces = new Map();
  for (const r of clean.filter(known)) {
    const places = pinPlaces.get(r.pincode) ?? new Set();
    places.add(`${r.state}|${r.district}`);
    pinPlaces.set(r.pincode, places);
  }
  let dropped = 0;
  const placed = [];
  for (const r of clean) {
    if (known(r)) {
      placed.push(r);
      continue;
    }
    const places = pinPlaces.get(r.pincode);
    if (places?.size === 1) {
      const [state, district] = [...places][0].split("|");
      placed.push({ ...r, state, district });
    } else dropped += 1;
  }

  // Group by state -> district -> pincode.
  const states = new Map();
  for (const r of placed) {
    const state = states.get(r.state) ?? new Map();
    states.set(r.state, state);
    const district = state.get(r.district) ?? new Map();
    state.set(r.district, district);
    const pin = district.get(r.pincode) ?? { areas: new Map(), points: [] };
    district.set(r.pincode, pin);
    const area = areaName(r.office);
    if (area && !pin.areas.has(area.toLowerCase())) pin.areas.set(area.toLowerCase(), area);
    if (Number.isFinite(r.lat) && Number.isFinite(r.lng) && INSIDE_INDIA(r.lat, r.lng)) pin.points.push({ lat: r.lat, lng: r.lng });
  }

  const used = new Set();
  const output = [...states.entries()]
    .map(([stateKey, districts]) => {
      const cities = [...districts.entries()].map(([districtKey, pins]) => {
        // Drop office points far from the district's middle before taking
        // each pincode's centre.
        const middle = centre([...pins.values()].flatMap((p) => p.points));
        const pincodes = [...pins.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([pincode, pin]) => {
            const near = middle ? pin.points.filter((p) => km(p, middle) <= MAX_KM_FROM_DISTRICT) : [];
            const point = centre(near);
            const areas = [...pin.areas.values()].sort((a, b) => a.localeCompare(b));
            return point ? [pincode, areas, round(point.lat), round(point.lng)] : [pincode, areas];
          });
        const point = centre(pincodes.filter((p) => p.length === 4).map((p) => ({ lat: p[2], lng: p[3] })));
        const key = `${stateKey}|${districtKey}`;
        const names = DISTRICT_NAMES[key];
        if (names) used.add(key);
        const directoryName = districtName(stateKey, districtKey);
        const match = [...(names?.match ?? []), ...(names?.name ? [directoryName] : [])];
        return {
          name: names?.name ?? directoryName,
          ...(names?.aka && { aka: names.aka }),
          ...(match.length && { match }),
          ...(point && { lat: round(point.lat), lng: round(point.lng) }),
          pincodes,
        };
      });
      cities.sort((a, b) => a.name.localeCompare(b.name));
      const point = centre(cities.filter((c) => c.lat !== undefined));
      return { name: stateName(stateKey), ...(point && { lat: round(point.lat), lng: round(point.lng) }), cities };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const missing = Object.keys(DISTRICT_NAMES).filter((key) => !used.has(key));
  return { states: output, dropped, missing };
};

const main = () => {
  const input = process.argv[2];
  if (!input) {
    console.error("Usage: node scripts/buildLocations.js <All India Pincode Directory .csv | .json | .json.gz>");
    process.exit(1);
  }
  const records = readSource(path.resolve(input));
  const { states, dropped, missing } = buildLocations(records);
  if (missing.length) console.warn(`Common names not applied (district not found): ${missing.join(", ")}`);
  const data = {
    source: "India Post, All India Pincode Directory (data.gov.in), Government Open Data License - India",
    built: new Date().toISOString().slice(0, 10),
    offices: records.length,
    states,
  };
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, zlib.gzipSync(JSON.stringify(data), { level: 9 }));
  const cities = states.reduce((n, s) => n + s.cities.length, 0);
  const pins = new Set(states.flatMap((s) => s.cities.flatMap((c) => c.pincodes.map((p) => p[0])))).size;
  console.log(
    `${states.length} states and union territories, ${cities} districts, ${pins} pincodes from ${records.length} offices` +
      ` (${dropped} without a known district left out). Wrote ${path.relative(process.cwd(), OUTPUT)} (${Math.round(fs.statSync(OUTPUT).size / 1024)} KB).`
  );
};

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
