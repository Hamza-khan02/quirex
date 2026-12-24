// AI Price Estimate: the card on a property's page (the usual range, the
// verdict, the similar properties and Claude's explanation, from a fake
// Claude API), the message when there is too little to compare, and the
// suggested price in the admin's property form.
import { test } from "node:test";
import { startApp, checker, SHOTS } from "./helpers.js";
import { startFakeClaude, text } from "../Backend/test/fakeClaude.js";

test("AI price estimate on the property page and in the admin's form", async (t) => {
  const check = checker(t);
  const fake = await startFakeClaude();
  t.after(() => fake.close());
  const { page, apiCall, image, consoleProblems, WEB } = await startApp(t, "price-estimate", {
    serverEnv: { ASSISTANT_ENABLED: "", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url, ASSISTANT_RATE_LIMIT_MAX: "1000" },
  });
  const flat = (value) => (value || "").replace(/\s+/g, " ").trim();
  const json = (value) => JSON.stringify(value);
  // The sticky navbar would cover the card in its screenshots.
  const HIDE_NAV = ".dh-nav-wrap { visibility: hidden !important; }";

  const admin = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data;
  const add = async (fields) =>
    (await apiCall("POST", "/api/add-property", {
      token: admin.token,
      form: {
        description: "A bright flat.", pic: image(), listingType: "sale", propertyType: "flat",
        bedrooms: "2", bathrooms: "1", state: "Maharashtra", city: "Pune", ...fields,
      },
    })).data;
  // Pune flats for sale at $100 to $140 per sq ft.
  const flats = {};
  for (const [title, area, price, location] of [
    ["Flat A", 1000, 100000, "Baner"],
    ["Flat B", 1000, 110000, "Aundh"],
    ["Flat C", 1200, 144000, "Kothrud"],
    ["Flat D", 800, 104000, "Wakad"],
    ["Flat E", 1000, 140000, "Hinjewadi"],
  ]) {
    flats[title] = await add({ title, area: String(area), price: String(price), location });
  }
  const sunrise = await add({ title: "Sunrise Flat", area: "1000", price: "150000", location: "Baner" });
  const shop = await add({ title: "Lonely Shop", propertyType: "shop", area: "300", price: "50000", bedrooms: "0", location: "Camp" });
  await check("seven listings added", [...Object.values(flats), sunrise, shop].every((p) => p?._id), json(sunrise));

  // --- A visitor sees the estimate on the property's page
  const card = page.locator(".dh-estimate");
  const range = card.locator("[data-testid=estimate-range]");
  await page.goto(`${WEB}/property/${sunrise._id}`);
  await range.waitFor();
  const cardText = flat(await card.innerText());
  await check("estimate: the usual range of similar flats", flat(await range.innerText()) === "$108,000 – $132,000", await range.innerText());
  await check("estimate: in rupees too, and the middle", cardText.includes("≈ ₹97.2 L – ₹1.19 Cr") && cardText.includes("Middle $120,000 · $120/sq ft"), cardText);
  await check("estimate: the verdict and how far off", flat(await card.locator(".dh-estimate-verdict").innerText()) === "Above the usual price. 25% above the middle of the estimate.", cardText);
  await check("estimate: what it is based on", cardText.includes("Based on 5 similar flats for sale in Pune, Maharashtra. Medium confidence"), cardText);
  await check("estimate: the meter's words", (await card.locator(".dh-estimate-track").getAttribute("aria-label")) === "Usual range $108,000 to $132,000; asking price $150,000");
  await check("estimate: the legend", cardText.includes("Usual range") && cardText.includes("Asking $150,000 ($150/sq ft)"), cardText);
  const band = await card.locator(".dh-estimate-band").boundingBox();
  const dot = await card.locator(".dh-estimate-marker").boundingBox();
  await check("estimate: the asking price dot sits right of the range", dot.x > band.x + band.width, json({ band, dot }));
  await check("estimate: hovering names the marks", (await card.locator(".dh-estimate-marker").getAttribute("title")) === "Asking price: $150,000");
  await check("estimate: not a valuation", cardText.includes("not a professional valuation"));

  await card.locator("summary").click();
  const items = card.locator(".dh-estimate-similar li");
  await items.first().waitFor();
  await check("similar: closest in size first", json(await items.locator("a").allInnerTexts()) === json(["Flat A", "Flat B", "Flat E", "Flat C", "Flat D"]), json(await items.locator("a").allInnerTexts()));
  await check("similar: price, size and price per sq ft", flat(await items.nth(0).innerText()).endsWith("$100,000 · 1,000 sq ft · $100/sq ft"), await items.nth(0).innerText());

  // --- Claude explains it
  const answer = "Sunrise Flat asks $150,000 (≈ ₹1.35 Cr), about 25% more than the middle of similar flats in Pune.";
  fake.script(() => text(answer));
  await card.getByRole("button", { name: "Explain with AI" }).click();
  await card.locator(".dh-estimate-ai").waitFor();
  await check("explain: Claude's words in the card", flat(await card.locator(".dh-estimate-ai p").innerText()) === answer);
  await check("explain: marked as written by AI", (await card.locator(".dh-estimate-ai small").innerText()).includes("Written by AI"));
  await check("explain: one request, with the facts", fake.requests.length === 1 && fake.requests[0].body.messages[0].content.includes("Estimated price: $108,000"), json(fake.requests.length));
  await card.screenshot({ path: `${SHOTS}/estimate-card.png`, style: HIDE_NAV });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: `${SHOTS}/estimate-property.png`, fullPage: true });

  // A similar property's link opens it, with its own estimate.
  await items.locator("a", { hasText: "Flat A" }).click();
  await page.waitForURL(`${WEB}/property/${flats["Flat A"]._id}`);
  await page.waitForFunction(() => document.querySelector("[data-testid=estimate-range]")?.textContent.includes("117,000"));
  await check("similar: its link opens that property's estimate", flat(await range.innerText()) === "$117,000 – $143,000" && flat(await card.locator(".dh-estimate-verdict").innerText()) === "Below the usual price. 23% below the middle of the estimate.", flat(await card.innerText()));
  await check("similar: the other property's explanation is not shown", (await card.locator(".dh-estimate-ai").count()) === 0 && (await card.getByRole("button", { name: "Explain with AI" }).count()) === 1);

  // --- Too little to compare
  await page.goto(`${WEB}/property/${shop._id}`);
  await card.locator(".dh-estimate-empty").waitFor();
  await check("too few: says so", (await card.locator(".dh-estimate-empty").innerText()).includes("aren't enough similar shops for sale in Maharashtra"), await card.innerText());
  await check("too few: nothing for the AI to explain", (await card.getByRole("button", { name: "Explain with AI" }).count()) === 0);

  // --- Phone width
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB}/property/${sunrise._id}`);
  await range.waitFor();
  await check("phone: no sideways scrolling", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await card.screenshot({ path: `${SHOTS}/estimate-card-mobile.png`, style: HIDE_NAV });
  await page.setViewportSize({ width: 1366, height: 900 });

  // --- The admin's form suggests a price
  await page.goto(`${WEB}/login`);
  await page.fill("#login-email", "admin@test.com");
  await page.fill("#login-password", "TestAdmin123");
  await page.click('form input[type="submit"]');
  await page.waitForSelector(".swal2-popup", { state: "visible" });
  await page.click(".swal2-confirm");
  await page.waitForURL(`${WEB}/admin-dashboard`);
  await page.goto(`${WEB}/admin-add`);
  const suggestion = page.locator("[data-testid=price-suggestion]");
  const suggests = (words) =>
    page.waitForFunction((expected) => document.querySelector("[data-testid=price-suggestion]")?.innerText.includes(expected), words);
  const asked = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/admin-price-estimate")) asked.push(request.postDataJSON());
  });
  await page.selectOption("#pf-propertyType", "flat");
  await suggests("Choose the state and city");
  await check("form: asks for the place first", true);
  await page.selectOption("#pf-state", "Maharashtra");
  await page.selectOption("#pf-city", "Pune");
  await suggests("Enter the area");
  await check("form: then for the size", true);
  await page.fill("#pf-area", "-50");
  await page.fill("#pf-bedrooms", "2.5");
  await page.waitForTimeout(800);
  const hint = flat(await page.evaluate(() => document.querySelector("[data-testid=price-suggestion]")?.innerText ?? ""));
  await check("form: a negative area or half a bedroom is not sent", hint.includes("Enter the area") && asked.every((body) => body.area !== "-50" && body.bedrooms !== "2.5"), json({ hint, asked }));
  await page.fill("#pf-bedrooms", "");
  await page.fill("#pf-area", "1000");
  await suggests("Suggested price: $113,000 – $138,000");
  let words = flat(await suggestion.innerText());
  await check("form: a range from the six flats", words.includes("Suggested price: $113,000 – $138,000") && words.includes("Based on 6 similar flats for sale in Pune, Maharashtra."), words);
  await page.fill("#pf-price", "160000");
  await suggests("Your price is above the usual range, 28% over the middle.");
  await check("form: compares the typed price", true);
  await suggestion.getByRole("button", { name: "Use $125,000" }).click();
  await check("form: Use puts the middle in the price box", (await page.inputValue("#pf-price")) === "125000");
  await suggests("Your price is within the usual range.");
  await suggestion.screenshot({ path: `${SHOTS}/estimate-form.png`, style: HIDE_NAV });

  await page.goto(`${WEB}/admin-edit/${sunrise._id}`);
  await suggests("Suggested price");
  words = flat(await suggestion.innerText());
  await check("edit form: the property is left out of its own comparison", words.includes("$108,000 – $132,000") && words.includes("Your price is above the usual range, 25% over the middle."), words);

  await check("no unexpected browser console errors", consoleProblems.length === 0, consoleProblems.join("\n"));
});
