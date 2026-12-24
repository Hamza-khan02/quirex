// Owners and agents ("listers"): how they are named, and links to call them
// or write to them on WhatsApp.

export const LISTER_LABELS = { owner: "Owner", agent: "Agent" };

// What a RERA registration number may hold, as the backend checks it. The
// format differs from state to state.
export const RERA_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/.\- ]*$/;

export const listerLabel = (lister) => LISTER_LABELS[lister?.type] ?? "Owner";

// "Verified Agent", or just "Owner" when the admin hasn't checked them yet.
export const listerTitle = (lister) => `${lister?.verified ? "Verified " : ""}${listerLabel(lister)}`;

// A tel: link for a phone number as people type it ("98765 43210",
// "+91-98765-43210"). Null when there are no digits.
export const telLink = (phone) => {
  const cleaned = String(phone ?? "").replace(/[^\d+]/g, "");
  return /\d/.test(cleaned) ? `tel:${cleaned}` : null;
};

// WhatsApp needs the number with its country code. Indian numbers come in
// many forms: 98765 43210, 098765 43210, +91 98765 43210, 919876543210.
// Null when the number can't be read.
export const whatsappNumber = (phone) => {
  const raw = String(phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (raw.startsWith("+") && digits.length >= 8 && digits.length <= 15) return digits;
  return null;
};

export const whatsappLink = (phone, text) => {
  const number = whatsappNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
};

// "Member since March 2026"
export const memberSince = (date) => {
  const when = date ? new Date(date) : null;
  return when && !Number.isNaN(when.getTime())
    ? `Member since ${when.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`
    : "";
};
