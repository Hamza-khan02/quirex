import { test } from "node:test";
import mongoose from "mongoose";
import { startTestEnv, checker, image as img } from "./helpers.js";
import { startFakeClaude, text } from "./fakeClaude.js";

const json = (value) => JSON.stringify(value);

test("AI price estimate: similar properties, the usual range and Claude's explanation", async (t) => {
  const check = checker(t);
  const fake = await startFakeClaude();
  t.after(() => fake.close());
  const env = await startTestEnv(t, "estimate", { serverEnv: { SITE_NAME: "Dream House" } });
  const { call, db } = env;

  // --- Listings to compare. Pune flats for sale cost $100 to $140 per sq ft.
  let made = 0;
  const property = (title, fields) => ({
    _id: new mongoose.Types.ObjectId(),
    title,
    description: "A place.",
    listingType: "sale",
    propertyType: "flat",
    bedrooms: 2,
    bathrooms: 1,
    state: "Maharashtra",
    city: "Pune",
    pincode: "",
    amenities: [],
    gallery: [],
    pic: "x.png",
    featured: false,
    listedBy: null,
    createdAt: new Date(Date.UTC(2026, 0, 1 + made++)),
    ...fields,
  });
  const flatA = property("Flat A", { area: 1000, price: 100000, location: "Baner" });
  const flatB = property("Flat B", { area: 1000, price: 110000, location: "Aundh" });
  const flatC = property("Flat C", { area: 1200, price: 144000, location: "Kothrud", bedrooms: 3 });
  const flatD = property("Flat D", { area: 800, price: 104000, location: "Wakad" });
  const flatE = property("Flat E", { area: 1000, price: 140000, location: "Hinjewadi" });
  const sunrise = property("Sunrise Flat", { area: 1000, price: 150000, location: "Baner", bathrooms: 2 });
  const rentals = [500, 600, 700].map((price, i) => property(`Rental ${i + 1}`, { listingType: "rent", area: 1000, price, location: "Baner" }));
  const lonelyShop = property("Lonely Shop", { propertyType: "shop", area: 300, price: 50000, bedrooms: 0, location: "Camp" });
  const nowhere = property("Nowhere Flat", { area: 1000, price: 100000, state: "", city: "", location: "Somewhere" });
  const plot = property("Plot Without Area", { propertyType: "land", price: 80000, bedrooms: 0, location: "Hadapsar" });
  await db.collection("properties").insertMany([
    flatA, flatB, flatC, flatD, flatE, sunrise, ...rentals, lonelyShop, nowhere, plot,
    // Left out of Sunrise Flat's estimate: too big, no area, no price,
    // another type, another city (while Pune has enough) and another state.
    property("Big Flat", { area: 5000, price: 250000, bedrooms: 4, location: "Baner" }),
    property("Flat Without Area", { price: 90000, location: "Pashan" }),
    property("Free Flat", { area: 1000, price: 0, location: "Baner" }),
    property("Pune House", { propertyType: "house", area: 2000, price: 400000, bedrooms: 3, location: "Baner" }),
    property("Mumbai Flat", { area: 1000, price: 500000, city: "Mumbai", location: "Andheri" }),
    property("Goa Flat", { area: 1000, price: 300000, state: "Goa", city: "North Goa", location: "Panaji" }),
  ]);
  await db.collection("buyers").insertMany([
    { propertyId: String(flatB._id), userId: "u1", dealType: "sale" },
    { propertyId: String(rentals[0]._id), userId: "u2", dealType: "rent" },
  ]);

  // --- The estimate on a property's page
  let r = await call("GET", `/api/property/${sunrise._id}/price-estimate`);
  let e = r.body.data;
  await check("estimate: 200 and available", r.status === 200 && e.available === true, json(r.body));
  await check("estimate: the middle half of $100-$140 per sq ft, at least 10% each side: $108k-$132k", e.low === 108000 && e.mid === 120000 && e.high === 132000, json(e));
  await check("estimate: per sq ft", json(e.perSqFt) === json({ low: 108, mid: 120, high: 132, asking: 150 }), json(e.perSqFt));
  await check("estimate: $150,000 is above the range, 25% over the middle", e.price === 150000 && e.verdict === "above" && e.difference === 25, json(e));
  await check("estimate: compared in the city, by area", e.scope === "city" && e.place === "Pune, Maharashtra" && e.method === "area", json(e));
  await check("estimate: five similar flats, medium confidence", e.count === 5 && e.confidence === "medium" && e.basis === "5 similar flats for sale in Pune, Maharashtra", json(e));
  await check(
    "estimate: closest in size first, then cheapest; itself and the others left out",
    json(e.similar.map((p) => p.title)) === json(["Flat A", "Flat B", "Flat E", "Flat C", "Flat D"]),
    json(e.similar.map((p) => p.title))
  );
  const b = e.similar[1];
  await check("estimate: a similar property's details and status", b._id === String(flatB._id) && b.price === 110000 && b.area === 1000 && b.perSqFt === 110 && b.location === "Aundh" && b.status === "sold", json(b));
  await check("estimate: no AI explanation while the AI is off", e.explainable === false, json(e));

  r = await call("GET", `/api/property/${lonelyShop._id}/price-estimate`);
  await check(
    "too few similar properties: says so",
    r.status === 200 && r.body.data.available === false && r.body.data.reason === "too-few" &&
      r.body.data.message === "There aren't enough similar shops for sale in Maharashtra on Dream House yet to estimate a fair price. At least 3 are needed.",
    json(r.body)
  );
  r = await call("GET", `/api/property/${nowhere._id}/price-estimate`);
  await check("no state: can't compare", r.body.data.available === false && r.body.data.reason === "no-place", json(r.body));
  r = await call("GET", `/api/property/${plot._id}/price-estimate`);
  await check("land without an area: can't compare", r.body.data.available === false && r.body.data.reason === "no-size", json(r.body));
  await check("unknown property -> 404", (await call("GET", `/api/property/${new mongoose.Types.ObjectId()}/price-estimate`)).status === 404);
  await check("bad id -> 404", (await call("GET", "/api/property/nope/price-estimate")).status === 404);

  // --- A suggested price for the admin's form
  const login = async (email, password) => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  const admin = await login("admin@test.com", "TestAdmin123");
  const suggest = (fields, token = admin.token) =>
    call("POST", "/api/admin-price-estimate", {
      token,
      json: { listingType: "sale", propertyType: "flat", state: "Maharashtra", city: "Pune", area: 1000, excludeId: String(sunrise._id), ...fields },
    });
  r = await suggest({ price: 120000 });
  await check("suggestion: same range without the property being edited", r.status === 200 && r.body.data.low === 108000 && r.body.data.mid === 120000 && r.body.data.high === 132000, json(r.body));
  await check("suggestion: $120,000 is within the range", r.body.data.verdict === "within" && r.body.data.difference === 0, json(r.body.data));
  r = await suggest({ price: "100000" });
  await check("suggestion: $100,000 is below it, 17% under the middle", r.body.data.verdict === "below" && r.body.data.difference === -17, json(r.body.data));
  r = await suggest({});
  await check("suggestion: no price, no verdict", r.body.data.available === true && r.body.data.verdict === null && r.body.data.difference === null && r.body.data.price === null, json(r.body.data));
  r = await suggest({ excludeId: "" });
  await check("suggestion: a new property compares with every flat", r.body.data.count === 6, json(r.body.data));
  r = await suggest({ city: "Nagpur", excludeId: "" });
  await check(
    "suggestion: too few in the city -> the whole state ($115k-$145k from 7 flats, Mumbai's too)",
    r.body.data.scope === "state" && r.body.data.place === "Maharashtra" && r.body.data.count === 7 && r.body.data.low === 115000 && r.body.data.mid === 130000 && r.body.data.high === 145000,
    json(r.body.data)
  );
  await check("suggestion: a state-wide estimate from few flats is rough", r.body.data.confidence === "low" && r.body.data.basis === "7 similar flats for sale in Maharashtra", json(r.body.data));
  r = await suggest({ city: "Atlantis", excludeId: "" });
  await check("suggestion: an unknown city -> the state", r.body.data.scope === "state" && r.body.data.count === 7, json(r.body.data));
  r = await suggest({ area: "", bedrooms: 2 });
  await check(
    "suggestion: without an area, 2-bedroom flats by total price ($90k-$140k)",
    r.body.data.method === "bedrooms" && r.body.data.perSqFt === null && r.body.data.low === 93600 && r.body.data.mid === 104000 && r.body.data.high === 114000,
    json(r.body.data)
  );
  await check("suggestion: by bedrooms, the closest in price first", r.body.data.basis === "5 similar 2-bedroom flats for sale in Pune, Maharashtra" && json(r.body.data.similar.map((p) => p.title)) === json(["Flat D", "Flat A", "Flat B", "Flat Without Area", "Flat E"]), json(r.body.data));
  r = await suggest({ listingType: "rent", excludeId: "" });
  await check("suggestion: rentals compare with rentals", r.body.data.low === 540 && r.body.data.mid === 600 && r.body.data.high === 660 && json(r.body.data.perSqFt) === json({ low: 0.54, mid: 0.6, high: 0.66, asking: null }), json(r.body.data));
  await check("suggestion: a rented one says so", r.body.data.basis === "3 similar flats for rent in Pune, Maharashtra" && r.body.data.similar.find((p) => p.title === "Rental 1")?.status === "rented", json(r.body.data));
  r = await suggest({ propertyType: "house", area: 2000 });
  await check("suggestion: too few houses", r.body.data.available === false && r.body.data.reason === "too-few" && r.body.data.message.includes("houses for sale in Maharashtra"), json(r.body.data));
  r = await suggest({ state: "", city: "" });
  await check("suggestion: no place yet", r.body.data.reason === "no-place", json(r.body.data));
  r = await suggest({ propertyType: "shop", area: "" });
  await check("suggestion: a shop needs an area", r.body.data.reason === "no-size", json(r.body.data));
  r = await suggest({ area: "", bedrooms: 0 });
  await check("suggestion: a flat needs an area or bedrooms", r.body.data.reason === "no-size", json(r.body.data));
  r = await suggest({ state: { $ne: "" }, city: { $ne: "" } });
  await check("suggestion: operators in place fields are ignored", r.status === 200 && r.body.data.reason === "no-place", json(r.body));
  await check("suggestion: a bad listing type -> 400", (await suggest({ listingType: "lease" })).status === 400);
  await check("suggestion: negative bedrooms -> 400", (await suggest({ bedrooms: -1 })).status === 400);
  await check("suggestion: half a bedroom -> 400", (await suggest({ bedrooms: 1.5 })).status === 400);
  await check("suggestion: negative area -> 400", (await suggest({ area: -5 })).status === 400);
  await check("suggestion: a bad property id -> 400", (await suggest({ excludeId: "nope" })).status === 400);
  await check("suggestion: needs a login", (await call("POST", "/api/admin-price-estimate", { json: {} })).status === 401);
  await call("POST", "/api/user-register", {
    form: { name: "Bina Buyer", email: "bina@test.com", password: "pass-word-1", contact: "9800000000", address: "Street 1", profile: img() },
  });
  const buyer = await login("bina@test.com", "pass-word-1");
  await check("suggestion: admins only", (await suggest({}, buyer.token)).status === 403);

  // --- Claude explains it (a fake Claude API)
  await check("explain: off without an API key -> 503", (await call("POST", `/api/property/${sunrise._id}/price-estimate/explain`)).status === 503);
  const ai = await env.startServer({ ASSISTANT_ENABLED: "", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url, ASSISTANT_RATE_LIMIT_MAX: "1000" });
  env.use(ai);
  await check("estimate: explainable with the AI on", (await call("GET", `/api/property/${sunrise._id}/price-estimate`)).body.data.explainable === true);
  await check("estimate: nothing to explain without enough data", (await call("GET", `/api/property/${lonelyShop._id}/price-estimate`)).body.data.explainable === false);

  const answer = "Sunrise Flat asks $150,000 (≈ ₹1.35 Cr), about 25% more than similar flats in Pune.";
  fake.script(() => text(answer));
  const explain = (id = sunrise._id) => call("POST", `/api/property/${id}/price-estimate/explain`);
  r = await explain();
  await check("explain: Claude's text", r.status === 200 && r.body.data.text === answer, json(r.body));
  const sent = fake.requests[0];
  const body = sent?.body ?? {};
  await check("explain: one streamed request to the default model at low effort", fake.requests.length === 1 && body.model === "claude-opus-5-5" && body.stream === true && body.output_config?.effort === "low", json(body));
  await check("explain: a declined request falls back", body.fallbacks === "default" && String(sent?.headers["anthropic-beta"]).includes("server-side-fallback-2026-07-01"), json(sent?.headers));
  await check("explain: no tools; a system prompt about Dream House's estimates", body.tools === undefined && String(body.system).includes("You explain price estimates on Dream House"), json(body.system));
  const facts = body.messages?.[0]?.content ?? "";
  const expected = [
    'Property: "Sunrise Flat", a flat for sale in Baner, Pune, Maharashtra.',
    "Size: 1,000 sq ft, 2 bedrooms, 2 bathrooms.",
    "Asking price: $150,000 (≈ ₹1.35 Cr), which is $150 (≈ ₹13,500) per sq ft.",
    "Estimated price: $108,000 (≈ ₹97.2 L) to $132,000 (≈ ₹1.19 Cr), middle $120,000 (≈ ₹1.08 Cr).",
    "Similar properties cost $108 (≈ ₹9,720) per sq ft to $132 (≈ ₹11,880) per sq ft, middle $120 (≈ ₹10,800) per sq ft.",
    "The asking price is above the usual range, 25% above its middle.",
    "Based on: 5 similar flats for sale in Pune, Maharashtra, compared by price per square foot. Confidence: medium.",
    '2. "Flat B", Aundh, Pune: $110,000 (≈ ₹99 L), 1,000 sq ft, 2 bedrooms, $110 (≈ ₹9,900) per sq ft, sold.',
  ];
  const missing = expected.filter((line) => !facts.split("\n").includes(line));
  await check("explain: Claude gets the facts, prices in dollars and rupees", body.messages?.length === 1 && missing.length === 0, `missing: ${json(missing)}\n${facts}`);

  r = await explain();
  await check("explain: the same estimate again is not asked twice", r.status === 200 && r.body.data.text === answer && fake.requests.length === 1, `${fake.requests.length} ${json(r.body)}`);

  // A changed price changes the facts, so Claude is asked again.
  await db.collection("properties").updateOne({ _id: sunrise._id }, { $set: { price: 151000 } });
  fake.script(() => ({ content: [], stop_reason: "refusal" }));
  r = await explain();
  await check("explain: Claude declined -> 502", r.status === 502 && r.body.message.includes("couldn't explain"), json(r.body));
  fake.script(() => text("Now it works."));
  r = await explain();
  await check("explain: a declined answer isn't kept", r.status === 200 && r.body.data.text === "Now it works." && fake.requests.length === 1, json(r.body));

  await db.collection("properties").updateOne({ _id: sunrise._id }, { $set: { price: 152000 } });
  fake.script(() => ({ status: 401, errorType: "authentication_error", message: "invalid x-api-key" }));
  r = await explain();
  await check("explain: a bad key -> 503, says so", r.status === 503 && r.body.message.includes("not set up correctly"), json(r.body));
  fake.script(() => ({ status: 400, errorType: "invalid_request_error", message: "bad" }));
  r = await explain();
  await check("explain: other API errors -> 503, try again", r.status === 503 && r.body.message.includes("try again"), json(r.body));

  fake.script();
  r = await explain(lonelyShop._id);
  await check("explain: not enough data -> 409, Claude not asked", r.status === 409 && r.body.message.includes("aren't enough similar shops") && fake.requests.length === 0, json(r.body));
  await check("explain: unknown property -> 404", (await explain(new mongoose.Types.ObjectId())).status === 404);

  const limited = await env.startServer({ ASSISTANT_ENABLED: "", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url, ASSISTANT_RATE_LIMIT_MAX: "2" });
  env.use(limited);
  fake.script(() => text("One."));
  const statuses = [];
  for (let i = 0; i < 3; i += 1) statuses.push((await explain()).status);
  await check("explain: rate limited per IP", json(statuses) === json([200, 200, 429]), json(statuses));
});
