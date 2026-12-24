// Prices as the website shows them: dollars (how they are saved), with the
// rupee amount at the current rate.
import { exchangeRate } from "./exchangeRate.js";

// "$250,000" or "$900/month".
export const usd = (price, listingType) => {
  const amount = Number(price);
  if (!Number.isFinite(amount)) return "";
  return `$${amount.toLocaleString("en-US")}${listingType === "rent" ? "/month" : ""}`;
};

const upTo2 = (value) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

// "≈ ₹2.31 Cr", "≈ ₹79.6 L" or "≈ ₹45,000/month", like the website.
export const inr = (price, listingType) => {
  const amount = Math.round(Number(price) * exchangeRate().rate);
  if (!Number.isFinite(amount)) return "";
  const text =
    amount >= 1e7 ? `₹${upTo2(amount / 1e7)} Cr` : amount >= 1e5 ? `₹${upTo2(amount / 1e5)} L` : `₹${amount.toLocaleString("en-IN")}`;
  return `≈ ${text}${listingType === "rent" ? "/month" : ""}`;
};

// "$250,000 (≈ ₹2.31 Cr)", or "" without a price.
export const usdAndInr = (price, listingType) => {
  const dollars = usd(price, listingType);
  return dollars ? `${dollars} (${inr(price, listingType)})` : "";
};
