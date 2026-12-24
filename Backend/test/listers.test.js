import { test } from "node:test";
import { startTestEnv, checker, image as img } from "./helpers.js";
import { startFakeSmtp } from "./fakeSmtp.js";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (value) => JSON.stringify(value);

const waitForLog = async (server, text, timeout = 15000) => {
  const deadline = Date.now() + timeout;
  while (!server.log.includes(text)) {
    if (Date.now() > deadline) return false;
    await pause(50);
  }
  return true;
};

test("owners and agents: verified badge and messages from buyers", async (t) => {
  const check = checker(t);
  const smtp = await startFakeSmtp();
  t.after(() => smtp.close());
  const env = await startTestEnv(t, "listers", { serverEnv: { ...smtp.env, SITE_NAME: "Dream House" } });
  const { call } = env;

  const login = async (email, password = "pass-word-1") => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  const adminToken = (await login("admin@test.com", "TestAdmin123")).token;
  const register = (form) =>
    call("POST", "/api/user-register", { form: { password: "pass-word-1", address: "Street 1", profile: img(), ...form } });

  // --- Signing up as an owner or an agent
  let r = await register({ name: "Olga Owner", email: "olga@test.com", contact: "9811111111", accountType: "owner", agency: "Ignored Ltd" });
  await check("register an owner", r.status === 200 && r.body.data.userType === "owner" && r.body.data.verified === false && r.body.message.includes("property owner"), json(r.body));
  await check("an owner has no agency", r.body.data.agency === undefined, json(r.body.data));
  const owner = r.body.data;
  r = await register({ name: "Arjun Agent", email: "arjun@test.com", contact: "9822222222", accountType: "agent", agency: "Sunrise Realty", reraNumber: "a51700012345" });
  await check("register an agent with agency and RERA number", r.status === 200 && r.body.data.userType === "agent" && r.body.data.agency === "Sunrise Realty" && r.body.data.reraNumber === "A51700012345", json(r.body));
  const agent = r.body.data;
  r = await register({ name: "Alice", email: "alice@test.com", contact: "9833333333" });
  await check("register a buyer: the default", r.status === 200 && r.body.data.userType === "user", json(r.body));
  await check("nobody signs up as an admin", (await register({ name: "Mallory", email: "mal@test.com", contact: "1", accountType: "admin" })).status === 400);
  await check("an unknown account type -> 400", (await register({ name: "M", email: "m1@test.com", contact: "1", accountType: "builder" })).status === 400);
  await check("a RERA number with odd characters -> 400", (await register({ name: "M", email: "m3@test.com", contact: "1", accountType: "agent", reraNumber: "<b>1</b>" })).status === 400);
  await check("a very long agency name -> 400", (await register({ name: "M", email: "m4@test.com", contact: "1", accountType: "agent", agency: "x".repeat(101) })).status === 400);

  const olga = await login("olga@test.com");
  const arjun = await login("arjun@test.com");
  const alice = await login("alice@test.com");
  await check("owners and agents log in", olga?.user.userType === "owner" && arjun?.user.userType === "agent");

  // --- The admin's list of accounts
  r = await call("GET", "/api/admin-user-list", { token: adminToken });
  await check("user list: buyers, owners and agents, no admins", r.status === 200 && ["user", "owner", "agent"].every((type) => r.body.data.some((u) => u.userType === type)) && !r.body.data.some((u) => u.userType === "admin"), json(r.body.data.map((u) => u.userType)));
  r = await call("GET", "/api/admin-user-list?type=lister", { token: adminToken });
  await check("user list: ?type=lister gives owners and agents with their listing count", r.body.data.length === 2 && r.body.data.every((u) => u.listings === 0 && u.password === undefined), json(r.body.data));
  r = await call("GET", "/api/admin-user-list?type=agent", { token: adminToken });
  await check("user list: ?type=agent", r.body.data.length === 1 && r.body.data[0].email === "arjun@test.com");
  await check("user list: unknown type -> 400", (await call("GET", "/api/admin-user-list?type=boss", { token: adminToken })).status === 400);
  await check("user list: agents can't see it", (await call("GET", "/api/admin-user-list", { token: arjun.token })).status === 403);
  r = await call("GET", "/api/admin-dashboard", { token: adminToken });
  await check("dashboard: counts owners and agents waiting for verification", r.body.data.counts.totalListers === 2 && r.body.data.counts.unverifiedListers === 2 && r.body.data.counts.totalUsers === 3, json(r.body.data.counts));

  // --- Verifying
  const verify = (_id, verified, token = adminToken) => call("POST", "/api/admin-verify-user", { token, json: { _id, verified } });
  await check("verify: needs the admin", (await verify(agent._id, true, arjun.token)).status === 403);
  await check("verify: verified must be true or false", (await verify(agent._id, "yes")).status === 400);
  await check("verify: buyers can't be verified", (await verify(alice.user._id, true)).status === 404);
  r = await verify(agent._id, true);
  await check("verify the agent", r.status === 200 && r.body.data.verified === true && Boolean(r.body.data.verifiedAt), json(r.body));
  const verifiedMail = await smtp.waitFor((m) => m.to.includes("arjun@test.com") && m.subject === "Your Dream House account is verified");
  await check("the agent is emailed", verifiedMail.text.includes("Verified agent") && verifiedMail.text.includes("/my-listings"), verifiedMail.text);
  await check("verifying again keeps it", (await verify(agent._id, true)).body.data.verified === true);

  // --- Listing properties under an owner or agent
  const add = (fields) =>
    call("POST", "/api/add-property", { token: adminToken, form: { description: "Nice", location: "Baner", state: "Maharashtra", city: "Pune", price: "1000", pic: img(), ...fields } });
  r = await add({ title: "Agent Villa", listedBy: agent._id });
  await check("add a property listed by the agent", r.status === 200 && r.body.data.listedBy === agent._id && r.body.data.lister?.name === "Arjun Agent" && r.body.data.lister.verified === true, json(r.body.data?.lister));
  const villa = r.body.data;
  r = await add({ title: "Owner Flat", listedBy: owner._id, listingType: "rent" });
  await check("add a property listed by the owner", r.status === 200 && r.body.data.lister?.type === "owner" && r.body.data.lister.verified === false);
  const flat = r.body.data;
  r = await add({ title: "Team House" });
  await check("a property without listedBy is the team's", r.status === 200 && r.body.data.listedBy === null && r.body.data.lister === null);
  const house = r.body.data;
  await check("listedBy a buyer -> 400", (await add({ title: "X1", listedBy: alice.user._id })).status === 400);
  await check("listedBy an unknown account -> 400", (await add({ title: "X2", listedBy: "0123456789abcdef01234567" })).status === 400);
  await check("listedBy not an id -> 400", (await add({ title: "X3", listedBy: "arjun" })).status === 400);

  // --- What buyers see
  r = await call("GET", `/api/property/${villa._id}`);
  await check("visitors see the agent, without the phone number", r.body.data.lister?.name === "Arjun Agent" && r.body.data.lister.agency === "Sunrise Realty" && r.body.data.lister.reraNumber === "A51700012345" && r.body.data.lister.contact === undefined, json(r.body.data.lister));
  await check("no email or address of the lister is shown", r.body.data.lister.email === undefined && r.body.data.lister.address === undefined);
  r = await call("GET", `/api/property/${villa._id}`, { token: alice.token });
  await check("logged-in users see the phone number", r.body.data.lister?.contact === "9822222222", json(r.body.data.lister));
  r = await call("GET", `/api/property/${flat._id}`);
  await check("an owner shows no agency or RERA number", r.body.data.lister?.agency === "" && r.body.data.lister.reraNumber === "");
  r = await call("GET", "/api/property-list?limit=50");
  const listed = (id) => r.body.data.items.find((item) => item._id === id);
  await check("search results carry the lister, without the phone number", listed(villa._id)?.lister?.verified === true && listed(villa._id).lister.contact === undefined && listed(house._id)?.lister === null, json(r.body.data.items.map((i) => i.lister)));
  r = await call("GET", `/api/property-batch?ids=${villa._id},${house._id}`);
  await check("property-batch carries the lister", r.body.data[0].lister?.name === "Arjun Agent" && r.body.data[1].lister === null);
  await call("POST", "/api/wishlist-toggle", { token: alice.token, json: { propertyId: villa._id } });
  r = await call("GET", "/api/wishlist", { token: alice.token });
  await check("the wishlist carries the lister", r.body.data[0]?.lister?.name === "Arjun Agent");

  // --- Messages to the owner or agent
  const message = (propertyId, text, token = alice.token) => call("POST", `/api/property/${propertyId}/message`, { token, json: { message: text } });
  await check("message: needs a login", (await message(villa._id, "Hi", null)).status === 401);
  await check("message: agents can't send one", (await message(villa._id, "Hi", arjun.token)).status === 403);
  await check("message: the admin can't send one", (await message(villa._id, "Hi", adminToken)).status === 403);
  await check("message: bad property id -> 400", (await message("nope", "Hi")).status === 400);
  await check("message: unknown property -> 404", (await message("0123456789abcdef01234567", "Hi")).status === 404);
  await check("message: empty -> 400", (await message(villa._id, "   ")).status === 400);
  await check("message: too long -> 400", (await message(villa._id, "x".repeat(1001))).status === 400);
  await check("message: an operator -> 400", (await message(villa._id, { $ne: null })).status === 400);
  r = await message(house._id, "Hi");
  await check("message: a team property -> 409, use the Contact page", r.status === 409 && r.body.message.includes("Contact"), json(r.body));
  r = await message(villa._id, "Is the price negotiable? <script>x</script>\nI can visit on Sunday.");
  await check("alice messages the agent", r.status === 200 && r.body.message.includes("Arjun Agent") && r.body.data.toUserId === agent._id && r.body.data.email === "alice@test.com" && r.body.data.contact === "9833333333", json(r.body));
  const mail = await smtp.waitFor((m) => m.to.includes("arjun@test.com") && m.subject.startsWith("New message about Agent Villa"));
  await check("the agent is emailed the message", mail.subject === "New message about Agent Villa from Alice" && mail.text.includes("Is the price negotiable?") && mail.text.includes("9833333333"), mail.text);
  await check("replying to the email answers alice", mail.headers["reply-to"]?.includes("alice@test.com"), json(mail.headers));
  await check("the message is escaped in the HTML", mail.html.includes("&lt;script&gt;x&lt;/script&gt;") && !mail.html.includes("<script>"), mail.html);
  r = await message(villa._id, "One more thing: is parking included?");
  await check("a second message is saved", r.status === 200);
  await check("...without a second email within 30 minutes", await waitForLog(env.server, "No email about this new message"), env.server.log.slice(-500));
  r = await message(flat._id, "Is the flat still free?");
  await check("alice messages the unverified owner as well", r.status === 200);
  await smtp.waitFor((m) => m.to.includes("olga@test.com"));

  // --- The lister's inbox and listings
  r = await call("GET", "/api/my-messages", { token: arjun.token });
  const inbox = r.body.data;
  await check("the agent sees both messages, newest first", r.status === 200 && inbox.length === 2 && inbox[0].message.includes("parking") && inbox[1].propertyTitle === "Agent Villa" && inbox[1].name === "Alice" && inbox[1].isRead === false, json(inbox));
  r = await call("GET", "/api/my-messages", { token: olga.token });
  await check("the owner only sees their own message", r.body.data.length === 1 && r.body.data[0].propertyTitle === "Owner Flat");
  await check("buyers have no inbox", (await call("GET", "/api/my-messages", { token: alice.token })).status === 403);
  await check("the admin has no lister inbox", (await call("GET", "/api/my-messages", { token: adminToken })).status === 403);
  r = await call("POST", "/api/my-message-read", { token: arjun.token, json: { _id: inbox[1]._id, isRead: true } });
  await check("mark a message read", r.status === 200 && r.body.data.isRead === true);
  await check("mark read: isRead must be true or false", (await call("POST", "/api/my-message-read", { token: arjun.token, json: { _id: inbox[1]._id, isRead: "yes" } })).status === 400);
  await check("someone else's message can't be marked", (await call("POST", "/api/my-message-read", { token: olga.token, json: { _id: inbox[1]._id, isRead: false } })).status === 404);
  await check("someone else's message can't be deleted", (await call("POST", "/api/delete-my-message", { token: olga.token, json: { _id: inbox[0]._id } })).status === 404);
  await check("delete a message", (await call("POST", "/api/delete-my-message", { token: arjun.token, json: { _id: inbox[0]._id } })).status === 200);
  r = await call("GET", "/api/my-listings", { token: arjun.token });
  await check("my-listings: the agent's property with its message counts", r.status === 200 && r.body.data.items.length === 1 && r.body.data.items[0].title === "Agent Villa" && r.body.data.items[0].messages === 1 && r.body.data.items[0].unreadMessages === 0 && r.body.data.items[0].status === "available", json(r.body.data));
  await check("my-listings: the account as buyers see it, verified now", r.body.data.account.name === "Arjun Agent" && r.body.data.account.verified === true && r.body.data.account.contact === "9822222222", json(r.body.data.account));
  r = await call("GET", "/api/my-listings", { token: olga.token });
  await check("my-listings: the owner's property, not verified", r.body.data.items.length === 1 && r.body.data.items[0].title === "Owner Flat" && r.body.data.items[0].unreadMessages === 1 && r.body.data.account.verified === false);
  await check("my-listings: not for buyers", (await call("GET", "/api/my-listings", { token: alice.token })).status === 403);
  r = await call("GET", "/api/admin-user-list?type=lister", { token: adminToken });
  await check("user list: listing counts", r.body.data.every((u) => u.listings === 1), json(r.body.data.map((u) => [u.email, u.listings])));

  // --- Profile changes and verification
  const updateProfile = (token, form) => call("PUT", "/api/user-update", { token, form: { name: "Arjun Agent", contact: "9822222222", address: "Street 1", agency: "Sunrise Realty", reraNumber: "A51700012345", ...form } });
  r = await updateProfile(arjun.token, { contact: "9822200000" });
  await check("a new phone number keeps the badge", r.status === 200 && r.body.data.verified === true && r.body.message === "Profile updated successfully.", json(r.body));
  r = await updateProfile(arjun.token, { reraNumber: "bad<rera>" });
  await check("profile: bad RERA number -> 400", r.status === 400);
  r = await updateProfile(arjun.token, { agency: "Moonrise Homes" });
  await check("a new agency takes the badge away until checked again", r.status === 200 && r.body.data.verified === false && r.body.data.agency === "Moonrise Homes" && r.body.message.includes("verify your account again"), json(r.body));
  r = await call("GET", `/api/property/${villa._id}`);
  await check("the property shows the agent as not verified", r.body.data.lister?.verified === false && r.body.data.lister.agency === "Moonrise Homes");
  await verify(agent._id, true);
  r = await call("PUT", "/api/user-update", { token: olga.token, form: { name: "Olga O.", contact: "9811111111", address: "Street 1", agency: "Sneaky Ltd" } });
  await check("an unverified owner renames freely; owners get no agency", r.status === 200 && r.body.message === "Profile updated successfully." && r.body.data.agency === undefined, json(r.body));
  r = await verify(agent._id, false);
  await check("take the badge away", r.status === 200 && r.body.data.verified === false && r.body.data.verifiedAt === null);
  await verify(agent._id, true);

  // --- Blocking a lister
  await call("POST", "/api/admin-toggle-block", { token: adminToken, json: { _id: agent._id, isBlocked: true } });
  r = await call("GET", `/api/property/${villa._id}`, { token: alice.token });
  await check("a blocked agent's property shows as the team's", r.body.data.lister === null && r.body.data.listedBy === agent._id, json(r.body.data.lister));
  await check("a blocked agent gets no messages", (await message(villa._id, "Hello?")).status === 409);
  await check("a blocked agent can't log in", (await call("POST", "/api/login", { json: { email: "arjun@test.com", password: "pass-word-1" } })).status === 403);
  const edit = (property, fields) =>
    call("PUT", "/api/update-property", { token: adminToken, form: { _id: property._id, title: property.title, description: "Nice", location: "Baner", price: "1000", ...fields } });
  await check("a property can still be edited with its blocked lister", (await edit(villa, { listedBy: agent._id })).status === 200);
  await check("a blocked agent can't be given another property", (await edit(house, { listedBy: agent._id })).status === 400);
  await call("POST", "/api/admin-toggle-block", { token: adminToken, json: { _id: agent._id, isBlocked: false } });
  r = await call("GET", `/api/property/${villa._id}`);
  await check("unblocked, the agent is back on the property", r.body.data.lister?.name === "Arjun Agent");
  await check("the admin can't be blocked", (await call("POST", "/api/admin-toggle-block", { token: adminToken, json: { _id: (await login("admin@test.com", "TestAdmin123")).user._id, isBlocked: true } })).status === 404);

  // --- Changing who a property is listed by
  r = await edit(villa, {});
  await check("left out, listedBy stays", r.status === 200 && r.body.data.listedBy === agent._id);
  r = await edit(villa, { listedBy: owner._id });
  await check("move the property to the owner", r.status === 200 && r.body.data.lister?.name === "Olga O.");
  r = await edit(villa, { listedBy: "" });
  await check("an empty listedBy gives it back to the team", r.status === 200 && r.body.data.listedBy === null && r.body.data.lister === null);

  // --- Exports
  const download = async (dataset) =>
    (await fetch(`${env.base}/api/admin-export/${dataset}`, { headers: { Authorization: `Bearer ${adminToken}` } })).text();
  let csv = await download("users");
  await check("users export: account type, agency, RERA and verified", csv.includes(",Agent,Moonrise Homes,A51700012345,Yes,") && csv.includes(",Owner,,,No,") && csv.includes(",Buyer / tenant,,,,"), csv);
  csv = await download("properties");
  await check("properties export: who it is listed by", csv.includes("Olga O. (Owner),No") && csv.includes("Listed by,Lister verified"), csv.split("\r\n").slice(0, 3).join("\n"));
});
