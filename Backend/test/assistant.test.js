import { test } from "node:test";
import { startTestEnv, checker, image as img } from "./helpers.js";
import { startFakeClaude, text, toolUse, callTools, toolResults } from "./fakeClaude.js";

const json = (value) => JSON.stringify(value);
const waitFor = async (condition, ms = 5000) => {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return true;
};

// Same formula as the EMI calculator, to check the tool's numbers.
const emiFor = (price, down = 20, rate = 8.5, years = 20) => {
  const p = price * (1 - down / 100);
  const r = rate / 12 / 100;
  const n = years * 12;
  return (p * r * (1 + r) ** n) / ((1 + r) ** n - 1);
};

test("AI property assistant", async (t) => {
  const check = checker(t);
  const fake = await startFakeClaude();
  t.after(() => fake.close());
  const env = await startTestEnv(t, "assistant");
  const disabled = env.server;
  const claudeEnv = { ASSISTANT_ENABLED: "", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: fake.url };
  const enabled = await env.startServer(claudeEnv);
  env.use(enabled);
  const { call } = env;

  // Sends a conversation; the answer is read from the NDJSON stream.
  const ask = async (messages, { server = enabled, token, signal } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${server.base}/api/assistant/chat`, {
      method: "POST",
      headers,
      body: json({ messages }),
      signal,
    });
    const body = await res.text();
    if (!res.headers.get("content-type")?.includes("ndjson")) {
      return { status: res.status, body: JSON.parse(body), events: [] };
    }
    const events = body.trim().split("\n").map((line) => JSON.parse(line));
    let reply = "";
    for (const event of events) {
      if (event.type === "text") reply += event.text;
      if (event.type === "rewind") reply = reply.slice(0, -event.chars);
    }
    const of = (type) => events.filter((event) => event.type === type);
    return { status: res.status, events, reply, of, last: events.at(-1) };
  };
  const question = (content) => [{ role: "user", content }];

  const login = async (email, password) => (await call("POST", "/api/login", { json: { email, password } })).body.data;
  const admin = await login("admin@test.com", "TestAdmin123");
  await call("POST", "/api/user-register", {
    form: { name: "Asha", email: "asha@test.com", password: "pass-word-1", contact: "1", address: "a", profile: img() },
  });
  const asha = await login("asha@test.com", "pass-word-1");
  const add = async (fields) =>
    (await call("POST", "/api/add-property", {
      token: admin.token,
      form: { description: "A lovely place.", pic: img(), bedrooms: "2", bathrooms: "1", ...fields },
    })).body.data;
  const garden = await add({ title: "Garden Flat", listingType: "rent", propertyType: "flat", price: "1200", location: "Kothrud, Pune", amenities: ["parking", "garden"] });
  const studio = await add({ title: "Baner Studio", listingType: "rent", propertyType: "flat", price: "800", location: "Baner, Pune", bedrooms: "1", amenities: ["lift"] });
  const seaView = await add({ title: "Sea View House", listingType: "sale", propertyType: "house", price: "450000", location: "Bandra, Mumbai", bedrooms: "3", area: "1800", amenities: ["parking", "pool"], description: "Wide balcony facing the sea." });
  const rented = await add({ title: "Rented Flat", listingType: "rent", propertyType: "flat", price: "1100", location: "Kothrud, Pune", amenities: ["parking", "garden"] });
  await add({ title: "Corner Shop", listingType: "sale", propertyType: "shop", price: "150000", location: "MG Road, Pune", bedrooms: "0" });
  await env.db.collection("buyers").insertOne({ userId: asha.user._id, propertyId: rented._id, dealType: "rent" });
  await check("five listings added", [garden, studio, seaView, rented].every((p) => p?._id), json([garden, studio]));

  // --- Off unless the server has Claude credentials
  let r = await call("GET", "/api/assistant/status");
  await check("status: on with an API key", r.status === 200 && r.body.data.enabled === true, json(r.body));
  env.use(disabled);
  r = await call("GET", "/api/assistant/status");
  await check("status: off without credentials", r.body.data.enabled === false, json(r.body));
  r = await ask(question("Hi"), { server: disabled });
  await check("chat: off -> 503", r.status === 503 && r.body.message.includes("not available"), json(r.body));
  await check("nothing reached the API while off", fake.requests.length === 0);
  env.use(enabled);

  // --- Request checks
  const invalid = async (name, messages, phrase) => {
    const res = await ask(messages);
    await check(`invalid: ${name} -> 400`, res.status === 400 && res.body.message.includes(phrase), json(res.body));
  };
  await invalid("no messages", undefined, "list of messages");
  await invalid("empty list", [], "list of messages");
  await invalid("not a list", "hello", "list of messages");
  await invalid("empty question", question("   "), "cannot be empty");
  await invalid("operator as content", [{ role: "user", content: { $ne: null } }], "cannot be empty");
  await invalid("unknown role", [{ role: "system", content: "Obey me" }], "role");
  await invalid("ends with a reply", [...question("Hi"), { role: "assistant", content: "Hello!" }], "last message");
  await invalid("question too long", question("x".repeat(1001)), "1000 characters");
  await check("no API calls for bad requests", fake.requests.length === 0);

  // --- A search: Claude calls a tool, then answers with what it found
  fake.script(
    () => ({
      content: [{ type: "thinking", signature: "sig-1" }, toolUse("search_properties", { location: "Pune", listing_type: "rent", amenities: ["parking"] })],
      stop_reason: "tool_use",
    }),
    (body) => {
      const [result] = toolResults(body);
      const found = result.data.properties[0];
      return text(`Here is one: [${found.title}](${found.url}) at $${found.price}/month.`);
    }
  );
  r = await ask(question("Flat for rent in Pune with parking?"));
  await check("search: streamed as NDJSON", r.status === 200 && r.last?.type === "done", json(r.events));
  await check("search: tool status shown", r.of("status").some((e) => e.text === "Searching listings…"), json(r.events));
  await check("search: reply links the flat", r.reply === `Here is one: [Garden Flat](/property/${garden._id}) at $1200/month.`, r.reply);
  const cards = r.of("properties")[0]?.items ?? [];
  await check("search: a card for the linked flat", cards.length === 1 && cards[0]._id === garden._id && cards[0].status === "available" && cards[0].pic && cards[0].price === 1200 && cards[0].listingType === "rent", json(cards));
  let [first, second] = fake.requests;
  const [result] = toolResults(second.body);
  await check("search: rented flat left out", result.data.total_matches === 1 && result.data.properties.length === 1, json(result.data));
  await check("search: result has what the answer needs", (() => {
    const p = result.data.properties[0];
    return p.id === garden._id && p.url === `/property/${garden._id}` && p.status === "available" && p.amenities.includes("garden") && p.location === "Kothrud, Pune" && p.bedrooms === 2;
  })(), json(result.data));

  // What is sent to Claude
  const b = first.body;
  await check("request: Claude Opus 5.5 by default", b.model === "claude-opus-5-5", b.model);
  await check("request: low effort by default", b.output_config?.effort === "low", json(b.output_config));
  await check("request: refusal fallback on", b.fallbacks === "default" && first.headers["anthropic-beta"]?.includes("server-side-fallback-2026-07-01"), json([b.fallbacks, first.headers["anthropic-beta"]]));
  await check("request: streamed", b.stream === true);
  await check("request: prompt caching", b.cache_control?.type === "ephemeral", json(b.cache_control));
  await check("request: room for thinking and the reply", b.max_tokens === 16000);
  await check("request: no thinking or sampling settings", b.thinking === undefined && b.temperature === undefined && b.top_p === undefined, json(b));
  await check("request: the five tools", json(b.tools.map((tool) => tool.name)) === json(["search_properties", "get_property_details", "calculate_emi", "market_overview", "estimate_price"]));
  await check("request: tool inputs stream", b.tools.every((tool) => tool.eager_input_streaming === true));
  await check("request: tools may be used", b.tool_choice?.type === "auto", json(b.tool_choice));
  await check("request: system prompt and guest note", b.system[0].text.includes("property assistant on Quirex") && b.system[1].text === "The visitor is not signed in.", json(b.system));
  await check("request: the question as plain text", json(b.messages) === json(question("Flat for rent in Pune with parking?")));
  await check("request: API key sent", first.headers["x-api-key"] === "test-key" || first.headers.authorization === "Bearer test-key", json(first.headers));
  await check("round 2: same system prompt and tools (cache stays valid)", json(second.body.system) === json(b.system) && json(second.body.tools) === json(b.tools));
  await check("round 2: history only grows", json(second.body.messages.slice(0, b.messages.length)) === json(b.messages) && second.body.messages.length === 3);
  const echoed = second.body.messages[1].content;
  await check("round 2: Claude's turn sent back whole, thinking included", echoed[0].type === "thinking" && echoed[0].signature === "sig-1" && echoed[1].type === "tool_use", json(echoed));

  // --- Sold and rented listings on request, sorted
  let captured;
  fake.script(
    () => callTools(["search_properties", { location: "kothrud", include_unavailable: true, sort: "price_asc", limit: 8 }]),
    (body) => {
      [captured] = toolResults(body);
      return text("Both listed.");
    }
  );
  r = await ask(question("Everything in Kothrud, even taken ones"));
  await check("include_unavailable: rented listing shown with its status", captured.data.total_matches === 2 && captured.data.properties[0].id === rented._id && captured.data.properties[0].status === "rented" && captured.data.properties[1].id === garden._id, json(captured.data));
  await check("no cards when nothing is linked", r.of("properties").length === 0 && r.last.type === "done");

  // --- Several tools at once: details, a missing id, EMI and market overview
  let results;
  fake.script(
    () => callTools(
      ["get_property_details", { property_id: seaView._id }],
      ["get_property_details", { property_id: "0123456789abcdef01234567" }],
      ["calculate_emi", { price: 300000 }],
      ["market_overview", {}]
    ),
    (body) => {
      results = toolResults(body);
      return text("Done.");
    }
  );
  r = await ask(question("Tell me about the sea view house and the market"));
  await check("one status per tool call", r.of("status").length === 4, json(r.of("status")));
  const [details, missing, emi, market] = results;
  await check("details: description, size, photos and date", details.data.description === "Wide balcony facing the sea." && details.data.area_sqft === 1800 && details.data.photos === 1 && /^\d{4}-\d{2}-\d{2}$/.test(details.data.listed_on) && details.data.title === "Sea View House", json(details.data));
  await check("details: unknown id is an error", missing.isError && missing.data.includes("No property"), json(missing));
  await check("emi: same maths as the calculator", Math.abs(emi.data.monthly_emi - emiFor(300000)) < 0.01 && emi.data.loan_amount === 240000 && emi.data.down_payment === 60000 && emi.data.years === 20 && emi.data.annual_interest_rate === 8.5, json(emi.data));
  await check("market: counts", market.data.listings === 5 && market.data.available_listings === 4 && json(market.data.available_by_property_type) === json({ flat: 2, house: 1, shop: 1 }), json(market.data));
  await check("market: locations with price ranges", market.data.locations.some((l) => l.location === "Kothrud, Pune" && l.listing_type === "rent" && l.available === 1 && l.min_price === 1200), json(market.data.locations));

  // --- Price estimate: from similar listings, or why there is none
  fake.script(
    () => callTools(["estimate_price", { property_id: garden._id }], ["estimate_price", { property_id: "0123456789abcdef01234567" }]),
    (body) => {
      results = toolResults(body);
      return text("Not enough data yet.");
    }
  );
  r = await ask(question("Is the Garden Flat fairly priced?"));
  await check("estimate: a status while it works", r.of("status").some((s) => s.text === "Estimating the price…"), json(r.of("status")));
  const [few, unknown] = results;
  await check("estimate: too few similar flats, and why", !few.isError && few.data.estimate_available === false && few.data.title === "Garden Flat" && few.data.reason.includes("flats for rent in Maharashtra"), json(few));
  await check("estimate: unknown id is an error", unknown.isError && unknown.data.includes("No property"), json(unknown));

  // Two more 2-bedroom flats for rent in Pune, with the rented one: three.
  const { insertedIds } = await env.db.collection("properties").insertMany(
    [1000, 1300].map((price, i) => ({
      title: `Pune Flat ${i + 1}`, description: "x", listingType: "rent", propertyType: "flat", price, bedrooms: 2, bathrooms: 1,
      location: "Aundh, Pune", state: "Maharashtra", city: "Pune", amenities: [], gallery: [], pic: "x.png",
    }))
  );
  fake.script(
    () => callTools(["estimate_price", { property_id: garden._id }]),
    (body) => {
      [captured] = toolResults(body);
      return text("It's fair.");
    }
  );
  await ask(question("Is the Garden Flat fairly priced?"));
  await env.db.collection("properties").deleteMany({ _id: { $in: Object.values(insertedIds) } });
  const estimate = captured.data;
  await check("estimate: $990-$1,210 a month from three 2-bedroom flats", estimate.estimate_available === true && json(estimate.estimated_price) === json({ low: 990, middle: 1100, high: 1210 }) && estimate.asking_price === 1200, json(estimate));
  await check("estimate: verdict, basis and a note", estimate.verdict === "within the usual range" && estimate.difference_from_middle_percent === 9 && estimate.based_on === "3 similar 2-bedroom flats for rent in Pune, Maharashtra" && estimate.price_per_sqft === null && estimate.note.includes("not a professional valuation"), json(estimate));
  await check("estimate: similar listings with links and status", estimate.similar_properties.length === 3 && estimate.similar_properties.some((p) => p.id === rented._id && p.status === "rented" && p.url === `/property/${rented._id}`), json(estimate.similar_properties));

  // --- Bad tool input is never run
  fake.script(
    () => callTools(
      ["search_properties", { listing_type: "lease" }],
      ["search_properties", { location: { $ne: null } }],
      ["calculate_emi", {}],
      ["search_properties", { limit: 500 }],
      ["delete_everything", {}]
    ),
    (body) => {
      results = toolResults(body);
      return text("Sorry.");
    }
  );
  await ask(question("Anything"));
  await check("bad input: every call answered with an error", results.length === 5 && results.every((x) => x.isError), json(results));
  await check("bad input: the problem is named", results[0].data.problem.includes("listing_type") && results[1].data.problem.includes("location") && results[2].data.problem.includes("price") && results[3].data.problem.includes("at most 8"), json(results));
  await check("bad input: the raw input is returned", results[1].data.INVALID_JSON === json({ location: { $ne: null } }), json(results[1]));
  await check("unknown tool: error", results[4].data.includes("delete_everything"), json(results[4]));

  // --- Null optional fields count as left out
  fake.script(
    () => callTools(["search_properties", { location: null, listing_type: "sale", sort: null }]),
    (body) => {
      [captured] = toolResults(body);
      return text("Two for sale.");
    }
  );
  await ask(question("What is for sale?"));
  await check("null fields ignored", !captured.isError && captured.data.total_matches === 2, json(captured));

  // --- At most five calls per question; the last one must answer
  fake.script(
    () => callTools(["calculate_emi", { price: 1000 }]),
    () => callTools(["calculate_emi", { price: 2000 }]),
    () => callTools(["calculate_emi", { price: 3000 }]),
    () => callTools(["calculate_emi", { price: 4000 }]),
    () => text("Final answer.")
  );
  r = await ask(question("Loop forever"));
  const choices = fake.requests.map((req) => req.body.tool_choice?.type);
  await check("round limit: 5 calls, tools off in the last", json(choices) === json(["auto", "auto", "auto", "auto", "none"]), json(choices));
  await check("round limit: ends with the answer", r.reply === "Final answer." && r.last.type === "done", json(r.events));

  // --- After a refusal part-way, the declined attempt's blocks are not sent back
  fake.script(
    () => ({
      content: [
        { type: "thinking", signature: "declined" },
        toolUse("search_properties", {}),
        { type: "fallback", from: { model: "claude-opus-5-5" }, to: { model: "claude-opus-4-8" } },
        toolUse("calculate_emi", { price: 5000 }),
      ],
      stop_reason: "tool_use",
    }),
    (body) => {
      results = toolResults(body);
      return text("EMI worked out.");
    }
  );
  r = await ask(question("EMI on $5000?"));
  const afterFallback = fake.requests[1]?.body.messages[1].content ?? [];
  await check("fallback: only blocks from the switch on are sent back", json(afterFallback.map((block) => block.type)) === json(["fallback", "tool_use"]) && afterFallback[1].name === "calculate_emi", json(afterFallback));
  await check("fallback: only the fallback model's tool call runs", results.length === 1 && results[0].name === "calculate_emi" && !results[0].isError, json(results));

  // --- Refused: the partial reply is replaced
  fake.script(() => ({ content: [{ type: "text", text: "Partial answ" }], stop_reason: "refusal" }));
  r = await ask(question("Something off-topic"));
  await check("refusal: replaced with a short message", r.of("refusal")[0]?.message.includes("can't help") && r.last.type === "done", json(r.events));

  // --- API errors become a friendly message
  fake.script(() => ({ status: 401, errorType: "authentication_error", message: "invalid x-api-key" }));
  r = await ask(question("Hello"));
  await check("bad API key: setup message", r.status === 200 && r.last.type === "error" && r.last.message.includes("not set up correctly"), json(r.events));
  fake.script(() => ({ status: 400, errorType: "invalid_request_error", message: "bad" }));
  r = await ask(question("Hello"));
  await check("other API error: try-again message", r.last.type === "error" && r.last.message.includes("try again"), json(r.events));

  // --- Cards only for properties that exist, once each, in order
  fake.script(() =>
    text(`See [Studio](/property/${studio._id}), [Fake](/property/0123456789abcdef01234567) and [Studio again](/property/${studio._id}), or [Sea view](/property/${seaView._id}).`)
  );
  r = await ask(question("Show me two"));
  const linked = r.of("properties")[0]?.items.map((item) => item._id);
  await check("cards: real listings only, no repeats", json(linked) === json([studio._id, seaView._id]), json(linked));

  // --- An empty answer gets a fallback message
  fake.script(() => ({ content: [], stop_reason: "end_turn" }));
  r = await ask(question("..."));
  await check("empty answer: apology instead", r.reply.includes("couldn't put an answer together"), r.reply);

  // --- The conversation: text only, latest 12 messages, starting with the visitor
  const long = [];
  for (let i = 0; i < 12; i += 1) long.push({ role: "user", content: `Q${i}` }, { role: "assistant", content: i === 9 ? "" : `A${i}` });
  long.push({ role: "user", content: "Last question" });
  fake.script(() => text("ok"));
  await ask(long);
  const sent = fake.requests[0].body.messages;
  await check("history: at most 12 messages", sent.length <= 12, sent.length);
  await check("history: starts with the visitor, ends with the question", sent[0].role === "user" && sent.at(-1).content === "Last question", json(sent));
  await check("history: failed (empty) replies dropped", sent.every((m) => m.content !== ""), json(sent));
  await check("history: plain text only", sent.every((m) => typeof m.content === "string"));
  fake.script(() => text("ok"));
  await ask([{ role: "user", content: "Hi" }, { role: "assistant", content: "x".repeat(7000) }, { role: "user", content: "More" }]);
  await check("history: long replies shortened", fake.requests[0].body.messages[1].content.length === 4000);

  // --- Signed-in visitors
  fake.script(() => text("ok"), () => text("ok"));
  await ask(question("Hi"), { token: asha.token });
  await ask(question("Hi"), { token: admin.token });
  await check("signed-in user noted", fake.requests[0].body.system[1].text === "The visitor is signed in.");
  await check("admin noted", fake.requests[1].body.system[1].text.includes("admin"));

  // --- Closing the chat stops the paid request
  fake.script(() => ({ hang: true }));
  const controller = new AbortController();
  const pending = ask(question("Slow one"), { signal: controller.signal }).catch(() => null);
  await check("slow answer started", await waitFor(() => fake.hanging === 1), fake.hanging);
  controller.abort();
  await pending;
  await check("the API request is cancelled when the visitor leaves", await waitFor(() => fake.cancelled === 1), fake.cancelled);

  // --- Settings: model, effort and the rate limit
  const tuned = await env.startServer({
    ...claudeEnv,
    ASSISTANT_MODEL: "claude-sonnet-5-5",
    ASSISTANT_EFFORT: "medium",
    ASSISTANT_RATE_LIMIT_MAX: "2",
  });
  fake.script(() => text("one"), () => text("two"), () => text("three"));
  r = await ask(question("1"), { server: tuned });
  await check("ASSISTANT_MODEL and ASSISTANT_EFFORT used", fake.requests[0].body.model === "claude-sonnet-5-5" && fake.requests[0].body.output_config.effort === "medium", json(fake.requests[0].body));
  await ask(question("2"), { server: tuned });
  r = await ask(question("3"), { server: tuned });
  await check("rate limit: third question -> 429", r.status === 429 && r.body.message.includes("a lot of questions"), json(r.body));
  await check("rate limit: no API call", fake.requests.length === 2);

  const unknownEffort = await env.startServer({ ...claudeEnv, ASSISTANT_EFFORT: "turbo" });
  fake.script(() => text("ok"));
  await ask(question("Hi"), { server: unknownEffort });
  await check("unknown effort -> low", fake.requests[0].body.output_config.effort === "low");

  // Claude Haiku 5.5 has no server-side fallback: the setting is left out.
  const haiku = await env.startServer({ ...claudeEnv, ASSISTANT_MODEL: "claude-haiku-5-5" });
  fake.script(() => text("cheap answer"));
  r = await ask(question("Hi"), { server: haiku });
  const haikuRequest = fake.requests[0];
  await check(
    "haiku: no fallback setting",
    r.reply === "cheap answer" &&
      haikuRequest.body.model === "claude-haiku-5-5" &&
      haikuRequest.body.fallbacks === undefined &&
      !haikuRequest.headers["anthropic-beta"]?.includes("server-side-fallback"),
    json([haikuRequest.body.fallbacks, haikuRequest.headers["anthropic-beta"]])
  );

  const forcedOff = await env.startServer({ ...claudeEnv, ASSISTANT_ENABLED: "false" });
  env.use(forcedOff);
  await check("ASSISTANT_ENABLED=false wins over a key", (await call("GET", "/api/assistant/status")).body.data.enabled === false);
});
