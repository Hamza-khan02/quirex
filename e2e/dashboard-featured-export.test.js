import { test } from "node:test";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startApp, checker, SHOTS } from "./helpers.js";

const BACKEND = fileURLToPath(new URL("../Backend/", import.meta.url));
const mongoose = createRequire(path.join(BACKEND, "package.json"))("mongoose");
// An id made at a given time; the counter keeps ids at the same second apart.
let counter = 0;
const idAt = (date) => {
  const seconds = Math.floor(date.getTime() / 1000).toString(16).padStart(8, "0");
  counter += 1;
  return new mongoose.Types.ObjectId(seconds + counter.toString(16).padStart(16, "0"));
};

test("dashboard charts, featured properties and exports", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB, db } = await startApp(t, "dashboard");
  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  const alice = (await apiCall("POST", "/api/user-register", { form: { name: "Alice", email: "alice@test.com", password: "pass-word-1", contact: "555", address: "Street 1", profile: image() } })).data;
  const add = async (fields) => (await apiCall("POST", "/api/add-property", { token: adminToken, form: { description: "A nice place.", location: "Pune", pic: image(), ...fields } })).data;

  const properties = [];
  for (let i = 1; i <= 10; i++) {
    properties.push(await add({ title: `Home ${i}`, price: String(100000 * i), listingType: i % 4 === 0 ? "rent" : "sale" }));
  }

  // A year of history: deals, requests, visits and enquiries in past months.
  const now = new Date();
  const monthsAgo = (n, day = 10) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, day, 12));
  const history = [
    [1, 0, "sale"], [2, 1, "sale"], [3, 3, "rent"], [4, 3, "sale"], [5, 6, "sale"], [6, 8, "sale"], [8, 9, "rent"],
  ];
  await db.collection("buyers").insertMany(
    history.map(([index, ago, dealType]) => ({ _id: idAt(monthsAgo(ago)), userId: alice?._id ?? "x", propertyId: properties[index - 1]._id, dealType }))
  );
  const counts = [5, 3, 6, 4, 7, 2, 5, 3, 4, 6, 2, 3];
  const many = (n, ago, make) => Array.from({ length: n }, (_, i) => ({ _id: idAt(monthsAgo(ago, 2 + i)), ...make(i) }));
  await db.collection("requests").insertMany(counts.flatMap((n, ago) => many(n, ago, () => ({ userId: "x", propertyId: "y", dealType: "sale", status: "approved" }))));
  await db.collection("visits").insertMany(counts.flatMap((n, ago) => many(Math.ceil(n / 2), ago, () => ({ userId: "x", propertyId: "y", date: "2026-01-01", slot: "10:00", status: "confirmed", active: false }))));
  await db.collection("contacts").insertMany(counts.flatMap((n, ago) => many(n % 3, ago, (i) => ({ name: `Visitor ${i}`, email: "v@x.com", message: "Hello" }))));
  const stats = (await apiCall("GET", `/api/admin-stats?months=12&tz=UTC`, { token: adminToken })).data;

  const swal = async () => {
    await page.waitForSelector(".swal2-popup", { state: "visible", timeout: 20000 });
    return (await page.textContent(".swal2-html-container")) || "";
  };
  const swalOk = async () => {
    await page.click(".swal2-confirm");
    await page.waitForSelector(".swal2-container", { state: "detached", timeout: 20000 });
  };
  const login = async (email, password) => {
    await page.goto(`${WEB}/login`);
    await page.fill('[name="email"]', email);
    await page.fill('[name="password"]', password);
    await page.click('form input[type="submit"]');
    await swal();
    await swalOk();
  };

  // ------------------------------------------------------------ dashboard
  await login("admin@test.com", "TestAdmin123");
  await page.waitForURL(`${WEB}/admin-dashboard`);
  const deals = page.locator("#dh-chart-deals-title").locator("xpath=ancestor::figure");
  const activity = page.locator("#dh-chart-activity-title").locator("xpath=ancestor::figure");
  const listings = page.locator("#dh-chart-listings-title").locator("xpath=ancestor::figure");
  await deals.locator(".dh-chart-plot svg").waitFor();
  const dealTotal = stats.sold.reduce((a, b) => a + b) + stats.rented.reduce((a, b) => a + b);
  await check("deals summary", (await deals.locator(".dh-chart-summary").innerText()).startsWith(`${dealTotal} deals in the last 12 months`), await deals.locator(".dh-chart-summary").innerText());
  const marks = await deals.locator("svg .dh-s1, svg .dh-s2").count();
  await check("one mark per sold and per rented month", marks === stats.sold.filter(Boolean).length + stats.rented.filter(Boolean).length, marks);
  await check("legend names both series", (await deals.locator(".dh-chart-legend").innerText()).replace(/\s+/g, " ").trim() === "Sold Rented");
  await check("three activity lines", (await activity.locator("polyline").count()) === 3);
  await check("listing parts", (await listings.locator(".dh-seg").count()) === 3 && (await listings.locator(".dh-chart-legend").innerText()).includes("Available"));
  await page.locator(".dh-charts").screenshot({ path: `${SHOTS}/dashboard-charts.png` });

  // Hover and keyboard read the same numbers.
  const plot = deals.locator(".dh-chart-plot");
  const box = await plot.boundingBox();
  await page.mouse.move(box.x + box.width - 20, box.y + 120);
  const tooltip = deals.locator(".dh-chart-tooltip");
  await tooltip.waitFor();
  const last = stats.months.length - 1;
  await check("hover shows this month", (await tooltip.innerText()).includes(`${stats.sold[last] + stats.rented[last]} deal`), await tooltip.innerText());
  await page.screenshot({ path: `${SHOTS}/dashboard-tooltip.png`, clip: { x: box.x - 30, y: box.y - 140, width: box.width + 60, height: box.height + 160 } });
  await page.mouse.move(5, 5);
  await check("tooltip hides when the pointer leaves", (await tooltip.count()) === 0);
  await plot.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  const twoBack = stats.months.length - 3;
  const keyText = await tooltip.innerText();
  await check("arrow keys move between months", keyText.includes(`${stats.sold[twoBack] + stats.rented[twoBack]} deal`) && keyText.includes(String(new Date(`${stats.months[twoBack]}-01T00:00:00Z`).getUTCFullYear())), keyText);
  await page.keyboard.press("Tab");

  // Table view.
  await deals.getByRole("button", { name: "Table" }).click();
  const rows = deals.locator("tbody tr");
  await check("table: one row per month", (await rows.count()) === 12);
  const soldColumn = await deals.locator("tbody tr td:nth-of-type(1)").allInnerTexts();
  await check("table: same numbers as the API", soldColumn.join() === stats.sold.join(), soldColumn.join());
  await deals.getByRole("button", { name: "Chart" }).click();
  await deals.locator(".dh-chart-plot svg").waitFor();

  // Range.
  await page.getByRole("button", { name: "Last 6 months" }).click();
  await page.waitForFunction(() => document.querySelector("#dh-chart-deals-title")?.closest("figure").querySelector(".dh-chart-summary")?.textContent.includes("last 6 months"));
  await check("range: pressed state", (await page.getByRole("button", { name: "Last 6 months" }).getAttribute("aria-pressed")) === "true");
  await check("range: fewer months on the axis", (await deals.locator("svg text.dh-chart-tick").allTextContents()).filter((label) => /[A-Za-z]/.test(label)).length <= 6);

  // Phone.
  await page.setViewportSize({ width: 375, height: 800 });
  await page.getByRole("button", { name: "Last 12 months" }).click();
  await page.waitForFunction(() => document.querySelector("#dh-chart-deals-title")?.closest("figure").querySelector(".dh-chart-summary")?.textContent.includes("last 12 months"));
  await page.locator(".dh-charts").scrollIntoViewIfNeeded();
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 8)
      .map((el) => `${el.tagName}.${el.className?.baseVal ?? el.className} ${Math.round(el.getBoundingClientRect().right)}`)
  );
  await check("phone: no sideways scrolling", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), wide.join("\n"));
  await page.locator(".dh-charts").screenshot({ path: `${SHOTS}/dashboard-charts-mobile.png` });
  await page.setViewportSize({ width: 1366, height: 900 });

  // ------------------------------------------------------------ featured
  const card = (title) => page.locator(".card", { has: page.locator(".card-title", { hasText: new RegExp(`^${title}$`) }) });
  await page.goto(`${WEB}/admin-list`);
  await card("Home 2").waitFor();
  await card("Home 2").getByRole("button", { name: /to the featured list/ }).click();
  await card("Home 2").getByRole("button", { name: /from the featured list/ }).waitFor();
  await check("star toggle: pressed", (await card("Home 2").locator(".dh-feature-toggle").getAttribute("aria-pressed")) === "true");
  await check("featured badge on the card", (await card("Home 2").locator(".dh-chip-featured").count()) === 1);
  await page.screenshot({ path: `${SHOTS}/featured-admin-list.png` });

  await page.goto(WEB);
  const featuredSection = page.locator("section", { has: page.getByRole("heading", { name: "Featured Properties" }) });
  await featuredSection.locator(".card").first().waitFor();
  const homeTitles = await featuredSection.locator(".card .card-title").allInnerTexts();
  await check("home: the featured property comes first", homeTitles[0] === "Home 2" && homeTitles.length === 8, homeTitles.join());
  await check("home: badge shown to visitors", (await featuredSection.locator(".card").first().locator(".dh-chip-featured").count()) === 1);

  await page.goto(`${WEB}/admin-edit/${properties[1]._id}`);
  await page.waitForSelector("#pf-featured");
  await check("edit form: featured ticked", await page.isChecked("#pf-featured"));
  await page.click("label[for=pf-featured]");
  await page.click('form input[type="submit"]');
  await check("edit form: saved", (await swal()).includes("updated"));
  await swalOk();
  let home2 = (await apiCall("GET", `/api/property/${properties[1]._id}`)).data;
  await check("edit form: no longer featured", home2.featured === false);

  await page.goto(`${WEB}/admin-add`);
  await page.fill("#pf-title", "Starred Villa");
  await page.fill("#pf-price", "750000");
  await page.selectOption("#pf-state", "Goa");
  await page.selectOption("#pf-city", "North Goa");
  await page.fill("#pf-location", "Goa");
  await page.fill("#pf-description", "Featured from the start.");
  await page.setInputFiles("#pf-pic", path.join(BACKEND, "test", "fixtures", "pixel.png"));
  await page.click("label[for=pf-featured]");
  await page.click('form input[type="submit"]');
  await check("add form: saved", (await swal()).includes("added"));
  await swalOk();
  const starred = (await apiCall("GET", "/api/property-list?q=Starred")).data.items[0];
  await check("add form: featured", starred?.featured === true);

  // The limit: seven more makes eight, then the ninth is refused.
  for (const property of properties.slice(2, 9)) {
    await apiCall("POST", "/api/admin-feature-property", { token: adminToken, json: { _id: property._id, featured: true } });
  }
  await page.goto(`${WEB}/admin-list`);
  await card("Home 10").waitFor();
  await card("Home 10").getByRole("button", { name: /to the featured list/ }).click();
  await check("ninth featured: explained", (await swal()).includes("At most 8"));
  await swalOk();
  home2 = (await apiCall("GET", `/api/property/${properties[9]._id}`)).data;
  await check("ninth featured: not saved", home2.featured === false);

  // ------------------------------------------------------------ exports
  const download = async (button) => {
    const [file] = await Promise.all([page.waitForEvent("download"), button.click()]);
    const saved = path.join(SHOTS, file.suggestedFilename());
    await file.saveAs(saved);
    return { name: file.suggestedFilename(), bytes: fs.readFileSync(saved) };
  };
  await page.goto(`${WEB}/admin-user`);
  await page.getByRole("button", { name: "Download all users as CSV" }).waitFor();
  let file = await download(page.getByRole("button", { name: "Download all users as CSV" }));
  await check("users csv: file name", /^quirex-users-\d{4}-\d{2}-\d{2}\.csv$/.test(file.name), file.name);
  await check("users csv: content", file.bytes.toString("utf8").includes("Alice,alice@test.com,555"), file.bytes.toString("utf8"));

  await page.goto(`${WEB}/admin-list`);
  file = await download(page.getByRole("button", { name: "Download all properties as Excel" }));
  await check("properties xlsx: file", /^quirex-properties-\d{4}-\d{2}-\d{2}\.xlsx$/.test(file.name) && file.bytes.subarray(0, 2).toString() === "PK", file.name);
  await page.locator(".dh-page-header").screenshot({ path: `${SHOTS}/export-buttons.png` });

  for (const [route, dataset] of [["/admin-sold", "deals"], ["/admin-requests", "requests"], ["/admin-visits", "visits"], ["/admin-contact", "enquiries"]]) {
    await page.goto(`${WEB}${route}`);
    file = await download(page.getByRole("button", { name: `Download all ${dataset} as CSV` }));
    await check(`${dataset} csv downloads`, file.name.startsWith(`quirex-${dataset}-`) && file.bytes.length > 50, file.name);
  }

  // The refused ninth featured property is a 409 the browser logs.
  const unexpected = consoleProblems.filter((message) => !message.includes("409 (Conflict)"));
  await check("no unexpected browser console errors", unexpected.length === 0, unexpected.join("\n"));
});
