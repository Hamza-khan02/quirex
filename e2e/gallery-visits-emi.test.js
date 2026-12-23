import { test } from "node:test";
import path from "node:path";
import { startApp, checker, IMAGE_PATH, SHOTS } from "./helpers.js";

const PHOTOS = ["1.png", "2.png", "3.png"].map((name) => path.join(path.dirname(IMAGE_PATH), name));

// "YYYY-MM-DD" for tomorrow in this computer's calendar, as the browser sees it.
const tomorrowHere = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// The EMI formula, worked out independently of the page.
const emiText = (loan, yearlyRate, years) => {
  const r = yearlyRate / 12 / 100;
  const n = years * 12;
  const emi = r > 0 ? (loan * r * (1 + r) ** n) / ((1 + r) ** n - 1) : loan / n;
  return `$${Math.round(emi).toLocaleString("en-US")}`;
};

test("photo gallery, EMI calculator and site visits", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB } = await startApp(t, "visits");
  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  for (const name of ["Alice", "Bob"]) {
    await apiCall("POST", "/api/user-register", { form: { name, email: `${name.toLowerCase()}@test.com`, password: "pass-word-1", contact: "123", address: "Street 1", profile: image() } });
  }
  const bobToken = (await apiCall("POST", "/api/login", { json: { email: "bob@test.com", password: "pass-word-1" } })).data.token;
  const tomorrow = tomorrowHere();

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
  const logout = async () => {
    await page.click("text=Logout");
    await page.waitForURL(`${WEB}/login`);
  };

  // --- Admin adds a property with extra photos through the form
  await check("admin login", (await login("admin@test.com", "TestAdmin123")).includes("Login successful"));
  await page.waitForURL(`${WEB}/admin-dashboard`);
  await page.goto(`${WEB}/admin-add`);
  await page.fill("#pf-title", "Garden Villa");
  await page.fill("#pf-price", "300000");
  await page.fill("#pf-bedrooms", "4");
  await page.selectOption("#pf-state", "Maharashtra");
  await page.selectOption("#pf-city", "Pune");
  await page.fill("#pf-location", "Pune");
  await page.fill("#pf-description", "A villa with a large garden.");
  await page.setInputFiles("#pf-pic", IMAGE_PATH);
  await page.setInputFiles("#pf-gallery", PHOTOS);
  await check("the form counts the selected photos", await page.isVisible("text=3 new photos selected."));
  await page.click('form input[type="submit"]');
  await check("property with a gallery added", (await swal()).includes("added"));
  await swalOk();
  let villa = (await apiCall("GET", "/api/property-list?q=Garden")).data.items[0];
  await check("three extra photos saved", villa?.gallery?.length === 3, JSON.stringify(villa));

  // --- Admin removes one photo while editing
  await page.goto(`${WEB}/admin-edit/${villa._id}`);
  await page.locator(".dh-form-photo").first().waitFor();
  await check("edit form shows the current extra photos", (await page.locator(".dh-form-photo").count()) === 3);
  await page.getByRole("button", { name: "Remove extra photo 1" }).click();
  await check("the form shows how many are kept", await page.isVisible("text=Current extra photos (2 kept)"));
  await page.click('form input[type="submit"]');
  await check("property updated", (await swal()).includes("updated"));
  await swalOk();
  const before = villa.gallery;
  villa = (await apiCall("GET", `/api/property/${villa._id}`)).data;
  await check("the removed photo is gone", villa.gallery.length === 2 && villa.gallery.join() === before.slice(1).join(), JSON.stringify(villa.gallery));
  await logout();

  // --- Visitor: gallery and EMI calculator
  await page.goto(`${WEB}/property/${villa._id}`);
  await page.waitForSelector("h1:has-text('Garden Villa')");
  const counter = page.locator(".dh-gallery-count");
  await check("gallery shows photo 1 of 3", (await counter.innerText()) === "1 / 3");
  await check("one thumbnail per photo", (await page.locator(".dh-gallery-thumb").count()) === 3);
  await page.getByRole("button", { name: "Next photo" }).click();
  await check("next arrow moves to photo 2", (await counter.innerText()) === "2 / 3");
  await page.getByRole("button", { name: "Show photo 3" }).click();
  await check("thumbnail jumps to photo 3", (await counter.innerText()) === "3 / 3");
  await page.keyboard.press("ArrowRight");
  await check("arrow key wraps around to photo 1", (await counter.innerText()) === "1 / 3");
  await check("large photo shows the cover", (await page.locator(".dh-detail-media img").getAttribute("src")).endsWith(villa.pic));

  const emi = page.getByTestId("emi-amount");
  await check("default EMI: 20% down, 8.5%, 20 years", (await emi.innerText()) === emiText(240000, 8.5, 20), await emi.innerText());
  await page.getByLabel("Interest rate (% per year)").fill("0");
  await check("EMI with no interest is the loan split evenly", (await emi.innerText()) === "$1,000", await emi.innerText());
  await page.getByLabel("Down payment").fill("50");
  await page.getByLabel("Loan tenure").fill("10");
  await check("EMI follows the sliders", (await emi.innerText()) === "$1,250", await emi.innerText());
  await check("visitor is asked to log in to book a visit", await page.isVisible("text=Login to Book"));
  await page.screenshot({ path: `${SHOTS}/visits-detail.png`, fullPage: true });

  // --- User books a visit; a time taken by someone else is greyed out
  const bobVisit = await apiCall("POST", "/api/visit-request", { token: bobToken, json: { propertyId: villa._id, date: tomorrow, slot: "11:00" } });
  await check("bob books 11:00 through the API", bobVisit.code === 200, JSON.stringify(bobVisit));
  await check("user login", (await login("alice@test.com", "pass-word-1")).includes("Login successful"));
  await page.goto(`${WEB}/property/${villa._id}`);
  await page.getByLabel("Day", { exact: true }).fill(tomorrow);
  await page.getByRole("button", { name: "10:00 AM" }).waitFor();
  await check("the time bob took is disabled", await page.getByRole("button", { name: "11:00 AM" }).isDisabled());
  await page.getByRole("button", { name: "10:00 AM" }).click();
  await page.getByLabel("Message (optional)").fill("Coming with my parents");
  await page.screenshot({ path: `${SHOTS}/visits-form.png`, fullPage: false });
  await page.click("text=Request Visit");
  await check("visit requested", (await swal()).includes("Visit requested"));
  await swalOk();
  await page.locator(".dh-visit-booked").waitFor();
  await check("the page shows the pending visit", (await page.locator(".dh-visit-booked").innerText()).includes("Pending") && await page.isVisible("text=at 10:00 AM"));

  await page.click("nav >> text=Visits");
  await page.waitForURL(`${WEB}/user-visits`);
  await page.waitForSelector("tbody tr");
  await check("My Visits lists the visit", (await page.textContent("tbody")).includes("Garden Villa") && (await page.textContent("tbody")).includes("10:00 AM"));
  await logout();

  // --- Admin confirms it
  await login("admin@test.com", "TestAdmin123");
  await page.waitForURL(`${WEB}/admin-dashboard`);
  const card = page.locator(".amenity-card", { hasText: "Visits to Confirm" });
  await card.waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll(".amenity-card")].some((el) => el.textContent.includes("Visits to Confirm") && el.textContent.includes("2")));
  await check("dashboard counts the visits to confirm", true);
  await page.click("nav >> text=Visits");
  await page.waitForURL(`${WEB}/admin-visits`);
  await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 2);
  const rows = await page.locator("tbody tr").allInnerTexts();
  await check("pending visits soonest first, with the visitor", rows[0].includes("Alice") && rows[0].includes("10:00 AM") && rows[0].includes("Coming with my parents") && rows[1].includes("Bob"), rows.join("\n"));
  await page.locator("tbody tr", { hasText: "Alice" }).getByRole("button", { name: "Confirm" }).click();
  await page.waitForSelector(".swal2-textarea");
  await page.fill(".swal2-textarea", "Ask for Ravi at the gate");
  await page.click(".swal2-confirm");
  await page.waitForFunction(() => document.querySelector(".swal2-html-container")?.textContent.includes("Visit confirmed"));
  await check("admin confirms the visit", true);
  await swalOk();
  await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
  await check("it leaves the pending list", (await page.textContent("tbody")).includes("Bob"));
  await page.getByRole("button", { name: "Confirmed" }).click();
  await page.locator("tbody tr", { hasText: "Alice" }).waitFor();
  await check("it shows under Confirmed with the note", (await page.textContent("tbody")).includes("Ask for Ravi at the gate"));
  await page.screenshot({ path: `${SHOTS}/visits-admin.png`, fullPage: true });
  await logout();

  // --- User sees the confirmation and cancels
  await login("alice@test.com", "pass-word-1");
  await page.goto(`${WEB}/property/${villa._id}`);
  await page.locator(".dh-visit-booked").waitFor();
  await check("user sees the confirmed visit and the note", (await page.locator(".dh-visit-booked").innerText()).includes("Confirmed") && await page.isVisible("text=Ask for Ravi at the gate"));
  await page.getByRole("button", { name: "Cancel Visit" }).click();
  await swal();
  await page.click(".swal2-confirm");
  await page.waitForFunction(() => document.querySelector(".swal2-html-container")?.textContent.includes("Visit cancelled"));
  await swalOk();
  await page.getByLabel("Day", { exact: true }).waitFor();
  await check("after cancelling, the booking form is back", true);

  // --- Rentals get no EMI calculator
  const rental = (await apiCall("POST", "/api/add-property", { token: adminToken, form: { title: "Town Flat", price: "900", listingType: "rent", description: "x", location: "Pune", pic: image() } })).data;
  await page.goto(`${WEB}/property/${rental._id}`);
  await page.waitForSelector("h1:has-text('Town Flat')");
  await page.getByLabel("Day", { exact: true }).waitFor();
  await check("a rental has the visit form but no EMI calculator", (await page.getByTestId("emi-amount").count()) === 0);
  await check("a property without extra photos has no thumbnails", (await page.locator(".dh-gallery-thumb").count()) === 0 && (await page.locator(".dh-gallery-count").count()) === 0);

  // --- Phone width: everything stacks without sideways scrolling
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB}/property/${villa._id}`);
  await page.getByTestId("emi-amount").waitFor();
  await page.getByLabel("Day", { exact: true }).fill(tomorrow);
  await page.getByRole("button", { name: "10:00 AM" }).waitFor();
  await check("no sideways scrolling on a phone", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), await page.evaluate(() => `${document.documentElement.scrollWidth} > ${window.innerWidth}`));
  await page.screenshot({ path: `${SHOTS}/visits-mobile.png`, fullPage: true });

  await check("no unexpected browser console errors", consoleProblems.length === 0, consoleProblems.join("\n"));
});
