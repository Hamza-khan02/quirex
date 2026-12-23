import express from "express";
import {
  visitModel,
  propertyModel,
  userModel,
  findByIds,
  dealsByProperty,
  VISIT_STATUSES,
  VISIT_SLOTS,
} from "../model/table.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { str, isObjectId, isDay } from "../utils/validate.js";
import { notifyVisitDecision, notifyAdminsOfVisit } from "../utils/notify.js";

const visitRoute = express.Router();
const userOnly = [authenticate, requireRole("user")];
const adminOnly = [authenticate, requireRole("admin")];

const MAX_TEXT = 500;
// How far ahead a visit can be booked. One extra day is allowed because the
// visitor's calendar can be a day ahead of the server's (UTC).
const MAX_DAYS_AHEAD = 61;

// "YYYY-MM-DD" for today, or for a number of days from today, in UTC.
const dayFromToday = (days = 0) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

const takenMessage = (dealType) =>
  dealType === "rent" ? "This property has already been rented." : "This property has already been sold.";

// A visit stops being active once its day has passed. That is recorded
// lazily, before anything that relies on the active flag.
const retirePastVisits = (filter = {}) =>
  visitModel.updateMany({ ...filter, active: true, date: { $lt: dayFromToday() } }, { active: false });

// A visit in the form both lists return, with the property's details.
const present = (visit, property) => ({
  _id: visit._id,
  date: visit.date,
  slot: visit.slot,
  message: visit.message,
  status: visit.status,
  note: visit.note,
  active: visit.active,
  isPast: visit.date < dayFromToday(),
  createdAt: visit.createdAt,
  decidedAt: visit.decidedAt,
  propertyId: visit.propertyId,
  propertyExists: Boolean(property),
  title: property?.title ?? "Deleted property",
  location: property?.location,
  city: property?.city,
  state: property?.state,
  pic: property?.pic,
});

// Public: the time slots already taken for one property on one day, so the
// booking form can grey them out. Query: ?date=YYYY-MM-DD.
visitRoute.get("/property/:id/booked-slots", async (req, res) => {
  const { id } = req.params;
  const date = str(req.query?.date);
  if (!isObjectId(id)) return send(res, 400, "Invalid property.");
  if (!isDay(date)) return send(res, 400, "Date must look like YYYY-MM-DD.");

  const visits = await visitModel.find({ propertyId: id, date, active: true }, "slot");
  return send(res, 200, "Data fetched successfully.", { date, slots: VISIT_SLOTS, booked: visits.map((v) => v.slot) });
});

// Body: { propertyId, date: "YYYY-MM-DD", slot: "HH:MM", message? }.
// The visit starts as pending until the admin confirms it; the admin is
// emailed.
visitRoute.post("/visit-request", userOnly, async (req, res) => {
  const propertyId = str(req.body?.propertyId);
  const date = str(req.body?.date);
  const slot = str(req.body?.slot);
  const message = str(req.body?.message);
  if (!isObjectId(propertyId)) return send(res, 400, "Invalid property.");
  if (!isDay(date)) return send(res, 400, "Please choose a date.");
  if (date < dayFromToday() || date > dayFromToday(MAX_DAYS_AHEAD)) {
    return send(res, 400, "Please choose a date within the next two months.");
  }
  if (!VISIT_SLOTS.includes(slot)) return send(res, 400, "Please choose one of the listed times.");
  if (message.length > MAX_TEXT) return send(res, 400, `The message can be ${MAX_TEXT} characters at most.`);

  if (!(await propertyModel.exists({ _id: propertyId }))) return send(res, 404, "Property not found.");
  const deal = (await dealsByProperty([propertyId])).get(propertyId);
  if (deal) return send(res, 409, takenMessage(deal));

  const userId = String(req.user._id);
  await retirePastVisits({ propertyId });
  try {
    const visit = await visitModel.create({ userId, propertyId, date, slot, message: message || undefined });
    notifyAdminsOfVisit(visit, req.user);
    return send(res, 200, "Visit requested! The admin will confirm the time.", visit);
  } catch (err) {
    if (err.code !== 11000) throw err;
    // Which unique index refused it: the user's own visit or the time slot.
    if (err.keyPattern?.slot) {
      return send(res, 409, "That time has just been booked by someone else. Please pick another.");
    }
    return send(res, 409, "You already have a visit booked for this property. Cancel it to pick another time.");
  }
});

// The logged-in user's visits, newest first. ?propertyId= limits it to one
// property (the detail page uses this).
visitRoute.get("/my-visits", userOnly, async (req, res) => {
  const filter = { userId: String(req.user._id) };
  const propertyId = str(req.query?.propertyId);
  if (propertyId) {
    if (!isObjectId(propertyId)) return send(res, 400, "Invalid property.");
    filter.propertyId = propertyId;
  }
  await retirePastVisits(filter);

  const visits = await visitModel.find(filter).sort({ _id: -1 });
  const properties = await findByIds(propertyModel, visits.map((v) => v.propertyId));
  return send(res, 200, "Data fetched successfully.", visits.map((v) => present(v, properties.get(v.propertyId))));
});

// Body: { _id }. Users can cancel their own pending or confirmed visit until
// its day has passed.
visitRoute.post("/cancel-visit", userOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid visit id.");

  const visit = await visitModel.findOneAndUpdate(
    { _id: id, userId: String(req.user._id), active: true, date: { $gte: dayFromToday() } },
    { status: "cancelled", active: false, decidedAt: new Date() },
    { new: true }
  );
  if (!visit) {
    const exists = await visitModel.exists({ _id: id, userId: String(req.user._id) });
    return exists
      ? send(res, 409, "This visit can no longer be cancelled.")
      : send(res, 404, "Visit not found.");
  }
  return send(res, 200, "Visit cancelled.", visit);
});

// All visits with the visitor and the property. ?status=pending (or
// confirmed, declined, cancelled) filters them. Pending and confirmed visits
// come soonest first; the others newest first.
visitRoute.get("/admin-visit-list", adminOnly, async (req, res) => {
  await retirePastVisits();
  const status = str(req.query?.status);
  const filter = VISIT_STATUSES.includes(status) ? { status } : {};
  const upcomingFirst = status === "pending" || status === "confirmed";
  const visits = await visitModel
    .find(filter)
    .sort(upcomingFirst ? { date: 1, slot: 1 } : { _id: -1 });

  const [properties, users] = await Promise.all([
    findByIds(propertyModel, visits.map((v) => v.propertyId)),
    findByIds(userModel, visits.map((v) => v.userId)),
  ]);
  const data = visits.map((visit) => {
    const user = users.get(visit.userId);
    return {
      ...present(visit, properties.get(visit.propertyId)),
      name: user?.name ?? "Unknown user",
      email: user?.email,
      contact: user?.contact,
    };
  });
  return send(res, 200, "Data fetched successfully.", data);
});

// Body: { _id, note? }. Only pending visits whose day has not passed. The
// visitor is emailed, with the note.
visitRoute.post("/admin-confirm-visit", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid visit id.");
  const note = str(req.body?.note);
  if (note.length > MAX_TEXT) return send(res, 400, `The note can be ${MAX_TEXT} characters at most.`);

  const visit = await visitModel.findOneAndUpdate(
    { _id: id, status: "pending", active: true, date: { $gte: dayFromToday() } },
    { status: "confirmed", note: note || undefined, decidedAt: new Date() },
    { new: true }
  );
  if (!visit) {
    return (await visitModel.exists({ _id: id }))
      ? send(res, 409, "This visit has already been handled or its day has passed.")
      : send(res, 404, "Visit not found.");
  }
  notifyVisitDecision(visit);
  return send(res, 200, "Visit confirmed.", visit);
});

// Body: { _id, note? }. Declines a pending visit, or calls off a confirmed
// one. The note is shown to the user and put in the email.
visitRoute.post("/admin-decline-visit", adminOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid visit id.");
  const note = str(req.body?.note);
  if (note.length > MAX_TEXT) return send(res, 400, `The note can be ${MAX_TEXT} characters at most.`);

  const visit = await visitModel.findOneAndUpdate(
    { _id: id, active: true, date: { $gte: dayFromToday() } },
    { status: "declined", active: false, note: note || undefined, decidedAt: new Date() },
    { new: true }
  );
  if (!visit) {
    return (await visitModel.exists({ _id: id }))
      ? send(res, 409, "This visit has already been handled or its day has passed.")
      : send(res, 404, "Visit not found.");
  }
  notifyVisitDecision(visit);
  return send(res, 200, "Visit declined.", visit);
});

export default visitRoute;
