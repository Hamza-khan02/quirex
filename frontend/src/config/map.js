// Settings and helpers shared by the maps (components/map/).
//
// Map tiles come from OpenStreetMap unless VITE_MAP_TILE_URL names another
// tile service. OpenStreetMap's own servers are meant for light use: a busy
// site should use a tile provider (most have a free plan) and set
// VITE_MAP_TILE_URL and VITE_MAP_ATTRIBUTION to what it asks for.
export const TILE_URL = import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION =
  import.meta.env.VITE_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const MAX_ZOOM = 19;

// All of India in view.
export const INDIA = { lat: 22.6, lng: 79.0, zoom: 4 };

// The zoom that shows a place of each size.
export const ZOOM_FOR = { pin: 16, pincode: 13, city: 10, state: 6 };

// Roughly how far a pincode's or district's properties lie from its middle,
// in metres: drawn as a circle around an approximate point.
export const RADIUS_FOR = { pincode: 2500, city: 20000 };

// The area the backend accepts pins in (insideIndia in utils/locations.js).
export const insideIndia = (lat, lng) => lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;

// Six decimals: about 10 cm, as the backend stores them.
export const roundCoordinate = (value) => Math.round(value * 1e6) / 1e6;

export const directionsUrl = ({ lat, lng }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

export const openStreetMapUrl = ({ lat, lng }, zoom = ZOOM_FOR.pin) =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=${zoom}/${lat}/${lng}`;

// Kilometres between two points.
export const distanceKm = (a, b) => {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

const upTo1 = (value) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });

// "$250K", "$1.2M", "$900/mo": a price short enough for a map marker.
export const shortPrice = (price, listingType) => {
  const amount = Number(price);
  if (!Number.isFinite(amount)) return "–";
  const text =
    amount >= 1e6 ? `$${upTo1(amount / 1e6)}M` : amount >= 1e4 ? `$${upTo1(amount / 1e3)}K` : `$${amount.toLocaleString("en-US")}`;
  return listingType === "rent" ? `${text}/mo` : text;
};

// What an approximate point stands for: "the middle of pincode 411045",
// "the middle of Pune", "the middle of Goa".
export const pointNote = (point, property) => {
  if (point?.level === "pincode") return `the middle of pincode ${property.pincode}`;
  if (point?.level === "city") return `the middle of ${property.city}`;
  if (point?.level === "state") return `the middle of ${property.state}`;
  return "the area";
};
