// Owners and agents: signing up as an agent, the admin verifying them and
// listing a property under their name, and a buyer calling or messaging them
// from the property's page. Emails go to the fake mail server that startApp
// runs (helpers.js).
import { test } from "node:test";
import { startApp, checker, SHOTS, IMAGE_PATH } from "./helpers.js";

test("owners and agents: verified badge, phone number and messages", async (t) => {
  const check = checker(t);
  const { page, apiCall, image, consoleProblems, WEB, mail } = await startApp(t, "owners-agents");
  const flat = (text) => (text || "").replace(/\s+/g, " ").trim();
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
  const logout = async () => {
    await page.click("text=Logout");
    await page.waitForURL(`${WEB}/login`);
  };

  const adminToken = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data.token;
  await apiCall("POST", "/api/user-register", {
    form: { name: "Alice Mehta", email: "alice@test.com", password: "pass-word-1", contact: "98333 33333", address: "Pune", profile: image() },
  });
  const villa = (
    await apiCall("POST", "/api/add-property", {
      token: adminToken,
      form: { title: "Sunrise Villa", price: "250000", description: "A bright villa", location: "Baner", state: "Maharashtra", city: "Pune", pic: image() },
    })
  ).data;

  // ------------------------------------------------- signing up as an agent
  await page.goto(`${WEB}/register`);
  await check("sign-up offers buyer, owner and agent", (await page.locator(".dh-account-type").count()) === 3);
  await check("agent fields are hidden for buyers", (await page.locator("#reg-agency").count()) === 0);
  await page.check("#reg-type-agent");
  await page.fill("#reg-name", "Arjun Agent");
  await page.fill("#reg-email", "arjun@test.com");
  await page.fill("#reg-contact", "98222 22222");
  await page.fill("#reg-password", "pass-word-1");
  await page.fill("#reg-address", "Koregaon Park, Pune");
  await page.setInputFiles("#reg-profile", IMAGE_PATH);
  await page.fill("#reg-agency", "Sunrise Realty");
  await page.fill("#reg-rera", "A51700012345");
  await page.screenshot({ path: `${SHOTS}/agents-register.png`, fullPage: true });
  await page.click('form input[type="submit"]');
  let text = await swal();
  await check("registered as an agent", text.includes("Registered as an agent"), text);
  await swalOk();
  await page.waitForURL(`${WEB}/login`);

  await check("the agent logs in", (await login("arjun@test.com", "pass-word-1")).includes("Login successful"));
  await page.waitForURL(`${WEB}/my-listings`);
  await page.getByText("Waiting for verification.").waitFor();
  await check("the agent lands on My Listings, not verified yet", true);
  await check("with nothing listed yet", (await page.getByText("No properties are listed under your name yet.").count()) === 1);
  const navText = flat(await page.textContent(".dh-nav"));
  await check("the agent's menu", navText.includes("My Listings") && navText.includes("Messages") && !navText.includes("Wishlist"), navText);
  await logout();

  // ------------------------------------- the admin verifies and lists for them
  await login("admin@test.com", "TestAdmin123");
  await page.waitForURL(`${WEB}/admin-dashboard`);
  const usersCard = page.locator(".amenity-card", { hasText: "Users" });
  await page.waitForFunction(() => [...document.querySelectorAll(".amenity-card")].some((card) => card.textContent.includes("1 to verify")));
  await check("dashboard: one owner or agent to verify", flat(await usersCard.textContent()).includes("1 to verify"));
  await usersCard.click();
  await page.waitForURL(`${WEB}/admin-user?show=unverified`);
  const agentRow = page.locator("tr", { hasText: "arjun@test.com" });
  await agentRow.waitFor();
  await check("the To verify list shows only the agent", (await page.locator("tbody tr").count()) === 1 && flat(await agentRow.textContent()).includes("Sunrise Realty"));
  await page.screenshot({ path: `${SHOTS}/agents-admin-users.png`, fullPage: true });
  await agentRow.getByRole("button", { name: "Verify" }).click();
  text = await swal();
  await check("verifying asks first", text.includes("RERA number"), text);
  await page.click(".swal2-confirm");
  await page.waitForFunction(() => document.querySelector(".swal2-html-container")?.textContent.includes("is verified"));
  await swalOk();
  await page.getByRole("button", { name: "Everyone" }).click();
  await page.locator("tr", { hasText: "arjun@test.com" }).locator(".dh-verified").waitFor();
  await check("the agent shows as verified", true);
  const verifiedMail = await mail.waitFor((m) => m.to.includes("arjun@test.com") && m.subject === "Your Dream House account is verified");
  await check("the agent is emailed", verifiedMail.text.includes("Verified agent"), verifiedMail.text);

  await page.goto(`${WEB}/admin-edit/${villa._id}`);
  const listedBy = page.locator("#pf-listedBy:not([disabled])");
  await listedBy.waitFor();
  await check("the property is the team's at first", (await listedBy.inputValue()) === "");
  const agentOption = flat(await listedBy.locator("option", { hasText: "Arjun Agent" }).textContent());
  await check("the agent is a choice, marked verified", agentOption === "Arjun Agent (Agent, Sunrise Realty, verified)", agentOption);
  await listedBy.selectOption({ label: agentOption });
  await page.click('form input[type="submit"]');
  text = await swal();
  await check("saved", text.includes("Property updated successfully"), text);
  await swalOk();
  await page.goto(`${WEB}/admin-edit/${villa._id}`);
  await page.locator("#pf-listedBy:not([disabled])").waitFor();
  await check("the form keeps the agent", (await page.locator("#pf-listedBy").inputValue()) !== "");
  await logout();

  // ---------------------------------------------------- what a visitor sees
  await page.goto(`${WEB}/property`);
  const card = page.locator(".dh-pcard", { hasText: "Sunrise Villa" });
  await card.locator(".dh-pcard-lister").waitFor();
  await check("the card says who lists it", flat(await card.locator(".dh-pcard-lister").textContent()) === "Verified Agent · Arjun Agent");

  await page.goto(`${WEB}/property/${villa._id}`);
  const lister = page.locator(".dh-lister");
  await lister.getByText("Arjun Agent").waitFor();
  const listerText = flat(await lister.textContent());
  await check("listed by the agent, verified", listerText.includes("Verified") && listerText.includes("Agent · Sunrise Realty") && listerText.includes("RERA No. A51700012345"), listerText);
  await check("visitors are asked to log in for the phone number", (await lister.getByRole("link", { name: "Log in to see the phone number" }).count()) === 1 && (await lister.locator('a[href^="tel:"]').count()) === 0);
  await check("no team enquiry button on an agent's property", (await page.getByRole("link", { name: "Enquire About This Property" }).count()) === 0);
  await check("the message form asks visitors to log in", (await page.locator("#contact-lister").getByRole("link", { name: "Login to Message" }).count()) === 1);
  await page.getByRole("button", { name: "Add to Compare" }).click();
  await page.goto(`${WEB}/compare`);
  const listedRow = page.locator("tbody tr").filter({ has: page.getByRole("rowheader", { name: "Listed by", exact: true }) });
  await listedRow.waitFor();
  const listedCell = flat(await listedRow.locator("td").first().innerText());
  await check("compare: who lists it", listedCell === "Arjun Agent (Verified Agent)", listedCell);
  // Empty the list again, so its bar doesn't cover the pages after this.
  await page.click("text=Clear All");
  await page.locator("text=Nothing to compare yet").waitFor();

  // ------------------------------------------------ a buyer gets in touch
  await login("alice@test.com", "pass-word-1");
  await page.goto(`${WEB}/property/${villa._id}`);
  const call = page.locator('.dh-lister a[href^="tel:"]');
  await call.waitFor();
  await check("logged in, the phone number shows", (await call.getAttribute("href")) === "tel:9822222222" && flat(await call.textContent()) === "98222 22222");
  const whatsapp = await page.locator('.dh-lister a[href^="https://wa.me/"]').getAttribute("href");
  await check("WhatsApp with the country code and a first message", whatsapp.startsWith("https://wa.me/919822222222?text=") && decodeURIComponent(whatsapp).includes('"Sunrise Villa"'), whatsapp);
  const box = page.locator("#contact-lister textarea");
  await check("the message is ready to send", (await box.inputValue()).includes("Sunrise Villa"));
  await page.screenshot({ path: `${SHOTS}/agents-property.png`, fullPage: true });
  await box.fill("Is the price negotiable? I could visit on Sunday.");
  await page.locator("#contact-lister").getByRole("button", { name: "Send Message" }).click();
  text = await swal();
  await check("message sent", text.includes("Message sent to Arjun Agent"), text);
  await swalOk();
  await check("the form is cleared", (await box.inputValue()) === "");
  const message = await mail.waitFor((m) => m.to.includes("arjun@test.com") && m.subject.startsWith("New message about Sunrise Villa"));
  await check("the agent gets it by email, with alice's details", message.text.includes("Is the price negotiable?") && message.text.includes("98333 33333") && message.headers["reply-to"]?.includes("alice@test.com"), message.text);

  // Phone width: the side panel and the forms stack without sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.locator(".dh-lister").waitFor();
  await check("no sideways scrolling on a phone", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: `${SHOTS}/agents-property-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1366, height: 900 });
  await logout();

  // ------------------------------------------------ the agent's side
  await login("arjun@test.com", "pass-word-1");
  await page.waitForURL(`${WEB}/my-listings`);
  const listing = page.locator(".dh-pcard", { hasText: "Sunrise Villa" });
  await listing.waitFor();
  await check("My Listings: verified now", (await page.getByText("Your account is verified.").count()) === 1);
  await check("My Listings: one new message", flat(await listing.locator(".dh-listing-stats").textContent()) === "1 message1 new");
  await page.screenshot({ path: `${SHOTS}/agents-my-listings.png`, fullPage: true });
  await check("no wishlist heart for agents", (await page.locator(".wishlist-button").count()) === 0);
  await listing.getByRole("link", { name: /message/ }).click();
  await page.waitForURL(`${WEB}/my-messages`);
  const row = page.locator("tbody tr", { hasText: "Alice Mehta" });
  await row.waitFor();
  const rowText = flat(await row.textContent());
  await check("Messages: alice's message with her details", rowText.includes("Is the price negotiable?") && rowText.includes("alice@test.com") && rowText.includes("98333 33333") && rowText.includes("New"), rowText);
  const reply = await row.getByRole("link", { name: "Reply" }).getAttribute("href");
  await check("Reply opens an email to alice", reply.startsWith("mailto:alice@test.com?subject=") && decodeURIComponent(reply).includes("Re: Sunrise Villa"), reply);
  await page.screenshot({ path: `${SHOTS}/agents-messages.png`, fullPage: true });
  await row.getByRole("button", { name: "Mark read" }).click();
  await row.getByText("Read", { exact: true }).waitFor();
  await check("marked read", true);

  await page.goto(`${WEB}/property/${villa._id}`);
  await page.locator(".dh-lister").waitFor();
  await check("on their own property: a note, not a call button", (await page.getByText("This is your listing.").count()) === 1 && (await page.locator('.dh-lister a[href^="tel:"]').count()) === 0);
  await check("agents get no visit booking or message form", (await page.locator("#contact-lister").count()) === 0 && (await page.getByText("Book a Site Visit").count()) === 0);

  await page.goto(`${WEB}/my-profile`);
  await page.locator("#pf-agency").waitFor();
  await check("profile: agency and RERA number to edit", (await page.locator("#pf-agency").inputValue()) === "Sunrise Realty" && (await page.locator("#pf-rera").inputValue()) === "A51700012345");
  await check("profile: shows the badge", (await page.locator(".dh-profile-card .dh-verified").count()) === 1);
  await page.goto(`${WEB}/user-wishlist`);
  await page.waitForURL(`${WEB}/my-listings`);
  await check("buyer pages send agents to their own", true);

  await check("no unexpected browser console errors", consoleProblems.length === 0, consoleProblems.join("\n"));
});
