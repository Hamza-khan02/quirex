import express from "express";
import mongoose from "mongoose";
import {
  propertyModel,
  buyerModel,
  requestModel,
  visitModel,
  contactModel,
  userModel,
  dealsByProperty,
  findByIds,
  ACCOUNT_TYPES,
} from "../model/table.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { str, num, isObjectId } from "../utils/validate.js";

const statsRoute = express.Router();
const adminOnly = [authenticate, requireRole("admin")];

const MAX_MONTHS = 24;
const DEFAULT_MONTHS = 12;

// A time zone name the server knows (e.g. "Asia/Kolkata"), or UTC.
export const timeZoneFrom = (value) => {
  const zone = str(value);
  if (!zone) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return null;
  }
};

// Puts dates into months ("YYYY-MM") as seen in a time zone.
const monthOf = (timeZone) => {
  const format = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit" });
  return (date) => {
    const parts = format.formatToParts(date);
    const part = (type) => parts.find((p) => p.type === type).value;
    return `${part("year")}-${part("month")}`;
  };
};

// The last `count` months, oldest first, ending with the current one.
const lastMonths = (count, month) => {
  const [year, current] = month(new Date()).split("-").map(Number);
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, current - 1 - (count - 1 - i), 1)).toISOString().slice(0, 7)
  );
};

// Records are dated by their _id, which every record has (older ones may
// lack createdAt). The search starts a day before the first month in UTC, so
// no time zone is cut short; records outside the months are dropped later.
const firstId = (months) => {
  const start = Date.parse(`${months[0]}-01T00:00:00Z`) - 24 * 60 * 60 * 1000;
  return mongoose.Types.ObjectId.createFromTime(Math.floor(start / 1000));
};

// Admin: numbers for the dashboard's charts.
//   months  how many months, ending with this one (default 12, at most 24)
//   tz      the admin's time zone, so a month starts at their midnight
// Responds with the month keys ("YYYY-MM", oldest first) and, per month:
// properties sold and rented, the value of the properties sold, purchase
// and rent requests, site visits booked, enquiries and new users. Plus the
// listings today: available, sold and rented.
statsRoute.get("/admin-stats", adminOnly, async (req, res) => {
  const timeZone = timeZoneFrom(req.query?.tz);
  if (!timeZone) return send(res, 400, "Unknown time zone.");
  const asked = req.query?.months === undefined ? DEFAULT_MONTHS : num(req.query.months);
  if (!Number.isInteger(asked) || asked < 1 || asked > MAX_MONTHS) {
    return send(res, 400, `Months must be a whole number from 1 to ${MAX_MONTHS}.`);
  }
  const month = monthOf(timeZone);
  const months = lastMonths(asked, month);
  const index = new Map(months.map((key, i) => [key, i]));
  const since = { _id: { $gte: firstId(months) } };

  // Counts records per month, calling add(i, record) for each one in range.
  const tally = (records, add = (i, totals) => (totals[i] += 1)) => {
    const totals = months.map(() => 0);
    for (const record of records) {
      const i = index.get(month(record._id.getTimestamp()));
      if (i !== undefined) add(i, totals, record);
    }
    return totals;
  };

  const [deals, requests, visits, enquiries, users, allDeals, totalProperties] = await Promise.all([
    buyerModel.find(since, "propertyId dealType").lean(),
    requestModel.find(since, "_id").lean(),
    visitModel.find(since, "_id").lean(),
    contactModel.find(since, "_id").lean(),
    // New accounts: buyers, owners and agents.
    userModel.find({ ...since, userType: { $in: ACCOUNT_TYPES } }, "_id").lean(),
    dealsByProperty(),
    propertyModel.countDocuments(),
  ]);

  // Older deals without a dealType were sales.
  const sales = deals.filter((deal) => deal.dealType !== "rent");
  const prices = await findByIds(propertyModel, sales.map((deal) => deal.propertyId));

  // Listings today. Deals whose property was deleted don't count.
  const taken = await propertyModel.find({ _id: { $in: [...allDeals.keys()].filter(isObjectId) } }, "_id").lean();
  const rentedNow = taken.filter((p) => allDeals.get(String(p._id)) === "rent").length;
  const soldNow = taken.length - rentedNow;

  return send(res, 200, "Data fetched successfully.", {
    timeZone,
    months,
    sold: tally(sales),
    rented: tally(deals.filter((deal) => deal.dealType === "rent")),
    // A deleted property's price is unknown, so it adds nothing here.
    salesValue: tally(sales, (i, totals, deal) => (totals[i] += prices.get(deal.propertyId)?.price ?? 0)),
    requests: tally(requests),
    visits: tally(visits),
    enquiries: tally(enquiries),
    users: tally(users),
    listings: { available: totalProperties - soldNow - rentedNow, sold: soldNow, rented: rentedNow },
  });
});

export default statsRoute;
