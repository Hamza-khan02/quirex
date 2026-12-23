// India's states, cities and pincodes: the location API, places on
// properties, searching by place, the map list and older properties.
import { test } from "node:test";
import { startTestEnv, checker, image as img } from "./helpers.js";

const json = (value) => JSON.stringify(value);

test("locations: states, cities, pincodes and places on properties", async (t) => {
  const check = checker(t);
  const env = await startTestEnv(t, "locations", {
    // Saved before places existed: only a location text.
    beforeStart: (db) =>
      db.collection("properties").insertMany([
        { title: "Old Pune Flat", price: 10, description: "x", location: "Kothrud, Pune", pic: "old.png" },
        { title: "Old Mystery Plot", price: 10, description: "x", location: "Somewhere nice", pic: "old.png" },
      ]),
  });
  const { call } = env;
  const login = async (email, password) => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  const adminToken = (await login("admin@test.com", "TestAdmin123")).token;
  const fields = { price: "1000", description: "Test" };
  const add = (form) => call("POST", "/api/add-property", { token: adminToken, form: { ...fields, pic: img(), ...form } });
  const update = (form) => call("PUT", "/api/update-property", { token: adminToken, form: { ...fields, ...form } });
  const list = async (query) => (await call("GET", `/api/property-list?${query}`)).body.data;
  const titles = async (query) => (await list(query)).items.map((p) => p.title).sort().join();

  // ------------------------------------------------------------ older data
  let r = await call("GET", "/api/property-list?q=Old");
  const oldPune = r.body.data.items.find((p) => p.title === "Old Pune Flat");
  const oldPlot = r.body.data.items.find((p) => p.title === "Old Mystery Plot");
  await check("migration: place guessed from the location", oldPune?.state === "Maharashtra" && oldPune?.city === "Pune" && oldPune?.pincode === "", json(oldPune));
  await check("migration: unknown places stay empty", oldPlot?.state === "" && oldPlot?.city === "", json(oldPlot));
  await check("migration: logged", env.server.log.includes("Added a state and city to 1 of 2 older properties"), env.server.log);
  await check("older property: approximate map point at the city", oldPune?.mapPoint?.approximate === true && oldPune.mapPoint.level === "city" && Math.abs(oldPune.mapPoint.lat - 18.5) < 0.3, json(oldPune?.mapPoint));
  await check("no place: no map point", oldPlot?.mapPoint === null, json(oldPlot?.mapPoint));

  // ------------------------------------------------------------ location API
  r = await call("GET", "/api/locations/states");
  const states = r.body.data;
  await check("states: all 36 states and union territories", r.status === 200 && states.length === 36 && states.some((s) => s.name === "Maharashtra") && states.some((s) => s.name === "Dadra and Nagar Haveli and Daman and Diu"), states.map((s) => s.name).join());
  await check("states: listings counted", states.find((s) => s.name === "Maharashtra").listings === 1 && states.find((s) => s.name === "Kerala").listings === 0);
  r = await call("GET", "/api/locations/cities?state=maharashtra");
  await check("cities: any letter case", r.status === 200 && r.body.data.some((c) => c.name === "Pune" && c.listings === 1) && r.body.data.length === 36, r.body.data.length);
  r = await call("GET", "/api/locations/cities?state=Uttar%20Pradesh");
  await check("cities: common names shown", r.body.data.some((c) => c.name === "Gautam Buddha Nagar" && c.aka.includes("Noida")));
  r = await call("GET", "/api/locations/cities?state=Delhi");
  await check("cities: Delhi districts named in full", r.body.data.map((c) => c.name).includes("South West Delhi"), r.body.data.map((c) => c.name).join());
  await check("cities: unknown state -> 404", (await call("GET", "/api/locations/cities?state=Atlantis")).status === 404);
  await check("cities: operator ignored -> 404", (await call("GET", "/api/locations/cities?state[$ne]=x")).status === 404);
  r = await call("GET", "/api/locations/pincodes?state=Maharashtra&city=Pune");
  const baner = r.body.data.find((p) => p.pincode === "411045");
  await check("pincodes: a city's pincodes with areas", r.status === 200 && r.body.data.length > 50 && baner?.areas.includes("N.I.A.") && baner.lat > 18 && baner.lng > 73, json(baner));
  await check("pincodes: unknown city -> 404", (await call("GET", "/api/locations/pincodes?state=Maharashtra&city=Patna")).status === 404);
  r = await call("GET", "/api/locations/pincode/110001");
  await check("pincode lookup", r.status === 200 && r.body.data[0].state === "Delhi" && r.body.data[0].city === "New Delhi" && r.body.data[0].areas.includes("Connaught Place"), json(r.body));
  await check("pincode lookup: bad format -> 400", (await call("GET", "/api/locations/pincode/012345")).status === 400);
  await check("pincode lookup: unknown -> 404", (await call("GET", "/api/locations/pincode/999999")).status === 404);
  r = await call("GET", "/api/locations/search?q=noida");
  await check("search: common city names", r.status === 200 && r.body.data[0].type === "city" && r.body.data[0].city === "Gautam Buddha Nagar", json(r.body.data[0]));
  r = await call("GET", "/api/locations/search?q=4110");
  await check("search: pincodes by their first digits", r.body.data.length === 10 && r.body.data.every((p) => p.type === "pincode" && p.pincode.startsWith("4110") && p.city === "Pune"), json(r.body.data.map((p) => p.pincode)));
  await check("search: too short gives nothing", (await call("GET", "/api/locations/search?q=a")).body.data.length === 0);
  await check("search: too long -> 400", (await call("GET", `/api/locations/search?q=${"x".repeat(61)}`)).status === 400);

  // ------------------------------------------------------------ places on properties
  r = await add({ title: "Baner Flat", location: "Baner Road", state: "maharashtra", city: "pune", pincode: "411069" });
  const banerFlat = r.body.data;
  await check("add: place saved with display names", r.status === 200 && banerFlat.state === "Maharashtra" && banerFlat.city === "Pune" && banerFlat.pincode === "411069", json(r.body));
  await check("add: map point at the pincode", banerFlat.mapPoint?.approximate === true && banerFlat.mapPoint.level === "pincode", json(banerFlat.mapPoint));
  r = await add({ title: "Noida Flat", location: "Sector 62", state: "Uttar Pradesh", city: "Noida" });
  await check("add: common city name stored as the district", r.status === 200 && r.body.data.city === "Gautam Buddha Nagar", json(r.body.data));
  r = await add({ title: "By Pincode", location: "MG Road", pincode: "560001" });
  await check("add: a pincode alone fills in state and city", r.status === 200 && r.body.data.state === "Karnataka" && r.body.data.city === "Bengaluru Urban", json(r.body.data));
  r = await add({ title: "Bad Pin", location: "x", state: "Maharashtra", city: "Pune", pincode: "110001" });
  await check("add: pincode in another city -> 400 naming it", r.status === 400 && r.body.message.includes("New Delhi, Delhi"), json(r.body));
  r = await add({ title: "Bad State", location: "x", state: "Atlantis" });
  await check("add: unknown state -> 400", r.status === 400 && r.body.message.includes("Atlantis"));
  r = await add({ title: "Bad City", location: "x", state: "Goa", city: "Pune" });
  await check("add: city of another state -> 400", r.status === 400 && r.body.message.includes("not a city or district of Goa"), json(r.body));
  r = await add({ title: "Two Aurangabads", location: "x", city: "Aurangabad" });
  await check("add: a city in two states needs the state", r.status === 400 && r.body.message.includes("Choose the state"), json(r.body));
  r = await add({ title: "Bad Format", location: "x", pincode: "41104" });
  await check("add: pincode must have 6 digits", r.status === 400 && r.body.message.includes("6 digits"));
  r = await add({ title: "Guessed", location: "Indiranagar, Bangalore" });
  await check("add: without a place it is guessed from the location", r.status === 200 && r.body.data.state === "Karnataka" && r.body.data.city === "Bengaluru Urban", json(r.body.data));
  const guessed = r.body.data;
  r = await add({ title: "Unplaced", location: "Near the lake" });
  await check("add: nothing to guess leaves it empty", r.status === 200 && r.body.data.state === "" && r.body.data.mapPoint === null);
  const unplaced = r.body.data;

  // Map pins.
  r = await add({ title: "Pinned", location: "Koregaon Park", state: "Maharashtra", city: "Pune", lat: "18.5362", lng: "73.8939" });
  const pinned = r.body.data;
  await check("pin: saved and shown exactly", r.status === 200 && pinned.lat === 18.5362 && pinned.lng === 73.8939 && pinned.mapPoint.approximate === false, json(pinned.mapPoint));
  r = await add({ title: "Bad Pin 1", location: "x", lat: "51.5", lng: "-0.12" });
  await check("pin: outside India -> 400", r.status === 400 && r.body.message.includes("map pin"));
  r = await add({ title: "Bad Pin 2", location: "x", lat: "18.5" });
  await check("pin: needs both lat and lng", r.status === 400);

  r = await update({ _id: pinned._id, title: "Pinned", location: "Koregaon Park" });
  await check("update without place or pin keeps them", r.status === 200 && r.body.data.city === "Pune" && r.body.data.lat === 18.5362, json(r.body.data));
  r = await update({ _id: pinned._id, title: "Pinned", location: "Koregaon Park", state: "Maharashtra", city: "Mumbai Suburban", pincode: "400050", lat: "", lng: "" });
  await check("update changes the place and removes the pin", r.status === 200 && r.body.data.city === "Mumbai Suburban" && r.body.data.pincode === "400050" && r.body.data.lat === null && r.body.data.mapPoint.level === "pincode", json(r.body.data));
  r = await update({ _id: guessed._id, title: "Guessed", location: "Indiranagar", state: "Karnataka", city: "Bengaluru Urban", pincode: "" });
  await check("update with an empty pincode clears it", r.status === 200 && r.body.data.pincode === "");

  // ------------------------------------------------------------ searching by place
  await check("search: state", (await titles("state=Maharashtra")) === "Baner Flat,Old Pune Flat,Pinned", await titles("state=Maharashtra"));
  await check("search: state in any letter case", (await titles("state=MAHARASHTRA")) === "Baner Flat,Old Pune Flat,Pinned");
  await check("search: city", (await titles("state=Maharashtra&city=Pune")) === "Baner Flat,Old Pune Flat", await titles("state=Maharashtra&city=Pune"));
  await check("search: common city name", (await titles("city=Noida")) === "Noida Flat");
  await check("search: pincode", (await titles("pincode=411069")) === "Baner Flat");
  await check("search: unknown state finds nothing", (await list("state=Atlantis")).total === 0);
  await check("search: location text finds the city's common name", (await titles("location=Bangalore")) === "By Pincode,Guessed", await titles("location=Bangalore"));
  await check("search: location text matches the state", (await titles("location=karnataka")) === "By Pincode,Guessed");
  await check("search: keyword matches the pincode", (await titles("q=411069")) === "Baner Flat");
  r = await call("GET", "/api/property-list?state[$ne]=x");
  await check("search: operators ignored", r.status === 200 && r.body.data.total === 8, r.body.data.total);

  // Listings counted in the pickers and the place search.
  r = await call("GET", "/api/locations/pincodes?state=Maharashtra&city=Pune");
  await check("pincodes: listings counted", r.body.data.find((p) => p.pincode === "411069").listings === 1);
  r = await call("GET", "/api/locations/search?q=baner");
  await check("place search: places with properties first", r.body.data[0].pincode === "411069" && r.body.data[0].listings === 1 && r.body.data[0].city === "Pune", json(r.body.data.slice(0, 3)));

  // ------------------------------------------------------------ the map
  r = await call("GET", "/api/property-map");
  let map = r.body.data;
  await check("map: placed properties with a point each", r.status === 200 && map.total === 8 && map.items.length === 6 && map.unplaced === 2 && map.items.every((p) => p.mapPoint && p.status && p.title), json({ total: map.total, n: map.items.length, unplaced: map.unplaced }));
  await check("map: no details beyond what cards need", map.items.every((p) => p.description === undefined && p.gallery === undefined));
  r = await call("GET", "/api/property-map?state=Maharashtra&city=Pune");
  map = r.body.data;
  await check("map: same filters as the list", map.items.map((p) => p.title).sort().join() === "Baner Flat,Old Pune Flat", json(map.items.map((p) => p.title)));
  await check("map: unplaced property not shown", !(await call("GET", "/api/property-map")).body.data.items.some((p) => p._id === unplaced._id));
  await env.db.collection("buyers").insertOne({ userId: "u", propertyId: banerFlat._id, dealType: "sale" });
  r = await call("GET", "/api/property-map?available=true&state=Maharashtra");
  await check("map: available only", r.body.data.items.every((p) => p.status === "available") && !r.body.data.items.some((p) => p.title === "Baner Flat"));

  // ------------------------------------------------------------ exports
  const res = await fetch(`${env.base}/api/admin-export/properties`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const csv = await res.text();
  await check("export: place columns", csv.includes("Locality,City / District,State,Pincode,Latitude,Longitude") && csv.includes("Baner Road,Pune,Maharashtra,411069,,"), csv.split("\r\n").slice(0, 3).join("\n"));

  // ------------------------------------------------------------ area names in use
  r = await call("GET", "/api/locations/localities?state=maharashtra&city=pune");
  await check("localities: the areas written on a city's properties", r.status === 200 && json(r.body.data) === json([{ name: "Baner Road", listings: 1 }, { name: "Kothrud, Pune", listings: 1 }]), json(r.body));
  await add({ title: "Second Baner", location: "  baner road ", state: "Maharashtra", city: "Pune" });
  r = await call("GET", "/api/locations/localities?state=Maharashtra&city=Pune");
  await check("localities: letter case and spaces ignored, first spelling, most listed first", json(r.body.data) === json([{ name: "Baner Road", listings: 2 }, { name: "Kothrud, Pune", listings: 1 }]), json(r.body.data));
  r = await call("GET", "/api/locations/localities?state=Maharashtra");
  await check("localities: a whole state", json(r.body.data) === json([{ name: "Baner Road", listings: 2 }, { name: "Koregaon Park", listings: 1 }, { name: "Kothrud, Pune", listings: 1 }]), json(r.body.data));
  r = await call("GET", "/api/locations/localities");
  await check("localities: everywhere", r.body.data.some((l) => l.name === "Near the lake") && r.body.data.some((l) => l.name === "Sector 62"), json(r.body.data));
  r = await call("GET", "/api/locations/localities?city=Pune");
  await check("localities: a city without its state is ignored", r.body.data.some((l) => l.name === "Sector 62"));
  await check("localities: unknown state -> 404", (await call("GET", "/api/locations/localities?state=Atlantis")).status === 404);
  await check("localities: unknown city -> 404", (await call("GET", "/api/locations/localities?state=Maharashtra&city=Patna")).status === 404);

  for (const s of env.servers) {
    await check(`server on port ${s.port} logged no errors`, !/Error|error/.test(s.log.replace(/Db connected.*|Server running.*/g, "")), s.log);
  }
});
