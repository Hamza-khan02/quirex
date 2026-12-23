// Places across India in the search filters and the property form, and
// prices shown in rupees beside dollars (at the fixed test rate, $1 = ₹90).
import { test } from "node:test";
import { startApp, checker, SHOTS, IMAGE_PATH } from "./helpers.js";

test("search by state, city, pincode and area; property places; prices in rupees", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB } = await startApp(t, "places");
  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  const add = async (fields) =>
    (await apiCall("POST", "/api/add-property", { token: adminToken, form: { description: "A nice place.", pic: image(), ...fields } })).data;
  await add({ title: "Baner Flat", price: "900", listingType: "rent", propertyType: "flat", location: "Baner Road", state: "Maharashtra", city: "Pune", pincode: "411045" });
  const kothrud = await add({ title: "Kothrud House", price: "250000", propertyType: "house", bedrooms: "3", location: "Kothrud", state: "Maharashtra", city: "Pune", pincode: "411038" });
  await add({ title: "Noida Shop", price: "120000", propertyType: "shop", location: "Sector 18", state: "Uttar Pradesh", city: "Noida" });
  await add({ title: "Goa Villa", price: "400000", propertyType: "house", location: "Calangute", state: "Goa", city: "North Goa", pincode: "403516" });
  // Older style: only a location text, the state worked out from it.
  await add({ title: "Chowk Flat", price: "700", listingType: "rent", propertyType: "flat", location: "Chandni Chowk, Delhi" });

  const swal = async () => {
    await page.waitForSelector(".swal2-popup", { state: "visible", timeout: 20000 });
    return (await page.textContent(".swal2-html-container")) || "";
  };
  const swalOk = async () => {
    await page.click(".swal2-confirm");
    await page.waitForSelector(".swal2-container", { state: "detached", timeout: 20000 });
  };
  const filters = page.locator('form[aria-label="Search properties"]');
  const search = () => filters.locator('button[type="submit"]').click();
  const titles = () => page.locator(".card .card-title").allInnerTexts();
  // Whether the result cards become exactly these titles.
  const shows = async (expected) => {
    const want = [...expected].sort().join("|");
    try {
      await page.waitForFunction(
        (w) => [...document.querySelectorAll(".card .card-title")].map((e) => e.innerText.trim()).sort().join("|") === w,
        want,
        { timeout: 15000 }
      );
      return true;
    } catch {
      return false;
    }
  };
  const optionTexts = (selector) => page.locator(selector).evaluateAll((options) => options.map((o) => (o.value === o.textContent ? o.value : `${o.value}: ${o.textContent}`)));
  const valueOf = (selector) => page.inputValue(selector);
  const flat = (text) => text.replace(/\s+/g, " ").trim();

  // ------------------------------------------------------------ search
  await page.goto(`${WEB}/property`);
  await page.locator('#filter-state optgroup[label="With properties"] option').first().waitFor({ state: "attached" });
  const listedStates = await page.locator('#filter-state optgroup[label="With properties"] option').allTextContents();
  await check("states: places with properties first, with how many", listedStates.join("|") === "Delhi (1)|Goa (1)|Maharashtra (2)|Uttar Pradesh (1)", listedStates.join("|"));
  await check("states: all 36 states and union territories", (await page.locator("#filter-state option").count()) === 37);
  await check("city list waits for a state", await page.isDisabled("#filter-city"));

  await page.selectOption("#filter-state", "Maharashtra");
  await page.locator('#filter-city optgroup[label="With properties"] option').first().waitFor({ state: "attached" });
  await check("cities: Pune first, with its count", (await page.locator('#filter-city optgroup[label="With properties"] option').allTextContents()).join("|") === "Pune (2)");
  await page.selectOption("#filter-city", "Pune");
  await page.waitForFunction(() => document.querySelectorAll("#filter-location-list option").length === 2);
  const areas = await optionTexts("#filter-location-list option");
  await check("area suggestions: the areas of Pune's properties", areas.join("|") === "Baner Road: 1 property|Kothrud: 1 property", areas.join("|"));
  await page.waitForFunction(() => document.querySelectorAll("#filter-pincode-list option").length > 50);
  const pins = (await optionTexts("#filter-pincode-list option")).slice(0, 2);
  await check("pincode suggestions: those with properties first", pins.join("|") === "411038: Bhusari Colony, Ex. Serviceman Colony, Kothrud · 1 property|411045: N.I.A. · 1 property", pins.join("|"));
  await filters.screenshot({ path: `${SHOTS}/places-filters.png` });

  await search();
  await page.waitForURL(/state=Maharashtra&city=Pune/);
  await check("search by state and city", await shows(["Baner Flat", "Kothrud House"]), (await titles()).join());

  const banerCard = page.locator(".card", { hasText: "Baner Flat" });
  await check("card: area and city", flat(await banerCard.locator(".dh-pcard-location").innerText()) === "Baner Road, Pune", await banerCard.locator(".dh-pcard-location").innerText());
  await check("card: rent in dollars and rupees", flat(await banerCard.locator(".dh-price").innerText()) === "$900/month ≈ ₹81,000/month", await banerCard.locator(".dh-price").innerText());
  const kothrudCard = page.locator(".card", { hasText: "Kothrud House" });
  await check("card: price in crore", flat(await kothrudCard.locator(".dh-price").innerText()) === "$250,000 ≈ ₹2.25 Cr", await kothrudCard.locator(".dh-price").innerText());
  await page.locator(".dh-pcard").first().screenshot({ path: `${SHOTS}/places-card.png` });

  await page.fill("#filter-pincode", "411045");
  await page.locator(".dh-pincode-note", { hasText: "Pincode 411045: N.I.A. in Pune, Maharashtra." }).waitFor();
  await check("pincode: what it is", true);
  await search();
  await page.waitForURL(/pincode=411045/);
  await check("search by pincode", await shows(["Baner Flat"]), (await titles()).join());

  await filters.getByRole("button", { name: "Reset" }).click();
  await page.waitForURL(`${WEB}/property`);
  await check("reset clears the place", (await valueOf("#filter-state")) === "" && (await valueOf("#filter-pincode")) === "" && (await page.isDisabled("#filter-city")));
  await page.fill("#filter-pincode", "403516");
  await page.waitForFunction(() => document.querySelector("#filter-state").value === "Goa" && document.querySelector("#filter-city").value === "North Goa");
  await check("a pincode fills in its state and city", true);
  await check("pincode note: its areas and place", flat(await page.locator(".dh-pincode-note").innerText()) === "Pincode 403516: Arpora, Calangute in North Goa, Goa.");
  await search();
  await page.waitForURL(/pincode=403516/);
  await check("search: Goa by pincode", await shows(["Goa Villa"]), (await titles()).join());

  await page.fill("#filter-pincode", "999999");
  await page.locator(".dh-pincode-note.text-danger").waitFor();
  await check("unknown pincode is reported", (await page.locator(".dh-pincode-note").innerText()).includes("999999 was not found"));

  await page.goto(`${WEB}/property`);
  await page.fill("#filter-location", "Noida");
  await search();
  await page.waitForURL(/location=Noida/);
  await check("area box: a city's common name finds it", await shows(["Noida Shop"]), (await titles()).join());

  await page.goto(`${WEB}/property?state=Delhi`);
  await check("a state's properties, older ones included", await shows(["Chowk Flat"]), (await titles()).join());
  await check("filters filled in from the link", (await valueOf("#filter-state")) === "Delhi");

  // ------------------------------------------------------------ price range in rupees
  await page.goto(`${WEB}/property`);
  await page.locator('label[for="filter-currency-inr"]').click();
  await check("filters: the price range in rupees", flat(await page.locator("#filter-price-label").innerText()) === "Price (₹)");
  await page.fill("#filter-minPriceInr", "10000000");
  await page.locator("#filter-maxPriceInr").click();
  await check("filters: rupees are grouped the Indian way", (await valueOf("#filter-minPriceInr")) === "1,00,00,000", await valueOf("#filter-minPriceInr"));
  await page.fill("#filter-maxPriceInr", "2,50,00,000");
  await search();
  await page.waitForURL(/minPriceInr=10000000&maxPriceInr=25000000/);
  await check("search: ₹1 Cr to ₹2.5 Cr finds the prices in that range ($111,111 to $277,778)", await shows(["Kothrud House", "Noida Shop"]), (await titles()).join());
  await check("the link keeps the rupees", !/[?&](minPrice|maxPrice)=/.test(page.url()), page.url());
  await filters.locator(".dh-price-range").screenshot({ path: `${SHOTS}/places-filter-rupees.png` });
  await page.locator('label[for="filter-currency-usd"]').click();
  await check(
    "switching to dollars carries the range across",
    (await valueOf("#filter-minPrice")) === "111111.11" && (await valueOf("#filter-maxPrice")) === "277777.78",
    `${await valueOf("#filter-minPrice")} ${await valueOf("#filter-maxPrice")}`
  );
  await page.goto(`${WEB}/property?maxPriceInr=63000`);
  await check("a link in rupees opens the filters in rupees", (await valueOf("#filter-maxPriceInr")) === "63,000", await valueOf("#filter-maxPriceInr"));
  await check("search: up to ₹63,000 finds the $700 rent", await shows(["Chowk Flat"]), (await titles()).join());

  // ------------------------------------------------------------ property page
  await page.goto(`${WEB}/property/${kothrud._id}`);
  await page.locator(".dh-detail-price .dh-inr").waitFor();
  await check("detail: full address", flat(await page.locator(".dh-detail-location").innerText()) === "Kothrud, Pune, Maharashtra 411038", await page.locator(".dh-detail-location").innerText());
  const price = flat(await page.locator(".dh-detail-price").innerText());
  await check("detail: price in rupees with the rate used", price.includes("$250,000 ≈ ₹2.25 Cr at $1 = ₹90"), price);
  const emiRupees = flat(await page.locator(".dh-emi-result .dh-inr").innerText());
  await check("EMI in rupees too", /^≈ ₹[\d,]+$/.test(emiRupees), emiRupees);
  const loan = flat(await page.locator(".dh-emi-breakdown div", { hasText: "Loan amount" }).locator("dd").innerText());
  await check("EMI loan amount in rupees", loan === "$200,000 ≈ ₹1.8 Cr", loan);
  await page.locator(".dh-detail-panel").screenshot({ path: `${SHOTS}/places-detail-price.png` });

  // ------------------------------------------------------------ property form
  await page.goto(`${WEB}/login`);
  await page.fill('[name="email"]', "admin@test.com");
  await page.fill('[name="password"]', "TestAdmin123");
  await page.click('form input[type="submit"]');
  await swal();
  await swalOk();
  await page.goto(`${WEB}/admin-add`);
  await page.waitForSelector("#pf-state");
  await page.click('form input[type="submit"]');
  await page.getByText("Choose the state.").waitFor();
  await check("form: state and city must be chosen", await page.getByText("Choose the city or district.").isVisible());

  await page.selectOption("#pf-state", "Kerala");
  await page.locator('#pf-city option[value="Ernakulam"]').waitFor({ state: "attached" });
  await page.selectOption("#pf-city", "Ernakulam");
  await page.selectOption("#pf-state", "Karnataka");
  await check("form: a new state clears the city", (await valueOf("#pf-city")) === "");
  await page.fill("#pf-pincode", "560001");
  await page.waitForFunction(() => document.querySelector("#pf-city").value === "Bengaluru Urban");
  await check("form: the pincode fills in the city", (await valueOf("#pf-state")) === "Karnataka");
  await check("form: the city shows its common name", flat(await page.locator("#pf-city option:checked").innerText()) === "Bengaluru Urban (Bangalore)");
  await check("form: errors go once the place is chosen", !(await page.getByText("Choose the state.").isVisible()) && !(await page.getByText("Choose the city or district.").isVisible()));

  await page.fill("#pf-title", "MG Road House");
  await page.fill("#pf-price", "150000");
  await check("form: the price in rupees as it is typed", flat(await page.locator("#pf-price-inr").innerText()) === "≈ ₹1.35 Cr at $1 = ₹90");
  await page.fill("#pf-location", "MG Road");
  await page.fill("#pf-description", "A house near the metro.");
  await page.setInputFiles("#pf-pic", IMAGE_PATH);
  await page.screenshot({ path: `${SHOTS}/places-form.png`, fullPage: true });
  await page.click('form input[type="submit"]');
  await check("form: saved", (await swal()).includes("added"));
  await swalOk();
  const saved = (await apiCall("GET", "/api/property-list?q=MG%20Road")).data.items[0];
  await check(
    "form: the place is saved",
    saved?.state === "Karnataka" && saved.city === "Bengaluru Urban" && saved.pincode === "560001" && saved.location === "MG Road" && saved.mapPoint?.level === "pincode",
    JSON.stringify(saved)
  );

  // The new property's place is offered in search at once.
  await page.goto(`${WEB}/property`);
  await page.locator('#filter-state optgroup[label="With properties"] option', { hasText: "Karnataka (1)" }).waitFor({ state: "attached" });
  await check("search: the new place is listed", true);

  // ------------------------------------------------------------ phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB}/property?state=Maharashtra&city=Pune`);
  await page.locator('#filter-city option[value="Pune"]').first().waitFor({ state: "attached" });
  await check("phone: no sideways scrolling", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await filters.screenshot({ path: `${SHOTS}/places-filters-mobile.png` });

  // The unknown pincode's 404 is expected.
  const unexpected = consoleProblems.filter((message) => !message.includes("404 (Not Found)"));
  await check("no console errors", unexpected.length === 0, unexpected.join("\n"));
});
