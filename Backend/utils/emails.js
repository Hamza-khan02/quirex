// The emails the site sends. Each function returns { to, subject, text, html }
// for deliver() in mail.js. Everything that comes from people (names, titles,
// notes) is escaped in the HTML.
import { SITE_NAME, appUrl } from "./mail.js";
import { exchangeRate } from "./exchangeRate.js";

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ----------------------------------------------------------------- formats

// "$250,000" or "$900/month".
const usd = (price, listingType) => {
  const amount = Number(price);
  if (!Number.isFinite(amount)) return "";
  return `$${amount.toLocaleString("en-US")}${listingType === "rent" ? "/month" : ""}`;
};

const upTo2 = (value) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

// "≈ ₹2.31 Cr", "≈ ₹79.6 L" or "≈ ₹45,000/month", like the website.
const inr = (price, listingType) => {
  const amount = Math.round(Number(price) * exchangeRate().rate);
  if (!Number.isFinite(amount)) return "";
  const text =
    amount >= 1e7 ? `₹${upTo2(amount / 1e7)} Cr` : amount >= 1e5 ? `₹${upTo2(amount / 1e5)} L` : `₹${amount.toLocaleString("en-IN")}`;
  return `≈ ${text}${listingType === "rent" ? "/month" : ""}`;
};

const priceText = (property) => {
  const dollars = usd(property.price, property.listingType);
  return dollars ? `${dollars} (${inr(property.price, property.listingType)})` : "";
};

// "Koregaon Park, Pune, Maharashtra 411001", without repeated parts.
const placeText = (property) => {
  const parts = [];
  for (const part of [property.location, property.city, property.state]) {
    const value = String(part ?? "").trim();
    if (value && !parts.some((p) => p.toLowerCase() === value.toLowerCase())) parts.push(value);
  }
  const place = parts.join(", ");
  return property.pincode ? `${place} ${property.pincode}`.trim() : place;
};

// "Saturday, 27 December 2026"
const dayText = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0] || "there";

// ------------------------------------------------------------------ layout

// Builds both versions from the same parts:
//   lines    paragraphs of plain text
//   facts    [label, value] rows (the property, the time...)
//   note     the admin's note, quoted
//   button   { label, url }
//   replyTo  where replies go, when not to the site
const compose = ({ to, replyTo, subject: rawSubject, heading, name, greeting: ownGreeting, lines = [], facts = [], note, noteLabel = "Note from us", button, footer }) => {
  // One line: names and titles come from people and may hold line breaks.
  const subject = String(rawSubject).replace(/\s+/g, " ").trim();
  const greeting = ownGreeting || `Hi ${firstName(name)},`;
  const shownFacts = facts.filter(([, value]) => value);
  const signOff = `The ${SITE_NAME} team`;
  const why = footer || `You are getting this email because you have an account at ${SITE_NAME}.`;

  const text = [
    greeting,
    ...lines,
    shownFacts.map(([label, value]) => `${label}: ${value}`).join("\n"),
    note ? `${noteLabel}: "${note}"` : "",
    button ? `${button.label}: ${button.url}` : "",
    signOff,
    `--\n${why}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const p = (content) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#44436A">${content}</p>`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#F4F3FB;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="padding:0 4px 16px;font-size:18px;font-weight:bold;color:#2B2A5E">${escapeHtml(SITE_NAME)}</div>
<div style="background:#FFFFFF;border-radius:16px;padding:28px 24px;border:1px solid #E9E8F8">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#2B2A5E">${escapeHtml(heading)}</h1>
${p(escapeHtml(greeting))}
${lines.map((line) => p(escapeHtml(line))).join("\n")}
${
  shownFacts.length
    ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 16px;background:#F7F7FD;border-radius:12px">${shownFacts
        .map(
          ([label, value]) =>
            `<tr><td style="padding:8px 12px;font-size:14px;color:#6E6C8F;white-space:nowrap;vertical-align:top">${escapeHtml(label)}</td><td style="padding:8px 12px;font-size:14px;color:#2B2A5E;font-weight:bold">${escapeHtml(value)}</td></tr>`
        )
        .join("")}</table>`
    : ""
}
${
  note
    ? `<div style="margin:0 0 16px;padding:12px 16px;border-left:4px solid #3D68A8;background:#F7F7FD;font-size:14px;line-height:1.6;color:#44436A"><strong style="color:#2B2A5E">${escapeHtml(noteLabel)}:</strong><br>${escapeHtml(note)}</div>`
    : ""
}
${
  button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#2B2A5E;color:#FFFFFF;font-size:15px;font-weight:bold;text-decoration:none">${escapeHtml(button.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#6E6C8F">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(button.url)}" style="color:#3D68A8;word-break:break-all">${escapeHtml(button.url)}</a></p>`
    : ""
}
${p(escapeHtml(signOff))}
</div>
<p style="margin:16px 4px 0;font-size:12px;line-height:1.6;color:#6E6C8F">${escapeHtml(why)}</p>
</div>
</body>
</html>`;

  return { to, subject, text, html, ...(replyTo && { replyTo }) };
};

const propertyFacts = (property) =>
  property
    ? [
        ["Property", property.title],
        ["Price", priceText(property)],
        ["Place", placeText(property)],
      ]
    : [];

// ---------------------------------------------------------------- password

export const RESET_LINK_MINUTES = 60;

export const passwordResetEmail = (user, token) =>
  compose({
    to: user.email,
    subject: `Reset your ${SITE_NAME} password`,
    heading: "Reset your password",
    name: user.name,
    lines: [
      `Someone, hopefully you, asked to reset the password of your ${SITE_NAME} account. Choose a new password with the button below.`,
      `The link works once, for the next ${RESET_LINK_MINUTES} minutes. If you didn't ask for it, ignore this email: your password stays as it is.`,
    ],
    button: { label: "Choose a new password", url: appUrl(`/reset-password#token=${token}`) },
    footer: `You are getting this email because a password reset was asked for this address at ${SITE_NAME}.`,
  });

export const passwordChangedEmail = (user) =>
  compose({
    to: user.email,
    subject: `Your ${SITE_NAME} password was changed`,
    heading: "Your password was changed",
    name: user.name,
    lines: [
      "The password of your account has just been changed with a reset link, and every device that was logged in has been logged out.",
      "If this wasn't you, reset your password again right away and contact us.",
    ],
    button: { label: "Log in", url: appUrl("/login") },
  });

// ---------------------------------------------------------------- requests

const dealWord = (dealType) => (dealType === "rent" ? "rent" : "buy");

export const requestApprovedEmail = (user, property, request) =>
  compose({
    to: user.email,
    subject: `Your request to ${dealWord(request.dealType)} ${property?.title ?? "a property"} was approved`,
    heading: request.dealType === "rent" ? "Your rental request was approved" : "Your purchase request was approved",
    name: user.name,
    lines: [
      request.dealType === "rent"
        ? "Good news: the property is now rented to you. We'll be in touch about the agreement and moving in."
        : "Good news: the property is now yours. We'll be in touch about the paperwork and payment.",
    ],
    facts: propertyFacts(property),
    button: { label: "See your properties", url: appUrl("/user-bought") },
  });

export const requestRejectedEmail = (user, property, request) =>
  compose({
    to: user.email,
    subject: `Your request to ${dealWord(request.dealType)} ${property?.title ?? "a property"} was turned down`,
    heading: "Your request was turned down",
    name: user.name,
    lines: [
      `Sorry, your request to ${dealWord(request.dealType)} this property was turned down.`,
      "Have a look at our other properties: there may be one that suits you just as well.",
    ],
    facts: propertyFacts(property),
    note: request.note,
    button: { label: "Browse properties", url: appUrl("/property") },
  });

// ------------------------------------------------------------------ visits

const visitFacts = (property, visit) => [
  ...propertyFacts(property),
  ["Day", dayText(visit.date)],
  ["Time", visit.slot],
];

export const visitConfirmedEmail = (user, property, visit) =>
  compose({
    to: user.email,
    subject: `Visit confirmed: ${property?.title ?? "your property visit"} on ${dayText(visit.date)} at ${visit.slot}`,
    heading: "Your site visit is confirmed",
    name: user.name,
    lines: ["We'll see you there. If your plans change, please cancel the visit from your account so the time can go to someone else."],
    facts: visitFacts(property, visit),
    note: visit.note,
    button: { label: "See your visits", url: appUrl("/user-visits") },
  });

// ------------------------------------------------------- news for the admin

const ADMIN_FOOTER = `You are getting this email because this address gets the admin's news of new requests and visits at ${SITE_NAME}.`;

const contactFacts = (user, label) => [
  [label, user.name],
  ["Email", user.email],
  ["Phone", user.contact],
];

export const newRequestEmail = (to, user, property, request) =>
  compose({
    to,
    subject: `New request to ${dealWord(request.dealType)} ${property?.title ?? "a property"} from ${user.name}`,
    heading: request.dealType === "rent" ? "New rental request" : "New purchase request",
    greeting: "Hello,",
    lines: [`${user.name} would like to ${dealWord(request.dealType)} this property. Approve or turn down the request on the Requests page.`],
    facts: [...propertyFacts(property), ...contactFacts(user, "From")],
    button: { label: "Review requests", url: appUrl("/admin-requests") },
    footer: ADMIN_FOOTER,
  });

export const newVisitEmail = (to, user, property, visit) =>
  compose({
    to,
    subject: `New visit request: ${property?.title ?? "a property"} on ${dayText(visit.date)} at ${visit.slot}`,
    heading: "New site visit request",
    greeting: "Hello,",
    lines: [`${user.name} would like to see this property. Confirm or decline the visit on the Site Visits page.`],
    facts: [...visitFacts(property, visit), ...contactFacts(user, "Visitor")],
    note: visit.message,
    noteLabel: "Message from the visitor",
    button: { label: "Review visits", url: appUrl("/admin-visits") },
    footer: ADMIN_FOOTER,
  });

export const visitDeclinedEmail = (user, property, visit) =>
  compose({
    to: user.email,
    subject: `Your visit to ${property?.title ?? "the property"} on ${dayText(visit.date)} can't go ahead`,
    heading: "Your site visit can't go ahead",
    name: user.name,
    lines: ["Sorry, the visit below can't go ahead. You are welcome to book another time."],
    facts: visitFacts(property, visit),
    note: visit.note,
    button: property ? { label: "Book another time", url: appUrl(`/property/${property._id}`) } : { label: "See your visits", url: appUrl("/user-visits") },
  });

// ------------------------------------------------------- owners and agents

const listerWord = (user) => (user.userType === "agent" ? "agent" : "owner");

export const accountVerifiedEmail = (user) =>
  compose({
    to: user.email,
    subject: `Your ${SITE_NAME} account is verified`,
    heading: "Your account is verified",
    name: user.name,
    lines: [
      `We've checked your details. Properties listed under your name now show you as a Verified ${listerWord(user)}.`,
      "Buyers can call you or send you a message from the property pages. Their messages come to you by email as well.",
    ],
    button: { label: "See your listings", url: appUrl("/my-listings") },
  });

// `message` from a user to `lister`, the owner or agent of `property`.
// Replying to the email answers the sender.
export const newMessageEmail = (lister, property, message) =>
  compose({
    to: lister.email,
    replyTo: message.email,
    subject: `New message about ${property?.title ?? "your property"} from ${message.name}`,
    heading: "Someone is interested in your property",
    name: lister.name,
    lines: [`${message.name} sent you a message about this property. Reply to this email to answer them, or give them a call.`],
    facts: [...propertyFacts(property), ...contactFacts(message, "From")],
    note: message.message,
    noteLabel: "Their message",
    button: { label: "See your messages", url: appUrl("/my-messages") },
    footer: `You are getting this email because a property is listed under your account at ${SITE_NAME}.`,
  });
