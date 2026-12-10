// Uses the image uploader in an installed Chrome, at the size of a phone. The
// app runs in development mode against an imitation of Supabase Storage.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import sharp from "sharp";
import { acceptedImageTypes } from "../src/lib/vendor-images/prepare-image.ts";

const projectDir = fileURLToPath(new URL("..", import.meta.url));
const vendorId = "22222222-2222-2222-2222-222222222222";
const maxImages = 12;

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8")).VendorImages;
}

// ---------------------------------------------------------------------------
// Imitation of Supabase
// ---------------------------------------------------------------------------
const storage = {
  files: [], // { path, body, type, headers }
  /** "uploadRefused", "uploadDropped", "deleteFails", "orderFails" or null */
  problem: null,
};

const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const { pathname } = new URL(request.url, "http://localhost");

  const send = (status, content, type = "application/json") => {
    response.writeHead(status, {
      "content-type": type,
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "*",
      // "*" does not cover the authorization header.
      "access-control-allow-headers": `authorization, ${request.headers["access-control-request-headers"] ?? "*"}`,
    });
    response.end(Buffer.isBuffer(content) ? content : JSON.stringify(content));
  };
  const databaseError = { statusCode: "500", error: "DatabaseError", message: "failed" };

  if (request.method === "OPTIONS") return send(200, {});

  const publicPrefix = "/storage/v1/object/public/vendor-images/";
  if (pathname.startsWith(publicPrefix)) {
    const file = storage.files.find(({ path }) => path === pathname.slice(publicPrefix.length));
    return file ? send(200, file.body, file.type) : send(404, {});
  }

  const uploadPrefix = "/storage/v1/object/vendor-images/";
  if (request.method === "POST" && pathname.startsWith(uploadPrefix)) {
    if (storage.problem === "uploadDropped") return request.socket.destroy();
    if (storage.problem === "uploadRefused") {
      return send(400, { statusCode: "403", error: "Unauthorized", message: "row-level security" });
    }
    if (storage.files.length >= maxImages) {
      return send(500, { ...databaseError, message: "vendor_image_limit_reached" });
    }
    const { headers } = request;
    storage.files.push({
      path: pathname.slice(uploadPrefix.length),
      body,
      type: headers["content-type"],
      headers,
    });
    return send(200, {});
  }

  if (request.method === "DELETE") {
    if (storage.problem === "deleteFails") return send(500, databaseError);
    const { prefixes } = JSON.parse(body);
    const removed = storage.files.filter(({ path }) => prefixes.includes(path));
    storage.files = storage.files.filter((file) => !removed.includes(file));
    return send(
      200,
      removed.map(({ path }) => ({ name: path })),
    );
  }

  if (pathname === "/rest/v1/rpc/reorder_vendor_images") {
    if (storage.problem === "orderFails") return send(500, databaseError);
    const { paths } = JSON.parse(body);
    storage.files.sort((a, b) => paths.indexOf(a.path) - paths.indexOf(b.path));
    return send(200, null);
  }

  if (pathname === "/rest/v1/vendor_images") {
    return send(
      200,
      storage.files.map(({ path }) => ({ storage_path: path })),
    );
  }
  send(404, {});
});

// ---------------------------------------------------------------------------
// App, browser and photos
// ---------------------------------------------------------------------------
const phone = { width: 375, height: 740, isMobile: true, hasTouch: true };
const photos = [];
let app, appServer, appUrl, browser, page, tempDir, wrongTypeFile, corruptFile;

/** @returns the port */
const listen = (server) =>
  new Promise((resolve) => server.listen(0, () => resolve(server.address().port)));

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), "image-uploader-"));
  for (let i = 0; i < maxImages + 2; i++) {
    const file = path.join(tempDir, `photo-${i}.jpg`);
    const noise = { type: "gaussian", mean: 60 + i * 9, sigma: 12 };
    await sharp({ create: { width: 2400, height: 1800, channels: 3, background: "#a33", noise } })
      .jpeg()
      .toFile(file);
    photos.push(file);
  }
  wrongTypeFile = path.join(tempDir, "wrong-type.gif");
  await writeFile(wrongTypeFile, "GIF89a");
  corruptFile = path.join(tempDir, "corrupt.jpg");
  await writeFile(corruptFile, "not an image");

  // These take precedence over .env.local, so no real project is contacted.
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://localhost:${await listen(supabase)}`;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-key";
  process.env.TEST_PAGES = "1";
  process.env.NODE_ENV = "development";
  const { default: next } = await import("next");
  let handle;
  appServer = createServer((request, response) => handle(request, response));
  const port = await listen(appServer);
  app = next({ dev: true, dir: projectDir, port, httpServer: appServer });
  await app.prepare();
  handle = app.getRequestHandler();
  appUrl = `http://localhost:${port}`;

  browser = await puppeteer.launch({ channel: "chrome", headless: true });
  page = await browser.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport(phone);
});

after(async () => {
  await browser?.close();
  await app?.close();
  for (const server of [appServer, supabase]) {
    server?.closeAllConnections();
    server?.close();
  }
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(condition, description) {
  for (let i = 0; i < 300; i++) {
    if (await condition()) return;
    await sleep(100);
  }
  assert.fail(`never happened: ${description}`);
}

async function open(locale) {
  await page.goto(`${appUrl}/${locale}/test-pages/image-uploader`, { waitUntil: "load" });
  await page.waitForFunction(() => {
    const input = document.querySelector("input[type=file]");
    return input && Object.keys(input).some((key) => key.startsWith("__reactProps"));
  });
  // A session, as Supabase keeps it in the browser.
  await page.evaluate(() => {
    const session = {
      access_token: "test-token",
      refresh_token: "test-refresh-token",
      token_type: "bearer",
      expires_in: 36000,
      expires_at: Math.floor(Date.now() / 1000) + 36000,
      user: { id: "test-user" },
    };
    const value = btoa(JSON.stringify(session))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    document.cookie = `sb-localhost-auth-token=base64-${value};path=/`;
  });
}

async function choose(files, { camera = false } = {}) {
  const inputs = await page.$$("input[type=file]");
  await inputs[camera ? 1 : 0].uploadFile(...files);
}

const storedPaths = () => storage.files.map((file) => file.path);

const shownPaths = () =>
  page.$$eval("li:has(button[aria-label]) img", (images) =>
    images.map((image) => image.src.split("/vendor-images/")[1]),
  );

const countShown = (count) =>
  until(async () => (await shownPaths()).length === count, `${count} saved photos shown`);

const alerts = async () => {
  await page.waitForSelector("section [role=alert]");
  return page.$$eval("section [role=alert]", (items) => items.map((item) => item.textContent));
};

const visibleButtons = () =>
  page.$$eval("section button", (buttons) =>
    buttons.filter((button) => button.offsetParent).map((button) => button.textContent.trim()),
  );

async function press(label) {
  await page.evaluate((label) => {
    const matches = (button) =>
      button.getAttribute("aria-label") === label || button.textContent.trim() === label;
    [...document.querySelectorAll("section button")].find(matches).click();
  }, label);
}

const text = (locale, key, values = {}) => {
  const message = key.split(".").reduce((all, part) => all[part], messages[locale]);
  return message.replace(/\{(\w+)\}/g, (_, name) => values[name]);
};

const fitsScreen = () =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Confirms or cancels the next question of the page. @returns a promise of its text */
const answerDialog = (accept) =>
  new Promise((resolve) =>
    page.once("dialog", async (dialog) => {
      await (accept ? dialog.accept() : dialog.dismiss());
      resolve(dialog.message());
    }),
  );

// ---------------------------------------------------------------------------
// Tests. They run in order and share the stored files.
// ---------------------------------------------------------------------------
test("a touch screen offers the camera", async () => {
  await open("en");
  assert.ok((await visibleButtons()).includes(text("en", "takePhoto")));
  const inputs = await page.$$eval("input[type=file]", (inputs) =>
    inputs.map(({ accept, multiple, attributes }) => ({
      accept,
      multiple,
      capture: attributes.capture?.value ?? null,
    })),
  );
  const accept = acceptedImageTypes.join(",");
  assert.deepEqual(inputs, [
    { accept, multiple: true, capture: null },
    { accept, multiple: false, capture: "environment" },
  ]);
});

test("uploading shows progress", async () => {
  const devtools = await page.createCDPSession();
  const limitSpeed = (uploadThroughput) =>
    devtools.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 20,
      downloadThroughput: -1,
      uploadThroughput,
    });
  await limitSpeed(120 * 1024);
  await choose(photos.slice(0, 2));
  const values = new Set();
  await until(async () => {
    const value = await page.$$eval("progress", (items) => items[0]?.value);
    if (value !== undefined) values.add(value);
    return (await shownPaths()).length === 2;
  }, "both photos uploaded");
  await limitSpeed(-1);
  await devtools.detach();
  assert.ok(values.size > 3, `only ${values.size} different values`);
});

test("files are small WebP images in the vendor's folder", () => {
  assert.equal(storage.files.length, 2);
  for (const { path, type, body } of storage.files) {
    assert.match(
      path,
      new RegExp(`^${vendorId}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.webp$`),
    );
    assert.equal(type, "image/webp");
    assert.ok(body.length < 330 * 1024, `${body.length} bytes`);
  }
});

test("uploads carry the session, the project key and a cache time", () => {
  for (const { headers } of storage.files) {
    assert.equal(headers.authorization, "Bearer test-token");
    assert.equal(headers.apikey, "test-key");
    assert.equal(headers["cache-control"], "max-age=31536000");
  }
});

test("a photo from the camera is uploaded", async () => {
  await choose([photos[2]], { camera: true });
  await countShown(3);
});

test("two quick moves are both saved", async () => {
  const [a, b, c] = storedPaths();
  await press(text("en", "moveLater", { number: 1 }));
  await sleep(100);
  await press(text("en", "moveLater", { number: 2 }));
  await until(() => storedPaths().join() === [b, c, a].join(), "new order saved");
  assert.deepEqual(await shownPaths(), [b, c, a]);
});

test("a failed move is reported", async () => {
  storage.problem = "orderFails";
  await press(text("en", "moveLater", { number: 1 }));
  assert.deepEqual(await alerts(), [text("en", "orderError")]);
});

test("a failed move is undone", async () => {
  await until(async () => (await shownPaths()).join() === storedPaths().join(), "order restored");
  storage.problem = null;
});

test("cancelling a deletion keeps the photo", async () => {
  const answered = answerDialog(false);
  await press(text("en", "delete", { number: 1 }));
  assert.equal(await answered, text("en", "confirmDelete"));
  await sleep(300);
  assert.equal(storage.files.length, 3);
});

test("a failed deletion is reported and keeps the photo", async () => {
  storage.problem = "deleteFails";
  answerDialog(true);
  await press(text("en", "delete", { number: 1 }));
  assert.deepEqual(await alerts(), [text("en", "deleteError")]);
  assert.equal((await shownPaths()).length, 3);
  storage.problem = null;
});

test("a confirmed deletion removes the photo", async () => {
  const [first, ...others] = storedPaths();
  answerDialog(true);
  await press(text("en", "delete", { number: 1 }));
  await countShown(2);
  assert.ok(!storedPaths().includes(first));
  assert.deepEqual(await shownPaths(), others);
});

for (const locale of ["en", "ar"]) {
  const failures = [
    ["a file of the wrong type", "wrongType", () => wrongTypeFile, null],
    ["a corrupt file", "wrongType", () => corruptFile, null],
    ["an upload that is not allowed", "notAllowed", () => photos[0], "uploadRefused"],
    ["a lost connection", "network", () => photos[0], "uploadDropped"],
  ];
  for (const [name, key, file, problem] of failures) {
    test(`${locale}: ${name} is reported`, async () => {
      storage.problem = problem;
      await open(locale);
      await choose([file()]);
      assert.deepEqual(await alerts(), [text(locale, `errors.${key}`)]);
      storage.problem = null;
    });
  }

  // Follows the lost connection above.
  test(`${locale}: trying again uploads the photo`, async () => {
    const stored = storage.files.length;
    await press(text(locale, "retry"));
    await until(() => storage.files.length === stored + 1, "photo uploaded");
    await countShown(1);
  });
}

// The page starts out empty although photos are stored, as if they had been
// added on another device: it allows 12, the server fewer.
test("choosing too many photos is reported", async () => {
  await open("ar");
  await choose(photos);
  const notice = text("ar", "errors.limitReached", { max: maxImages });
  assert.equal((await alerts())[0], notice);
});

test("no more photos can be chosen when full", async () => {
  assert.equal(await page.$eval("section button", (button) => button.disabled), true);
});

test("the limit of the server holds", async () => {
  await until(async () => {
    const busy = await page.$$eval(
      "li",
      (items) => items.filter((item) => !item.querySelector("button")).length,
    );
    return busy === 0;
  }, "all uploads finished");
  assert.equal(storage.files.length, maxImages);
});

test("photos added elsewhere appear when the server refuses another", async () => {
  await countShown(maxImages);
  assert.deepEqual(await shownPaths(), storedPaths());
});

for (const width of [375, 320]) {
  test(`nothing is wider than a ${width}px screen`, async () => {
    await page.setViewport({ ...phone, width });
    assert.ok(await fitsScreen());
  });
}

test("the camera is not offered with a mouse", async () => {
  await page.setViewport({ width: 1280, height: 800 });
  await open("en");
  const buttons = await visibleButtons();
  assert.ok(buttons.includes(text("en", "choose")));
  assert.ok(!buttons.includes(text("en", "takePhoto")));
});
