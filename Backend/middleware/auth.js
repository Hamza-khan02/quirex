import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { userModel } from "../model/table.js";
import { send } from "../utils/http.js";

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

const JWT_SECRET = (() => {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set in production.");
  }
  console.warn(
    "JWT_SECRET is not set, so a random one is used and everyone is logged out " +
      "whenever the server restarts. Set JWT_SECRET in Backend/.env."
  );
  return crypto.randomBytes(32).toString("hex");
})();

export const signToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.userType }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });

const bearerToken = (req) => {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
};

// A login from before the password was last reset no longer counts.
const loggedInBeforeReset = (user, payload) =>
  Boolean(user.passwordChangedAt) && payload.iat * 1000 < user.passwordChangedAt.getTime();

// Requires "Authorization: Bearer <token>" and loads the user into req.user.
// The user is re-read from the database so a deleted account, a role change
// or a password reset takes effect immediately.
export const authenticate = async (req, res, next) => {
  const token = bearerToken(req);
  if (!token) return send(res, 401, "Please log in first.");

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return send(res, 401, "Your session has expired. Please log in again.");
  }

  const user = await userModel.findById(payload.sub).select("+passwordChangedAt");
  if (!user) return send(res, 401, "Account not found. Please log in again.");
  if (user.isBlocked) return send(res, 401, "Your account has been blocked.");
  if (loggedInBeforeReset(user, payload)) return send(res, 401, "Your password was changed. Please log in again.");

  req.user = user;
  next();
};

// For public routes that show a little more to logged-in users. A valid token
// sets req.user; a missing, expired or invalid one is simply ignored.
export const optionalAuth = async (req, res, next) => {
  const token = bearerToken(req);
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      const user = await userModel.findById(payload.sub).select("+passwordChangedAt");
      if (user && !user.isBlocked && !loggedInBeforeReset(user, payload)) req.user = user;
    } catch {
      // Treat the request as anonymous.
    }
  }
  next();
};

// Lets the request through when the logged-in account is one of `roles`
// ("user", "owner", "agent" or "admin").
export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.userType)
    ? next()
    : send(res, 403, "You are not allowed to do this.");
