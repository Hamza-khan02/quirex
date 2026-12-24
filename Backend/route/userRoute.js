import crypto from "node:crypto";
import express from "express";
import bcrypt from "bcryptjs";
import { userModel, propertyModel, buyerModel, findByIds, ACCOUNT_TYPES, isLister } from "../model/table.js";
import { authenticate, signToken } from "../middleware/auth.js";
import { send } from "../utils/http.js";
import { str, passwordField, passwordError, isEmail } from "../utils/validate.js";
import { getImage, saveImage, removeImage, removeImageIfUnused } from "../utils/upload.js";
import { deliver, mailWorks } from "../utils/mail.js";
import { passwordResetEmail, passwordChangedEmail, RESET_LINK_MINUTES } from "../utils/emails.js";

const router = express.Router();

const hashPassword = (password) => bcrypt.hash(password, 10);
const isBcryptHash = (value) => /^\$2[aby]\$\d{2}\$/.test(value || "");

// Accounts created before passwords were hashed still store plain text. Those
// are accepted once and replaced with a hash, so nobody has to reset anything.
const checkPassword = async (user, password) => {
  if (!user.password) return false;
  if (isBcryptHash(user.password)) return bcrypt.compare(password, user.password);
  if (user.password !== password) return false;
  user.password = await hashPassword(password);
  await user.save();
  return true;
};

const MAX_AGENCY = 100;
const MAX_RERA = 50;
// RERA numbers differ from state to state ("A51700012345",
// "UPRERAAGT10202", "RAJ/A/2019/1234"), so only the characters are checked.
const RERA_PATTERN = /^[A-Z0-9][A-Z0-9/.\- ]*$/;

// An agent's agency and RERA registration number, both optional. Returns
// { agency, reraNumber } or { error }.
const readAgentDetails = (body) => {
  const agency = str(body.agency);
  const reraNumber = str(body.reraNumber).toUpperCase();
  if (agency.length > MAX_AGENCY) {
    return { error: `The agency name can be ${MAX_AGENCY} characters at most.` };
  }
  if (reraNumber && (reraNumber.length > MAX_RERA || !RERA_PATTERN.test(reraNumber))) {
    return { error: `The RERA number can have letters, digits, spaces and / . - (${MAX_RERA} characters at most).` };
  }
  return { agency, reraNumber };
};

const REGISTERED = {
  user: "User registered successfully.",
  owner: "Registered as a property owner. Our team will check your details and mark your account Verified.",
  agent: "Registered as an agent. Our team will check your details and mark your account Verified.",
};

// Multipart form: name, email, password, contact, address, profile (a
// picture) and optionally accountType: "user" (buys or rents, the default),
// "owner" or "agent". Agents may add agency and reraNumber.
router.post("/user-register", async (req, res) => {
  const body = req.body ?? {};
  const name = str(body.name);
  const email = str(body.email);
  const contact = str(body.contact);
  const address = str(body.address);
  const password = passwordField(body.password);
  const accountType = str(body.accountType) || "user";

  if (!name || !contact || !address || !isEmail(email)) {
    return send(res, 400, "Name, a valid email, contact and address are required.");
  }
  if (!ACCOUNT_TYPES.includes(accountType)) {
    return send(res, 400, `Account type must be one of: ${ACCOUNT_TYPES.join(", ")}.`);
  }
  const badPassword = passwordError(password);
  if (badPassword) return send(res, 400, badPassword);
  const agent = accountType === "agent" ? readAgentDetails(body) : {};
  if (agent.error) return send(res, 400, agent.error);

  const image = getImage(req, "profile");
  if (image.error) return send(res, image.status, image.error);
  if (!image.file) return send(res, 400, "Profile picture is required.");

  if (await userModel.exists({ email })) {
    return send(res, 409, "User already exists.");
  }

  const profile = await saveImage(image.file);
  try {
    const user = await userModel.create({
      name,
      email,
      password: await hashPassword(password),
      contact,
      address,
      profile,
      userType: accountType,
      ...(accountType === "agent" && { agency: agent.agency, reraNumber: agent.reraNumber }),
    });
    return send(res, 200, REGISTERED[accountType], user);
  } catch (err) {
    await removeImage(profile);
    throw err;
  }
});

router.post("/login", async (req, res) => {
  const body = req.body ?? {};
  const email = str(body.email);
  const password = passwordField(body.password);
  if (!email || !password) {
    return send(res, 400, "Email and password are required.");
  }

  const user = await userModel.findOne({ email }).select("+password");
  if (!user || !(await checkPassword(user, password))) {
    return send(res, 401, "Invalid credentials.");
  }
  // Checked after the password so the blocked status is only revealed to the
  // account owner.
  if (user.isBlocked) {
    return send(res, 403, "Your account has been blocked. Please contact us.");
  }

  return send(res, 200, "Login successful.", { token: signToken(user), user });
});

// Updates the logged-in user's own profile. The email is the login identity
// and cannot be changed here. Password and picture are optional: leave them
// out to keep the current ones. Agents can also change agency and
// reraNumber (left out, they stay). A verified owner or agent who changes
// their name, agency or RERA number loses the Verified badge until the admin
// checks again.
router.put("/user-update", authenticate, async (req, res) => {
  const body = req.body ?? {};
  const name = str(body.name);
  const contact = str(body.contact);
  const address = str(body.address);
  const password = passwordField(body.password);

  if (!name || !contact || !address) {
    return send(res, 400, "Name, contact and address are required.");
  }
  if (password) {
    const badPassword = passwordError(password);
    if (badPassword) return send(res, 400, badPassword);
  }

  const image = getImage(req, "profile");
  if (image.error) return send(res, image.status, image.error);

  const update = { name, contact, address };
  if (req.user.userType === "agent") {
    const agent = readAgentDetails(body);
    if (agent.error) return send(res, 400, agent.error);
    if (body.agency !== undefined) update.agency = agent.agency;
    if (body.reraNumber !== undefined) update.reraNumber = agent.reraNumber;
  }

  let needsCheck = false;
  if (isLister(req.user) && req.user.verified) {
    const identity = (account) => [account.name ?? "", account.agency ?? "", account.reraNumber ?? ""].join("\n");
    needsCheck = identity({ ...req.user.toObject(), ...update }) !== identity(req.user);
    if (needsCheck) Object.assign(update, { verified: false, verifiedAt: null });
  }

  if (password) update.password = await hashPassword(password);
  if (image.file) update.profile = await saveImage(image.file);

  const oldProfile = req.user.profile;
  const user = await userModel.findByIdAndUpdate(req.user._id, update, { new: true });
  if (image.file) await removeImageIfUnused(oldProfile);

  return send(
    res,
    200,
    needsCheck
      ? "Profile updated. Your name or agency details changed, so our team will verify your account again."
      : "Profile updated successfully.",
    user
  );
});

// ---------------------------------------------------------- password reset

// A reset email goes at most this often to one account, however many times
// the form is sent; the earlier link keeps working meanwhile.
const RESET_EMAIL_EVERY_MS = 60 * 1000;
// The emailed token: 32 random bytes, base64url.
const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Body: { email }. The answer is the same whether or not an account uses the
// email, so the form can't be used to find out who has an account.
router.post("/forgot-password", async (req, res) => {
  const email = str(req.body?.email);
  if (!isEmail(email)) return send(res, 400, "Enter a valid email address.");
  if (!mailWorks()) {
    return send(res, 503, "Password reset by email isn't set up on this site yet. Please contact us.");
  }

  const now = Date.now();
  const token = crypto.randomBytes(32).toString("base64url");
  // Claims the account's email slot and stores the new token in one step.
  const user = await userModel.findOneAndUpdate(
    {
      email,
      isBlocked: { $ne: true },
      $or: [{ resetRequestedAt: null }, { resetRequestedAt: { $lte: new Date(now - RESET_EMAIL_EVERY_MS) } }],
    },
    {
      resetTokenHash: hashToken(token),
      resetTokenExpires: new Date(now + RESET_LINK_MINUTES * 60 * 1000),
      resetRequestedAt: new Date(now),
    },
    { new: true }
  );
  // Sent in the background, so the answer takes as long either way.
  if (user) deliver(passwordResetEmail(user, token));

  return send(
    res,
    200,
    `If an account uses ${email}, we've sent it a link to choose a new password. The link works for ${RESET_LINK_MINUTES} minutes; check the spam folder if it doesn't arrive.`
  );
});

// Body: { token, password }. Sets the new password, uses up the link and
// logs out every device that was logged in.
router.post("/reset-password", async (req, res) => {
  const token = str(req.body?.token);
  const password = passwordField(req.body?.password);
  const badPassword = passwordError(password);
  if (badPassword) return send(res, 400, badPassword);
  const expired = "This reset link has expired or was already used. Ask for a new one.";
  if (!RESET_TOKEN_PATTERN.test(token)) return send(res, 400, expired);

  // Whole seconds, like the issue time in login tokens: a login right after
  // the reset still counts.
  const changedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  const user = await userModel.findOneAndUpdate(
    { resetTokenHash: hashToken(token), resetTokenExpires: { $gt: new Date() } },
    {
      $set: { password: await hashPassword(password), passwordChangedAt: changedAt },
      $unset: { resetTokenHash: 1, resetTokenExpires: 1, resetRequestedAt: 1 },
    },
    { new: true }
  );
  if (!user) return send(res, 400, expired);

  deliver(passwordChangedEmail(user));
  return send(res, 200, "Your password has been changed. Log in with the new one.");
});

router.post("/user-bought-list", authenticate, async (req, res) => {
  const purchases = await buyerModel.find({ userId: String(req.user._id) }).sort({ _id: -1 });
  const properties = await findByIds(
    propertyModel,
    purchases.map((p) => p.propertyId)
  );

  const data = purchases
    .filter((purchase) => properties.has(purchase.propertyId))
    .map((purchase) => {
      const property = properties.get(purchase.propertyId);
      return {
        _id: purchase._id,
        dealType: purchase.dealType ?? "sale",
        propertyId: property._id,
        title: property.title,
        price: property.price,
        listingType: property.listingType,
        propertyType: property.propertyType,
        bedrooms: property.bedrooms,
        bathrooms: property.bathrooms,
        area: property.area,
        location: property.location,
        city: property.city,
        state: property.state,
        description: property.description,
        pic: property.pic,
      };
    });

  return send(res, 200, "Data fetched successfully.", data);
});

export default router;
