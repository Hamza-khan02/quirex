// Featured properties, the dashboard's chart numbers and the spreadsheet
// exports.
import { test } from "node:test";
import zlib from "node:zlib";
import mongoose from "mongoose";
import { startTestEnv, checker, image as img } from "./helpers.js";

const json = (value) => JSON.stringify(value);
const { ObjectId } = mongoose.Types;
const idAt = (date) => ObjectId.createFromTime(Math.floor(date.getTime() / 1000));
const monthIn = (date, timeZone) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).format(date).slice(0, 7);

// The files in a zip, as name -> Buffer, checking each one's CRC.
const unzip = (buffer) => {
  const files = new Map();
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    const method = buffer.readUInt16LE(at + 10);
    const crc = buffer.readUInt32LE(at + 16);
    const packedSize = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const offset = buffer.readUInt32LE(at + 42);
    const name = buffer.toString("utf8", at + 46, at + 46 + nameLength);
    const start = offset + 30 + buffer.readUInt16LE(offset + 26) + buffer.readUInt16LE(offset + 28);
    const packed = buffer.subarray(start, start + packedSize);
    const data = method === 8 ? zlib.inflateRawSync(packed) : packed;
    if (zlib.crc32(data) !== crc) throw new Error(`Bad CRC for ${name}`);
    files.set(name, data);
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
};

test("featured properties, dashboard stats and exports", async (t) => {
  const check = checker(t);
  const env = await startTestEnv(t, "dashboard");
  const { call, db } = env;

  const login = async (email, password) => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  const adminToken = (await login("admin@test.com", "TestAdmin123")).token;
  await call("POST", "/api/user-register", { form: { name: "Alice", email: "alice@test.com", password: "pass-word-1", contact: "555", address: "a", profile: img() } });
  const alice = await login("alice@test.com", "pass-word-1");

  const fields = { price: "1000", description: "Test", location: "Pune" };
  const add = (form) => call("POST", "/api/add-property", { token: adminToken, form: { ...fields, pic: img(), ...form } });
  const update = (form) => call("PUT", "/api/update-property", { token: adminToken, form: { ...fields, ...form } });
  const feature = (_id, featured, token = adminToken) => call("POST", "/api/admin-feature-property", { token, json: { _id, featured } });
  const titles = async (query) => (await call("GET", `/api/property-list?${query}`)).body.data.items.map((p) => p.title).join();

  // ---------------------------------------------------------------- featured
  let r = await add({ title: "Lake Villa", featured: "true" });
  await check("add: featured on", r.status === 200 && r.body.data.featured === true && Boolean(r.body.data.featuredAt), json(r.body));
  const lake = r.body.data;
  r = await add({ title: "Plain Flat" });
  await check("add: not featured by default", r.status === 200 && r.body.data.featured === false && r.body.data.featuredAt === null, json(r.body.data));
  const plain = r.body.data;
  r = await add({ title: "Bad", featured: "maybe" });
  await check("add: featured must be true or false", r.status === 400 && r.body.message.includes("Featured"), json(r.body));

  await check("toggle: needs admin", (await feature(plain._id, true, alice.token)).status === 403);
  await check("toggle: needs sign-in", (await call("POST", "/api/admin-feature-property", { json: { _id: plain._id, featured: true } })).status === 401);
  await check("toggle: bad id -> 400", (await feature("nope", true)).status === 400);
  await check("toggle: featured must be boolean", (await feature(plain._id, "true")).status === 400);
  await check("toggle: unknown property -> 404", (await feature("0123456789abcdef01234567", true)).status === 404);

  // Fill up the list: Lake Villa plus seven more makes eight.
  const extra = [];
  for (let i = 1; i <= 7; i++) {
    const created = (await add({ title: `Featured ${i}` })).body.data;
    extra.push(created);
    r = await feature(created._id, true);
  }
  await check("toggle: featuring works", r.status === 200 && r.body.data.featured === true && r.body.message.includes("featured"), json(r.body));
  r = await feature(plain._id, true);
  await check("toggle: a ninth -> 409", r.status === 409 && r.body.message.includes("At most 8"), json(r.body));
  r = await add({ title: "Ninth", featured: "true" });
  await check("add: a ninth featured -> 409", r.status === 409, json(r.body));
  await check("add: the ninth was not created", (await titles("q=Ninth")) === "");
  r = await update({ _id: plain._id, title: "Plain Flat", featured: "true" });
  await check("update: a ninth featured -> 409", r.status === 409, json(r.body));

  const lakeBefore = (await call("GET", `/api/property/${lake._id}`)).body.data.featuredAt;
  r = await feature(lake._id, true);
  await check("toggle: re-featuring at the limit is fine and keeps its place", r.status === 200 && r.body.data.featuredAt === lakeBefore, json([r.body.data?.featuredAt, lakeBefore]));
  r = await update({ _id: lake._id, title: "Lake Villa" });
  await check("update without featured keeps it", r.status === 200 && r.body.data.featured === true && r.body.data.featuredAt === lakeBefore);
  r = await update({ _id: lake._id, title: "Lake Villa", featured: "true" });
  await check("update with featured=true keeps its place", r.body.data.featuredAt === lakeBefore);

  // Order: most recently featured first, then the rest newest first.
  const order = ["Featured 7", "Featured 6", "Featured 5", "Featured 4", "Featured 3", "Featured 2", "Featured 1", "Lake Villa"];
  await check("filter: featured only, most recent first", (await titles("featured=true&sort=featured")) === order.join(), await titles("featured=true&sort=featured"));
  await check("sort: featured first, then newest", (await titles("sort=featured")) === [...order, "Plain Flat"].join(), await titles("sort=featured"));
  await check("filter: featured=false shows all", (await call("GET", "/api/property-list?featured=false")).body.data.total === 9);
  r = await call("GET", "/api/property-list?featured[$ne]=x");
  await check("filter: operator ignored", r.status === 200 && r.body.data.total === 9);

  r = await feature(extra[0]._id, false);
  await check("toggle: taking one off", r.status === 200 && r.body.data.featured === false && r.body.data.featuredAt === null && r.body.message.includes("off"), json(r.body));
  r = await feature(plain._id, true);
  await check("toggle: room again after taking one off", r.status === 200 && r.body.data.featured === true);
  await check("newly featured goes first", (await titles("featured=true&sort=featured")).startsWith("Plain Flat,"));
  r = await update({ _id: plain._id, title: "Plain Flat", featured: "false" });
  await check("update: featured=false takes it off", r.status === 200 && r.body.data.featured === false);
  r = await call("GET", `/api/property-batch?ids=${lake._id}`);
  await check("property lists include featured", r.body.data[0].featured === true);

  // ---------------------------------------------------------------- stats
  const stats = (query = "", token = adminToken) => call("GET", `/api/admin-stats${query}`, { token });
  await check("stats: needs admin", (await stats("", alice.token)).status === 403);
  await check("stats: bad time zone -> 400", (await stats("?tz=Mars/Base")).status === 400);
  for (const months of ["0", "25", "1.5", "abc"]) {
    await check(`stats: months=${months} -> 400`, (await stats(`?months=${months}`)).status === 400);
  }

  r = await stats();
  const now = new Date();
  await check("stats: 12 months by default, ending this month (UTC)", r.status === 200 && r.body.data.months.length === 12 && r.body.data.months.at(-1) === monthIn(now, "UTC") && r.body.data.timeZone === "UTC", json(r.body.data?.months));
  await check("stats: months in order", r.body.data.months.every((m, i, all) => i === 0 || m > all[i - 1]));
  await check("stats: nothing yet", r.body.data.sold.every((n) => n === 0) && r.body.data.requests.every((n) => n === 0));
  await check("stats: today's listings", json(r.body.data.listings) === json({ available: 9, sold: 0, rented: 0 }), json(r.body.data.listings));
  await check("stats: alice counted as a new user this month", r.body.data.users.at(-1) === 1, json(r.body.data.users));

  // Two hours into the previous UTC month: in Los Angeles that is still the
  // month before.
  const edge = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 2));
  // Inside a 24-month range, outside a 6-month one.
  const longAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 20, 15));
  const pricey = (await add({ title: "Pricey", price: "500000" })).body.data;
  const rental = (await add({ title: "Rental", price: "900", listingType: "rent" })).body.data;
  const gone = (await add({ title: "Gone" })).body.data;
  await db.collection("buyers").insertMany([
    { _id: idAt(edge), userId: alice.user._id, propertyId: pricey._id, dealType: "sale" },
    { userId: alice.user._id, propertyId: rental._id, dealType: "rent" },
    // Older deals have no dealType: a sale.
    { userId: alice.user._id, propertyId: gone._id },
    { _id: idAt(longAgo), userId: alice.user._id, propertyId: "0123456789abcdef01234567", dealType: "sale" },
  ]);
  // Removed without the admin page, which would delete its deal too: older
  // data can have deals like that.
  await db.collection("properties").deleteOne({ _id: new ObjectId(gone._id) });
  await db.collection("requests").insertMany([
    { _id: idAt(edge), userId: "x", propertyId: "y", dealType: "sale", status: "pending" },
    { userId: "x", propertyId: "z", dealType: "rent", status: "approved" },
    { userId: "x", propertyId: "w", dealType: "rent", status: "pending" },
  ]);
  await db.collection("visits").insertOne({ _id: idAt(edge), userId: "x", propertyId: "y", date: "2026-01-01", slot: "10:00", status: "pending", active: false });
  await db.collection("contacts").insertMany([{ name: "A", email: "a@x.com", message: "hi" }, { _id: idAt(longAgo), name: "Old", email: "o@x.com", message: "old" }]);

  r = await stats("?months=6");
  let d = r.body.data;
  const at = (key) => d.months.indexOf(key);
  const thisMonth = at(monthIn(now, "UTC"));
  const edgeMonth = at(monthIn(edge, "UTC"));
  await check("stats: months=6", r.status === 200 && d.months.length === 6 && thisMonth === 5 && edgeMonth === 4, json(d.months));
  await check("stats: sold per month", d.sold[edgeMonth] === 1 && d.sold[thisMonth] === 1 && d.sold.reduce((a, b) => a + b) === 2, json(d.sold));
  await check("stats: rented per month", d.rented[thisMonth] === 1 && d.rented.reduce((a, b) => a + b) === 1, json(d.rented));
  await check("stats: value of sales (deleted property adds nothing)", d.salesValue[edgeMonth] === 500000 && d.salesValue[thisMonth] === 0, json(d.salesValue));
  await check("stats: requests per month", d.requests[edgeMonth] === 1 && d.requests[thisMonth] === 2, json(d.requests));
  await check("stats: visits per month", d.visits[edgeMonth] === 1 && d.visits.reduce((a, b) => a + b) === 1, json(d.visits));
  await check("stats: enquiries in range only", d.enquiries[thisMonth] === 1 && d.enquiries.reduce((a, b) => a + b) === 1, json(d.enquiries));
  await check("stats: listings today skip deleted properties", json(d.listings) === json({ available: 9, sold: 1, rented: 1 }), json(d.listings));

  r = await stats("?months=24&tz=America/Los_Angeles");
  d = r.body.data;
  const laEdge = d.months.indexOf(monthIn(edge, "America/Los_Angeles"));
  await check("stats: time zone shifts the month", r.status === 200 && d.timeZone === "America/Los_Angeles" && monthIn(edge, "America/Los_Angeles") !== monthIn(edge, "UTC") && d.sold[laEdge] === 1 && d.requests[laEdge] === 1, json([d.months, d.sold]));
  await check("stats: 24 months reach the old deal", d.sold.reduce((a, b) => a + b) === 3 && d.enquiries.reduce((a, b) => a + b) === 2, json([d.sold, d.enquiries]));

  // ---------------------------------------------------------------- exports
  await db.collection("contacts").insertOne({ name: "=HYPERLINK(\"http://x\")", email: "b@x.com", message: 'Hello, "friend"\nsecond line', propertyId: lake._id, isRead: true, createdAt: new Date() });
  const download = (path, token = adminToken) =>
    fetch(`${env.base}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

  await check("export: needs admin", (await download("/api/admin-export/users", alice.token)).status === 403);
  await check("export: needs sign-in", (await download("/api/admin-export/users", null)).status === 401);
  let res = await download("/api/admin-export/passwords");
  await check("export: unknown dataset -> 404", res.status === 404 && (await res.json()).message.includes("enquiries"));
  await check("export: __proto__ is not a dataset", (await download("/api/admin-export/__proto__")).status === 404);
  await check("export: bad format -> 400", (await download("/api/admin-export/users?format=pdf")).status === 400);
  await check("export: bad time zone -> 400", (await download("/api/admin-export/users?tz=Nowhere")).status === 400);

  res = await download("/api/admin-export/enquiries?tz=Asia/Kolkata");
  let bytes = Buffer.from(await res.arrayBuffer());
  let csv = bytes.toString("utf8");
  await check("csv: headers", res.status === 200 && res.headers.get("content-type").startsWith("text/csv") && /attachment; filename="quirex-enquiries-\d{4}-\d{2}-\d{2}\.csv"/.test(res.headers.get("content-disposition")), json([...res.headers]));
  await check("csv: starts with a BOM", bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf);
  const lines = csv.slice(1).split("\r\n");
  await check("csv: header row", lines[0] === "Name,Email,Message,About property,Read,Received,Enquiry ID", lines[0]);
  await check("csv: one row per enquiry", res.headers.get("x-row-count") === "3" && csv.split("@x.com,").length === 4, csv);
  await check("csv: formulas made harmless", csv.includes(`"'=HYPERLINK(""http://x"")"`), csv);
  await check("csv: quotes, commas and line breaks", csv.includes('"Hello, ""friend""\nsecond line"'), csv);
  await check("csv: property title", csv.includes(",Lake Villa,Yes,"));
  const oldReceived = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(longAgo)
    .replace(", ", " ");
  await check("csv: dates in the time zone asked", csv.includes(`,No,${oldReceived},`), [oldReceived, csv]);

  for (const dataset of ["properties", "users", "deals", "requests", "visits", "enquiries"]) {
    res = await download(`/api/admin-export/${dataset}`);
    await check(`csv: ${dataset} downloads`, res.status === 200 && Number(res.headers.get("x-row-count")) > 0, res.status);
  }
  res = await download("/api/admin-export/properties");
  csv = await res.text();
  await check("csv: properties columns", csv.includes("Title,Status,Listing,Type,Price ($)") && csv.includes("Lake Villa,Available,Sale,House,1000,") && csv.includes("Rental,Rented,Rent (per month),House,900,"), csv.split("\r\n").slice(0, 3).join("\n"));
  res = await download("/api/admin-export/users");
  csv = await res.text();
  await check("csv: users have no password column", csv.includes("Alice,alice@test.com,555") && !/password/i.test(csv), csv);
  res = await download("/api/admin-export/deals");
  csv = await res.text();
  await check("csv: deals", csv.includes("Sold,Pricey,500000") && csv.includes("Rented,Rental,900") && csv.includes("Deleted property"), csv);

  res = await download("/api/admin-export/properties?format=xlsx&tz=Asia/Kolkata");
  bytes = Buffer.from(await res.arrayBuffer());
  await check("xlsx: headers", res.status === 200 && res.headers.get("content-type").includes("spreadsheetml") && res.headers.get("content-disposition").includes(".xlsx"), json([...res.headers]));
  let files;
  try {
    files = unzip(bytes);
  } catch (err) {
    files = new Map([["error", Buffer.from(String(err))]]);
  }
  const names = [...files.keys()].sort().join();
  await check("xlsx: a valid zip with the workbook parts", names === "[Content_Types].xml,_rels/.rels,xl/_rels/workbook.xml.rels,xl/styles.xml,xl/workbook.xml,xl/worksheets/sheet1.xml", names);
  const sheet = files.get("xl/worksheets/sheet1.xml")?.toString("utf8") ?? "";
  await check("xlsx: bold header row", sheet.includes('<c r="A1" s="1" t="inlineStr"><is><t>Title</t></is></c>'), sheet.slice(0, 600));
  await check("xlsx: text and numbers", sheet.includes("<t xml:space=\"preserve\">Lake Villa</t>") && /<c r="E\d+" s="3"><v>500000<\/v><\/c>/.test(sheet), sheet.slice(0, 1500));
  await check("xlsx: dates are numbers with a date style", /<c r="V\d+" s="2"><v>\d+\.\d+<\/v><\/c>/.test(sheet));
  await check("xlsx: header stays in view, columns filterable", sheet.includes('state="frozen"') && sheet.includes("<autoFilter ref=\"A1:"));
  await check("xlsx: sheet named", files.get("xl/workbook.xml")?.toString("utf8").includes('<sheet name="Properties"'));
  res = await download("/api/admin-export/enquiries?format=xlsx");
  const enquirySheet = unzip(Buffer.from(await res.arrayBuffer())).get("xl/worksheets/sheet1.xml").toString("utf8");
  await check("xlsx: text is escaped, not run", enquirySheet.includes("=HYPERLINK(&quot;http://x&quot;)") && enquirySheet.includes("Hello, &quot;friend&quot;\nsecond line"), enquirySheet);
  const again = Buffer.from(await (await download("/api/admin-export/enquiries?format=xlsx")).arrayBuffer());
  const first = Buffer.from(await (await download("/api/admin-export/enquiries?format=xlsx")).arrayBuffer());
  await check("xlsx: same data, same bytes", again.equals(first));

  for (const s of env.servers) {
    await check(`server on port ${s.port} logged no errors`, !/Error|error/.test(s.log.replace(/Db connected.*|Server running.*/g, "")), s.log);
  }
});
