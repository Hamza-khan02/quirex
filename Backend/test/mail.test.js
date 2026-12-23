import { test } from "node:test";
import net from "node:net";
import { startTestEnv, checker, image as img } from "./helpers.js";
import { startFakeSmtp } from "./fakeSmtp.js";

// "YYYY-MM-DD" a number of days from today, in UTC like the server.
const day = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const dayText = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TOKEN_LINK = /https:\/\/homes\.example\.com\/reset-password#token=([A-Za-z0-9_-]{43})/;

// A port nothing listens on: a mail server that is down.
const closedPort = () =>
  new Promise((resolve) => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const waitForLog = async (server, text, timeout = 15000) => {
  const deadline = Date.now() + timeout;
  while (!server.log.includes(text)) {
    if (Date.now() > deadline) return false;
    await pause(50);
  }
  return true;
};

test("password reset by email, and emails about requests and visits", async (t) => {
  const check = checker(t);
  const smtp = await startFakeSmtp();
  t.after(() => smtp.close());
  const env = await startTestEnv(t, "mail", {
    serverEnv: {
      ...smtp.env,
      SMTP_USER: "mailer@test.com",
      SMTP_PASS: "smtp-secret",
      SITE_NAME: "Dream House",
      APP_URL: "https://homes.example.com/",
    },
  });
  const { call } = env;

  const login = (email, password) => call("POST", "/api/login", { json: { email, password } });
  const adminToken = (await login("admin@test.com", "TestAdmin123")).body.data.token;
  const register = (name) =>
    call("POST", "/api/user-register", {
      form: { name: `${name[0].toUpperCase()}${name.slice(1)} Sharma`, email: `${name}@test.com`, password: "pass-word-1", contact: "1", address: "a", profile: img() },
    });
  const users = {};
  for (const name of ["alice", "bob", "eve", "carol", "dev"]) {
    await register(name);
    users[name] = (await login(`${name}@test.com`, "pass-word-1")).body.data;
  }
  const forgot = (email) => call("POST", "/api/forgot-password", { json: { email } });
  const reset = (token, password) => call("POST", "/api/reset-password", { json: { token, password } });
  const mailsTo = (address) => smtp.to(address);

  // ---------------------------------------------------------- forgot password
  let r = await forgot("not-an-email");
  await check("forgot: a bad email -> 400", r.status === 400 && r.body.message === "Enter a valid email address.", JSON.stringify(r.body));
  r = await forgot({ $ne: null });
  await check("forgot: an operator as the email -> 400", r.status === 400);

  const unknown = await forgot("nobody@test.com");
  await check("forgot: an unknown email gets the usual answer", unknown.status === 200 && unknown.body.message.startsWith("If an account uses nobody@test.com"), JSON.stringify(unknown.body));
  r = await forgot("alice@test.com");
  await check(
    "forgot: a known email gets the same answer",
    r.status === 200 && r.body.message.replace("alice@test.com", "x") === unknown.body.message.replace("nobody@test.com", "x"),
    JSON.stringify(r.body)
  );
  const resetMail = await smtp.waitFor((m) => m.to.includes("alice@test.com"));
  await check("reset email: from the site's address, logged in to the mail server", resetMail.from === "mailer@test.com" && resetMail.auth?.user === "mailer@test.com" && resetMail.auth?.pass === "smtp-secret", JSON.stringify({ from: resetMail.from, auth: resetMail.auth }));
  await check("reset email: subject", resetMail.subject === "Reset your Dream House password", resetMail.subject);
  await check("reset email: From shows the site's name", resetMail.headers.from === "Dream House <mailer@test.com>", resetMail.headers.from);
  const link = TOKEN_LINK.exec(resetMail.text);
  await check("reset email: a link to the site's reset page", Boolean(link), resetMail.text);
  const token = link?.[1];
  await check("reset email: greets by first name and says how long the link works", resetMail.text.startsWith("Hi Alice,") && resetMail.text.includes("for the next 60 minutes"), resetMail.text);
  await check("reset email: the HTML version has the same link", resetMail.html.includes(`href="${link?.[0]}"`));
  await check("forgot: no email for an unknown address", mailsTo("nobody@test.com").length === 0);

  const stored = await env.db.collection("users").findOne({ email: "alice@test.com" });
  await check("only a hash of the token is stored", stored.resetTokenHash?.length === 64 && !JSON.stringify(stored).includes(token));
  r = await login("alice@test.com", "pass-word-1");
  await check("reset details never appear in API answers", r.status === 200 && !("resetTokenHash" in r.body.data.user) && !("resetRequestedAt" in r.body.data.user), JSON.stringify(r.body.data.user));
  r = await call("GET", "/api/admin-user-list", { token: adminToken });
  await check("...nor in the admin's user list", r.status === 200 && !JSON.stringify(r.body).includes("resetToken"));

  r = await forgot("alice@test.com");
  await pause(800);
  await check("forgot: asking again within a minute sends no second email", r.status === 200 && mailsTo("alice@test.com").length === 1, mailsTo("alice@test.com").length);

  await call("POST", "/api/admin-toggle-block", { token: adminToken, json: { _id: users.eve.user._id, isBlocked: true } });
  r = await forgot("eve@test.com");
  await pause(800);
  await check("forgot: a blocked account gets no email", r.status === 200 && mailsTo("eve@test.com").length === 0);

  // ------------------------------------------------------------ reset password
  r = await reset(token, "short");
  await check("reset: a short password -> 400", r.status === 400 && r.body.message.includes("8-72 characters"), JSON.stringify(r.body));
  const expiredMessage = "This reset link has expired or was already used. Ask for a new one.";
  for (const [name, bad] of [["a malformed token", "nope"], ["an operator as the token", { $ne: null }], ["an unknown token", "A".repeat(43)]]) {
    r = await reset(bad, "new-password-1");
    await check(`reset: ${name} -> 400`, r.status === 400 && r.body.message === expiredMessage, JSON.stringify(r.body));
  }

  const oldToken = users.alice.token;
  await check("before the reset, alice's login works", (await call("GET", "/api/my-requests", { token: oldToken })).status === 200);
  r = await reset(token, "new-password-1");
  await check("reset: a good link sets the password", r.status === 200 && r.body.message === "Your password has been changed. Log in with the new one.", JSON.stringify(r.body));
  r = await call("GET", "/api/my-requests", { token: oldToken });
  await check("reset: logins from before stop working", r.status === 401 && r.body.message === "Your password was changed. Please log in again.", JSON.stringify(r.body));
  await check("reset: the old password no longer works", (await login("alice@test.com", "pass-word-1")).status === 401);
  r = await login("alice@test.com", "new-password-1");
  await check("reset: the new password works", r.status === 200);
  users.alice = r.body.data;
  await check("reset: a new login works at once", (await call("GET", "/api/my-requests", { token: users.alice.token })).status === 200);
  r = await reset(token, "another-password");
  await check("reset: a link works only once", r.status === 400 && r.body.message === expiredMessage);
  const changed = await smtp.waitFor((m) => m.to.includes("alice@test.com") && m.subject === "Your Dream House password was changed");
  await check("reset: an email says the password was changed", changed.text.includes("every device that was logged in has been logged out") && changed.text.includes("https://homes.example.com/login"), changed.text);

  await forgot("bob@test.com");
  const bobToken = TOKEN_LINK.exec((await smtp.waitFor((m) => m.to.includes("bob@test.com"))).text)?.[1];
  await env.db.collection("users").updateOne({ email: "bob@test.com" }, { $set: { resetTokenExpires: new Date(Date.now() - 1000) } });
  r = await reset(bobToken, "new-password-1");
  await check("reset: an expired link -> 400", r.status === 400 && r.body.message === expiredMessage);
  await check("reset: an expired link changes nothing", (await login("bob@test.com", "pass-word-1")).status === 200);

  // ------------------------------------------------------------------ requests
  const add = async (fields) =>
    (
      await call("POST", "/api/add-property", {
        token: adminToken,
        form: { description: "Test", pic: img(), state: "Maharashtra", city: "Pune", location: "Baner", pincode: "411045", ...fields },
      })
    ).body.data;
  const villa = await add({ title: `Villa <b>"Sea"</b> & Co`, price: "250000" });
  const flat = await add({ title: "Garden Flat", price: "900", listingType: "rent" });
  const buy = (user, propertyId) => call("POST", "/api/buy", { token: user.token, json: { propertyId } });
  const aliceVilla = (await buy(users.alice, villa._id)).body.data;
  await buy(users.bob, villa._id);
  const adminMail = (subject) => smtp.waitFor((m) => m.to.includes("admin@test.com") && m.subject === subject);
  const newRequest = await adminMail(`New request to buy Villa <b>"Sea"</b> & Co from Alice Sharma`);
  await check(
    "admin email: a new request, with who sent it",
    newRequest.text.includes("From: Alice Sharma") && newRequest.text.includes("Email: alice@test.com") && newRequest.text.includes("Phone: 1") && newRequest.text.startsWith("Hello,"),
    newRequest.text
  );
  await check("admin email: the property and a link to the Requests page", newRequest.text.includes("Price: $250,000 (≈ ₹2.25 Cr)") && newRequest.text.includes("https://homes.example.com/admin-requests"), newRequest.text);
  await check("admin email: names are escaped in the HTML", newRequest.html.includes("Villa &lt;b&gt;&quot;Sea&quot;&lt;/b&gt; &amp; Co") && !newRequest.html.includes(`<b>"Sea"</b>`));
  await adminMail(`New request to buy Villa <b>"Sea"</b> & Co from Bob Sharma`);
  await check("admin email: one for each user's request", true);

  r = await call("POST", "/api/admin-approve-request", { token: adminToken, json: { _id: aliceVilla._id } });
  await check("approve: still answers as before", r.status === 200 && r.body.message === "Request approved. The property is now sold.", JSON.stringify(r.body));
  const approved = await smtp.waitFor((m) => m.to.includes("alice@test.com") && m.subject.includes("approved"));
  await check("approved email: subject names the property", approved.subject === `Your request to buy Villa <b>"Sea"</b> & Co was approved`, approved.subject);
  await check("approved email: price in dollars and rupees", approved.text.includes("Price: $250,000 (≈ ₹2.25 Cr)"), approved.text);
  await check("approved email: the place", approved.text.includes("Place: Baner, Pune, Maharashtra 411045"), approved.text);
  await check("approved email: links to the user's properties", approved.text.includes("https://homes.example.com/user-bought"));
  await check(
    "approved email: the title is escaped in the HTML",
    approved.html.includes("Villa &lt;b&gt;&quot;Sea&quot;&lt;/b&gt; &amp; Co") && !approved.html.includes(`<b>"Sea"</b>`)
  );
  const turnedDown = await smtp.waitFor((m) => m.to.includes("bob@test.com") && m.subject.includes("turned down"));
  await check("the other request's user is told it was turned down, and why", turnedDown.text.includes('Note from us: "Another request for this property was approved."'), turnedDown.text);

  const aliceFlat = (await buy(users.alice, flat._id)).body.data;
  r = await call("POST", "/api/admin-reject-request", { token: adminToken, json: { _id: aliceFlat._id, note: "Already promised to a family member." } });
  await check("reject: still answers as before", r.status === 200 && r.body.message === "Request rejected.");
  const rejected = await smtp.waitFor((m) => m.to.includes("alice@test.com") && m.subject === "Your request to rent Garden Flat was turned down");
  await check("rejected email: the admin's note and the rent", rejected.text.includes('Note from us: "Already promised to a family member."') && rejected.text.includes("Price: $900/month (≈ ₹81,000/month)"), rejected.text);

  // -------------------------------------------------------------------- visits
  const tomorrow = day(1);
  const visit = (await call("POST", "/api/visit-request", { token: users.bob.token, json: { propertyId: flat._id, date: tomorrow, slot: "11:00", message: "Coming with my parents." } })).body.data;
  const visitSubject = `New visit request: Garden Flat on ${dayText(tomorrow)} at 11:00`;
  const newVisit = await adminMail(visitSubject);
  await check(
    "admin email: a new visit, with the day, the visitor and their message",
    newVisit.text.includes("Visitor: Bob Sharma") && newVisit.text.includes(`Day: ${dayText(tomorrow)}`) && newVisit.text.includes('Message from the visitor: "Coming with my parents."') && newVisit.text.includes("https://homes.example.com/admin-visits"),
    newVisit.text
  );
  r = await call("POST", "/api/admin-confirm-visit", { token: adminToken, json: { _id: visit._id, note: "Ask for Ravi at the gate." } });
  await check("confirm visit: still answers as before", r.status === 200 && r.body.message === "Visit confirmed.");
  const confirmed = await smtp.waitFor((m) => m.to.includes("bob@test.com") && m.subject.startsWith("Visit confirmed"));
  await check("visit email: subject with the day and time", confirmed.subject === `Visit confirmed: Garden Flat on ${dayText(tomorrow)} at 11:00`, confirmed.subject);
  await check(
    "visit email: day, time and the admin's note",
    confirmed.text.includes(`Day: ${dayText(tomorrow)}`) && confirmed.text.includes("Time: 11:00") && confirmed.text.includes('"Ask for Ravi at the gate."'),
    confirmed.text
  );
  r = await call("POST", "/api/admin-decline-visit", { token: adminToken, json: { _id: visit._id, note: "The owner is away that day." } });
  await check("decline visit: still answers as before", r.status === 200 && r.body.message === "Visit declined.");
  const declined = await smtp.waitFor((m) => m.to.includes("bob@test.com") && m.subject.includes("can't go ahead"));
  // Booking the same property again soon after: the admin has just heard.
  r = await call("POST", "/api/visit-request", { token: users.bob.token, json: { propertyId: flat._id, date: tomorrow, slot: "12:00" } });
  await pause(800);
  await check(
    "admin email: none again for the same user and property soon after",
    r.status === 200 && smtp.messages.filter((m) => m.to.includes("admin@test.com") && m.subject.startsWith("New visit request: Garden Flat")).length === 1,
    smtp.messages.map((m) => m.subject).join("\n")
  );
  await check(
    "declined visit email: the note and a link to book again",
    declined.text.includes('"The owner is away that day."') && declined.text.includes(`https://homes.example.com/property/${flat._id}`),
    declined.text
  );

  // ----------------------------------------------- who hears about new requests
  const cabin = await add({ title: "Cabin", price: "90000" });
  const custom = await env.startServer({ ADMIN_NOTIFY_EMAIL: "owner@test.com, not-an-email" });
  env.use(custom);
  await buy(users.carol, cabin._id);
  await smtp.waitFor((m) => m.to.includes("owner@test.com") && m.subject === "New request to buy Cabin from Carol Sharma");
  await pause(500);
  await check("ADMIN_NOTIFY_EMAIL: news goes there instead of the admin accounts", !smtp.messages.some((m) => m.to.includes("admin@test.com") && m.subject.includes("from Carol Sharma")));
  await check("ADMIN_NOTIFY_EMAIL: a bad address is left out, with a warning", custom.log.includes("not valid, left out: not-an-email"), custom.log);
  const quiet = await env.startServer({ ADMIN_NOTIFY_EMAIL: "off" });
  env.use(quiet);
  r = await buy(users.dev, cabin._id);
  await pause(800);
  await check("ADMIN_NOTIFY_EMAIL=off: no news", r.status === 200 && !smtp.messages.some((m) => m.subject.includes("from Dev Sharma")));

  // ------------------------------------------------- a mail server that is down
  const down = await env.startServer({ SMTP_PORT: String(await closedPort()) });
  env.use(down);
  const cottage = await add({ title: "Cottage", price: "120000" });
  const carolCottage = (await buy(users.carol, cottage._id)).body.data;
  const started = Date.now();
  r = await call("POST", "/api/admin-approve-request", { token: adminToken, json: { _id: carolCottage._id } });
  await check("mail server down: the approval still works, without waiting", r.status === 200 && Date.now() - started < 3000, `${r.status} in ${Date.now() - started} ms`);
  await check("mail server down: the failure is logged", await waitForLog(down, 'Could not send the email "Your request to buy Cottage was approved"'), down.log);

  // ------------------------------------------------------ no mail server at all
  const local = await env.startServer({ SMTP_HOST: "" });
  env.use(local);
  r = await forgot("dev@test.com");
  await check("no SMTP while developing: the answer is the usual one", r.status === 200);
  await check(
    "no SMTP while developing: the email is printed in the server log",
    (await waitForLog(local, "Subject: Reset your Dream House password")) && /reset-password#token=[A-Za-z0-9_-]{43}/.test(local.log),
    local.log
  );
  const production = await env.startServer({ SMTP_HOST: "", NODE_ENV: "production" });
  env.use(production);
  r = await forgot("dev@test.com");
  await check("no SMTP in production: reset by email is refused, plainly", r.status === 503 && r.body.message.includes("isn't set up"), JSON.stringify(r.body));
});
