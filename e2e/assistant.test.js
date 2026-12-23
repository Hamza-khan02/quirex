import { test } from "node:test";
import path from "node:path";
import { startApp, checker, SHOTS } from "./helpers.js";
import { startFakeClaude, text, callTools, toolResults } from "../Backend/test/fakeClaude.js";

const waitFor = async (condition, ms = 10000) => {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return true;
};

test("AI property assistant chat", async (t) => {
  const check = checker(t);
  // The API server talks to a fake Claude API, so no key or money is needed.
  const fake = await startFakeClaude();
  t.after(() => fake.close());
  const { page, apiCall, image, consoleProblems, WEB } = await startApp(t, "assistant", {
    serverEnv: {
      ASSISTANT_ENABLED: "",
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: fake.url,
      ASSISTANT_RATE_LIMIT_MAX: "1000",
    },
  });
  const admin = (await apiCall("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).data;
  const add = async (fields) =>
    (await apiCall("POST", "/api/add-property", {
      token: admin.token,
      form: { description: "A nice place.", pic: image(), listingType: "rent", propertyType: "flat", bedrooms: "2", ...fields },
    })).data;
  const garden = await add({ title: "Garden Flat", price: "1200", location: "Kothrud, Pune", amenities: ["parking", "garden"] });
  const studio = await add({ title: "Baner Studio", price: "800", location: "Baner, Pune", bedrooms: "1" });
  await add({ title: "Hill House", price: "350000", listingType: "sale", propertyType: "house", location: "Shimla" });

  const launcher = page.locator("button.dh-ai-launcher");
  const panel = page.getByRole("dialog", { name: "Quirex AI property assistant" });
  const box = panel.getByLabel("Your question");
  const botMessages = panel.locator(".dh-ai-msg-bot");
  const answered = () => panel.getByRole("button", { name: "Send" }).waitFor();
  const ask = async (question) => {
    await box.fill(question);
    await box.press("Enter");
  };
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

  // --- Closed: a button in the corner
  await page.goto(WEB);
  await launcher.waitFor();
  await check("Ask AI button shown", (await launcher.innerText()).includes("Ask AI"));
  await launcher.click();
  await panel.waitFor();
  await check("chat opens with a welcome and suggestions", (await panel.innerText()).includes("Hi! I'm Quirex AI") && (await panel.locator(".dh-ai-chip").count()) === 4);
  await check("question box focused", await box.evaluate((el) => el === document.activeElement));
  await check("send is off while the box is empty", await panel.getByRole("button", { name: "Send" }).isDisabled());
  await shot("assistant-welcome");

  // --- A suggestion: Claude searches, then answers with links and cards
  let firstReply = "";
  fake.script(
    () => callTools(["search_properties", { listing_type: "rent", property_type: "flat", max_price: 1500 }]),
    (body) => {
      const found = toolResults(body)[0].data.properties;
      firstReply = [
        `I found **${found.length} flats** for rent under $1,500:`,
        ...found.map((p) => `- [${p.title}](${p.url}) — $${p.price}/month in ${p.location}`),
        "",
        "Want me to check anything else?",
      ].join("\n");
      return text(firstReply);
    }
  );
  await panel.locator(".dh-ai-chip", { hasText: "Flats for rent under $1,500" }).click();
  await check("question shown as the visitor's message", (await panel.locator(".dh-ai-msg-user").first().innerText()) === "Flats for rent under $1,500");
  await answered();
  const reply = botMessages.first();
  await check("the question reached Claude", fake.requests[0]?.body.messages[0]?.content === "Flats for rent under $1,500", JSON.stringify(fake.requests[0]?.body.messages));
  await check("bold text shown", (await reply.locator("strong").first().innerText()) === "2 flats");
  await check("results shown as a list", (await reply.locator("li").count()) === 2);
  const hrefs = await reply.locator("li a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  await check("listing links open property pages (newest first)", JSON.stringify(hrefs) === JSON.stringify([`/property/${studio._id}`, `/property/${garden._id}`]), JSON.stringify(hrefs));
  const cards = reply.locator(".dh-ai-card");
  const gardenCard = cards.filter({ hasText: "Garden Flat" });
  await check("a card for each linked listing", (await cards.count()) === 2 && (await gardenCard.innerText()).includes("$1,200/month") && (await gardenCard.innerText()).includes("Kothrud, Pune"), await reply.innerText());
  await check("card links to the listing", (await gardenCard.getAttribute("href")) === `/property/${garden._id}`);
  await check("card photos load", await gardenCard.locator("img").evaluate((img) => img.complete && img.naturalWidth > 0));
  await shot("assistant-reply");

  // --- A follow-up sends the conversation so far
  fake.script(() => text(`The [Garden Flat](/property/${garden._id}) has a garden.`));
  await ask("Which one has a garden?");
  await answered();
  const sent = fake.requests[0]?.body.messages ?? [];
  await check("follow-up: whole conversation sent as text", sent.length === 3 && sent[1].role === "assistant" && sent[1].content === firstReply && sent[2].content === "Which one has a garden?", JSON.stringify(sent));
  await check("follow-up: answer shown", (await botMessages.nth(1).innerText()).includes("has a garden"));

  // --- Links open the listing; on a computer the chat stays open
  await botMessages.nth(1).getByRole("link", { name: "Garden Flat" }).first().click();
  await page.waitForURL(`${WEB}/property/${garden._id}`);
  await page.waitForSelector("h1:has-text('Garden Flat')");
  await check("chat stays open beside the listing", await panel.isVisible());

  // --- The chat survives a reload (this tab only)
  await page.reload();
  await launcher.click();
  await check("conversation restored after reload", (await panel.locator(".dh-ai-msg-user").count()) === 2 && (await panel.locator(".dh-ai-card").count()) === 3);

  // --- Escape closes it and gives focus back to the button
  await box.press("Escape");
  await panel.waitFor({ state: "detached" });
  await check("Escape closes the chat", await launcher.evaluate((el) => el === document.activeElement));

  // --- Stop a slow answer: the paid request is cancelled
  await launcher.click();
  fake.script(() => ({ hang: true }));
  await ask("A slow question");
  const stop = panel.getByRole("button", { name: "Stop the answer" });
  await stop.waitFor();
  await check("thinking shown while waiting", (await panel.locator(".dh-ai-status").innerText()).includes("Thinking"));
  await waitFor(() => fake.hanging === 1);
  await stop.click();
  await panel.getByText("Stopped.").waitFor();
  await check("stopping cancels the request to Claude", await waitFor(() => fake.cancelled === 1), fake.cancelled);

  // --- Problems are shown in the chat
  fake.script(() => ({ status: 401, errorType: "authentication_error", message: "invalid x-api-key" }));
  await ask("Hello?");
  await panel.locator(".dh-ai-error").waitFor();
  await check("API problem: friendly message", (await panel.locator(".dh-ai-error").innerText()).includes("not set up correctly"));
  fake.script(() => ({ content: [{ type: "text", text: "Half an ans" }], stop_reason: "refusal" }));
  await ask("Write me a poem about cars");
  await answered();
  await check("refusal replaces the partial answer", (await botMessages.last().innerText()).trim() === "Sorry, I can't help with that. Ask me about properties on Quirex instead.", await botMessages.last().innerText());

  // --- New chat
  await panel.getByRole("button", { name: "Start a new chat" }).click();
  await check("new chat: back to the welcome", (await panel.locator(".dh-ai-msg").count()) === 0 && (await panel.locator(".dh-ai-chip").count()) === 4);
  await panel.getByRole("button", { name: "Close the assistant" }).click();

  // --- Not on admin pages
  await page.evaluate(({ token, user }) => {
    localStorage.setItem("token", token);
    localStorage.setItem("userInfo", JSON.stringify(user));
  }, admin);
  await page.goto(`${WEB}/admin-dashboard`);
  await page.waitForSelector("h1, h2");
  await page.waitForTimeout(500);
  await check("hidden on admin pages", (await launcher.count()) === 0);
  await page.evaluate(() => localStorage.clear());

  // --- Hidden when the server has no assistant
  await page.route("**/api/assistant/status", (route) =>
    route.fulfill({ json: { code: 200, message: "OK", data: { enabled: false } } })
  );
  await Promise.all([page.waitForResponse("**/api/assistant/status"), page.goto(WEB)]);
  await page.waitForTimeout(300);
  await check("hidden when the server has it off", (await launcher.count()) === 0);
  await page.unroute("**/api/assistant/status");

  // --- Phone: full screen, and following a link shows the page
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate((id) => localStorage.setItem("compareList", JSON.stringify([id])), studio._id);
  await page.goto(`${WEB}/property`);
  await launcher.waitFor();
  const bar = await page.locator(".dh-compare-bar").boundingBox();
  const button = await launcher.boundingBox();
  await check("button sits above the compare bar", bar && button && button.y + button.height <= bar.y, JSON.stringify({ bar, button }));
  await launcher.click();
  const area = await panel.boundingBox();
  await check("chat fills a phone screen", area.x === 0 && area.y === 0 && area.width === 390 && area.height === 844, JSON.stringify(area));
  fake.script(() => text(`Try the [Baner Studio](/property/${studio._id}).`));
  await ask("Something cheap?");
  await answered();
  await shot("assistant-mobile");
  await botMessages.last().getByRole("link", { name: "Baner Studio" }).first().click();
  await page.waitForURL(`${WEB}/property/${studio._id}`);
  await check("on a phone the chat closes to show the listing", (await panel.count()) === 0);

  await check("no console errors", consoleProblems.length === 0, consoleProblems.join("\n"));
});
