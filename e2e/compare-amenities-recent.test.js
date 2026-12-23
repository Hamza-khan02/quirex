import { test } from "node:test";
import { startApp, checker, IMAGE_PATH, SHOTS } from "./helpers.js";

test("amenities, compare and recently viewed", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB } = await startApp(t, "compare");
  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  await apiCall("POST", "/api/user-register", { form: { name: "Alice", email: "alice@test.com", password: "pass-word-1", contact: "123", address: "Street 1", profile: image() } });
  const add = async (fields) => (await apiCall("POST", "/api/add-property", { token: adminToken, form: { description: "A nice place.", pic: image(), ...fields } })).data;
  const cityFlat = await add({ title: "City Flat", price: "250000", area: "1000", bedrooms: "2", location: "Pune", amenities: ["parking", "lift", "security"] });
  const cottage = await add({ title: "Hill Cottage", price: "300000", area: "1500", bedrooms: "3", location: "Shimla", amenities: "garden" });
  await add({ title: "Studio", price: "800", listingType: "rent", propertyType: "flat", location: "Pune" });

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
    const text = await swal();
    await swalOk();
    return text;
  };
  const card = (title) => page.locator(".card", { hasText: title });
  const cardTitles = () => page.locator(".card .card-title").allInnerTexts();
  const openDetail = async (property) => {
    await page.goto(`${WEB}/property/${property._id}`);
    await page.waitForSelector(`h1:has-text('${property.title}')`);
  };
  const recentTitles = () => page.locator(".dh-recent-item strong").allInnerTexts();

  // --- Admin ticks amenities in the property form
  await login("admin@test.com", "TestAdmin123");
  await page.waitForURL(`${WEB}/admin-dashboard`);
  await page.goto(`${WEB}/admin-add`);
  await page.fill("#pf-title", "Lake House");
  await page.fill("#pf-price", "400000");
  await page.fill("#pf-bedrooms", "4");
  await page.fill("#pf-area", "2000");
  await page.selectOption("#pf-state", "Uttarakhand");
  await page.selectOption("#pf-city", "Nainital");
  await page.fill("#pf-location", "Nainital");
  await page.fill("#pf-description", "A house by the lake.");
  await page.setInputFiles("#pf-pic", IMAGE_PATH);
  for (const name of ["parking", "pool", "garden"]) await page.click(`label[for=pf-amenity-${name}]`);
  await check("ticked amenities show as selected", await page.isChecked("#pf-amenity-pool") && !(await page.isChecked("#pf-amenity-gym")));
  await page.click('form input[type="submit"]');
  await check("property added", (await swal()).includes("added"));
  await swalOk();
  let lake = (await apiCall("GET", "/api/property-list?q=Lake")).data.items[0];
  await check("amenities saved from the form", lake?.amenities.join() === "parking,pool,garden", JSON.stringify(lake?.amenities));

  await page.goto(`${WEB}/admin-edit/${lake._id}`);
  await page.waitForSelector("#pf-amenity-garden");
  await check("edit form ticks the saved amenities", await page.isChecked("#pf-amenity-garden") && await page.isChecked("#pf-amenity-parking") && !(await page.isChecked("#pf-amenity-lift")));
  await page.click("label[for=pf-amenity-garden]");
  await page.click("label[for=pf-amenity-gym]");
  await page.click('form input[type="submit"]');
  await check("property updated", (await swal()).includes("updated"));
  await swalOk();
  lake = (await apiCall("GET", `/api/property/${lake._id}`)).data;
  await check("edited amenities saved", lake.amenities.join() === "parking,gym,pool", lake.amenities.join());
  await page.click("text=Logout");
  await page.waitForURL(`${WEB}/login`);

  // --- Visitor filters by amenities
  await page.goto(`${WEB}/property`);
  await page.locator("text=4 properties found").waitFor();
  await page.click("label[for=filter-amenity-parking]");
  await page.click("form[aria-label='Search properties'] button[type=submit]");
  await page.locator("text=2 properties found").waitFor();
  await check("filter by parking", (await cardTitles()).sort().join() === "City Flat,Lake House");
  await page.click("label[for=filter-amenity-pool]");
  await page.click("form[aria-label='Search properties'] button[type=submit]");
  await page.locator("text=1 property found").waitFor();
  await check("parking and pool together", (await cardTitles()).join() === "Lake House" && page.url().includes("amenities=parking%2Cpool"), page.url());
  await page.screenshot({ path: `${SHOTS}/amenities-filters.png`, fullPage: false });
  await page.reload();
  await page.locator("text=1 property found").waitFor();
  await check("amenity filter survives a reload", await page.isChecked("#filter-amenity-pool") && await page.isChecked("#filter-amenity-parking"));
  await page.click("text=Reset");
  await page.locator("text=4 properties found").waitFor();
  await check("reset clears the amenities", !(await page.isChecked("#filter-amenity-pool")));

  // --- Detail page lists the amenities
  await openDetail(lake);
  const amenityText = await page.locator(".dh-amenities").innerText();
  await check("detail lists the amenities", ["Parking", "Gym", "Swimming Pool"].every((a) => amenityText.includes(a)) && !amenityText.includes("Garden"), amenityText);
  await check("nothing viewed before -> no recently viewed list", (await page.locator(".dh-recent").count()) === 0);

  // --- Recently viewed
  await openDetail(cityFlat);
  await page.locator(".dh-recent-item").first().waitFor();
  await check("recently viewed shows the previous property, not this one", (await recentTitles()).join() === "Lake House");
  await openDetail(cottage);
  await page.locator(".dh-recent-item").nth(1).waitFor();
  await check("newest first", (await recentTitles()).join() === "City Flat,Lake House", (await recentTitles()).join());
  await page.screenshot({ path: `${SHOTS}/amenities-recent-detail.png`, fullPage: true });
  await page.goto(`${WEB}/property`);
  await page.locator(".dh-recent-item").nth(2).waitFor();
  await check("listing page shows all three", (await recentTitles()).join() === "Hill Cottage,City Flat,Lake House");
  await page.locator(".dh-recent-item", { hasText: "Lake House" }).click();
  await page.waitForSelector("h1:has-text('Lake House')");
  await check("a recent item opens its property", page.url().endsWith(`/property/${lake._id}`));
  await page.goto(`${WEB}/property`);
  await page.locator(".dh-recent-item").nth(2).waitFor();
  await check("opening it again moves it to the front", (await recentTitles())[0] === "Lake House");
  await page.click("text=Clear History");
  await page.locator(".dh-recent").waitFor({ state: "detached" });
  await page.reload();
  await page.locator("text=4 properties found").waitFor();
  await check("clearing the history empties it", (await page.locator(".dh-recent").count()) === 0);

  // --- Compare
  await check("no compare bar before picking", (await page.locator(".dh-compare-bar").count()) === 0);
  await card("Lake House").getByRole("button", { name: "Compare" }).click();
  await page.locator(".dh-compare-bar").waitFor();
  await check("compare bar after one pick asks for one more", (await page.locator(".dh-compare-bar").innerText()).includes("1 of 3") && await page.isVisible("text=pick one more"));
  await card("City Flat").getByRole("button", { name: "Compare" }).click();
  await check("picked card shows as pressed", (await card("City Flat").getByRole("button", { name: "Compare" }).getAttribute("aria-pressed")) === "true");
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => {
    const pill = [...document.querySelectorAll(".card")].find((c) => c.textContent.includes("City Flat"))?.querySelector(".dh-compare-pill");
    return pill && getComputedStyle(pill).backgroundColor === "rgb(43, 42, 94)" && getComputedStyle(pill).color === "rgb(255, 255, 255)";
  }, null, { timeout: 5000 }).catch(() => {});
  await check("picked pill turns dark", await card("City Flat").locator(".dh-compare-pill").evaluate((el) => getComputedStyle(el).backgroundColor === "rgb(43, 42, 94)"), await card("City Flat").locator(".dh-compare-pill").evaluate((el) => getComputedStyle(el).backgroundColor));
  await check("bar counts two", (await page.locator(".dh-compare-bar").innerText()).includes("2 of 3"));
  await card("City Flat").getByRole("button", { name: "Compare" }).click();
  await check("pressing again takes it off", (await page.locator(".dh-compare-bar").innerText()).includes("1 of 3"));
  await card("City Flat").getByRole("button", { name: "Compare" }).click();

  await openDetail(cottage);
  await page.getByRole("button", { name: "Add to Compare" }).click();
  await check("detail button switches to Added", await page.getByRole("button", { name: "Added to Compare" }).isVisible());
  await page.goto(`${WEB}/property`);
  await card("Studio").getByRole("button", { name: "Compare" }).click();
  await check("a fourth pick is refused", (await swal()).includes("up to 3"));
  await swalOk();

  await page.click("text=Compare Now");
  await page.waitForURL(`${WEB}/compare`);
  await page.waitForFunction(() => document.querySelectorAll(".dh-compare-title").length === 3);
  await check("no compare bar on the compare page", (await page.locator(".dh-compare-bar").count()) === 0);
  await check("columns in the order picked", (await page.locator(".dh-compare-title").allInnerTexts()).join() === "Lake House,City Flat,Hill Cottage");
  const row = (label) => page.locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: label, exact: true }) });
  // The dollar amount: the first line of a cell (the rupee amount follows).
  const bestIn = async (label) => (await row(label).locator("td.is-best").allInnerTexts()).map((s) => s.replace(/\s*Best$/i, "").trim().split("\n")[0].trim());
  await check("cheapest price marked best", (await bestIn("Price")).join() === "$250,000", (await bestIn("Price")).join());
  const cheapest = (await row("Price").locator("td.is-best").innerText()).replace(/\s+/g, " ");
  await check("prices compared in rupees too", cheapest.includes("≈ ₹2.25 Cr"), cheapest);
  // Lake House ($400,000 / 2,000) and Hill Cottage ($300,000 / 1,500) tie.
  await check("a tie marks every best value", (await bestIn("Price per sq ft")).join() === "$200,$200", (await bestIn("Price per sq ft")).join());
  await check("largest area marked best", (await bestIn("Area")).join() === "2,000 sq ft");
  await check("most bedrooms marked best", (await bestIn("Bedrooms")).join() === "4");
  await check("location row is not ranked", (await row("Location").locator("td.is-best").count()) === 0);
  const pool = await row("Swimming Pool").locator("td").allInnerTexts();
  await check("amenity rows show who has what", pool[0].includes("Yes") && pool[1].includes("No") && pool[2].includes("No"), pool.join("|"));
  await check("amenities nobody has are left out", (await row("Pet Friendly").count()) === 0);
  await page.screenshot({ path: `${SHOTS}/compare-page.png`, fullPage: true });

  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll(".dh-compare-title").length === 3);
  await check("the list survives a reload", true);
  await page.getByRole("button", { name: "Remove City Flat from compare" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".dh-compare-title").length === 2);
  await check("removing a column", (await page.locator(".dh-compare-title").allInnerTexts()).join() === "Lake House,Hill Cottage");

  await apiCall("POST", "/api/delete-property", { token: adminToken, json: { _id: cottage._id } });
  await page.reload();
  await page.waitForFunction(() => document.querySelectorAll(".dh-compare-title").length === 1);
  await check("a deleted property drops out", (await page.locator(".dh-compare-title").allInnerTexts()).join() === "Lake House");
  await check("one left asks for more", await page.isVisible("text=Add one or two more"));

  // --- Phone width
  await page.setViewportSize({ width: 390, height: 844 });
  await openDetail(lake);
  await page.goto(`${WEB}/property`);
  await card("City Flat").getByRole("button", { name: "Compare" }).click();
  await page.locator(".dh-compare-bar").waitFor();
  await check("no sideways scrolling on the list with the bar", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: `${SHOTS}/compare-mobile-list.png`, fullPage: false });
  await page.click("text=Compare Now");
  await page.waitForFunction(() => document.querySelectorAll(".dh-compare-title").length === 2);
  await check("no sideways page scrolling on the compare page", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.click("text=Clear All");
  await page.locator("text=Nothing to compare yet").waitFor();
  await check("Clear All empties the list", true);
  await page.setViewportSize({ width: 1366, height: 900 });

  // --- Each account has its own history
  await login("alice@test.com", "pass-word-1");
  await page.waitForURL(`${WEB}/user-property`);
  await page.locator(".card").first().waitFor();
  await check("a user starts with an empty history", (await page.locator(".dh-recent").count()) === 0);
  await openDetail(cityFlat);
  await page.goto(`${WEB}/user-property`);
  await page.locator(".dh-recent-item").first().waitFor();
  await check("the user's own history", (await recentTitles()).join() === "City Flat");

  await check("no unexpected browser console errors", consoleProblems.length === 0, consoleProblems.join("\n"));
});
