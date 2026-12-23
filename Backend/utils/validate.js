// Request fields are read through these helpers. Anything that is not a plain
// string (for example {"$ne": null} sent as JSON) becomes '', so it can never
// reach a MongoDB query as an operator.

export const str = (value) => (typeof value === "string" ? value.trim() : "");

// A form field sent once, several times (an array) or not at all, as a list
// of non-empty strings.
export const strList = (value) =>
  (Array.isArray(value) ? value : [value]).map(str).filter(Boolean);

// A real calendar day written as "YYYY-MM-DD".
export const isDay = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

// Passwords are not trimmed: spaces are allowed characters.
export const passwordField = (value) => (typeof value === "string" ? value : "");

export const MIN_PASSWORD = 8;
// bcrypt ignores everything after 72 bytes.
export const MAX_PASSWORD = 72;

export const passwordError = (password) =>
  password.length < MIN_PASSWORD || password.length > MAX_PASSWORD
    ? `Password must be ${MIN_PASSWORD}-${MAX_PASSWORD} characters.`
    : null;

export const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const isObjectId = (value) =>
  typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

// Reads a number from a form field or query string. Empty strings and
// anything that is not a finite number give undefined.
export const num = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

// Makes user text safe to use inside a RegExp (matched literally).
export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
