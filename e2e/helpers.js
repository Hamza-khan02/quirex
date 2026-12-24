// Shared setup for the browser tests. Each test file starts the API on a test
// database (quirex_test_e2e_<name>) with a temporary upload folder, builds and
// serves the frontend, and opens a headless browser. Everything is removed
// afterwards.
import { spawn, execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { chromium } from "playwright-core";
import { startFakeSmtp } from "../Backend/test/fakeSmtp.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BACKEND = path.join(ROOT, "Backend");
const FRONTEND = path.join(ROOT, "frontend");
// mongoose comes from the backend's dependencies.
const mongoose = createRequire(path.join(BACKEND, "package.json"))("mongoose");

export const IMAGE_PATH = path.join(FRONTEND, "public", "img", "9.png");
export const SHOTS = path.join(ROOT, "e2e", "test-results");
const MONGO_URL = (process.env.TEST_MONGODB_URL || "mongodb://127.0.0.1:27017").replace(/\/$/, "");
// Windows ships with Edge, so use it there; elsewhere use Playwright's
// Chromium (`npx playwright-core install chromium`).
const CHANNEL = process.env.PLAYWRIGHT_CHANNEL || (process.platform === "win32" ? "msedge" : undefined);

export const ADMIN = { email: "admin@test.com", password: "TestAdmin123" };

// Records each check as its own subtest: a failure is reported by name and
// the rest of the scenario keeps running.
export const checker = (t) => (name, condition, details = "") =>
  t.test(name, () => assert.ok(condition, details ? String(details) : `Expected: ${name}`));

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

// A 256 x 256 map tile: a pale grid, so maps in screenshots read as maps
// without fetching real tiles.
const gridTile = () => {
  const size = 256;
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3);
    for (let x = 0; x < size; x++) {
      const line = x % 64 === 0 || y % 64 === 0;
      row.set(line ? [214, 222, 232] : [236, 240, 245], 1 + x * 3);
    }
    rows.push(row);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};

// Serves the grid tile for every map tile the app asks for. `tiles.count`
// says how many were asked for.
const startTileServer = async () => {
  const png = gridTile();
  const tiles = { count: 0 };
  const server = http.createServer((req, res) => {
    tiles.count += 1;
    res.writeHead(200, { "Content-Type": "image/png", "Access-Control-Allow-Origin": "*", "Cache-Control": "max-age=3600" });
    res.end(png);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  tiles.url = `http://127.0.0.1:${server.address().port}/tiles/{z}/{x}/{y}.png`;
  tiles.close = () => {
    server.closeAllConnections();
    server.close();
  };
  return tiles;
};

const waitUntil = async (condition, what, ms = 60000) => {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    try {
      if (await condition()) return;
    } catch {
      // Not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${what()}`);
};

const spawnLogged = (args, cwd, env) => {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
  child.log = "";
  child.stdout.on("data", (chunk) => (child.log += chunk));
  child.stderr.on("data", (chunk) => (child.log += chunk));
  return child;
};

// serverEnv: extra environment variables for the API server. browserArgs:
// extra command-line switches for the browser.
export const startApp = async (t, name, { serverEnv = {}, browserArgs = [] } = {}) => {
  // The site's emails land here (`mail` below), never in a real inbox.
  const mail = await startFakeSmtp();
  const [apiPort, webPort] = [await freePort(), await freePort()];
  const API = `http://localhost:${apiPort}`;
  const WEB = `http://localhost:${webPort}`;
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), `quirex-e2e-${name}-`));
  const env = {
    ...process.env,
    NODE_ENV: "test",
    MONGODB_URI: `${MONGO_URL}/quirex_test_e2e_${name}`,
    PORT: String(apiPort),
    JWT_SECRET: "test-secret",
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.password,
    CLIENT_URL: WEB,
    RATE_LIMIT_MAX: "1000",
    TRUST_PROXY: "0",
    UPLOAD_DIR: uploadDir,
    // The AI assistant stays off, even if Backend/.env has a Claude API key;
    // assistant.test.js turns it on against a fake API.
    ASSISTANT_ENABLED: "false",
    ANTHROPIC_API_KEY: "",
    ANTHROPIC_AUTH_TOKEN: "",
    ANTHROPIC_BASE_URL: "",
    // Prices in rupees use this fixed rate rather than the live one.
    EXCHANGE_RATE_URL: "",
    USD_TO_INR: "90",
    // Emails go to the fake mail server, even if Backend/.env sets up SMTP.
    ...mail.env,
    SMTP_USER: "",
    SMTP_PASS: "",
    MAIL_FROM: "",
    APP_URL: "",
    SITE_NAME: "",
    ADMIN_NOTIFY_EMAIL: "",
    ...serverEnv,
  };

  await mongoose.connect(env.MONGODB_URI);
  const procs = [];
  let browser;
  let page;
  // Maps get their tiles from here, never from OpenStreetMap.
  const tiles = await startTileServer();
  t.after(async () => {
    // The last screen, to see where a failed test stopped (CI uploads it).
    if (page) {
      await page.screenshot({ path: path.join(SHOTS, `final-${name}.png`), fullPage: true }).catch(() => {});
      console.log(`[e2e ${name}] final URL: ${page.url()}`);
    }
    await browser?.close();
    for (const proc of procs) proc.kill();
    tiles.close();
    await mail.close();
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  await mongoose.connection.dropDatabase();
  execFileSync(process.execPath, ["scripts/createAdmin.js"], { cwd: BACKEND, env, stdio: "ignore" });

  const backend = spawnLogged(["index.js"], BACKEND, env);
  procs.push(backend);

  // Test the production build (as users get it) rather than the dev server,
  // which re-optimizes dependencies and reloads pages on a fresh machine.
  const vite = path.join(FRONTEND, "node_modules", "vite", "bin", "vite.js");
  const distDir = path.join(uploadDir, "dist");
  execFileSync(process.execPath, [vite, "build", "--outDir", distDir, "--emptyOutDir", "--logLevel", "error"], {
    cwd: FRONTEND,
    env: { ...process.env, VITE_API_BASE_URL: API, VITE_IMAGE_BASE_URL: API, VITE_MAP_TILE_URL: tiles.url, VITE_MAP_ATTRIBUTION: "Test tiles" },
    stdio: "ignore",
  });
  const preview = spawnLogged([vite, "preview", "--outDir", distDir, "--port", String(webPort), "--strictPort"], FRONTEND, process.env);
  procs.push(preview);

  await waitUntil(() => backend.log.includes("Server running"), () => `the API server:\n${backend.log}`);
  await waitUntil(async () => (await fetch(WEB)).ok, () => `the frontend preview server:\n${preview.log}`);

  browser = await chromium.launch({ channel: CHANNEL, headless: true, args: browserArgs });
  page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  // CI machines are slower than a laptop; allow more time for each step.
  page.setDefaultTimeout(20000);
  // E2E_CPU_THROTTLE=4 makes the page run 4x slower, to reproduce timing
  // problems that only show up on slow machines (Chromium/Edge only).
  const throttle = Number(process.env.E2E_CPU_THROTTLE || 0);
  if (throttle > 1) {
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  }
  const consoleProblems = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) consoleProblems.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => consoleProblems.push(`pageerror: ${error.message}`));
  fs.mkdirSync(SHOTS, { recursive: true });

  const apiCall = async (method, url, { json, form, token } = {}) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    let body;
    if (json) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    }
    if (form) {
      body = new FormData();
      // An array sends the field once per item (several amenities, photos).
      for (const [key, value] of Object.entries(form)) {
        for (const item of Array.isArray(value) ? value : [value]) body.append(key, item);
      }
    }
    return (await fetch(API + url, { method, headers, body })).json();
  };
  const png = fs.readFileSync(IMAGE_PATH);
  const image = () => new File([png], "house.png", { type: "image/png" });

  // db: the test database, for data the app can't create yet (older records).
  return { page, API, WEB, apiCall, image, consoleProblems, backend, db: mongoose.connection, tiles, mail };
};
