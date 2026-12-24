// AI Home Planner: the page's form (and the login it needs, with the form
// kept across it), a plan from a fake Claude API drawn in 2D and 3D with
// its rooms, costs, interior ideas and Vastu tips, its downloads, waiting
// and cancelling, errors, the card on land and flat listings, the page when
// the AI is off, and the page on a phone.
import { test } from "node:test";
import fs from "node:fs";
import { startApp, checker, SHOTS, IMAGE_PATH, ADMIN } from "./helpers.js";
import { startFakeClaude, text } from "../Backend/test/fakeClaude.js";
import { flatPlan, goodPlan } from "../Backend/test/planFixture.js";

test("AI Home Planner: a furnished plan for a plot, in 2D and 3D", async (t) => {
  const check = checker(t);
  const fake = await startFakeClaude();
  t.after(() => fake.close());
  const { page, apiCall, image, consoleProblems, WEB } = await startApp(t, "planner", {
    serverEnv: { ASSISTANT_ENABLED: "", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url, PLANNER_RATE_LIMIT_MAX: "1000" },
    // Without a GPU, the browser draws the 3D view (WebGL) in software only when allowed to.
    browserArgs: ["--enable-unsafe-swiftshader"],
  });
  const flat = (value) => (value || "").replace(/\s+/g, " ").trim();
  const json = (value) => JSON.stringify(value);
  // The sticky navbar would cover parts of the screenshots.
  const HIDE_NAV = ".dh-nav-wrap { visibility: hidden !important; }";
  const waitFor = async (condition, ms = 10000) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      if (await condition()) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  };
  const TITLE = "4 BHK east-facing home on a 30 x 40 plot";
  // Screenshots with nothing hovered, transitions finished and the page painted.
  const settle = async () => {
    await page.mouse.move(0, 0);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const pageShot = async (name) => {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await settle();
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true, animations: "disabled" });
  };
  const shot = async (locator, name, style) => {
    await settle();
    await locator.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled", style });
  };
  // Whether two elements' boxes overlap on the screen.
  const apart = async (a, b) => {
    const [p, q] = [await a.boundingBox(), await b.boundingBox()];
    return p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y;
  };
  // The navbar on one line, its buttons inside it, and no sideways scrolling.
  const navFits = () =>
    page.evaluate(() => {
      const nav = document.querySelector(".dh-nav").getBoundingClientRect();
      const actions = document.querySelector(".dh-nav-actions").getBoundingClientRect();
      return nav.height < 72 && actions.right <= nav.right && document.documentElement.scrollWidth <= window.innerWidth;
    });

  // A plot of land, a flat and a house, and a buyer's account.
  const admin = (await apiCall("POST", "/api/login", { json: ADMIN })).data;
  const add = async (fields) =>
    (await apiCall("POST", "/api/add-property", {
      token: admin.token,
      form: {
        description: "Ready to move.", pic: image(), listingType: "sale", price: "100000",
        state: "Maharashtra", city: "Pune", location: "Baner", ...fields,
      },
    })).data;
  const plot = await add({ title: "Corner Plot", propertyType: "land", area: "1200", bedrooms: "0", bathrooms: "0" });
  const flatListing = await add({ title: "Lake View Flat", propertyType: "flat", area: "1000", bedrooms: "2", bathrooms: "2" });
  const house = await add({ title: "Garden House", propertyType: "house", area: "2000", bedrooms: "3", bathrooms: "2" });
  await apiCall("POST", "/api/user-register", {
    form: { name: "Alice Mehta", email: "alice@test.com", password: "pass-word-1", contact: "98333 33333", address: "Pune", profile: image() },
  });
  await check("listings and a buyer added", [plot, flatListing, house].every((p) => p?._id), json(plot));

  // ------------------------------------------------- a visitor finds it
  await page.goto(`${WEB}/`);
  await page.locator(".dh-nav").getByRole("link", { name: "AI Planner" }).click();
  await page.waitForURL(`${WEB}/home-planner`);
  // The router draws the new page just after the address changes.
  const plannerHeading = page.getByRole("heading", { level: 1, name: "Design your future home" });
  await check("navbar: AI Planner opens the planner", await plannerHeading.waitFor({ timeout: 15000 }).then(() => true, () => false));
  await check("footer: links to the planner", (await page.locator(".footer a[href='/home-planner']").innerText()) === "AI Home Planner");
  const kind = (value) => page.locator(`input[name=kind][value=${value}]`);
  await check(
    "form: an empty plot, 30 x 40 ft, by default",
    (await kind("plot").isChecked()) && (await page.locator("#plan-width").inputValue()) === "30" && (await page.locator("#plan-depth").inputValue()) === "40"
  );
  await check("form: the area as you type", flat(await page.locator("#plan-size-note").innerText()) === "1,200 sq ft. 12 to 150 ft a side, up to 15,000 sq ft.", await page.locator("#plan-size-note").innerText());
  await check("form: the road side for a plot", (await page.getByText("Which side is the road on?").count()) === 1);
  await check("form: the budget's rates", flat(await page.locator(".dh-planner-field", { hasText: "Budget" }).innerText()).includes("About ₹1,800–2,300 per sq ft to build and ₹1,000–1,500 for interiors."));
  await check("form: a visitor is asked to log in", (await page.getByRole("link", { name: "Log in to design your home" }).count()) === 1 && (await page.getByRole("button", { name: "Design my home" }).count()) === 0);
  await pageShot("planner-form");
  await page.setViewportSize({ width: 992, height: 768 });
  await check("992 px: a visitor's navbar fits on one line", await navFits(), json(await page.locator(".dh-nav").boundingBox()));
  await page.setViewportSize({ width: 1366, height: 900 });

  // What the visitor types is still there after logging in.
  await page.selectOption("#plan-bedrooms", "4");
  await page.selectOption("#plan-bathrooms", "4");
  await page.fill("#plan-notes", "Parents need a bedroom on the ground floor.");
  await check("notes: counted", (await page.locator(".dh-planner-count").innerText()) === "43/300");
  await page.getByRole("link", { name: "Log in to design your home" }).click();
  await page.waitForURL(`${WEB}/login`);
  await page.fill('[name="email"]', "alice@test.com");
  await page.fill('[name="password"]', "pass-word-1");
  await page.click('form input[type="submit"]');
  await page.waitForURL(`${WEB}/home-planner`);
  await page.locator(".swal2-confirm").click();
  await check("login: back to the planner", true);
  await check(
    "login: the form kept what was typed",
    (await page.locator("#plan-bedrooms").inputValue()) === "4" &&
      (await page.locator("#plan-bathrooms").inputValue()) === "4" &&
      (await page.locator("#plan-notes").inputValue()) === "Parents need a bedroom on the ground floor."
  );
  const design = page.getByRole("button", { name: "Design my home" });
  await check("login: now the button designs", await design.isEnabled());
  await check("navbar: the planner link for a buyer", (await page.locator(".dh-nav a.active").innerText()) === "AI Planner");

  // ------------------------------------------------- mistakes and waiting
  await page.fill("#plan-width", "5");
  await design.click();
  const error = page.locator(".dh-planner-error");
  await check("size: checked before asking the AI", flat(await error.innerText()) === "Width and depth must be 12 to 150 feet." && fake.requests.length === 0, await error.innerText());
  await check("size: the width is marked and focused", (await page.locator("#plan-width").getAttribute("aria-invalid")) === "true" && (await page.evaluate(() => document.activeElement?.id)) === "plan-width");
  await page.fill("#plan-width", "30");

  fake.script(() => ({ content: [], stop_reason: "refusal" }));
  await design.click();
  await page.waitForFunction(() => document.querySelector(".dh-planner-error")?.textContent.includes("declined"));
  await check("refusal: the reason is shown", flat(await error.innerText()) === "The AI declined to design this home. Please change the details and try again.", await error.innerText());

  fake.script(() => ({ hang: true }));
  await design.click();
  const busy = page.locator(".dh-planner-busy");
  await busy.waitFor();
  await check("waiting: the old error goes", (await error.count()) === 0);
  await check("waiting: says how long it takes", flat(await busy.innerText()).startsWith("The AI is designing your home… This usually takes one to two minutes."), await busy.innerText());
  await check("waiting: a clock", await waitFor(async () => (await busy.locator(".dh-planner-clock").innerText()) === "0:01", 4000), await busy.locator(".dh-planner-clock").innerText());
  await check("waiting: the form is locked", await page.locator("#plan-width").isDisabled());
  await shot(busy, "planner-busy");
  await busy.getByRole("button", { name: "Cancel" }).click();
  await check("cancel: back to the form, with no error", (await design.isVisible()) && (await error.count()) === 0 && (await page.locator("#plan-width").isEnabled()));
  await check("cancel: the server stops asking the AI", await waitFor(() => fake.cancelled === 1), fake.cancelled);

  // ------------------------------------------------- a photo and the plan
  await page.setInputFiles(".dh-planner-drop input[type=file]", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") });
  await check("photo: only pictures", flat(await page.locator(".dh-planner-field [role=alert]").innerText()) === "Choose a JPG, PNG, WEBP or GIF photo.");
  await page.setInputFiles(".dh-planner-drop input[type=file]", IMAGE_PATH);
  const preview = page.locator(".dh-planner-photo");
  await preview.waitFor();
  await check("photo: a preview with its name", (await preview.locator("strong").innerText()) === "9.png" && (await preview.locator("img").evaluate((img) => img.complete && img.naturalWidth > 0)));
  await shot(preview, "planner-photo");

  fake.script(() => text(json(goodPlan())));
  await design.click();
  const result = page.locator("[data-testid=plan-result]");
  await result.waitFor();
  const content = fake.requests[0]?.body?.messages?.[0]?.content ?? [];
  const facts = content.find((block) => block.type === "text")?.text ?? "";
  await check("request: one, with the photo first", fake.requests.length === 1 && content[0]?.type === "image" && ["image/png", "image/jpeg"].includes(content[0]?.source?.media_type), json(content.map((block) => block.type)));
  await check(
    "request: the form's details",
    facts.startsWith("Design a home for an empty plot.\nSize: 30 ft wide") &&
      facts.includes("Floors: 2 (ground floor, first floor).") &&
      facts.includes("Bedrooms: 4. Bathrooms: 4.") &&
      facts.includes("Also wanted: parking for a car and a puja room.") &&
      facts.includes("Interior style: modern. Budget: standard.") &&
      facts.includes("Vastu: follow it where it fits.") &&
      facts.includes('The visitor\'s notes: "Parents need a bedroom on the ground floor."') &&
      facts.endsWith("The attached photo shows the plot."),
    facts
  );
  await check("result: brought into view", await waitFor(async () => Math.abs((await result.boundingBox()).y - 94) < 30, 4000), json(await result.boundingBox()));
  await check("result: the title", (await result.locator(".dh-plan-title").innerText()) === TITLE);
  const chips = await result.locator(".dh-plan-facts li").allInnerTexts();
  await check("result: the facts", json(chips) === json(["30' × 40' plot", "East facing", "2 floors", "4 BHK", "Modern style", "Vastu"]), json(chips));
  await check("result: the summary", (await result.locator(".dh-plan-summary").innerText()).startsWith("The ground floor keeps the living room"));
  await check("result: no warnings when everything fitted", (await result.locator(".dh-plan-warnings").count()) === 0);

  // The 2D plan
  const svg = result.locator("svg.dh-plan-svg");
  const svgText = async () => (await svg.locator("text").allTextContents()).join(" | ");
  await check("2D: the ground floor's 10 rooms", (await svg.locator("rect[data-room]").count()) === 10);
  const groundText = await svgText();
  await check("2D: names and sizes", ["Living room", "Kitchen", "Car parking", `8'0" × 16'0"`].every((part) => groundText.includes(part)), groundText);
  await check("2D: the overall size", groundText.includes(`30'0"`) && groundText.includes(`40'0"`), groundText);
  await check("2D: the road and the way in", groundText.includes("ROAD · EAST") && groundText.includes("ENTRY"), groundText);
  await check("2D: the word ENTRY clear of the parking's name", await apart(svg.locator(".dh-plan-entry text"), svg.locator("text", { hasText: "Car parking" })));
  await check("2D: north is to the right for an east-facing plot", (await svg.locator("g[transform*='rotate(90)']").count()) === 1);
  await check("2D: a door for each closed room", (await svg.locator(".dh-plan-door").count()) === 8, await svg.locator(".dh-plan-door").count());
  const furniture = svg.locator(".dh-plan-furniture > *");
  const pieces = await furniture.count();
  await check("2D: furnished", pieces > 20, pieces);
  await check("2D: described for screen readers", (await svg.getAttribute("aria-label")).startsWith(`Ground floor of ${TITLE}: Car parking 16'0" × 10'0"`), await svg.getAttribute("aria-label"));
  await page.locator("#plan-furniture").uncheck();
  await check("2D: the furniture can be hidden", (await furniture.count()) === 0);
  await page.locator("#plan-furniture").check();

  const rooms = result.locator("[data-testid=plan-rooms]");
  await check("rooms: one row each", (await rooms.locator("tbody tr").count()) === 10);
  const kitchenRow = flat(await rooms.locator("tbody tr", { hasText: "Kitchen" }).innerText());
  await check("rooms: the kitchen's size and area", kitchenRow === `Kitchen 8'0" × 16'0" 128 sq ft`, kitchenRow);
  await check("rooms: open areas marked", flat(await rooms.locator("tbody tr", { hasText: "Car parking" }).innerText()) === `Car parking (open) 16'0" × 10'0" 160 sq ft`);
  await check("rooms: the floor's built-up area", flat(await rooms.locator("tfoot").innerText()) === "Built-up area of this floor 900 sq ft", await rooms.locator("tfoot").innerText());

  await result.getByRole("tab", { name: "First floor" }).click();
  await check("first floor: its 9 rooms", (await svg.locator("rect[data-room]").count()) === 9 && (await rooms.locator("tbody tr").count()) === 9);
  await check("first floor: its own heading and rooms", (await result.locator("#plan-rooms-title").innerText()) === "Rooms on the first floor" && (await svgText()).includes("Master bedroom"));
  await check("first floor: no way in from the road", (await svg.locator(".dh-plan-entry").count()) === 0);
  await check("first floor: the tab is selected", (await result.getByRole("tab", { name: "First floor" }).getAttribute("aria-selected")) === "true");
  await shot(result.locator(".dh-plan-canvas"), "planner-first-floor", HIDE_NAV);
  await result.getByRole("tab", { name: "Ground floor" }).click();
  await shot(result.locator(".dh-plan-canvas"), "planner-ground-floor", HIDE_NAV);

  // What it costs, interior ideas, Vastu
  const costs = flat(await result.locator("[data-testid=plan-costs]").innerText());
  await check("costs: the areas", costs.includes("Plot area 1,200 sq ft") && costs.includes("Built-up area, all floors 1,800 sq ft"), costs);
  await check("costs: building at the standard rate", costs.includes("Construction ₹1,800–2,300 per sq ft ₹32.4 L – ₹41.4 L"), costs);
  await check("costs: interiors", costs.includes("Interiors and furniture ₹1,000–1,500 per sq ft ₹18 L – ₹27 L"), costs);
  await check("costs: the total, and in dollars", costs.includes("Total, roughly ₹50.4 L – ₹68.4 L ≈ $56,000 – $76,000"), costs);
  const ideas = result.locator(".dh-plan-idea");
  await check("interior: ideas for the main rooms", json(await ideas.locator("h4").allInnerTexts()) === json(["Living room", "Master bedroom", "Kitchen"]));
  await check("interior: named colours, without the broken one", json(await ideas.nth(2).locator(".dh-plan-colours li").allInnerTexts()) === json(["White", "Olive"]));
  const swatch = await ideas.first().locator(".dh-plan-colours i").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  await check("interior: the swatch shows the colour", swatch === "rgb(244, 239, 230)", swatch);
  await check("interior: flooring, furniture and a tip", flat(await ideas.first().innerText()).includes("Flooring: Large matte vitrified tiles Furniture: L-shaped sofa"));
  await check("vastu: the tips", (await result.locator("[data-testid=plan-vastu] li").count()) === 4);
  await check("notes: the AI's notes", flat(await result.innerText()).includes("Check the setbacks your city requires before you finalise the plan."));
  await check("disclaimer: a concept, not a drawing to build from", flat(await result.locator(".dh-plan-disclaimer").innerText()).includes("not an architect-approved or structural drawing"));

  // Downloads
  const [svgDownload] = await Promise.all([page.waitForEvent("download"), result.getByRole("button", { name: "Download SVG" }).click()]);
  const svgFile = fs.readFileSync(await svgDownload.path(), "utf8");
  await check("download: an SVG named after the plan and floor", svgDownload.suggestedFilename() === "4-bhk-east-facing-home-on-a-30-x-40-plot-ground-floor.svg", svgDownload.suggestedFilename());
  await check("download: the drawing, 1600 px tall", svgFile.startsWith("<svg") && svgFile.includes('height="1600"') && svgFile.includes("Living room"), svgFile.slice(0, 300));
  const [pngDownload] = await Promise.all([page.waitForEvent("download"), result.getByRole("button", { name: "Download PNG" }).click()]);
  const png = fs.readFileSync(await pngDownload.path());
  await check("download: a PNG 2400 px tall", pngDownload.suggestedFilename().endsWith("ground-floor.png") && png.readUInt32BE(20) === 2400, `${pngDownload.suggestedFilename()} ${png.length > 24 ? png.readUInt32BE(20) : png.length}`);

  await pageShot("planner-result");

  // ------------------------------------------------- the 3D view
  await result.getByRole("button", { name: "3D view" }).click();
  const view = result.locator("[data-testid=plan-3d]");
  await view.waitFor();
  await page.waitForFunction(() => document.querySelector("[data-testid=plan-3d]")?.dataset.ready === "true", null, { timeout: 30000 });
  const groundMeshes = Number(await view.getAttribute("data-meshes"));
  await check("3D: the ground floor is built", groundMeshes > 100, groundMeshes);
  // A small copy of the picture, to see that something was drawn and when it changes.
  const picture = () =>
    view.locator("canvas").evaluate((canvas) => {
      const copy = document.createElement("canvas");
      copy.width = 96;
      copy.height = 64;
      const context = copy.getContext("2d", { willReadFrequently: true });
      context.drawImage(canvas, 0, 0, copy.width, copy.height);
      const data = context.getImageData(0, 0, copy.width, copy.height).data;
      const colours = new Set();
      for (let i = 0; i < data.length; i += 4) colours.add(`${data[i] >> 3},${data[i + 1] >> 3},${data[i + 2] >> 3}`);
      return { colours: colours.size, pixels: Array.from(data.filter((_, i) => i % 4 === 0)).join(",") };
    });
  const before = await picture();
  await check("3D: drawn, not blank", before.colours > 30, before.colours);
  await check("3D: the 2D-only controls are hidden", (await page.locator("#plan-furniture").count()) === 0 && (await result.getByRole("button", { name: "Download PNG" }).count()) === 0);
  await check("3D: how to move it", flat(await result.locator(".dh-plan-3d-note").innerText()).startsWith("Drag to turn"));
  await shot(view, "planner-3d-ground", HIDE_NAV);
  const box = await view.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 20, { steps: 8 });
  await page.mouse.up();
  await check("3D: dragging turns the house", (await picture()).pixels !== before.pixels);
  await result.getByRole("tab", { name: "First floor" }).click();
  await check("3D: the first floor goes on top", await waitFor(async () => Number(await view.getAttribute("data-meshes")) > groundMeshes + 100), await view.getAttribute("data-meshes"));
  await page.waitForFunction(() => document.querySelector("[data-testid=plan-3d]")?.dataset.ready === "true");
  await shot(view, "planner-3d-first", HIDE_NAV);
  await check("3D: one canvas at a time", (await page.locator("[data-testid=plan-3d] canvas").count()) === 1);
  await result.getByRole("button", { name: "2D plan" }).click();
  await check("3D: back to the 2D plan", (await svg.count()) === 1 && (await view.count()) === 0);

  await page.setViewportSize({ width: 390, height: 844 });
  await check("phone: the plan fits the width", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), await page.evaluate(() => `${document.documentElement.scrollWidth} > ${window.innerWidth}`));
  await pageShot("planner-phone-result");
  await page.setViewportSize({ width: 1366, height: 900 });

  // ------------------------------------------------- kept for later
  await page.reload();
  await result.waitFor();
  await check("reload: the plan is still there", (await result.locator(".dh-plan-title").innerText()) === TITLE);
  await result.getByRole("button", { name: "New plan" }).click();
  await page.locator(".dh-planner-form").waitFor();
  await check("new plan: the form as it was", (await page.locator("#plan-bedrooms").inputValue()) === "4" && (await page.locator("#plan-notes").inputValue()).startsWith("Parents"));
  await check("new plan: the last plan a click away", flat(await page.locator(".dh-planner-last").innerText()) === `Your last plan: ${TITLE} Show it`, await page.locator(".dh-planner-last").innerText());
  await page.locator(".dh-planner-last").getByRole("button", { name: "Show it" }).click();
  await check("new plan: the last plan comes back", (await result.locator(".dh-plan-title").innerText()) === TITLE);

  // ------------------------------------------------- from a listing
  const promo = page.locator(".dh-planner-promo");
  await page.goto(`${WEB}/property/${plot._id}`);
  await promo.waitFor();
  await check("land listing: a card to design a home there", flat(await promo.innerText()).startsWith("Design a home for this plot AI Home Planner"), await promo.innerText());
  await shot(promo, "planner-promo", HIDE_NAV);
  await promo.getByRole("link", { name: "Design a home here" }).click();
  await page.waitForURL(`${WEB}/home-planner?from=${plot._id}`);
  const banner = page.locator(".dh-planner-listing");
  await banner.waitFor();
  await check("from the plot: names it", flat(await banner.innerText()).startsWith("Planning for Corner Plot, 1,200 sq ft in"), await banner.innerText());
  await check("from the plot: 30 x 40 ft from its 1,200 sq ft", (await kind("plot").isChecked()) && (await page.locator("#plan-width").inputValue()) === "30" && (await page.locator("#plan-depth").inputValue()) === "40");

  await page.goto(`${WEB}/property/${flatListing._id}`);
  await promo.waitFor();
  await check("flat listing: a card to plan it", flat(await promo.innerText()).startsWith("Plan the interiors of this flat"), await promo.innerText());
  await promo.getByRole("link", { name: "Plan this flat" }).click();
  await banner.waitFor();
  await check(
    "from the flat: an empty flat with its size and rooms",
    (await kind("flat").isChecked()) &&
      (await page.locator("#plan-width").inputValue()) === "25" &&
      (await page.locator("#plan-depth").inputValue()) === "40" &&
      (await page.locator("#plan-bedrooms").inputValue()) === "2" &&
      (await page.locator("#plan-bathrooms").inputValue()) === "2"
  );
  await check("flat: no floors, parking or garden to choose", (await page.locator("input[name=floors]").count()) === 0 && (await page.locator("input[name=extras][value=parking]").count()) === 0 && (await page.locator("input[name=extras][value=garden]").count()) === 0);
  await check("flat: asks where the main door faces", (await page.getByText("Which way does the main door face?").count()) === 1);
  await check("flat: interiors only in the budget", flat(await page.locator(".dh-planner-field", { hasText: "Budget" }).innerText()).includes("About ₹1,000–1,500 per sq ft for interiors and furniture."));

  // The AI leaves out the puja room twice: the plan comes with a warning.
  fake.script(() => text(json(flatPlan())), () => text(json(flatPlan())));
  await design.click();
  await page.waitForFunction(() => document.querySelector("[data-testid=plan-result] .dh-plan-title")?.textContent === "2 BHK north-facing flat");
  const flatFacts = fake.requests[0]?.body?.messages?.[0]?.content?.find((block) => block.type === "text")?.text ?? "";
  await check(
    "flat: asked for one floor, without parking",
    fake.requests.length === 2 && flatFacts.startsWith("Design the inside of an empty flat.\nSize: 25 ft wide") && flatFacts.includes("\nFloors: one.\n") && flatFacts.includes("\nAlso wanted: a puja room.\n") && !flatFacts.includes("photo"),
    flatFacts
  );
  await check("flat: what did not fit", flat(await result.locator(".dh-plan-warnings").innerText()) === "Not everything you asked for fitted: The plan has no puja room.", await result.locator(".dh-plan-warnings").innerText().catch(() => "no warnings"));
  await check("flat: one floor, so no floor tabs", (await result.getByRole("tab").count()) === 0 && json(await result.locator(".dh-plan-facts li").allInnerTexts()) === json(["25' × 40' flat", "East facing", "2 BHK", "Modern style", "Vastu"]));
  const flatCosts = flat(await result.locator("[data-testid=plan-costs]").innerText());
  await check("flat: interiors only", flatCosts.includes("Flat area 1,000 sq ft") && !flatCosts.includes("Construction") && flatCosts.includes("Total, roughly ₹10 L – ₹15 L ≈ $11,111 – $16,667"), flatCosts);
  await check("flat: the main door side instead of a road", (await svgText()).includes("MAIN DOOR SIDE · EAST"));
  await check("flat: the way in clear of that band", await apart(svg.locator(".dh-plan-entry"), svg.locator("text", { hasText: "MAIN DOOR SIDE" })) && (await svg.locator(".dh-plan-entry text").count()) === 1);
  await shot(result, "planner-flat", HIDE_NAV);

  await page.goto(`${WEB}/property/${house._id}`, { waitUntil: "networkidle" });
  await check("house listing: no planner card", (await page.locator(".dh-detail-tools").count()) === 1 && (await promo.count()) === 0);

  // ------------------------------------------------- when the AI is off
  await page.route("**/api/assistant/status", (route) => route.fulfill({ json: { code: 200, message: "OK", data: { enabled: false } } }));
  await page.goto(`${WEB}/property/${plot._id}`, { waitUntil: "networkidle" });
  await check("AI off: no planner card on listings", (await promo.count()) === 0);
  await page.goto(`${WEB}/home-planner?from=${plot._id}`);
  await page.locator(".dh-planner-alert").waitFor();
  await check("AI off: the planner says so", flat(await page.locator(".dh-planner-alert").innerText()) === "The AI Home Planner is not available on this server right now. Please try again later.");
  await check("AI off: and can't be sent", await design.isDisabled());
  await page.unroute("**/api/assistant/status");

  // ------------------------------------------------- narrow screens
  // The narrowest screen with the full navbar: a buyer has eight links.
  await page.setViewportSize({ width: 992, height: 768 });
  await page.goto(`${WEB}/home-planner`);
  await result.waitFor();
  await check("992 px: the buyer's navbar fits on one line", await navFits(), json(await page.locator(".dh-nav").boundingBox()));
  await shot(page.locator(".dh-nav-wrap"), "planner-nav-992");
  await page.setViewportSize({ width: 1200, height: 768 });
  await check("1200 px: so does the roomier one", await navFits(), json(await page.locator(".dh-nav").boundingBox()));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB}/home-planner`);
  await result.waitFor();
  await result.getByRole("button", { name: "New plan" }).click();
  await page.locator(".dh-planner-form").waitFor();
  await check("phone: the form fits the width", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), await page.evaluate(() => `${document.documentElement.scrollWidth} > ${window.innerWidth}`));
  await pageShot("planner-phone-form");
  await page.setViewportSize({ width: 1366, height: 900 });

  // The refusal is answered with a 502.
  const unexpected = consoleProblems.filter((message) => !message.includes("status of 502"));
  await check("no unexpected browser console errors", unexpected.length === 0, unexpected.join("\n"));
  await check("only the refusal's failed request", consoleProblems.length === 1, consoleProblems.join("\n"));
});
