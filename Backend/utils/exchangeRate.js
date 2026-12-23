// The US dollar to Indian rupee rate, so prices (saved in dollars) can be
// shown in rupees too. It comes from Frankfurter's free central bank rates
// (no key needed) and is refreshed every 12 hours. Until the first answer,
// or when the service can't be reached, USD_TO_INR from the .env file is
// used. EXCHANGE_RATE_URL changes the source; set it empty to always use
// USD_TO_INR.

// Rupees for $1 when USD_TO_INR is not set (December 2026).
const DEFAULT_RATE = 92.5;
const DEFAULT_SOURCE = "https://api.frankfurter.dev/v2/rate/USD/INR";
// Rates outside this range are taken as a broken answer or a typing mistake.
const MIN_RATE = 20;
const MAX_RATE = 500;
const REFRESH_EVERY = 12 * 60 * 60 * 1000;
const RETRY_AFTER = 30 * 60 * 1000;
const TIMEOUT = 5000;

const sensible = (value) => Number.isFinite(value) && value >= MIN_RATE && value <= MAX_RATE;

const sourceUrl = () => (process.env.EXCHANGE_RATE_URL ?? DEFAULT_SOURCE).trim();

let warnedFixed = false;
export const fixedRate = () => {
  const text = (process.env.USD_TO_INR ?? "").trim();
  const value = Number(text);
  if (text && sensible(value)) return value;
  if (text && !warnedFixed) {
    warnedFixed = true;
    console.warn(`USD_TO_INR must be a number of rupees for $1, between ${MIN_RATE} and ${MAX_RATE}; using ${DEFAULT_RATE}.`);
  }
  return DEFAULT_RATE;
};

// The rate in an answer from Frankfurter: { rate, date } from /v2/rate,
// a list of those from /v2/rates, or { rates: { INR }, date } from /v1.
export const readRate = (body) => {
  const entry = Array.isArray(body) ? body.find((item) => item?.quote === "INR") ?? body[0] : body;
  const value = Number(entry?.rate ?? entry?.rates?.INR);
  if (!sensible(value)) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(entry?.date ?? "") ? entry.date : null;
  return { rate: Math.round(value * 10000) / 10000, date };
};

let live = null;
let nextUpdate = 0;
let updating = null;

const fetchRate = async (url) => {
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!response.ok) throw new Error(`the service answered ${response.status}`);
    const rate = readRate(await response.json().catch(() => null));
    if (!rate) throw new Error("the answer had no usable rate");
    live = rate;
    nextUpdate = Date.now() + REFRESH_EVERY;
  } catch (problem) {
    nextUpdate = Date.now() + RETRY_AFTER;
    const reason = problem.name === "TimeoutError" ? "no answer in time" : problem.message;
    console.warn(`Could not update the dollar to rupee rate (${reason}); using ${live ? "the last one" : "USD_TO_INR"} for now.`);
  }
};

// Starts an update when one is due and gives its promise; never waits.
export const updateExchangeRate = () => {
  const url = sourceUrl();
  if (!url || updating || Date.now() < nextUpdate) return updating;
  updating = fetchRate(url).finally(() => {
    updating = null;
  });
  return updating;
};

// { rate, date, live }: rupees for $1, the day the rate is from (null for
// the fixed rate) and whether it came from the service.
export const exchangeRate = () => {
  updateExchangeRate();
  return live ? { rate: live.rate, date: live.date, live: true } : { rate: fixedRate(), date: null, live: false };
};

// Dollars for an amount in rupees at the current rate, to the cent. The
// property form converts a price typed in rupees the same way, so a search
// in rupees finds it by the same amount.
export const rupeesToDollars = (rupees) => Math.round((rupees / exchangeRate().rate) * 100) / 100;
