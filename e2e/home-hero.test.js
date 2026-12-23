import { test } from "node:test";
import { startApp, checker, SHOTS } from "./helpers.js";

test("home hero searches with filters or text and shows the newest listing", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB } = await startApp(t, "hero");
  // The hero's listing card floats up and down for ever (dh-float), so it
  // never holds still for the two frames Playwright waits for before a click
  // ("element is not stable"), least of all on a slow machine. The site stops
  // that motion for people whose system asks for less motion (base.css); the
  // test asks for the same.
  await page.emulateMedia({ reducedMotion: "reduce" });

  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  const add = async (fields) => (await apiCall("POST", "/api/add-property", { token: adminToken, form: { description: "A lovely place.", pic: image(), ...fields } })).data;
  await add({ title: "Lake Flat", location: "Pune", propertyType: "flat", listingType: "rent", price: "800" });
  await add({ title: "Big Flat", location: "Pune", propertyType: "flat", listingType: "rent", price: "2500" });
  const newest = await add({ title: "Sunset Villa", location: "Shimla", propertyType: "house", price: "420000", bedrooms: "3", bathrooms: "2", area: "1260" });

  await page.goto(WEB);
  await check("headline is the brief's", (await page.locator("h1").innerText()).replace(/\s+/g, " ").trim() === "Find Your Dream Home");
  const card = page.locator(".dh-listing-card");
  await card.locator("h3", { hasText: "Sunset Villa" }).waitFor();
  const cardText = await card.innerText();
  await check(
    "newest listing card shows beds, baths, area and price",
    ["3 Beds", "2 Baths", "1,260 sq ft", "$420,000"].every((part) => cardText.includes(part)),
    cardText,
  );
  await page.locator(".dh-hero-proof b", { hasText: "3 homes listed" }).waitFor();
  await check("hero shows the newest listings' photos", (await page.locator(".dh-stat-chip-thumbs img").count()) === 3);
  await page.screenshot({ path: `${SHOTS}/home-hero.png` });

  // Filters: Rent, Pune, Flat, $500 to $1,000 a month.
  const form = page.locator("form[aria-label='Search homes']");
  const rent = form.locator(".dh-search-tabs button", { hasText: "Rent" });
  await rent.click();
  await check("Rent becomes the pressed mode", (await rent.getAttribute("aria-pressed")) === "true");
  await form.locator("input[name='location']").fill("Pune");
  await form.locator("select[name='propertyType']").selectOption("flat");
  await form.locator("select[name='price']").selectOption({ label: "$500 – $1,000/mo" });
  await form.locator(".dh-search-submit").click();
  await page.waitForURL(`${WEB}/property?listingType=rent&location=Pune&propertyType=flat&minPrice=500&maxPrice=1000`);
  await page.locator("text=1 property found").waitFor();
  await check("filter search finds only the matching rental", (await page.locator(".card-title", { hasText: "Lake Flat" }).count()) === 1);
  await check("the list's filters show the hero's choices", (await page.inputValue("#filter-listingType")) === "rent" && (await page.inputValue("#filter-maxPrice")) === "1000");

  // Free-text search (Buy is the default mode).
  await page.goto(WEB);
  await form.locator("input[name='q']").fill("Shimla");
  await form.locator(".dh-search-submit").click();
  await page.waitForURL(`${WEB}/property?listingType=sale&q=Shimla`);
  await page.locator("text=1 property found").waitFor();
  await check("text search opens the list with the query", (await page.inputValue("#filter-q")) === "Shimla");

  await page.goto(WEB);
  // The card is the floating element (.dh-hero-float > *).
  await check(
    "the hero card holds still when less motion is asked for",
    (await card.evaluate((element) => getComputedStyle(element).animationIterationCount)) === "1"
  );
  // The hero card's own link (the newest listings further down have one too).
  await card.getByRole("link", { name: "View details of Sunset Villa" }).click();
  await page.waitForURL(`${WEB}/property/${newest._id}`);
  await page.locator("h1", { hasText: "Sunset Villa" }).waitFor();
  await check("the newest listing's link opens its page", true);

  await check("no unexpected browser console errors", consoleProblems.length === 0, consoleProblems.join("\n"));
});
