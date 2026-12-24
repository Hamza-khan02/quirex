// Sends email through an SMTP server (Gmail, Brevo, Zoho, your host's mail
// server...), set up with SMTP_HOST and friends in Backend/.env.
//
// Without SMTP_HOST nothing is sent. Outside production the email is printed
// to the server's console instead, so password reset links can still be
// followed while developing.
import nodemailer from "nodemailer";

const env = (name) => (process.env[name] || "").trim();

export const SITE_NAME = env("SITE_NAME") || "Dream House";

// Where links in emails point: APP_URL, else the first CLIENT_URL.
const APP_URL = (env("APP_URL") || env("CLIENT_URL").split(",")[0].trim() || "http://localhost:5173").replace(/\/+$/, "");
export const appUrl = (path) => `${APP_URL}${path}`;

const PRODUCTION = process.env.NODE_ENV === "production";

export const mailConfigured = () => Boolean(env("SMTP_HOST"));

// Whether an email can reach anyone: sent, or at least printed while
// developing.
export const mailWorks = () => mailConfigured() || !PRODUCTION;

const sender = () => {
  const from = env("MAIL_FROM");
  if (from) return from;
  const user = env("SMTP_USER");
  return user.includes("@") ? { name: SITE_NAME, address: user } : `"${SITE_NAME}" <no-reply@localhost>`;
};

let transport = null;
const getTransport = () => {
  if (transport) return transport;
  const port = Number(env("SMTP_PORT")) || 587;
  const user = env("SMTP_USER");
  transport = nodemailer.createTransport({
    host: env("SMTP_HOST"),
    port,
    // Port 465 talks TLS from the start; 587 and 25 upgrade with STARTTLS
    // when the server offers it.
    secure: env("SMTP_SECURE") ? env("SMTP_SECURE") === "true" : port === 465,
    auth: user ? { user, pass: process.env.SMTP_PASS || "" } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return transport;
};

let warnedOff = false;

// Sends { to, subject, text, html } and optionally replyTo, the address that
// answers go to. Resolves once the SMTP server accepted it; rejects if it
// didn't.
export const sendMail = async ({ to, replyTo, subject, text, html }) => {
  if (!mailConfigured()) {
    if (PRODUCTION) {
      if (!warnedOff) {
        warnedOff = true;
        console.warn("Emails are not sent: set SMTP_HOST (and SMTP_USER, SMTP_PASS) in the server's environment.");
      }
    } else {
      const replyLine = replyTo ? `\nReply-To: ${replyTo}` : "";
      console.log(`\n--- Email (not sent: SMTP_HOST is not set) ---\nTo: ${to}${replyLine}\nSubject: ${subject}\n\n${text}\n--- End of email ---\n`);
    }
    return;
  }
  await getTransport().sendMail({
    from: sender(),
    to,
    ...(replyTo && { replyTo }),
    subject,
    text,
    html,
    // Plain ASCII stays readable in the raw message; the rest is encoded.
    textEncoding: "quoted-printable",
  });
};

// Sends without making the caller wait: a slow or broken mail server never
// holds up an API response. Failures are logged.
export const deliver = (message) => {
  sendMail(message).catch((err) => {
    console.error(`Could not send the email "${message.subject}": ${err.message}`);
  });
};
