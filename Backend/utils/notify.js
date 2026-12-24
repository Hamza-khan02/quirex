// Emails a user when the admin decides on their request or site visit, the
// admin when a user sends a new request or books a visit, and an owner or
// agent when a user messages them. Runs after the response is sent and never
// fails the request: problems are logged.
import mongoose from "mongoose";
import { userModel, propertyModel } from "../model/table.js";
import { deliver } from "./mail.js";
import {
  requestApprovedEmail,
  requestRejectedEmail,
  visitConfirmedEmail,
  visitDeclinedEmail,
  newRequestEmail,
  newVisitEmail,
  newMessageEmail,
} from "./emails.js";
import { isEmail } from "./validate.js";

const loadById = (model, id) => (mongoose.isValidObjectId(id) ? model.findById(id) : null);

const notify = async (record, build) => {
  const [user, property] = await Promise.all([loadById(userModel, record.userId), loadById(propertyModel, record.propertyId)]);
  if (!user?.email) return;
  deliver(build(user, property, record));
};

const later = (task) => {
  task().catch((err) => console.error(`Could not prepare an email: ${err.message}`));
};

// `request` is approved or rejected.
export const notifyRequestDecision = (request) =>
  later(() => notify(request, request.status === "approved" ? requestApprovedEmail : requestRejectedEmail));

// `visit` is confirmed or declined.
export const notifyVisitDecision = (visit) =>
  later(() => notify(visit, visit.status === "confirmed" ? visitConfirmedEmail : visitDeclinedEmail));

// ------------------------------------------------------- news for the admin

// Who hears about new requests and visits: ADMIN_NOTIFY_EMAIL (addresses
// separated by commas, or "off"), else every admin account.
const adminRecipients = async () => {
  const setting = (process.env.ADMIN_NOTIFY_EMAIL || "").trim();
  if (setting.toLowerCase() === "off") return [];
  if (setting) {
    const addresses = setting.split(",").map((address) => address.trim()).filter(Boolean);
    const bad = addresses.filter((address) => !isEmail(address));
    if (bad.length) console.warn(`ADMIN_NOTIFY_EMAIL has addresses that are not valid, left out: ${bad.join(", ")}`);
    return addresses.filter(isEmail);
  }
  const admins = await userModel.find({ userType: "admin", isBlocked: { $ne: true } }, { email: 1 });
  return [...new Set(admins.map((admin) => admin.email).filter(isEmail))];
};

// One email per user, property and kind every 30 minutes (asking, cancelling
// and asking again sends one), and at most 10 an hour per user, so no account
// can flood an inbox or use up the mail service's daily limit (about 500 for
// Gmail). Kept in memory: a restart starts afresh. Each inbox (the admin's,
// the owners' and agents') gets its own count.
const SAME_AGAIN_MS = 30 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_PER_USER_HOUR = 10;

const emailThrottle = () => {
  const lastSent = new Map(); // "kind:user:property" -> time
  const sentByUser = new Map(); // user -> [times]
  return (kind, userId, propertyId) => {
    const now = Date.now();
    for (const [key, time] of lastSent) if (now - time >= SAME_AGAIN_MS) lastSent.delete(key);
    for (const [user, times] of sentByUser) {
      const recent = times.filter((time) => now - time < HOUR_MS);
      if (recent.length) sentByUser.set(user, recent);
      else sentByUser.delete(user);
    }
    const key = `${kind}:${userId}:${propertyId}`;
    const times = sentByUser.get(userId) ?? [];
    if (lastSent.has(key) || times.length >= MAX_PER_USER_HOUR) return false;
    lastSent.set(key, now);
    sentByUser.set(userId, [...times, now]);
    return true;
  };
};

const mayTellAdmin = emailThrottle();
const mayTellLister = emailThrottle();

const tellAdmins = (kind, record, user, build) =>
  later(async () => {
    if (!mayTellAdmin(kind, String(user._id), String(record.propertyId))) {
      console.log(
        `No admin email about this new ${kind}: the admin heard about this user and property in the last 30 minutes, or about 10 from this user in the last hour.`
      );
      return;
    }
    const [recipients, property] = await Promise.all([adminRecipients(), loadById(propertyModel, record.propertyId)]);
    for (const to of recipients) deliver(build(to, user, property, record));
  });

// `user` sent `request` (buy or rent).
export const notifyAdminsOfRequest = (request, user) => tellAdmins("request", request, user, newRequestEmail);

// `user` booked `visit`.
export const notifyAdminsOfVisit = (visit, user) => tellAdmins("visit", visit, user, newVisitEmail);

// ---------------------------------------------- messages to owners and agents

// `message` was sent to `lister`, the owner or agent of `property`. The
// message is saved either way; only the email is held back when the same
// user wrote about the same property in the last 30 minutes, or wrote 10
// messages in the last hour.
export const notifyListerOfMessage = (message, lister, property) =>
  later(async () => {
    if (!lister?.email) return;
    if (!mayTellLister("message", message.fromUserId, message.propertyId)) {
      console.log(
        "No email about this new message: the owner or agent heard from this user about this property in the last 30 minutes, or this user sent 10 in the last hour."
      );
      return;
    }
    deliver(newMessageEmail(lister, property, message));
  });
