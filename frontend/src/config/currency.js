import { useSyncExternalStore } from "react";
import { api } from "./api";

// Prices are saved in US dollars. Pages also show them in Indian rupees, at
// the rate the backend gives (/api/exchange-rate), loaded once per visit.
let rate = null; // { rate, date, live }
let loading = false;
const listeners = new Set();

const load = () => {
  if (rate || loading) return;
  loading = true;
  api
    .get("/api/exchange-rate")
    .then((response) => {
      const data = response?.data?.data;
      if (response?.data?.code == 200 && Number(data?.rate) > 0) {
        rate = data;
        for (const listener of listeners) listener();
      }
    })
    .catch(() => {})
    .finally(() => {
      loading = false;
    });
};

const subscribe = (listener) => {
  listeners.add(listener);
  load();
  return () => listeners.delete(listener);
};

// The rate once it has loaded ({ rate, date, live }), else null.
export const useRupeeRate = () => useSyncExternalStore(subscribe, () => rate);

// The same outside components; null until loaded.
export const currentRupeeRate = () => {
  load();
  return rate;
};

const upTo2 = (value) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

// Rupees as they are written in India: "₹2.31 Cr" (a crore is 1,00,00,000),
// "₹79.6 L" (a lakh is 1,00,000), "₹79,560". `exact` writes every digit:
// "₹2,31,40,000".
export const formatRupees = (amount, { exact = false } = {}) => {
  const value = Math.round(Number(amount));
  if (!Number.isFinite(value)) return "–";
  if (!exact && value >= 1e7) return `₹${upTo2(value / 1e7)} Cr`;
  if (!exact && value >= 1e5) return `₹${upTo2(value / 1e5)} L`;
  return `₹${value.toLocaleString("en-IN")}`;
};

// "≈ ₹2.31 Cr", or "≈ ₹45,000/month" for a rental: a dollar price in
// rupees. "" while the rate is unknown or the price is missing.
export const rupeePrice = (price, listingType, currentRate, options) => {
  const amount = Number(price);
  if (!currentRate || price === null || price === undefined || price === "" || !Number.isFinite(amount)) return "";
  return `≈ ${formatRupees(amount * currentRate.rate, options)}${listingType === "rent" ? "/month" : ""}`;
};

// "$1 = ₹92.56 on 23 Dec 2026", or without the day for the fixed rate.
export const rateNote = (currentRate) => {
  if (!currentRate) return "";
  const day = currentRate.date ? new Date(`${currentRate.date}T00:00:00`) : null;
  const when =
    day && !Number.isNaN(day.getTime())
      ? ` on ${day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
      : "";
  return `$1 = ₹${upTo2(currentRate.rate)}${when}`;
};

// ------------------------------------------------- typing prices in rupees

// The currency people type prices in (the search filters, the property
// form), remembered on this browser.
const TYPED_KEY = "priceCurrency";

export const typedCurrency = () => {
  try {
    return localStorage.getItem(TYPED_KEY) === "INR" ? "INR" : "USD";
  } catch {
    return "USD";
  }
};

export const rememberTypedCurrency = (currency) => {
  try {
    localStorage.setItem(TYPED_KEY, currency);
  } catch {
    // Storage is off (private browsing): the choice lasts for this page.
  }
};

// "85,00,000", "8500000" or "₹ 85,00,000" as a number; NaN if it isn't one.
export const readRupees = (value) => {
  const clean = String(value ?? "").replace(/[\s,₹]/g, "");
  return clean === "" ? NaN : Number(clean);
};

// Rupees in Indian digit groups, to the rupee: "85,00,000".
export const groupRupees = (amount) => Math.round(Number(amount)).toLocaleString("en-IN");

// Dollars for rupees, to the cent. The backend converts a search in rupees
// the same way, so a price typed in rupees is found by the same amount.
export const rupeesToDollars = (rupees, currentRate) => Math.round((rupees / currentRate.rate) * 100) / 100;
