// AI Home Planner: checking the visitor's form, what Claude is asked (a fake
// Claude API, see fakeClaude.js), laying out its plan, sending a plan with
// problems back once, photos, failures and the rate limit.
import fs from "node:fs";
import { test } from "node:test";
import { startTestEnv, checker, image as img } from "./helpers.js";
import { startFakeClaude, text } from "./fakeClaude.js";
import { PLAN_FORM, flatPlan, goodPlan } from "./planFixture.js";

const PIXEL = fs.readFileSync(new URL("./fixtures/pixel.png", import.meta.url));
const json = (value) => JSON.stringify(value);
const overlap = (a, b) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

test("AI home planner", async (t) => {
  const check = checker(t);
  const fake = await startFakeClaude();
  t.after(() => fake.close());
  const env = await startTestEnv(t, "planner", { serverEnv: { SITE_NAME: "Dream House" } });
  const { call } = env;
  const login = async (email, password) => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  await call("POST", "/api/user-register", {
    form: { name: "Bina Buyer", email: "bina@test.com", password: "pass-word-1", contact: "9800000000", address: "Street 1", profile: img() },
  });
  const bina = await login("bina@test.com", "pass-word-1");
  const plan = (form, token = bina.token) => call("POST", "/api/home-planner", { token, form });

  // --- Off without Claude credentials
  let res = await plan(PLAN_FORM);
  check("off: 503 without Claude", res.status === 503 && res.body.message === "The AI Home Planner is not available on this server.", json(res.body));

  env.use(
    await env.startServer({ ASSISTANT_ENABLED: "", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url, PLANNER_RATE_LIMIT_MAX: "1000" })
  );
  res = await call("POST", "/api/home-planner", { form: PLAN_FORM });
  check("login: 401 without a token", res.status === 401);

  // --- The form is checked before Claude is asked
  fake.script();
  const badForms = [
    [{ kind: "castle" }, "Choose an empty plot or an empty flat."],
    [{ width: "8" }, "Width and depth must be 12 to 150 feet."],
    [{ depth: "abc" }, "Width and depth must be 12 to 150 feet."],
    [{ width: { $gt: 1 } }, "Width and depth must be 12 to 150 feet."],
    [{ width: "150", depth: "150" }, "That is 22,500 sq ft. The planner takes plots up to 15,000 sq ft."],
    [{ kind: "flat", width: "80", depth: "80" }, "That is 6,400 sq ft. The planner takes flats up to 6,000 sq ft."],
    [{ facing: "up" }, "Choose the side the road is on: north, east, south or west."],
    [{ kind: "flat", facing: "" }, "Choose the side the main door is on: north, east, south or west."],
    [{ floors: "4" }, "Floors must be 1 to 3."],
    [{ bedrooms: "0" }, "Bedrooms and bathrooms must be whole numbers from 1 to 6."],
    [{ bathrooms: "1.5" }, "Bedrooms and bathrooms must be whole numbers from 1 to 6."],
    [{ style: "gothic" }, "Choose a style: modern, traditional, minimal or luxury."],
    [{ budget: "huge" }, "Choose a budget: basic, standard or premium."],
    [{ notes: "x".repeat(301) }, "Keep the notes under 300 characters."],
    [
      { width: "20", depth: "20", floors: "1" },
      "This plot is too small for those rooms: they need about 906 sq ft and it has room for about 340 sq ft. Try more floors or fewer rooms.",
    ],
    [
      { kind: "flat", width: "20", depth: "20" },
      "This flat is too small for those rooms: they need about 756 sq ft and it has room for about 360 sq ft. Try fewer rooms.",
    ],
  ];
  for (const [fields, message] of badForms) {
    res = await call("POST", "/api/home-planner", { token: bina.token, json: { ...PLAN_FORM, ...fields } });
    check(`form: ${message}`, res.status === 400 && res.body.message === message, json(res.body));
  }
  check("form: Claude is not asked about a bad form", fake.requests.length === 0);

  // --- A plan
  fake.script(() => text(json(goodPlan())));
  res = await plan(PLAN_FORM);
  const body = res.body.data?.plan;
  check("plan: 200", res.status === 200 && Boolean(body), json(res.body));
  const asked = fake.requests[0]?.body ?? {};
  check(
    "ask: model, effort, length and the plan's JSON schema",
    asked.model === "claude-opus-5-5" &&
      asked.max_tokens === 32000 &&
      asked.output_config?.effort === "medium" &&
      asked.output_config?.format?.type === "json_schema" &&
      json(asked.output_config.format.schema.required) === json(["title", "summary", "entrance", "floors", "vastu", "interior", "notes"]),
    json(asked.output_config)
  );
  check(
    "ask: a fallback model finishes declined requests",
    asked.fallbacks === "default" && (fake.requests[0].headers["anthropic-beta"] ?? "").includes("server-side-fallback-2026-07-01")
  );
  check("ask: the system prompt explains rows, cells and rooms", asked.system.includes("rows go from the front to the back") && asked.system.includes("on Dream House,"));
  const facts = asked.messages[0].content.map((block) => block.text ?? "").join("\n");
  check(
    "ask: the facts",
    facts ===
      [
        "Design a home for an empty plot.",
        "Size: 30 ft wide (left to right, along the front) and 40 ft deep (front to back), 1,200 sq ft.",
        "The front is the east side, where the road is. The back is west, the left side (seen from the front) is south and the right side is north. Corners: front-left south-east, front-right north-east, back-left south-west, back-right north-west.",
        "Floors: 2 (ground floor, first floor).",
        "Bedrooms: 4. Bathrooms: 4.",
        "Also wanted: parking for a car and a puja room.",
        "Interior style: modern. Budget: standard.",
        "Vastu: follow it where it fits.",
        'The visitor\'s notes: "Parents need a bedroom on the ground floor."',
      ].join("\n"),
    facts
  );
  check("ask: no photo, no image", asked.messages[0].content.length === 1);

  const [ground, first] = body.floors;
  const find = (floor, name) => floor.rooms.find((room) => room.name === name);
  check("plan: two floors", json(body.floors.map((floor) => floor.name)) === json(["Ground floor", "First floor"]));
  check(
    "layout: a room's place from its row and cell",
    json(find(ground, "Kitchen")) === json({ id: "0-9", type: "kitchen", name: "Kitchen", x: 22, y: 24, w: 8, h: 16, area: 128, door: "left" }),
    json(find(ground, "Kitchen"))
  );
  check(
    "layout: rooms stacked in a cell",
    json(["Puja room", "Staircase"].map((name) => ["x", "y", "w", "h"].map((key) => find(ground, name)[key]))) === json([[18, 10, 12, 4], [18, 14, 12, 10]])
  );
  for (const floor of body.floors) {
    const inside = floor.rooms.every((room) => room.x >= 0 && room.y >= 0 && room.x + room.w <= 30.01 && room.y + room.h <= 40.01);
    const overlaps = floor.rooms.some((a, i) => floor.rooms.some((b, j) => i < j && overlap(a, b) > 0.01));
    const covered = Math.round(floor.rooms.reduce((total, room) => total + room.w * room.h, 0));
    check(`layout: the ${floor.name.toLowerCase()} fills the plot without overlaps`, inside && !overlaps && covered === 1200, json(floor.rooms));
  }
  check("plan: room counts", ground.rooms.length === 10 && first.rooms.length === 9);
  check("plan: built-up area leaves out parking, garden and terrace", ground.builtUp === 900 && first.builtUp === 900 && body.builtUp === 1800 && body.plotArea === 1200);
  check("plan: the plot's sides", body.facing === "east" && json(body.sides) === json({ front: "east", back: "west", left: "south", right: "north" }));
  check("plan: the entrance", body.entrance === find(ground, "Living room").id);
  check("plan: title, summary, Vastu tips and notes", body.title === "4 BHK east-facing home on a 30 x 40 plot" && body.summary.startsWith("The ground floor") && body.vastu.length === 4 && body.notes.length === 2);
  check("plan: no warnings", json(body.warnings) === "[]");
  check("plan: colours need a hex code", json(body.interior[2].colors) === json([{ name: "White", hex: "#FFFFFF" }, { name: "Olive", hex: "#708238" }]), json(body.interior[2]));
  check(
    "plan: what was asked for",
    json(body.request) === json({ bedrooms: 4, bathrooms: 4, floors: 2, extras: ["parking", "puja"], vastu: true, style: "modern", budget: "standard" })
  );

  // --- Sizes a little off are evened out
  const slightlyOff = goodPlan();
  slightlyOff.floors[0].rows[0].depth = 10.5;
  fake.script(() => text(json(slightlyOff)));
  res = await plan(PLAN_FORM);
  const kitchen = res.body.data?.plan.floors[0].rooms.find((room) => room.name === "Kitchen");
  check(
    "even out: rows 0.5 ft too deep fit the plot, without a second try",
    res.status === 200 && fake.requests.length === 1 && Math.abs(kitchen.y + kitchen.h - 40) < 0.02 && res.body.data.plan.warnings.length === 0,
    json(res.body.data?.plan.warnings)
  );

  // --- A plan with problems goes back once
  const broken = goodPlan();
  broken.floors[0].rows[2].depth = 6;
  fake.script(() => text(json(broken)), () => text(json(goodPlan())));
  res = await plan(PLAN_FORM);
  const second = fake.requests[1]?.body.messages[0].content ?? [];
  check("fix: drawn after a second try", res.status === 200 && fake.requests.length === 2 && res.body.data.plan.warnings.length === 0);
  check(
    "fix: the second try lists the problems and the last plan",
    second.length === 2 &&
      second[0].text === facts &&
      second[1].text.startsWith("Your last plan had these problems:\n- On the ground floor, the rows add up to 30 ft deep, but the plot is 40 ft deep.\n") &&
      second[1].text.includes("- On the ground floor, the rooms in cell 3 of row 3 add up to 16 ft deep, but the row is 6 ft deep.") &&
      second[1].text.includes('Your last plan was:\n{"title":"4 BHK'),
    second[1]?.text
  );

  const garage = goodPlan();
  garage.floors[0].rows[0].cells[0].rooms[0].type = "garage";
  fake.script(() => text(json(garage)), () => text(json(goodPlan())));
  res = await plan(PLAN_FORM);
  check("fix: an unknown room type", res.status === 200 && fake.requests[1]?.body.messages[0].content[1].text.includes('- "garage" is not one of the room types.'));

  // --- What Claude can't fix is shown with the plan
  const threeBedrooms = goodPlan();
  Object.assign(threeBedrooms.floors[1].rows[2].cells[2].rooms[0], { type: "study", name: "Study" });
  const noKitchen = structuredClone(threeBedrooms);
  noKitchen.floors[0].rows[2].cells[2].rooms[0].type = "store";
  fake.script(() => text(json(threeBedrooms)), () => text(json(threeBedrooms)));
  res = await plan(PLAN_FORM);
  check(
    "warnings: problems left after the second try",
    res.status === 200 && fake.requests.length === 2 && json(res.body.data.plan.warnings) === json(["The plan has 3 bedrooms instead of 4."]),
    json(res.body)
  );
  fake.script(() => text(json(threeBedrooms)), () => text(json(noKitchen)));
  res = await plan(PLAN_FORM);
  check(
    "warnings: the plan with fewer problems is kept",
    res.status === 200 && json(res.body.data.plan.warnings) === json(["The plan has 3 bedrooms instead of 4."]) && res.body.data.plan.floors[0].rooms.some((room) => room.type === "kitchen")
  );
  const tinyRoom = goodPlan();
  tinyRoom.floors[1].rows[2].cells[1].width = 2;
  tinyRoom.floors[1].rows[2].cells[0].width = 20;
  const movedStairs = goodPlan();
  movedStairs.floors[1].rows[1].cells[0].width = 16;
  movedStairs.floors[1].rows[1].cells[1].width = 14;
  fake.script(() => text(json(tinyRoom)), () => text(json(movedStairs)));
  res = await plan(PLAN_FORM);
  check(
    "warnings: a staircase that moves between floors, after a room too narrow to draw",
    res.status === 200 &&
      fake.requests[1]?.body.messages[0].content[1].text.includes("- Passage on the first floor is only 2 x 16 ft.") &&
      json(res.body.data.plan.warnings) === json(["The staircase is not in the same place on every floor."]),
    json(res.body)
  );

  // --- Plans that can't be drawn
  fake.script(() => text("Here is your plan!"), () => text(json({ ...goodPlan(), floors: [] })));
  res = await plan(PLAN_FORM);
  check(
    "failed: no drawable plan after two tries",
    res.status === 502 && res.body.message === "The AI couldn't make a plan that fits. Please try again, or change the size or the rooms." && fake.requests.length === 2,
    json(res.body)
  );
  check("failed: the second try says the first wasn't JSON", fake.requests[1].body.messages[0].content[1].text.startsWith("Your last answer was not valid JSON."));

  fake.script(() => ({ content: [], stop_reason: "refusal" }));
  res = await plan(PLAN_FORM);
  check("refusal: 502, asked once", res.status === 502 && res.body.message.startsWith("The AI declined to design this home.") && fake.requests.length === 1);
  fake.script(() => ({ status: 401, errorType: "authentication_error", message: "invalid x-api-key" }));
  res = await plan(PLAN_FORM);
  check("API error: a bad key", res.status === 503 && res.body.message === "The AI is not set up correctly on this server.", json(res.body));
  fake.script(() => ({ status: 400, errorType: "invalid_request_error", message: "bad" }));
  res = await plan(PLAN_FORM);
  check("API error: anything else", res.status === 503 && res.body.message === "The AI couldn't design this home right now. Please try again.", json(res.body));

  // --- A photo goes to Claude with the details; it isn't kept
  fake.script(() => text(json(goodPlan())));
  const savedFiles = fs.readdirSync(env.uploadDir).length;
  res = await plan({ ...PLAN_FORM, photo: img("plot.png") });
  const content = fake.requests[0]?.body.messages[0].content ?? [];
  check(
    "photo: sent before the details, as base64",
    res.status === 200 &&
      content[0]?.type === "image" &&
      content[0].source.media_type === "image/png" &&
      content[0].source.data === PIXEL.toString("base64") &&
      content[1].text.endsWith("The attached photo shows the plot."),
    json(content.map((block) => block.type))
  );
  check("photo: not saved", fs.readdirSync(env.uploadDir).length === savedFiles);
  res = await plan({ ...PLAN_FORM, photo: img("plot.avif", PIXEL, "image/avif") });
  check("photo: a type Claude can't read", res.status === 400 && res.body.message === "The photo must be a JPG, PNG, WEBP or GIF image.");
  res = await plan({ ...PLAN_FORM, photo: img("plot.txt", Buffer.from("hello"), "text/plain") });
  check("photo: not an image", res.status === 400 && res.body.message.startsWith("Only JPG, PNG"));

  // --- A flat: one floor, no parking, Vastu only when asked
  fake.script(() => text(json(flatPlan())));
  res = await plan({ kind: "flat", width: "25", depth: "40", facing: "north", floors: "3", bedrooms: "2", bathrooms: "2", extras: ["parking", "balcony"], style: "minimal", budget: "basic", vastu: "false" });
  const flatResult = res.body.data?.plan;
  const flatFacts = fake.requests[0]?.body.messages[0].content[0].text ?? "";
  check(
    "flat: one floor, no parking",
    res.status === 200 && flatResult.floors.length === 1 && flatResult.floors[0].name === "Floor plan" && json(flatResult.request.extras) === json(["balcony"]) && flatResult.builtUp === 1000,
    json(res.body)
  );
  check(
    "flat: the facts",
    flatFacts.startsWith("Design the inside of an empty flat.\n") &&
      flatFacts.includes("The front is the north side, where the main door is.") &&
      flatFacts.includes("\nFloors: one.\n") &&
      flatFacts.includes("\nAlso wanted: a balcony.\n") &&
      flatFacts.endsWith("Vastu: not asked, so leave the vastu list empty."),
    flatFacts
  );
  check("flat: Vastu tips only when asked", json(flatResult.vastu) === "[]" && json(flatResult.warnings) === "[]");

  // --- Rate limit
  env.use(
    await env.startServer({ ASSISTANT_ENABLED: "", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url, PLANNER_RATE_LIMIT_MAX: "2" })
  );
  const statuses = [];
  for (let i = 0; i < 3; i += 1) statuses.push((await plan({ kind: "castle" })).status);
  check("rate limit: the third plan in 15 minutes waits", json(statuses) === json([400, 400, 429]), json(statuses));
});
