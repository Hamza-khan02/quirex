import { test } from "node:test";
import { startTestEnv, checker, image as img } from "./helpers.js";

test("amenities and fetching several properties at once", async (t) => {
  const check = checker(t);
  const env = await startTestEnv(t, "amenities", {
    // A property saved before amenities existed has no amenities field.
    beforeStart: (db) =>
      db.collection("properties").insertOne({ title: "Old", price: 10, description: "x", location: "x", pic: "old.png" }),
  });
  const { call } = env;

  const login = async (email, password) => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  const adminToken = (await login("admin@test.com", "TestAdmin123")).token;
  await call("POST", "/api/user-register", { form: { name: "Alice", email: "alice@test.com", password: "pass-word-1", contact: "1", address: "a", profile: img() } });
  const alice = await login("alice@test.com", "pass-word-1");

  const fields = { price: "1000", description: "Test", location: "Pune" };
  const add = (form) => call("POST", "/api/add-property", { token: adminToken, form: { ...fields, pic: img(), ...form } });
  const update = (form) => call("PUT", "/api/update-property", { token: adminToken, form: { ...fields, ...form } });
  const titles = async (query) => (await call("GET", `/api/property-list?${query}`)).body.data.items.map((p) => p.title).sort().join();

  // --- Saving amenities
  let r = await add({ title: "Villa", amenities: ["pool", "parking", "garden", "parking"] });
  // Stored in the amenity list's order (parking, ..., pool, garden), once each.
  await check("amenities saved in a fixed order without repeats", r.status === 200 && r.body.data.amenities.join() === "parking,pool,garden", JSON.stringify(r.body.data?.amenities));
  const villa = r.body.data;
  r = await add({ title: "Flat", amenities: "lift" });
  await check("a single amenity is accepted", r.status === 200 && r.body.data.amenities.join() === "lift");
  const flat = r.body.data;
  r = await add({ title: "Shop" });
  await check("amenities are optional", r.status === 200 && r.body.data.amenities.length === 0);
  const shop = r.body.data;
  r = await add({ title: "Bad", amenities: ["parking", "helipad"] });
  await check("an unknown amenity -> 400", r.status === 400 && r.body.message.includes("helipad"), JSON.stringify(r.body));
  r = await call("GET", "/api/property-list?q=Old");
  await check("an older property gets no amenities", r.body.data.items[0].amenities?.length === 0);

  r = await update({ _id: villa._id, title: "Villa", amenities: ["gym", "pet-friendly"] });
  await check("update replaces the amenities", r.status === 200 && r.body.data.amenities.join() === "gym,pet-friendly");
  await update({ _id: villa._id, title: "Villa", amenities: ["parking", "pool"] });
  await update({ _id: flat._id, title: "Flat", amenities: ["lift", "parking"] });
  await update({ _id: shop._id, title: "Shop", amenities: "gym" });
  r = await update({ _id: shop._id, title: "Shop" });
  await check("update without amenities clears them", r.status === 200 && r.body.data.amenities.length === 0);

  // --- Filtering
  await check("filter by one amenity", (await titles("amenities=parking")) === "Flat,Villa");
  await check("filter by two amenities needs both", (await titles("amenities=parking,pool")) === "Villa");
  await check("repeated parameter works too", (await titles("amenities=parking&amenities=lift")) === "Flat");
  await check("unknown amenities are ignored", (await titles("amenities=helipad")) === "Flat,Old,Shop,Villa");
  await check("amenities combine with other filters", (await titles("amenities=parking&q=Flat")) === "Flat");
  r = await call("GET", "/api/property-list?amenities[$ne]=x");
  await check("operator in the query is ignored", r.status === 200 && r.body.data.total === 4, JSON.stringify(r.body));

  // --- Several properties at once
  r = await call("GET", `/api/property-batch?ids=${shop._id},${villa._id}`);
  await check("batch returns them in the order asked", r.status === 200 && r.body.data.map((p) => p.title).join() === "Shop,Villa", JSON.stringify(r.body));
  await check("batch items have status and rating", r.body.data.every((p) => p.status === "available" && p.rating && Array.isArray(p.amenities)));
  r = await call("GET", `/api/property-batch?ids=${villa._id},0123456789abcdef01234567,${villa._id}`);
  await check("unknown ids left out, repeats once", r.status === 200 && r.body.data.map((p) => p.title).join() === "Villa");
  r = await call("GET", "/api/property-batch");
  await check("no ids -> empty list", r.status === 200 && r.body.data.length === 0);
  await check("bad id -> 400", (await call("GET", `/api/property-batch?ids=${villa._id},nope`)).status === 400);
  const many = Array.from({ length: 13 }, (_, i) => `0123456789abcdef012345${String(i).padStart(2, "0")}`).join(",");
  await check("more than 12 ids -> 400", (await call("GET", `/api/property-batch?ids=${many}`)).status === 400);

  await call("POST", "/api/wishlist-toggle", { token: alice.token, json: { propertyId: flat._id } });
  r = await call("GET", `/api/property-batch?ids=${flat._id},${villa._id}`, { token: alice.token });
  await check("batch shows the viewer's saved flag", r.body.data[0].isSaved === true && r.body.data[1].isSaved === false);
  await env.db.collection("buyers").insertOne({ userId: alice.user._id, propertyId: flat._id, dealType: "sale" });
  r = await call("GET", `/api/property-batch?ids=${flat._id}`);
  await check("batch shows sold properties as sold", r.body.data[0].status === "sold");

  for (const s of env.servers) {
    await check(`server on port ${s.port} logged no errors`, !/Error|error/.test(s.log.replace(/Db connected.*|Server running.*/g, "")), s.log);
  }
});
