// Forgot password with an emailed link, the emails users get about their
// visits, and typing a property's price in rupees. Emails go to the fake mail
// server that startApp runs (helpers.js); prices use $1 = ₹90.
import { test } from "node:test";
import { startApp, checker, SHOTS, IMAGE_PATH } from "./helpers.js";

const tomorrow = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);

test("forgot password by email, visit emails, and prices typed in rupees", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB, mail } = await startApp(t, "password-email");
  // Answers that failed, to tell the expected ones from the rest.
  const failed = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`);
  });
  const flat = (text) => text.replace(/\s+/g, " ").trim();
  const swal = async () => {
    await page.waitForSelector(".swal2-popup", { state: "visible", timeout: 20000 });
    return (await page.textContent(".swal2-popup")) || "";
  };
  const swalOk = async () => {
    await page.click(".swal2-confirm");
    await page.waitForSelector(".swal2-container", { state: "detached", timeout: 20000 });
  };
  const login = async (email, password) => {
    await page.goto(`${WEB}/login`);
    await page.fill("#login-email", email);
    await page.fill("#login-password", password);
    await page.click('form input[type="submit"]');
    const text = await swal();
    await swalOk();
    return text;
  };
  // An email as a mail program would show it, in a blank tab of its own.
  const showEmail = async (email, file) => {
    const tab = await page.context().newPage();
    await tab.setContent(email.html);
    await tab.screenshot({ path: `${SHOTS}/${file}`, fullPage: true });
    await tab.close();
  };

  await apiCall("POST", "/api/user-register", {
    form: { name: "Asha Rao", email: "asha@test.com", password: "pass-word-1", contact: "9", address: "Pune", profile: image() },
  });

  // ------------------------------------------------------------ forgot
  await page.goto(`${WEB}/login`);
  await page.fill("#login-email", "asha@test.com");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.waitForURL(`${WEB}/forgot-password`);
  await check("forgot: the email typed on the login page comes along", (await page.inputValue("#forgot-email")) === "asha@test.com");
  await page.fill("#forgot-email", "asha@");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await check("forgot: a bad email is caught", (await page.locator("#forgot-email-error").innerText()) === "Enter a valid email address.");
  await page.fill("#forgot-email", "asha@test.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await page.getByRole("heading", { name: "Check your email" }).waitFor();
  await check("forgot: says the link is on its way", flat(await page.locator(".dh-auth-done").innerText()).includes("If an account uses asha@test.com, we've sent it a link"));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".dh-auth-card").screenshot({ path: `${SHOTS}/password-forgot-sent.png` });

  const resetMail = await mail.waitFor((m) => m.to.includes("asha@test.com"));
  const link = /http:\/\/localhost:\d+\/reset-password#token=[A-Za-z0-9_-]{43}/.exec(resetMail.text)?.[0];
  await check("email: a link to this site's reset page", Boolean(link) && link.startsWith(`${WEB}/`), resetMail.text);
  await showEmail(resetMail, "email-password-reset.png");

  // ------------------------------------------------------------- reset
  await page.goto(link);
  await page.waitForSelector("#reset-password");
  await page.waitForFunction(() => !window.location.hash);
  await check("reset: the token leaves the address bar", page.url() === `${WEB}/reset-password`, page.url());
  await page.fill("#reset-password", "new-pass-123");
  await page.fill("#reset-confirm", "new-pass-999");
  await page.getByRole("button", { name: "Save new password" }).click();
  await check("reset: the two passwords must match", (await page.locator("#reset-confirm-error").innerText()) === "The two passwords don't match.");
  await page.fill("#reset-confirm", "new-pass-123");
  await page.locator(".dh-auth-card").screenshot({ path: `${SHOTS}/password-reset-form.png` });
  await page.getByRole("button", { name: "Save new password" }).click();
  await page.getByRole("heading", { name: "Password changed" }).waitFor();
  await check("reset: done", true);
  const changed = await mail.waitFor((m) => m.to.includes("asha@test.com") && m.subject === "Your Dream House password was changed");
  await check("reset: an email says the password was changed", changed.text.includes("logged out"));

  await page.getByRole("link", { name: "Log in", exact: true }).first().click();
  await page.waitForURL(`${WEB}/login`);
  await check("login: the old password no longer works", (await login("asha@test.com", "pass-word-1")).includes("Invalid credentials"));
  await check("login: the new password works", (await login("asha@test.com", "new-pass-123")).includes("Login successful"));
  const ashaToken = await page.evaluate(() => localStorage.getItem("token"));
  await page.evaluate(() => localStorage.clear());

  await page.goto(link);
  await page.waitForSelector("#reset-password");
  await page.fill("#reset-password", "again-pass-1");
  await page.fill("#reset-confirm", "again-pass-1");
  await page.getByRole("button", { name: "Save new password" }).click();
  await page.getByRole("heading", { name: "This link doesn't work" }).waitFor();
  await check("reset: a used link says so and offers a new one", flat(await page.locator(".dh-auth-done").innerText()).includes("expired or was already used") && (await page.getByRole("link", { name: "Ask for a new link" }).count()) === 1);
  await page.goto(`${WEB}/reset-password`);
  await check("reset: a link without its token says so", flat(await page.locator(".dh-auth-done").innerText()).includes("This link is incomplete"));

  // ---------------------------------------------------------- visit emails
  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  const lake = (
    await apiCall("POST", "/api/add-property", {
      token: adminToken,
      form: { title: "Lake View", price: "250000", description: "By the lake.", pic: image(), state: "Maharashtra", city: "Pune", location: "Pashan", pincode: "411021" },
    })
  ).data;
  await apiCall("POST", "/api/visit-request", { token: ashaToken, json: { propertyId: lake._id, date: tomorrow(), slot: "11:00", message: "Coming with my parents." } });
  const adminVisitMail = await mail.waitFor((m) => m.to.includes("admin@test.com") && m.subject.startsWith("New visit request: Lake View"));
  await check(
    "admin email: a new visit, with the visitor and their message",
    adminVisitMail.text.includes("Visitor: Asha Rao") && adminVisitMail.text.includes("Coming with my parents.") && adminVisitMail.text.includes(`${WEB}/admin-visits`),
    adminVisitMail.text
  );
  await showEmail(adminVisitMail, "email-admin-new-visit.png");
  await login("admin@test.com", "TestAdmin123");
  await page.goto(`${WEB}/admin-visits`);
  await page.locator("tbody tr", { hasText: "Lake View" }).getByRole("button", { name: "Confirm" }).click();
  await page.waitForSelector(".swal2-textarea");
  await page.fill(".swal2-textarea", "Ask for Ravi at the gate.");
  await page.click(".swal2-confirm");
  await check("admin: the visit is confirmed", (await swal()).includes("Visit confirmed."));
  await swalOk();
  const visitMail = await mail.waitFor((m) => m.to.includes("asha@test.com") && m.subject.startsWith("Visit confirmed"));
  await check(
    "visit email: the property, price, time and the admin's note",
    visitMail.text.includes("Property: Lake View") && visitMail.text.includes("Price: $250,000 (≈ ₹2.25 Cr)") && visitMail.text.includes("Time: 11:00") && visitMail.text.includes("Ask for Ravi at the gate."),
    visitMail.text
  );
  await showEmail(visitMail, "email-visit-confirmed.png");

  // ------------------------------------------------------- price in rupees
  await page.goto(`${WEB}/admin-add`);
  await page.waitForSelector("#pf-price");
  await page.locator('label[for="pf-currency-inr"]').click();
  await page.waitForSelector("#pf-price-rupees");
  await page.selectOption("#pf-listingType", "rent");
  await check("form: the label says rupees", flat(await page.locator('label[for="pf-price-rupees"]').innerText()) === "Monthly Rent (₹)");
  await page.fill("#pf-price-rupees", "45,000");
  await check("form: rent typed in rupees, in dollars", flat(await page.locator("#pf-price-inr").innerText()) === "₹45,000/month = $500/month at $1 = ₹90", await page.locator("#pf-price-inr").innerText());
  await page.selectOption("#pf-listingType", "sale");
  await page.fill("#pf-price-rupees", "85,00,000");
  await check("form: a sale price in lakhs, in dollars", flat(await page.locator("#pf-price-inr").innerText()) === "₹85,00,000 (₹85 L) = $94,444.44 at $1 = ₹90", await page.locator("#pf-price-inr").innerText());
  await page.fill("#pf-title", "Rupee Villa");
  await page.selectOption("#pf-state", "Maharashtra");
  await page.locator('#pf-city option[value="Pune"]').waitFor({ state: "attached" });
  await page.selectOption("#pf-city", "Pune");
  await page.fill("#pf-location", "Aundh");
  await page.fill("#pf-description", "A villa priced in rupees.");
  await page.setInputFiles("#pf-pic", IMAGE_PATH);
  const priceColumn = page.locator(".col-md-4", { has: page.locator("#pf-price-rupees") });
  await priceColumn.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await priceColumn.screenshot({ path: `${SHOTS}/price-in-rupees.png` });
  await page.click('form input[type="submit"]');
  await check("form: saved", (await swal()).includes("added"));
  await swalOk();
  const villa = (await apiCall("GET", "/api/property-list?q=Rupee%20Villa")).data.items[0];
  await check("form: saved in dollars", villa?.price === 94444.44, JSON.stringify(villa?.price));

  await page.goto(`${WEB}/property/${villa._id}`);
  await page.waitForSelector(".dh-detail-price .dh-inr");
  const priceBox = flat(await page.locator(".dh-detail-price").innerText());
  await check("the page shows the dollars and the rupees as typed", priceBox.includes("$94,444.44") && priceBox.includes("≈ ₹85 L"), priceBox);

  await page.goto(`${WEB}/admin-add`);
  await page.waitForSelector("#pf-price-rupees");
  await check("form: rupees stay chosen next time", await page.locator("#pf-price").isHidden());
  await page.goto(`${WEB}/admin-edit/${villa._id}`);
  await page.waitForFunction(() => document.querySelector("#pf-price-rupees")?.value === "85,00,000");
  await check("edit: the saved price in rupees", true);
  await page.locator('label[for="pf-currency-usd"]').click();
  await check("edit: back in dollars", (await page.inputValue("#pf-price")) === "94444.44", await page.inputValue("#pf-price"));

  // ------------------------------------------------------------- phone
  await page.evaluate(() => localStorage.clear());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB}/login`);
  await check("phone: the forgot link fits", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.locator(".dh-auth-form").screenshot({ path: `${SHOTS}/password-login-mobile.png` });

  // Expected: the old password refused, and the used link.
  const expected = ["401 POST /api/login", "400 POST /api/reset-password"];
  await check("only the expected requests failed", failed.every((line) => expected.includes(line)), failed.join("\n"));
  const unexpected = consoleProblems.filter((message) => !/status of (401|400)/.test(message));
  await check("no console errors", unexpected.length === 0, unexpected.join("\n"));
});
