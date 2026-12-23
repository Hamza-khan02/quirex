// Labels and formatting shared by every page that shows properties.
// The values match the backend (PROPERTY_TYPES / LISTING_TYPES in table.js).

export const PROPERTY_TYPES = [
  { value: "house", label: "House" },
  { value: "flat", label: "Flat" },
  { value: "shop", label: "Shop" },
  { value: "land", label: "Land" },
];

export const LISTING_TYPES = [
  { value: "sale", label: "For Sale" },
  { value: "rent", label: "For Rent" },
];

export const STATUS_LABELS = { available: "Available", sold: "Sold", rented: "Rented" };

// Facilities, in the backend's order (AMENITIES in table.js).
export const AMENITIES = [
  { value: "parking", label: "Parking" },
  { value: "lift", label: "Lift" },
  { value: "power-backup", label: "Power Backup" },
  { value: "security", label: "24×7 Security" },
  { value: "gym", label: "Gym" },
  { value: "pool", label: "Swimming Pool" },
  { value: "garden", label: "Garden" },
  { value: "furnished", label: "Furnished" },
  { value: "air-conditioning", label: "Air Conditioning" },
  { value: "pet-friendly", label: "Pet Friendly" },
];

export const labelFor = (options, value) =>
  options.find((option) => option.value === value)?.label ?? value;

// "$250,000" for a sale, "$900/month" for a rental, "–" when unknown.
export const formatPrice = (price, listingType) => {
  const amount = Number(price);
  if (price === null || price === undefined || !Number.isFinite(amount)) return "–";
  const text = `$${amount.toLocaleString("en-US")}`;
  return listingType === "rent" ? `${text}/month` : text;
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whether `text` names `part` as whole words: "Kothrud, Pune" names Pune.
const names = (text, part) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(part)}($|[^\\p{L}\\p{N}])`, "iu").test(text);

// Where a property is: "Baner Road, Pune". `full` adds the state and the
// pincode: "Baner Road, Pune, Maharashtra 411069". A city or state the area
// already names ("Kothrud, Pune") is not repeated.
export const formatPlace = (property, { full = false } = {}) => {
  const location = String(property?.location ?? "").trim();
  const city = String(property?.city ?? "").trim();
  const state = String(property?.state ?? "").trim();
  const pincode = String(property?.pincode ?? "").trim();
  const parts = location ? [location] : [];
  if (city && !names(location, city)) parts.push(city);
  if ((full || parts.length === 0) && state && !names(location, state)) parts.push(state);
  if (full && pincode) {
    if (parts.length) parts[parts.length - 1] += ` ${pincode}`;
    else parts.push(pincode);
  }
  return parts.join(", ");
};

export const dealLabel = (dealType) => (dealType === "rent" ? "Rented" : "Bought");

// Purchase/rent request statuses with their badge colours.
export const REQUEST_STATUS = {
  pending: { label: "Pending", badge: "bg-warning text-dark" },
  approved: { label: "Approved", badge: "bg-success" },
  rejected: { label: "Rejected", badge: "bg-danger" },
  cancelled: { label: "Cancelled", badge: "bg-secondary" },
};

export const requestTypeLabel = (dealType) => (dealType === "rent" ? "Rent" : "Buy");

// Most extra photos a property can have besides its cover (MAX_GALLERY in
// the backend).
export const MAX_GALLERY = 8;

// Site visit statuses with their badge colours.
export const VISIT_STATUS = {
  pending: { label: "Pending", badge: "bg-warning text-dark" },
  confirmed: { label: "Confirmed", badge: "bg-success" },
  declined: { label: "Declined", badge: "bg-danger" },
  cancelled: { label: "Cancelled", badge: "bg-secondary" },
};

// "14:00" -> "2:00 PM"
export const formatSlot = (slot) => {
  const [hours, minutes] = String(slot).split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return slot ?? "–";
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
};

// "2026-12-24" -> "Thu, 24 Dec 2026". The day is read as a calendar day,
// so it never shifts with the time zone.
export const formatDay = (day) => {
  if (!day) return "–";
  const date = new Date(`${day}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? day
    : date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};

// "YYYY-MM-DD" a number of days from today, in the visitor's own calendar.
export const localDay = (daysFromToday = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
