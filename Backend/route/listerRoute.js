// Owners and agents ("listers"): users message them from a property's page,
// and they see those messages and the properties listed under them.
import express from "express";
import {
  propertyModel,
  messageModel,
  findByIds,
  findActiveLister,
  dealsByProperty,
  ratingSummaries,
  listerSummaries,
  listerSummary,
  withStatus,
  LISTER_TYPES,
} from "../model/table.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { str, isObjectId } from "../utils/validate.js";
import { notifyListerOfMessage } from "../utils/notify.js";

const listerRoute = express.Router();
const userOnly = [authenticate, requireRole("user")];
const listerOnly = [authenticate, requireRole(...LISTER_TYPES)];

const MAX_MESSAGE = 1000;

// Users: { message } to the owner or agent of property :id. The user's name,
// email and phone go with it, and the lister is emailed. A property listed
// by the site's team (or by an account that is now blocked) has nobody to
// message here: questions about it go through the Contact page.
listerRoute.post("/property/:id/message", userOnly, async (req, res) => {
  const { id } = req.params;
  if (!isObjectId(id)) return send(res, 400, "Invalid property id.");
  const message = str(req.body?.message);
  if (!message) return send(res, 400, "Please write a message.");
  if (message.length > MAX_MESSAGE) {
    return send(res, 400, `A message can be ${MAX_MESSAGE} characters at most.`);
  }

  const property = await propertyModel.findById(id);
  if (!property) return send(res, 404, "Property not found.");
  const lister = await findActiveLister(property.listedBy);
  if (!lister) {
    return send(res, 409, "This property is listed by our team. Please ask about it through the Contact page.");
  }

  const sent = await messageModel.create({
    propertyId: id,
    toUserId: String(lister._id),
    fromUserId: String(req.user._id),
    name: req.user.name,
    email: req.user.email,
    contact: req.user.contact,
    message,
  });
  notifyListerOfMessage(sent, lister, property);
  return send(res, 200, `Message sent to ${lister.name}, who will reply by email or phone.`, sent);
});

// Owners and agents: { account, items }. `account` is how buyers see them
// (with `verified` as it is now, which may have changed since they logged
// in); `items` are the properties listed under them, newest first, in the
// shape of /property-list items, each with `messages` (how many users wrote
// about it) and `unreadMessages`.
listerRoute.get("/my-listings", listerOnly, async (req, res) => {
  const me = String(req.user._id);
  const properties = await propertyModel.find({ listedBy: me }).sort({ _id: -1 });
  const ids = properties.map((p) => String(p._id));
  const [deals, ratings, listers, counts] = await Promise.all([
    dealsByProperty(ids),
    ratingSummaries(ids),
    listerSummaries(properties, { withContact: true }),
    messageModel.aggregate([
      { $match: { toUserId: me, propertyId: { $in: ids } } },
      { $group: { _id: "$propertyId", total: { $sum: 1 }, unread: { $sum: { $cond: ["$isRead", 0, 1] } } } },
    ]),
  ]);
  const byProperty = new Map(counts.map((row) => [row._id, row]));

  const items = properties.map((property) => {
    const count = byProperty.get(String(property._id));
    return {
      ...withStatus(property, deals, ratings, {}, listers),
      messages: count?.total ?? 0,
      unreadMessages: count?.unread ?? 0,
    };
  });
  return send(res, 200, "Data fetched successfully.", {
    account: listerSummary(req.user, { withContact: true }),
    items,
  });
});

// Owners and agents: messages users sent them, newest first, with the
// property's title (propertyExists is false once it was deleted).
listerRoute.get("/my-messages", listerOnly, async (req, res) => {
  const messages = await messageModel.find({ toUserId: String(req.user._id) }).sort({ _id: -1 });
  const properties = await findByIds(propertyModel, messages.map((m) => m.propertyId));
  const data = messages.map((message) => {
    const property = properties.get(message.propertyId);
    return {
      ...message.toJSON(),
      propertyTitle: property?.title ?? "Deleted property",
      propertyExists: Boolean(property),
    };
  });
  return send(res, 200, "Data fetched successfully.", data);
});

// Owners and agents. Body: { _id, isRead: true | false } for one of their
// own messages.
listerRoute.post("/my-message-read", listerOnly, async (req, res) => {
  const id = str(req.body?._id);
  const isRead = req.body?.isRead;
  if (!isObjectId(id) || typeof isRead !== "boolean") {
    return send(res, 400, "A message id and isRead (true or false) are required.");
  }
  const message = await messageModel.findOneAndUpdate(
    { _id: id, toUserId: String(req.user._id) },
    { isRead },
    { new: true }
  );
  if (!message) return send(res, 404, "Message not found.");
  return send(res, 200, isRead ? "Marked as read." : "Marked as unread.", message);
});

// Owners and agents. Body: { _id } of one of their own messages.
listerRoute.post("/delete-my-message", listerOnly, async (req, res) => {
  const id = str(req.body?._id);
  if (!isObjectId(id)) return send(res, 400, "Invalid message id.");
  const message = await messageModel.findOneAndDelete({ _id: id, toUserId: String(req.user._id) });
  if (!message) return send(res, 404, "Message not found.");
  return send(res, 200, "Message deleted.");
});

export default listerRoute;
