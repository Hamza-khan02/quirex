import express from "express";
import {
  propertyModel,
  buyerModel,
  userModel,
  contactModel,
  requestModel,
  visitModel,
  findByIds,
  dealsByProperty,
  ratingSummaries,
  isLister,
  ACCOUNT_TYPES,
} from "../model/table.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { str } from "../utils/validate.js";
import { toCsv, toXlsx } from "../utils/spreadsheet.js";
import { timeZoneFrom } from "./statsRoute.js";

const exportRoute = express.Router();
const adminOnly = [authenticate, requireRole("admin")];

const ACCOUNT_NAMES = { user: "Buyer / tenant", owner: "Owner", agent: "Agent" };
const capital = (text) => (text ? text[0].toUpperCase() + text.slice(1) : text);
const yesNo = (value) => (value ? "Yes" : "No");
// When a record was created. Older records may lack createdAt; every one
// has an _id, which holds the time it was made.
const added = (doc) => doc._id.getTimestamp();
const statusName = (deal) => (deal === "rent" ? "Rented" : deal ? "Sold" : "Available");

// The people records point to, as a Map of id -> user.
const usersFor = (records) => findByIds(userModel, records.map((record) => record.userId));
const propertiesFor = (records) => findByIds(propertyModel, records.map((record) => record.propertyId));

// Each dataset: its sheet name, its columns and how to load its rows.
// Rows are plain objects; columns read them with value().
const DATASETS = {
  properties: {
    sheet: "Properties",
    load: async () => {
      const properties = await propertyModel.find().sort({ _id: -1 });
      const ids = properties.map((p) => String(p._id));
      const [deals, ratings, listers] = await Promise.all([
        dealsByProperty(ids),
        ratingSummaries(ids),
        findByIds(userModel, properties.map((p) => p.listedBy)),
      ]);
      return properties.map((property) => ({
        property,
        deal: deals.get(String(property._id)),
        rating: ratings.get(String(property._id)),
        lister: listers.get(property.listedBy),
      }));
    },
    columns: [
      { header: "Title", value: (r) => r.property.title },
      { header: "Status", value: (r) => statusName(r.deal) },
      // A rental's price is per month.
      { header: "Listing", value: (r) => (r.property.listingType === "rent" ? "Rent (per month)" : "Sale") },
      { header: "Type", value: (r) => capital(r.property.propertyType) },
      { header: "Price ($)", type: "money", value: (r) => r.property.price },
      { header: "Bedrooms", type: "number", value: (r) => r.property.bedrooms },
      { header: "Bathrooms", type: "number", value: (r) => r.property.bathrooms },
      { header: "Area (sq ft)", type: "number", value: (r) => (r.property.area > 0 ? r.property.area : null) },
      { header: "Locality", value: (r) => r.property.location },
      { header: "City / District", value: (r) => r.property.city },
      { header: "State", value: (r) => r.property.state },
      { header: "Pincode", value: (r) => r.property.pincode },
      { header: "Latitude", type: "number", value: (r) => r.property.lat },
      { header: "Longitude", type: "number", value: (r) => r.property.lng },
      { header: "Amenities", value: (r) => (r.property.amenities ?? []).join(", ") },
      { header: "Featured", value: (r) => yesNo(r.property.featured) },
      // The owner or agent it is listed for; blank when the site's team lists it.
      { header: "Listed by", value: (r) => (r.lister ? `${r.lister.name} (${ACCOUNT_NAMES[r.lister.userType] ?? r.lister.userType})` : "") },
      { header: "Lister verified", value: (r) => (r.lister ? yesNo(r.lister.verified) : "") },
      { header: "Photos", type: "number", value: (r) => 1 + (r.property.gallery?.length ?? 0) },
      { header: "Average rating", type: "number", value: (r) => r.rating?.average || null },
      { header: "Reviews", type: "number", value: (r) => r.rating?.count ?? 0 },
      { header: "Added", type: "date", value: (r) => added(r.property) },
      { header: "Description", value: (r) => r.property.description },
      { header: "Property ID", value: (r) => String(r.property._id) },
    ],
  },

  users: {
    sheet: "Users",
    load: async () =>
      (await userModel.find({ userType: { $in: ACCOUNT_TYPES } }).sort({ _id: -1 })).map((user) => ({ user })),
    columns: [
      { header: "Name", value: (r) => r.user.name },
      { header: "Email", value: (r) => r.user.email },
      { header: "Contact", value: (r) => r.user.contact },
      { header: "Address", value: (r) => r.user.address },
      { header: "Account", value: (r) => ACCOUNT_NAMES[r.user.userType] ?? capital(r.user.userType) },
      { header: "Agency", value: (r) => (r.user.userType === "agent" ? r.user.agency : "") },
      { header: "RERA number", value: (r) => (r.user.userType === "agent" ? r.user.reraNumber : "") },
      { header: "Verified", value: (r) => (isLister(r.user) ? yesNo(r.user.verified) : "") },
      { header: "Blocked", value: (r) => yesNo(r.user.isBlocked) },
      { header: "Joined", type: "date", value: (r) => added(r.user) },
      { header: "User ID", value: (r) => String(r.user._id) },
    ],
  },

  deals: {
    sheet: "Deals",
    load: async () => {
      const deals = await buyerModel.find().sort({ _id: -1 });
      const [properties, users] = await Promise.all([propertiesFor(deals), usersFor(deals)]);
      return deals.map((deal) => ({
        deal,
        property: properties.get(deal.propertyId),
        user: users.get(deal.userId),
      }));
    },
    columns: [
      { header: "Deal", value: (r) => (r.deal.dealType === "rent" ? "Rented" : "Sold") },
      { header: "Property", value: (r) => r.property?.title ?? "Deleted property" },
      { header: "Price ($)", type: "money", value: (r) => r.property?.price },
      { header: "Locality", value: (r) => r.property?.location },
      { header: "City / District", value: (r) => r.property?.city },
      { header: "Buyer", value: (r) => r.user?.name ?? "Unknown buyer" },
      { header: "Email", value: (r) => r.user?.email },
      { header: "Contact", value: (r) => r.user?.contact },
      { header: "Date", type: "date", value: (r) => added(r.deal) },
      { header: "Deal ID", value: (r) => String(r.deal._id) },
    ],
  },

  requests: {
    sheet: "Requests",
    load: async () => {
      const requests = await requestModel.find().sort({ _id: -1 });
      const [properties, users] = await Promise.all([propertiesFor(requests), usersFor(requests)]);
      return requests.map((request) => ({
        request,
        property: properties.get(request.propertyId),
        user: users.get(request.userId),
      }));
    },
    columns: [
      { header: "Status", value: (r) => capital(r.request.status) },
      { header: "Wants to", value: (r) => (r.request.dealType === "rent" ? "Rent" : "Buy") },
      { header: "Property", value: (r) => r.property?.title ?? "Deleted property" },
      { header: "Price ($)", type: "money", value: (r) => r.property?.price },
      { header: "User", value: (r) => r.user?.name ?? "Unknown user" },
      { header: "Email", value: (r) => r.user?.email },
      { header: "Contact", value: (r) => r.user?.contact },
      { header: "Note", value: (r) => r.request.note },
      { header: "Requested", type: "date", value: (r) => added(r.request) },
      { header: "Decided", type: "date", value: (r) => r.request.decidedAt },
      { header: "Request ID", value: (r) => String(r.request._id) },
    ],
  },

  visits: {
    sheet: "Site visits",
    load: async () => {
      const visits = await visitModel.find().sort({ date: -1, slot: -1, _id: -1 });
      const [properties, users] = await Promise.all([propertiesFor(visits), usersFor(visits)]);
      return visits.map((visit) => ({
        visit,
        property: properties.get(visit.propertyId),
        user: users.get(visit.userId),
      }));
    },
    columns: [
      { header: "Status", value: (r) => capital(r.visit.status) },
      // The day and time are the property's local time, kept as text.
      { header: "Visit day", value: (r) => r.visit.date },
      { header: "Time", value: (r) => r.visit.slot },
      { header: "Property", value: (r) => r.property?.title ?? "Deleted property" },
      { header: "Locality", value: (r) => r.property?.location },
      { header: "City / District", value: (r) => r.property?.city },
      { header: "User", value: (r) => r.user?.name ?? "Unknown user" },
      { header: "Email", value: (r) => r.user?.email },
      { header: "Contact", value: (r) => r.user?.contact },
      { header: "Message", value: (r) => r.visit.message },
      { header: "Admin note", value: (r) => r.visit.note },
      { header: "Booked", type: "date", value: (r) => added(r.visit) },
      { header: "Visit ID", value: (r) => String(r.visit._id) },
    ],
  },

  enquiries: {
    sheet: "Enquiries",
    load: async () => {
      const enquiries = await contactModel.find().sort({ _id: -1 });
      const properties = await propertiesFor(enquiries);
      return enquiries.map((enquiry) => ({
        enquiry,
        property: enquiry.propertyId ? properties.get(enquiry.propertyId) ?? { title: "Deleted property" } : null,
      }));
    },
    columns: [
      { header: "Name", value: (r) => r.enquiry.name },
      { header: "Email", value: (r) => r.enquiry.email },
      { header: "Message", value: (r) => r.enquiry.message },
      { header: "About property", value: (r) => r.property?.title },
      { header: "Read", value: (r) => yesNo(r.enquiry.isRead) },
      { header: "Received", type: "date", value: (r) => added(r.enquiry) },
      { header: "Enquiry ID", value: (r) => String(r.enquiry._id) },
    ],
  },
};

export const EXPORT_DATASETS = Object.keys(DATASETS);

const FORMATS = {
  csv: { type: "text/csv; charset=utf-8", write: toCsv },
  xlsx: { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", write: toXlsx },
};

// "YYYY-MM-DD" today in a time zone, for the file name.
const today = (timeZone) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());

// Admin: downloads one dataset as a spreadsheet.
//   :dataset  properties | users | deals | requests | visits | enquiries
//   format    csv (default) | xlsx
//   tz        the admin's time zone; dates are shown in it (default UTC)
// Errors come back as the usual JSON.
exportRoute.get("/admin-export/:dataset", adminOnly, async (req, res) => {
  const dataset = DATASETS[req.params.dataset];
  if (!Object.hasOwn(DATASETS, req.params.dataset)) {
    return send(res, 404, `Unknown export. Use one of: ${EXPORT_DATASETS.join(", ")}.`);
  }
  const formatName = str(req.query?.format) || "csv";
  const format = Object.hasOwn(FORMATS, formatName) ? FORMATS[formatName] : null;
  if (!format) return send(res, 400, "Format must be csv or xlsx.");
  const timeZone = timeZoneFrom(req.query?.tz);
  if (!timeZone) return send(res, 400, "Unknown time zone.");

  const rows = await dataset.load();
  const file = format.write(dataset.columns, rows, { timeZone, sheet: dataset.sheet });
  const name = `quirex-${req.params.dataset}-${today(timeZone)}.${formatName}`;

  res.set({
    "Content-Type": format.type,
    "Content-Disposition": `attachment; filename="${name}"`,
    "Content-Length": file.length,
    "Cache-Control": "no-store",
    "X-Row-Count": String(rows.length),
  });
  return res.status(200).send(file);
});

export default exportRoute;
