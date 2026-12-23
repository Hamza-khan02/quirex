import { test } from "node:test";
import { startTestEnv, checker, image as img } from "./helpers.js";

// "YYYY-MM-DD" a number of days from today, in UTC like the server.
const day = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

test("site visit booking", async (t) => {
  const check = checker(t);
  const env = await startTestEnv(t, "visits");
  const { call } = env;

  const login = async (email, password) => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  const adminToken = (await login("admin@test.com", "TestAdmin123")).token;
  const users = {};
  for (const name of ["alice", "bob", "carol"]) {
    await call("POST", "/api/user-register", { form: { name: name[0].toUpperCase() + name.slice(1), email: `${name}@test.com`, password: "pass-word-1", contact: "1", address: "a", profile: img() } });
    users[name] = await login(`${name}@test.com`, "pass-word-1");
  }
  const { alice, bob, carol } = users;
  const add = async (fields) => (await call("POST", "/api/add-property", { token: adminToken, form: { description: "Test", location: "Pune", pic: img(), price: "1000", ...fields } })).body.data;
  const villa = await add({ title: "Villa" });
  const flat = await add({ title: "Flat", listingType: "rent" });
  const cottage = await add({ title: "Cottage" });

  const book = (user, propertyId, date, slot, message) =>
    call("POST", "/api/visit-request", { token: user?.token, json: { propertyId, date, slot, message } });
  const booked = async (propertyId, date) => (await call("GET", `/api/property/${propertyId}/booked-slots?date=${date}`)).body.data?.booked;
  const confirm = (_id, note) => call("POST", "/api/admin-confirm-visit", { token: adminToken, json: { _id, note } });
  const decline = (_id, note) => call("POST", "/api/admin-decline-visit", { token: adminToken, json: { _id, note } });
  const cancel = (user, _id) => call("POST", "/api/cancel-visit", { token: user.token, json: { _id } });
  const tomorrow = day(1);

  // --- Booked slots
  let r = await call("GET", `/api/property/${villa._id}/booked-slots?date=${tomorrow}`);
  await check("booked slots: none yet, with the list of slots", r.status === 200 && r.body.data.booked.length === 0 && r.body.data.slots.includes("10:00"), JSON.stringify(r.body));
  await check("booked slots: bad property -> 400", (await call("GET", `/api/property/nope/booked-slots?date=${tomorrow}`)).status === 400);
  await check("booked slots: bad date -> 400", (await call("GET", `/api/property/${villa._id}/booked-slots?date=2026-02-30`)).status === 400);

  // --- Validation
  await check("book without login -> 401", (await book(undefined, villa._id, tomorrow, "10:00")).status === 401);
  await check("book as admin -> 403", (await book({ token: adminToken }, villa._id, tomorrow, "10:00")).status === 403);
  await check("bad property id -> 400", (await book(alice, "nope", tomorrow, "10:00")).status === 400);
  await check("unknown property -> 404", (await book(alice, "0123456789abcdef01234567", tomorrow, "10:00")).status === 404);
  await check("bad date -> 400", (await book(alice, villa._id, "tomorrow", "10:00")).status === 400);
  await check("impossible date -> 400", (await book(alice, villa._id, "2027-02-30", "10:00")).status === 400);
  await check("past date -> 400", (await book(alice, villa._id, day(-1), "10:00")).status === 400);
  await check("date too far ahead -> 400", (await book(alice, villa._id, day(70), "10:00")).status === 400);
  await check("time not in the list -> 400", (await book(alice, villa._id, tomorrow, "03:00")).status === 400);
  await check("operator as slot -> 400", (await book(alice, villa._id, tomorrow, { $ne: null })).status === 400);
  await check("message too long -> 400", (await book(alice, villa._id, tomorrow, "10:00", "x".repeat(501))).status === 400);

  // --- Booking
  r = await book(alice, villa._id, tomorrow, "10:00", "Coming with my parents");
  await check("alice books the villa", r.status === 200 && r.body.data.status === "pending" && r.body.data.message === "Coming with my parents", JSON.stringify(r.body));
  const aliceVilla = r.body.data._id;
  r = await book(alice, villa._id, tomorrow, "12:00");
  await check("a second visit to the same property -> 409", r.status === 409 && r.body.message.includes("already have a visit"));
  r = await book(bob, villa._id, tomorrow, "10:00");
  await check("a taken time slot -> 409", r.status === 409 && r.body.message.includes("someone else"), JSON.stringify(r.body));
  r = await book(bob, villa._id, tomorrow, "11:00");
  await check("bob books another time", r.status === 200);
  const bobVilla = r.body.data._id;
  await check("booked slots lists both times", (await booked(villa._id, tomorrow)).sort().join() === "10:00,11:00");
  await check("the same time on another day is free", (await book(carol, villa._id, day(2), "10:00")).status === 200);

  const race = await Promise.all([book(alice, flat._id, tomorrow, "12:00"), book(bob, flat._id, tomorrow, "12:00")]);
  const wins = race.filter((x) => x.status === 200).length;
  await check(`two bookings of one slot at once -> exactly one wins (got ${wins})`, wins === 1, race.map((x) => x.status).join());

  // --- The user's list
  r = await call("GET", "/api/my-visits", { token: alice.token });
  const aliceVisits = r.body.data;
  await check("my-visits lists alice's visits with the property", r.status === 200 && aliceVisits.some((v) => v._id === aliceVilla && v.title === "Villa" && v.slot === "10:00" && v.isPast === false));
  r = await call("GET", `/api/my-visits?propertyId=${villa._id}`, { token: alice.token });
  await check("my-visits filtered to one property", r.body.data.length === 1 && r.body.data[0]._id === aliceVilla);
  await check("my-visits with a bad property id -> 400", (await call("GET", "/api/my-visits?propertyId=nope", { token: alice.token })).status === 400);
  await check("my-visits as admin -> 403", (await call("GET", "/api/my-visits", { token: adminToken })).status === 403);
  r = await call("GET", "/api/my-visits", { token: bob.token });
  await check("users only see their own visits", r.body.data.every((v) => v._id !== aliceVilla));

  // --- The admin's list
  await check("admin list as user -> 403", (await call("GET", "/api/admin-visit-list", { token: alice.token })).status === 403);
  await book(alice, cottage._id, day(5), "15:00");
  r = await call("GET", "/api/admin-visit-list?status=pending", { token: adminToken });
  const pending = r.body.data;
  await check("pending visits come soonest first", pending.map((v) => v.date + v.slot).join() === [...pending.map((v) => v.date + v.slot)].sort().join() && pending.at(-1).title === "Cottage", JSON.stringify(pending.map((v) => v.date + v.slot)));
  await check("admin list has the visitor's details", pending.every((v) => v.name && v.email && v.title));
  r = await call("GET", "/api/admin-dashboard", { token: adminToken });
  await check("dashboard counts pending visits", r.body.data.counts.pendingVisits === pending.length, JSON.stringify(r.body.data.counts));

  // --- Confirm, decline, cancel
  await check("confirm as user -> 403", (await call("POST", "/api/admin-confirm-visit", { token: alice.token, json: { _id: aliceVilla } })).status === 403);
  await check("confirm with a bad id -> 400", (await confirm("nope")).status === 400);
  await check("confirm an unknown visit -> 404", (await confirm("0123456789abcdef01234567")).status === 404);
  r = await confirm(aliceVilla, "Ask for Ravi at the gate");
  await check("confirm with a note", r.status === 200 && r.body.data.status === "confirmed" && r.body.data.note === "Ask for Ravi at the gate");
  await check("confirming twice -> 409", (await confirm(aliceVilla)).status === 409);

  await check("cancelling someone else's visit -> 404", (await cancel(bob, aliceVilla)).status === 404);
  r = await cancel(alice, aliceVilla);
  await check("alice cancels her confirmed visit", r.status === 200 && r.body.data.status === "cancelled");
  await check("cancelling twice -> 409", (await cancel(alice, aliceVilla)).status === 409);
  await check("the cancelled slot is free again", !(await booked(villa._id, tomorrow)).includes("10:00"));
  await check("alice can book the villa again", (await book(alice, villa._id, tomorrow, "10:00")).status === 200);

  r = await decline(bobVilla, "The owner is away that day");
  await check("decline with a note", r.status === 200 && r.body.data.status === "declined" && r.body.data.note === "The owner is away that day");
  await check("declining twice -> 409", (await decline(bobVilla)).status === 409);
  await check("confirming a declined visit -> 409", (await confirm(bobVilla)).status === 409);
  await check("note too long -> 400", (await decline(bobVilla, "x".repeat(501))).status === 400);
  await check("bob can book again after a decline", (await book(bob, villa._id, tomorrow, "11:00")).status === 200);

  // --- Visits whose day has passed
  const old = await env.db.collection("visits").insertOne({ userId: carol.user._id, propertyId: cottage._id, date: day(-3), slot: "10:00", status: "pending", active: true });
  const oldId = String(old.insertedId);
  await check("a past visit cannot be confirmed", (await confirm(oldId)).status === 409);
  await check("a past visit cannot be declined", (await decline(oldId)).status === 409);
  await check("a past visit cannot be cancelled", (await cancel(carol, oldId)).status === 409);
  r = await book(carol, cottage._id, tomorrow, "10:00");
  await check("a past visit does not block a new booking", r.status === 200, JSON.stringify(r.body));
  r = await call("GET", `/api/my-visits?propertyId=${cottage._id}`, { token: carol.token });
  const pastVisit = r.body.data.find((v) => v._id === oldId);
  await check("the past visit is marked as past and inactive", pastVisit?.isPast === true && pastVisit.active === false, JSON.stringify(pastVisit));

  // --- Sold properties and deleting
  await env.db.collection("buyers").insertOne({ userId: bob.user._id, propertyId: flat._id, dealType: "rent" });
  r = await book(carol, flat._id, tomorrow, "16:00");
  await check("a rented property cannot be booked -> 409", r.status === 409 && r.body.message.includes("rented"));
  await call("POST", "/api/delete-property", { token: adminToken, json: { _id: villa._id } });
  await check("deleting a property deletes its visits", (await env.db.collection("visits").countDocuments({ propertyId: villa._id })) === 0);
  r = await call("GET", "/api/admin-visit-list", { token: adminToken });
  await check("admin list still works", r.status === 200 && r.body.data.every((v) => v.propertyId !== villa._id));

  for (const s of env.servers) {
    await check(`server on port ${s.port} logged no errors`, !/Error|error/.test(s.log.replace(/Db connected.*|Server running.*/g, "")), s.log);
  }
});
