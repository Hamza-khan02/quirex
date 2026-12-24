// Maps: search results on a map, a property's location, and the admin's
// map pin. Tiles come from a local test server (helpers.js).
import { test } from "node:test";
import { startApp, checker, SHOTS } from "./helpers.js";

test("results map, property location map and the admin's map pin", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB, tiles } = await startApp(t, "maps");
  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  const add = async (fields) =>
    (await apiCall("POST", "/api/add-property", { token: adminToken, form: { description: "A nice place.", pic: image(), ...fields } })).data;
  const baner = await add({ title: "Baner Flat", price: "900", listingType: "rent", propertyType: "flat", location: "Baner Road", state: "Maharashtra", city: "Pune", pincode: "411045" });
  const pinned = await add({ title: "Pinned Villa", price: "400000", propertyType: "house", location: "Koregaon Park", state: "Maharashtra", city: "Pune", lat: "18.5362", lng: "73.8939" });
  await add({ title: "Twin A", price: "300000", propertyType: "house", location: "Calangute", state: "Goa", city: "North Goa", pincode: "403516" });
  await add({ title: "Twin B", price: "350000", propertyType: "house", location: "Arpora", state: "Goa", city: "North Goa", pincode: "403516" });
  const nowhere = await add({ title: "Lakeside Plot", price: "50000", propertyType: "land", location: "Near the lake" });

  const swal = async () => {
    await page.waitForSelector(".swal2-popup", { state: "visible", timeout: 20000 });
    return (await page.textContent(".swal2-html-container")) || "";
  };
  const swalOk = async () => {
    await page.click(".swal2-confirm");
    await page.waitForSelector(".swal2-container", { state: "detached", timeout: 20000 });
  };
  const flat = (text) => text.replace(/\s+/g, " ").trim();
  const tags = page.locator(".dh-map .dh-map-tag");
  const tagTexts = async () => (await tags.allInnerTexts()).map((s) => s.trim()).sort();

  // ------------------------------------------------------------ results map
  await page.goto(`${WEB}/property`);
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await page.waitForURL(/view=map/);
  await page.waitForFunction(() => document.querySelectorAll(".dh-map .dh-map-tag").length === 2);
  // Zoomed out to show Pune and Goa, Pune's two tags would cover each other.
  await check("map: close tags grouped, the twins together", (await tagTexts()).join("|") === "2 properties|2 properties", (await tagTexts()).join("|"));
  await check("map: one group is a cluster to zoom into", (await page.locator(".dh-map-tag.is-cluster").count()) === 1);
  await check("map: the list switch shows Map pressed", (await page.getByRole("button", { name: "Map", exact: true }).getAttribute("aria-pressed")) === "true");
  await page.locator(".dh-map").scrollIntoViewIfNeeded();
  await page.locator(".dh-map").screenshot({ path: `${SHOTS}/map-results-grouped.png` });
  await page.locator(".dh-map-tag.is-cluster").click();
  await page.waitForFunction(() => document.querySelectorAll(".dh-map .dh-map-tag").length === 3);
  await check("map: zooming in parts the cluster", (await tagTexts()).join("|") === "$400K|$900/mo|2 properties", (await tagTexts()).join("|"));
  await check("map: pages hidden", (await page.locator(".pagination").count()) === 0);
  await check("map: pinned tag is solid, the others dashed", (await page.locator(".dh-map-tag.is-approximate").count()) === 2 && !(await page.locator(".dh-map-tag", { hasText: "$400K" }).getAttribute("class")).includes("is-approximate"));
  await check("map: a property without a place is counted", (await page.getByText("1 property has no known place and is only in the list.").count()) === 1);
  const villaMarker = page.locator(".leaflet-marker-icon", { hasText: "$400K" });
  await check("map: markers can be reached by keyboard and are named", (await villaMarker.getAttribute("tabindex")) === "0" && (await villaMarker.getAttribute("aria-label")) === "Pinned Villa, $400,000");
  await check("map: tiles from the test server", tiles.count > 0, tiles.count);
  await page.locator(".dh-map").scrollIntoViewIfNeeded();
  await page.locator(".dh-map").screenshot({ path: `${SHOTS}/map-results.png` });

  // The tag is what people see and click; the marker around it has no size.
  await villaMarker.locator(".dh-map-tag").click();
  const popup = page.locator(".leaflet-popup");
  await popup.waitFor();
  await check("popup: price in dollars and rupees, and the place", flat(await popup.innerText()).includes("Pinned Villa $400,000 ≈ ₹3.6 Cr Koregaon Park, Pune"), await popup.innerText());
  // Once it has faded in.
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".leaflet-popup")).opacity === "1");
  await page.locator(".dh-map").screenshot({ path: `${SHOTS}/map-popup.png` });
  await popup.getByRole("link", { name: /Pinned Villa/ }).click();
  await page.waitForURL(`${WEB}/property/${pinned._id}`);
  await check("popup: opens the property", true);

  // Searching keeps the map.
  await page.goto(`${WEB}/property?view=map`);
  await page.waitForFunction(() => document.querySelectorAll(".dh-map .dh-map-tag").length === 2);
  await page.selectOption("#filter-state", "Goa");
  await page.locator('form[aria-label="Search properties"] button[type="submit"]').click();
  await page.waitForURL(/state=Goa/);
  await check("search keeps the map view", page.url().includes("view=map"));
  await page.waitForFunction(() => document.querySelectorAll(".dh-map .dh-map-tag").length === 1);
  await page.locator(".dh-map-tag", { hasText: "2 properties" }).click();
  await popup.waitFor();
  await check("grouped popup lists both", (await popup.locator(".dh-map-popup-item").count()) === 2);
  await check("approximate popup says so", flat(await popup.innerText()).includes("Approximate: shown at the middle of pincode 403516."));
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.waitForFunction(() => !location.search.includes("view=map"));
  // The router draws the list just after the address changes.
  const listShown = await page
    .waitForFunction(() => document.querySelectorAll(".card .card-title").length === 2, null, { timeout: 10000 })
    .then(() => true, () => false);
  await check("back to the list keeps the search", page.url().includes("state=Goa") && listShown, `${page.url()}, ${await page.locator(".card .card-title").count()} cards`);

  // ------------------------------------------------------------ property pages
  await page.goto(`${WEB}/property/${pinned._id}`);
  await page.locator(".dh-map .dh-map-pin").waitFor();
  await check("detail: an exact pin", true);
  await check(
    "detail: directions to the pin",
    (await page.getByRole("link", { name: "Get directions (Google Maps)" }).getAttribute("href")) === "https://www.google.com/maps/dir/?api=1&destination=18.5362,73.8939"
  );
  await page.locator("section", { has: page.locator("#property-location") }).screenshot({ path: `${SHOTS}/map-detail.png` });

  await page.goto(`${WEB}/property/${baner._id}`);
  await page.locator(".dh-map svg path").first().waitFor();
  await check("detail: an approximate place is an area", (await page.locator(".dh-map .dh-map-pin").count()) === 0);
  await check("detail: says where the map is centred", (await page.getByText("the map shows the middle of pincode 411045").count()) === 1);
  await check("detail: directions to the area", (await page.getByRole("link", { name: "Directions to the area (Google Maps)" }).count()) === 1);

  await page.goto(`${WEB}/property/${nowhere._id}`);
  await page.getByText("The map will appear once the property's city or pincode is added.").waitFor();
  await check("detail: no map without a place", (await page.locator(".dh-map").count()) === 0);

  // A state's map zooms in from all of India with an animation. Leaving the
  // page while it runs must not leave Leaflet finishing it on a removed map.
  const goa = await add({ title: "Goa Cottage", price: "250000", propertyType: "house", location: "Near the beach", state: "Goa" });
  await page.goto(`${WEB}/property/${goa._id}`);
  const problemsBefore = consoleProblems.length;
  const leftMidZoom = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const started = performance.now();
        const leave = () => {
          if (document.querySelector(".dh-map .leaflet-zoom-anim")) {
            document.querySelector('.footer a[href="/about"]').click();
            resolve(true);
          } else if (performance.now() - started > 10000) resolve(false);
          else requestAnimationFrame(leave);
        };
        leave();
      })
  );
  await page.waitForURL(`${WEB}/about`);
  // Leaflet ends a zoom 250 ms after it starts.
  await page.waitForTimeout(600);
  await check("detail: left the page while its map was zooming", leftMidZoom);
  await check("detail: leaving mid-zoom logs no error", consoleProblems.length === problemsBefore, consoleProblems.slice(problemsBefore).join("\n"));

  // ------------------------------------------------------------ the admin's map pin
  await page.goto(`${WEB}/login`);
  await page.fill('[name="email"]', "admin@test.com");
  await page.fill('[name="password"]', "TestAdmin123");
  await page.click('form input[type="submit"]');
  await swal();
  await swalOk();

  await page.goto(`${WEB}/admin-edit/${baner._id}`);
  await page.locator(".dh-map-picker .leaflet-tile").first().waitFor();
  await check("form: no pin yet", (await page.inputValue("#pf-lat")) === "" && (await page.locator(".dh-map-picker .dh-map-pin").count()) === 0);
  await page.locator(".dh-map-picker").click({ position: { x: 300, y: 160 } });
  await page.locator(".dh-map-picker .dh-map-pin").waitFor();
  const clickedLat = Number(await page.inputValue("#pf-lat"));
  const clickedLng = Number(await page.inputValue("#pf-lng"));
  await check("form: a click drops the pin near the pincode", Math.abs(clickedLat - 18.57) < 0.1 && Math.abs(clickedLng - 73.77) < 0.1, `${clickedLat}, ${clickedLng}`);
  await page.screenshot({ path: `${SHOTS}/map-pin-form.png`, fullPage: true });
  await page.click('form input[type="submit"]');
  await check("form: saved with the pin", (await swal()).includes("updated"));
  await swalOk();
  let saved = (await apiCall("GET", `/api/property/${baner._id}`)).data;
  await check("pin stored", saved.lat === clickedLat && saved.lng === clickedLng && saved.mapPoint.approximate === false, JSON.stringify(saved.mapPoint));

  await page.goto(`${WEB}/admin-edit/${baner._id}`);
  await page.locator(".dh-map-picker .dh-map-pin").waitFor();
  await check("form: the saved pin is shown", Number(await page.inputValue("#pf-lat")) === clickedLat);
  // Pasting "lat, lng" fills both boxes.
  await page.locator("#pf-lat").evaluate((input) => {
    const data = new DataTransfer();
    data.setData("text", "28.6139, 77.2090");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.waitForFunction(() => document.querySelector("#pf-lng").value === "77.2090");
  await check("form: pasted coordinates fill both boxes", (await page.inputValue("#pf-lat")) === "28.6139");
  await check("form: a pin far from the pincode is questioned", flat(await page.locator(".dh-pin-warning").innerText()).startsWith("This pin is 1"), await page.locator(".dh-pin-warning").innerText());
  await page.fill("#pf-lat", "51.5");
  await page.fill("#pf-lng", "-0.12");
  await page.click('form input[type="submit"]');
  await page.getByText("The pin must be a point in India").waitFor();
  await check("form: a pin outside India is refused", true);
  await page.getByRole("button", { name: "Remove pin" }).click();
  await check("form: remove clears the pin", (await page.inputValue("#pf-lat")) === "" && (await page.inputValue("#pf-lng")) === "");
  await page.click('form input[type="submit"]');
  await check("form: saved without the pin", (await swal()).includes("updated"));
  await swalOk();
  saved = (await apiCall("GET", `/api/property/${baner._id}`)).data;
  await check("pin removed", saved.lat === null && saved.mapPoint.approximate === true && saved.mapPoint.level === "pincode", JSON.stringify(saved));

  // ------------------------------------------------------------ neighbours
  // Pins a few metres apart would cover each other even fully zoomed in, so
  // their tag lists them instead of zooming.
  await add({ title: "Next Door A", price: "200000", propertyType: "house", location: "Indiranagar", state: "Karnataka", city: "Bengaluru Urban", lat: "12.97840", lng: "77.64080" });
  await add({ title: "Next Door B", price: "210000", propertyType: "house", location: "Indiranagar", state: "Karnataka", city: "Bengaluru Urban", lat: "12.97843", lng: "77.64083" });
  await page.goto(`${WEB}/property?view=map&state=Karnataka`);
  await page.waitForSelector(".dh-map .dh-map-tag.is-cluster");
  await check("neighbours: one group tag", (await tagTexts()).join("|") === "2 properties", (await tagTexts()).join("|"));
  await page.locator(".dh-map-tag.is-cluster").click();
  await popup.waitFor();
  await check("neighbours: the group lists both", flat(await popup.innerText()).includes("Next Door A") && flat(await popup.innerText()).includes("Next Door B"), await popup.innerText());
  await check("neighbours: pinned, so no approximate note", (await popup.locator(".dh-map-popup-note").count()) === 0);

  // ------------------------------------------------------------ phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB}/property?view=map`);
  await page.waitForFunction(() => document.querySelectorAll(".dh-map .dh-map-tag").length >= 2);
  await check("phone: no sideways scrolling", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.locator(".dh-results-bar").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/map-results-mobile.png`, fullPage: false });

  await check("no console errors", consoleProblems.length === 0, consoleProblems.join("\n"));
});
