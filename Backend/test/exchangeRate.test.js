// The dollar to rupee rate: read from the rate service, kept between
// requests, and replaced by USD_TO_INR when the service fails.
import { test } from "node:test";
import http from "node:http";
import { startTestEnv, checker } from "./helpers.js";
import { readRate } from "../utils/exchangeRate.js";

// A stand-in for the rate service that answers with `service.answer` and
// counts the requests it gets.
const rateService = async (t) => {
  const service = {
    answer: { status: 200, body: { date: "2026-12-23", base: "USD", quote: "INR", rate: 92.56 } },
    requests: 0,
  };
  const server = http.createServer((req, res) => {
    service.requests += 1;
    const { status, body } = service.answer;
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(typeof body === "string" ? body : JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  service.url = `http://127.0.0.1:${server.address().port}/v2/rate/USD/INR`;
  return service;
};

const json = (value) => JSON.stringify(value);

test("exchange rate: live, kept, and the fixed rate as a fallback", async (t) => {
  const check = checker(t);

  await check("read: /v2/rate answer", json(readRate({ date: "2026-12-23", base: "USD", quote: "INR", rate: 92.56 })) === json({ rate: 92.56, date: "2026-12-23" }));
  await check("read: /v2/rates list", readRate([{ date: "2026-12-23", base: "USD", quote: "INR", rate: 92.5 }])?.rate === 92.5);
  await check("read: /v1 answer", readRate({ amount: 1, base: "USD", date: "2026-12-22", rates: { INR: 92.8 } })?.rate === 92.8);
  await check("read: a rate out of range is refused", readRate({ rate: 5 }) === null && readRate({ rate: 5000 }) === null);
  await check("read: no rate", readRate({ message: "not found" }) === null && readRate(null) === null && readRate("92") === null);
  await check("read: a bad date is left out", readRate({ rate: 92, date: "<b>" })?.date === null);

  const service = await rateService(t);
  const env = await startTestEnv(t, "exchange_rate", { serverEnv: { EXCHANGE_RATE_URL: service.url, USD_TO_INR: "90" } });
  const rate = async () => (await env.call("GET", "/api/exchange-rate")).body;

  // The server asks for the rate as it starts; wait for the answer.
  let body = await rate();
  for (let tries = 0; !body.data?.live && tries < 30; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    body = await rate();
  }
  await check("live rate from the service", body.code === 200 && json(body.data) === json({ base: "USD", quote: "INR", rate: 92.56, date: "2026-12-23", live: true }), json(body));
  await rate();
  await rate();
  await check("the rate is kept: one request to the service", service.requests === 1, service.requests);

  // No service: the fixed rate.
  env.use(await env.startServer({ EXCHANGE_RATE_URL: "", USD_TO_INR: "85" }));
  body = await rate();
  await check("no service: USD_TO_INR", json(body.data) === json({ base: "USD", quote: "INR", rate: 85, date: null, live: false }), json(body));

  // The service fails: the fixed rate, and the reason in the log.
  service.answer = { status: 500, body: { message: "down" } };
  const failing = await env.startServer({ EXCHANGE_RATE_URL: service.url, USD_TO_INR: "88" });
  env.use(failing);
  for (let tries = 0; !failing.log.includes("Could not update") && tries < 30; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  body = await rate();
  await check("service fails: USD_TO_INR", body.data.rate === 88 && body.data.live === false, json(body));
  await check("service fails: logged", failing.log.includes("Could not update the dollar to rupee rate (the service answered 500)"), failing.log);

  service.answer = { status: 200, body: "not json" };
  const broken = await env.startServer({ EXCHANGE_RATE_URL: service.url, USD_TO_INR: "88" });
  env.use(broken);
  for (let tries = 0; !broken.log.includes("Could not update") && tries < 30; tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  body = await rate();
  await check("broken answer: USD_TO_INR", body.data.rate === 88 && body.data.live === false, json(body));
  await check("broken answer: logged", broken.log.includes("the answer had no usable rate"), broken.log);

  // A mistake in USD_TO_INR: the default rate, with a warning.
  const mistyped = await env.startServer({ EXCHANGE_RATE_URL: "", USD_TO_INR: "92,5" });
  env.use(mistyped);
  body = await rate();
  await check("mistyped USD_TO_INR: the default rate", body.data.rate === 92.5 && body.data.live === false, json(body));
  await check("mistyped USD_TO_INR: warned", mistyped.log.includes("USD_TO_INR must be a number"), mistyped.log);
});
