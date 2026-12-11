// Uses the onboarding wizard and the dashboard in an installed Chrome, at the
// size of a small phone, in both languages. The app runs in development mode
// against imitations of Supabase and of the map's server.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { startApp } from "./app.mjs";
import { ewkb, mapStyle, mapStyleUrl, sessionCookie } from "./fakes.mjs";

const userId = "11111111-1111-1111-1111-111111111111";
const vendorId = "22222222-2222-2222-2222-222222222222";
const basra = { lat: 30.5085, lng: 47.7804 };

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8"));
}

// ---------------------------------------------------------------------------
// Imitation of Supabase
// ---------------------------------------------------------------------------
const primaryKeys = {
  vendors: ["id"],
  vendor_categories: ["vendor_id", "category_id"],
  vendor_contacts: ["vendor_id"],
  vendor_packages: ["id"],
};
let db; // the rows of each table
let deletion; // { calls, checkError, storageFails }, see deleteListing()
let failNext; // the table whose next write fails, or null
const selects = new Set(); // the column list of every read

function resetDatabase() {
  failNext = null;
  deletion = { calls: [], checkError: null, storageFails: false };
  db = {
    profiles: [{ id: userId, is_banned: false, banned_reason: null }],
    categories: ["sweets", "decoration"].map((slug, index) => ({
      id: `33333333-3333-3333-3333-33333333333${index}`,
      name_ar: `${slug} ar`,
      name_en: `${slug} en`,
      is_active: true,
    })),
    cities: [
      {
        id: "44444444-4444-4444-4444-444444444444",
        name_ar: "البصرة",
        name_en: "Basra",
        location: ewkb(basra),
      },
    ],
    vendors: [],
    vendor_categories: [],
    vendor_contacts: [],
    vendor_packages: [],
    vendor_images: [],
    reviews: [], // See reviews.test.mjs.
  };
}

const matches = (query) => (row) =>
  [...query].every(([column, filter]) => {
    if (["select", "order", "limit", "offset", "columns", "on_conflict"].includes(column)) return true;
    const value = String(row[column]);
    if (filter.startsWith("eq.")) return value === filter.slice(3);
    if (filter.startsWith("not.in.(")) return !filter.slice(8, -1).split(",").includes(value);
    throw new Error(`filter not imitated: ${column}=${filter}`);
  });

function handleTable(table, { method, headers }, query, body) {
  const rows = db[table];
  const isObject = headers.accept?.includes("vnd.pgrst.object");
  const prefer = String(headers.prefer ?? "");
  const answer = (found, status) => {
    if (!isObject) return [status, found];
    if (found.length === 1) return [status, found[0]];
    return [406, { code: "PGRST116", details: `The result contains ${found.length} rows` }];
  };

  if (method === "GET") {
    selects.add(`${table}: ${query.get("select")}`);
    const found = rows.filter(matches(query));
    if (!query.get("select")?.includes("vendor_images(")) return answer(found, 200);
    const vendor_images = db.vendor_images;
    return answer(found.map((row) => ({ ...row, vendor_images })), 200);
  }
  if (failNext === table) {
    failNext = null;
    return [500, { code: "XX000", message: "failed" }];
  }
  if (method === "POST") {
    const added = [JSON.parse(body)].flat().map((values) => {
      const keys = primaryKeys[table];
      const existing = rows.find((row) => keys.every((key) => row[key] === values[key]));
      if (existing) {
        assert.match(prefer, /resolution=/, `duplicate row in ${table}`);
        return Object.assign(existing, values);
      }
      const row = table === "vendors" ? { id: vendorId, ...newVendor, ...values } : { ...values };
      rows.push(row);
      return row;
    });
    return prefer.includes("return=representation") ? answer(added, 201) : [201, null];
  }
  if (method === "PATCH") {
    const changed = rows.filter(matches(query));
    for (const row of changed) Object.assign(row, JSON.parse(body));
    return prefer.includes("return=representation") ? answer(changed, 200) : [204, null];
  }
  if (method === "DELETE") {
    const isRemoved = matches(query);
    db[table] = rows.filter((row) => !isRemoved(row));
    return [204, null];
  }
  return [404, {}];
}

const newVendor = { slug: "um-ali-1234", is_suspended: false, suspended_reason: null };
const image = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#a33" } })
  .jpeg()
  .toBuffer();

const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  const { pathname, searchParams } = new URL(request.url, "http://localhost");

  let status = 404;
  let content = {};
  const uploadPrefix = "/storage/v1/object/vendor-images/";
  const tableName = /^\/rest\/v1\/(\w+)$/.exec(pathname)?.[1];
  if (request.method === "OPTIONS") status = 200;
  else if (pathname === "/auth/v1/user") {
    [status, content] = [200, { id: userId, aud: "authenticated", email: "a@example.com" }];
  } else if (pathname === "/rest/v1/rpc/get_vendor_location") {
    const [, lng, lat] = /POINT\((\S+) (\S+)\)/.exec(db.vendors[0]?.location ?? "") ?? [];
    [status, content] = [200, lat ? [{ lat: Number(lat), lng: Number(lng) }] : []];
  } else if (pathname === "/rest/v1/rpc/check_listing_deletion") {
    deletion.calls.push("check");
    const code = deletion.checkError;
    [status, content] = code ? [400, { code, message: "refused" }] : [204, null];
  } else if (pathname === "/rest/v1/rpc/delete_own_listing") {
    deletion.calls.push(`delete ${JSON.parse(body).vendor_id}`);
    db.vendors = [];
    [status, content] = [204, null];
  } else if (pathname === "/storage/v1/object/vendor-images" && request.method === "DELETE") {
    deletion.calls.push("photos");
    const { prefixes } = JSON.parse(body);
    if (deletion.storageFails) [status, content] = [500, { message: "failed" }];
    else {
      [status, content] = [200, prefixes.map((name) => ({ name }))];
      db.vendor_images = db.vendor_images.filter(
        ({ storage_path }) => !prefixes.includes(storage_path),
      );
    }
  } else if (tableName in db) {
    [status, content] = handleTable(tableName, request, searchParams, body);
  } else if (pathname.startsWith("/storage/v1/object/public/")) {
    [status, content] = [200, image];
  } else if (pathname.startsWith(uploadPrefix)) {
    const storage_path = pathname.slice(uploadPrefix.length);
    db.vendor_images.push({ vendor_id: vendorId, storage_path });
    status = 200;
  }

  const isImage = Buffer.isBuffer(content);
  response.writeHead(status, {
    "content-type": isImage ? "image/jpeg" : "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "*",
    "access-control-allow-headers": `authorization, ${request.headers["access-control-request-headers"] ?? "*"}`,
  });
  if (status === 204) response.end();
  else response.end(isImage ? content : JSON.stringify(content));
});

// ---------------------------------------------------------------------------
// Imitation of the map's server
// ---------------------------------------------------------------------------
let mapIsDown = false;

function intercept(request) {
  const url = new URL(request.url());
  if (url.hostname === "localhost" || !url.protocol.startsWith("http")) return request.continue();
  const headers = { "access-control-allow-origin": "*" };
  if (url.href === mapStyleUrl && !mapIsDown) {
    return request.respond({
      headers,
      contentType: "application/json",
      body: JSON.stringify(mapStyle(basra)),
    });
  }
  // Nothing else leaves this computer.
  return request.respond({ status: 404, headers, body: "" });
}

// ---------------------------------------------------------------------------
// App and browser
// ---------------------------------------------------------------------------
const phone = { width: 360, height: 740, isMobile: true, hasTouch: true };
let app, page, tempDir, photo;

before(async () => {
  resetDatabase();
  tempDir = await mkdtemp(path.join(tmpdir(), "vendor-listing-"));
  photo = path.join(tempDir, "photo.jpg");
  await sharp(image).toFile(photo);

  app = await startApp({
    supabase,
    // Chrome without a graphics card only offers WebGL when asked.
    chromeArgs: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await app.browser.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport(phone);
  await page.setRequestInterception(true);
  page.on("request", intercept);
  await app.browser.defaultBrowserContext().overridePermissions(app.appUrl, ["geolocation"]);
});

after(async () => {
  await app?.close();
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

const open = (path) => page.goto(app.appUrl + path, { waitUntil: "load" });
const signIn = () =>
  page.setCookie({ ...sessionCookie(userId), url: app.appUrl });
const signOut = () => page.deleteCookie({ name: "sb-localhost-auth-token", url: app.appUrl });
const currentPath = () => {
  const { pathname, search } = new URL(page.url());
  return pathname + search;
};
const waitForPath = (path) =>
  until(async () => (await currentPath()) === path, `${path} opened`);

/** The translator of a language. */
const translator = (locale) => (key, values = {}) => {
  const message = key.split(".").reduce((all, part) => all[part], messages[locale].Listing);
  return message.replace(/\{(\w+)\}/g, (_, name) => values[name]);
};

/** Presses the button with this text or label, once it can be pressed. */
async function press(label) {
  await page.waitForFunction((label) => {
    const button = [...document.querySelectorAll("main button")].find(
      (button) =>
        button.checkVisibility() &&
        !button.disabled &&
        (button.getAttribute("aria-label") ?? button.textContent.trim()) === label,
    );
    button?.click();
    return Boolean(button);
  }, {}, label);
}

const waitForText = (text) =>
  page.waitForFunction((text) => document.querySelector("main").innerText.includes(text), {}, text);

/** Replaces what is in a field. */
async function fill(name, value, index = 0) {
  await page.waitForSelector(`[name="${name}"]`);
  const field = (await page.$$(`[name="${name}"]`))[index];
  await field.evaluate((element) => element.select());
  await field.press("Backspace");
  await field.type(value);
}
const valueOf = (name) => page.$eval(`[name="${name}"]`, (element) => element.value);

const fieldErrors = () =>
  page.$$eval("[data-field-error]", (items) => items.map((item) => item.textContent));

async function assertFits(description) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= phone.width, `${description} is ${width}px wide`);
}

const waitForStep = (t, step, index) =>
  waitForText(t("progress", { step: index, total: 6, title: t(`steps.${step}`) }));

const tapMap = async () => {
  await page.waitForSelector(".maplibregl-canvas");
  await page.waitForSelector(".maplibregl-ctrl-attrib");
  await sleep(500); // two quick taps would be a double tap
  await (await page.$(".maplibregl-canvas")).tap();
};

// ---------------------------------------------------------------------------
// The whole flow. The tests run in order, each continuing from the last.
// ---------------------------------------------------------------------------
for (const locale of ["ar", "en"]) {
  const t = translator(locale);
  const inLocale = (name, run) => test(`${locale}: ${name}`, run);
  const wizard = `/${locale}/vendor/new`;
  const dashboard = `/${locale}/dashboard`;

  inLocale("both buttons on the home page lead to the wizard", async () => {
    resetDatabase();
    await signOut();
    await open(`/${locale}`);
    const links = await page.$$eval("a", (links) =>
      links.map((link) => link.getAttribute("href")).filter((href) => href.includes("vendor")),
    );
    assert.deepEqual(links, [wizard, wizard]);
  });

  inLocale("logged-out users sign up or log in first", async () => {
    await open(wizard);
    assert.equal(await currentPath(), `/${locale}/signup?next=%2Fvendor%2Fnew`);
    await open(dashboard);
    assert.equal(await currentPath(), `/${locale}/login?next=%2Fdashboard`);
  });

  inLocale("the dashboard sends a user without a vendor to the wizard", async () => {
    await signIn();
    await open(dashboard);
    await waitForPath(wizard);
  });

  inLocale("a step cannot be skipped", async () => {
    await open(`${wizard}?step=prices`);
    await waitForStep(t, "basics", 1);
    await waitForPath(`${wizard}?step=basics`);
    await assertFits("basics");
  });

  inLocale("basics: what is missing is reported, and the first field focused", async () => {
    await press(t("next"));
    await waitForText(t("fixErrors"));
    assert.deepEqual(await fieldErrors(), [
      t("fieldErrors.required"),
      t("fieldErrors.chooseCategory"),
      t("fieldErrors.bioRequired"),
    ]);
    await page.waitForFunction(() => document.activeElement.name === "businessName");
    await assertFits("basics with errors");
  });

  inLocale("basics: errors go away as fields are filled in", async () => {
    await fill("businessName", "Um Ali أم علي");
    for (const box of await page.$$('[name="categoryIds"]')) await box.click();
    await fill("bioEn", "Cakes for every party");
    assert.deepEqual(await fieldErrors(), []);
    await press(t("next"));
    await waitForStep(t, "location", 2);
  });

  inLocale("location: the privacy note is shown", async () => {
    await waitForText(t("map.privacy"));
    await assertFits("location");
  });

  inLocale("location: what is missing is reported", async () => {
    await press(t("next"));
    await waitForText(t("fixErrors"));
    assert.deepEqual(await fieldErrors(), [
      t("fieldErrors.chooseCity"),
      t("fieldErrors.placePin"),
    ]);
  });

  inLocale("location: tapping the map places a pin near the chosen city", async () => {
    await page.select('[name="cityId"]', db.cities[0].id);
    await tapMap();
    await waitForText(t("map.placed"));
    await page.waitForSelector(".maplibregl-marker");
  });

  inLocale("location: the attribution of the map is visible", async () => {
    await page.waitForFunction(() => {
      const attribution = document.querySelector(".maplibregl-ctrl-attrib-inner");
      return attribution?.checkVisibility() && attribution.innerText.includes("OpenStreetMap");
    });
  });

  inLocale("location: the user's own location can be used", async () => {
    await page.setGeolocation({ latitude: 30.1, longitude: 47.1 });
    await press(t("map.useMyLocation"));
    await until(async () => {
      const draft = await page.evaluate(() => Object.values({ ...sessionStorage }).join());
      return draft.includes('"lat":30.1,"lng":47.1');
    }, "location used");
  });

  inLocale("location: changing the city removes the pin", async () => {
    await page.select('[name="cityId"]', "");
    await page.waitForFunction(() => !document.querySelector(".maplibregl-marker"));
    await page.select('[name="cityId"]', db.cities[0].id);
    await tapMap();
    await waitForText(t("map.placed"));
  });

  inLocale("location: the radius goes from 1 to 50", async () => {
    const slider = await page.$('[name="radiusKm"]');
    await slider.press("Home");
    await waitForText(t("radiusValue", { km: 1 }));
    await slider.press("End");
    await waitForText(t("radiusValue", { km: 50 }));
  });

  inLocale("data is kept when going back, forward and reloading", async () => {
    await fill("areaLabel", "Al Ashar");
    await press(t("back"));
    await waitForStep(t, "basics", 1);
    assert.equal(await valueOf("bioEn"), "Cakes for every party");
    await press(t("next"));
    await waitForStep(t, "location", 2);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector('[name="areaLabel"]');
    assert.equal(await valueOf("areaLabel"), "Al Ashar");
    assert.equal(await valueOf("radiusKm"), "50");
    await waitForText(t("map.placed"));
    await press(t("next"));
    await waitForStep(t, "contact", 3);
  });

  inLocale("the browser's back button goes to the previous step", async () => {
    await page.evaluate(() => history.back());
    await waitForStep(t, "location", 2);
    await press(t("next"));
    await waitForStep(t, "contact", 3);
    await assertFits("contact");
  });

  inLocale("contact: wrong details are reported", async () => {
    assert.equal(await valueOf("countryCode"), "+964");
    await fill("phone", "123");
    await page.click('[name="whatsappSame"]');
    await fill("whatsapp", "456");
    await fill("instagram", "not a handle");
    await press(t("next"));
    await waitForText(t("fixErrors"));
    assert.deepEqual(await fieldErrors(), [
      t("fieldErrors.phone"),
      t("fieldErrors.phone"),
      t("fieldErrors.instagram"),
    ]);
    await assertFits("contact with errors");
  });

  inLocale("contact: Arabic digits and a link to a profile are accepted", async () => {
    await fill("phone", "٠٧٧٠١٢٣٤٥٦٧");
    await fill("whatsapp", "0780 987 6543");
    await fill("instagram", "https://www.instagram.com/Um.Ali/");
    await press(t("next"));
    await waitForStep(t, "prices", 4);
    await assertFits("prices");
  });

  inLocale("prices: a wrong range and an empty package are reported", async () => {
    assert.equal(await valueOf("currency"), "IQD");
    await fill("priceMin", "250,000");
    await fill("priceMax", "50000");
    await press(t("addPackage"));
    await press(t("next"));
    await waitForText(t("fixErrors"));
    assert.deepEqual(await fieldErrors(), [
      t("fieldErrors.priceRange"),
      t("fieldErrors.packageTitle"),
      t("fieldErrors.packagePrice"),
    ]);
    await assertFits("prices with errors");
  });

  inLocale("prices: errors go away as they are corrected", async () => {
    await fill("packageTitleEn", "Package"); // one language is enough
    await page.click('[name="packageOnRequest"]');
    assert.deepEqual(await fieldErrors(), [t("fieldErrors.priceRange")]);
    await fill("priceMax", "500000");
    assert.deepEqual(await fieldErrors(), []);
  });

  inLocale("prices: a failure halfway is reported", async () => {
    failNext = "vendor_contacts";
    await press(t("next"));
    await waitForText(t("errors.generic"));
    assert.equal(db.vendors.length, 1);
    assert.equal(db.vendor_contacts.length, 0);
  });

  inLocale("prices: trying again completes the same, hidden vendor", async () => {
    await press(t("next"));
    await waitForStep(t, "photos", 5);
    const { location, ...vendor } = db.vendors[0];
    assert.equal(db.vendors.length, 1);
    assert.deepEqual(vendor, {
      ...newVendor,
      id: vendorId,
      owner_id: userId,
      is_active: false,
      business_name: "Um Ali أم علي",
      bio_ar: null,
      bio_en: "Cakes for every party",
      city_id: db.cities[0].id,
      area_label: "Al Ashar",
      service_radius_km: 50,
      instagram: "um.ali",
      currency: "IQD",
      price_min: 250000,
      price_max: 500000,
      price_note: null,
    });
    const [, lng, lat] = /^SRID=4326;POINT\((\S+) (\S+)\)$/.exec(location);
    assert.ok(Math.abs(lat - basra.lat) < 0.1 && Math.abs(lng - basra.lng) < 0.1, location);
    assert.deepEqual(db.vendor_contacts, [
      { vendor_id: vendorId, phone: "+9647701234567", whatsapp: "+9647809876543" },
    ]);
    assert.equal(db.vendor_categories.length, 2);
    const [item] = db.vendor_packages;
    assert.deepEqual(item, {
      id: item.id,
      vendor_id: vendorId,
      title_ar: null,
      title_en: "Package",
      price: null,
      description: null,
      sort_order: 0,
    });
  });

  inLocale("photos: a photo is uploaded to the vendor", async () => {
    await assertFits("photos");
    await (await page.$("input[type=file]")).uploadFile(photo);
    await until(() => db.vendor_images.length === 1, "photo uploaded");
    assert.ok(db.vendor_images[0].storage_path.startsWith(`${vendorId}/`));
  });

  inLocale("photos: reloading the page stays on the step", async () => {
    await page.reload({ waitUntil: "load" });
    await waitForStep(t, "photos", 5);
    await page.waitForSelector("li img");
  });

  inLocale("a step changed after the vendor was created is saved", async () => {
    await press(t("back"));
    await waitForStep(t, "prices", 4);
    await fill("priceMax", "600000");
    await press(t("removePackageNumber", { number: 1 }));
    await press(t("next"));
    await waitForStep(t, "photos", 5);
    assert.equal(db.vendors[0].price_max, 600000);
    assert.equal(db.vendor_packages.length, 0);
  });

  inLocale("publish: the summary shows everything", async () => {
    await press(t("next"));
    await waitForStep(t, "publish", 6);
    for (const text of [
      "Um Ali أم علي",
      `sweets ${locale} · decoration ${locale}`,
      "Cakes for every party",
      locale === "ar" ? "البصرة" : "Basra",
      "Al Ashar",
      t("radiusValue", { km: 50 }),
      "+9647701234567",
      "+9647809876543",
      "@um.ali",
      t("priceRange", { min: "250,000 IQD", max: "600,000 IQD" }),
    ]) {
      await waitForText(text);
    }
    await page.waitForSelector("main h3 ~ * img, main ul img");
    await assertFits("summary");
    assert.equal(db.vendors[0].is_active, false);
  });

  inLocale("publish: the listing goes live and the dashboard opens", async () => {
    await press(t("publish"));
    await waitForPath(dashboard);
    await waitForText(t("status.live"));
    assert.equal(db.vendors[0].is_active, true);
    await assertFits("dashboard");
  });

  inLocale("a user with a vendor gets the dashboard instead of the wizard", async () => {
    for (const path of [wizard, `${wizard}?step=photos`]) {
      await open(path);
      await waitForPath(dashboard);
    }
  });

  inLocale("dashboard: the public page is linked", async () => {
    await page.waitForSelector(`a[href="/${locale}/vendors/um-ali-1234"]`);
  });

  inLocale("dashboard: every section can be edited", async () => {
    const edits = {
      basics: ["businessName", "New name", () => db.vendors[0].business_name],
      location: ["areaLabel", "Zubair", () => db.vendors[0].area_label],
      contact: ["phone", "7711111111", () => db.vendor_contacts[0].phone.slice(4)],
      prices: ["priceNote", "per person", () => db.vendors[0].price_note],
    };
    for (const [section, [field, value, stored]] of Object.entries(edits)) {
      await press(t("editSection", { section: t(`steps.${section}`) }));
      await fill(field, value);
      await assertFits(section);
      await press(t("save"));
      await until(() => stored() === value, `${section} saved`);
      await page.waitForFunction(() => !document.querySelector("main form"));
    }
    // Nothing else has changed.
    assert.equal(db.vendors[0].price_max, 600000);
    assert.equal(db.vendor_contacts[0].whatsapp, "+9647809876543");
    assert.equal(db.vendor_categories.length, 2);
  });

  inLocale("dashboard: cancelling keeps what is saved", async () => {
    const section = t("editSection", { section: t("steps.basics") });
    await press(section);
    await fill("businessName", "Not saved");
    await press(t("cancel"));
    await press(section);
    assert.equal(await valueOf("businessName"), "New name");
    await press(t("cancel"));
  });

  const openDeletion = async () => {
    await press(t("deletion.title"));
    await page.click('input[name="confirm"]');
    await press(t("deletion.delete"));
  };

  inLocale("dashboard: no photo is lost if the listing may not be deleted", async () => {
    deletion.checkError = "PT403";
    await openDeletion();
    await waitForText(t("deletion.errors.blocked"));
    assert.deepEqual(deletion.calls, ["check"]);
    await assertFits("deletion");
  });

  inLocale("dashboard: the listing is kept if its photos cannot be deleted", async () => {
    Object.assign(deletion, { calls: [], checkError: null, storageFails: true });
    await open(dashboard);
    await openDeletion();
    await waitForText(t("deletion.errors.generic"));
    assert.deepEqual(deletion.calls, ["check", "photos"]);
    assert.equal(db.vendors.length, 1);
    deletion.storageFails = false;
    await open(dashboard);
  });

  inLocale("dashboard: the listing is paused and published again", async () => {
    await press(t("pause"));
    await waitForText(t("status.hidden"));
    assert.equal(db.vendors[0].is_active, false);
    await press(t("unpause"));
    await waitForText(t("status.live"));
    assert.equal(db.vendors[0].is_active, true);
  });

  inLocale("dashboard: an incomplete listing cannot be published", async () => {
    await press(t("pause"));
    await waitForText(t("status.hidden"));
    db.vendor_contacts = [];
    await press(t("unpause"));
    await waitForText(t("errors.incomplete"));
    assert.equal(db.vendors[0].is_active, false);
  });

  inLocale("dashboard: the reasons of a suspension and a ban are shown", async () => {
    Object.assign(db.vendors[0], { is_suspended: true, suspended_reason: "Fake photos" });
    Object.assign(db.profiles[0], { is_banned: true, banned_reason: "Spam" });
    await open(dashboard);
    for (const text of [t("blocked.suspended"), "Fake photos", t("blocked.banned"), "Spam"]) {
      await waitForText(text);
    }
    await waitForText(t("status.blocked"));
  });

  inLocale("dashboard: the listing is deleted, after its photos", async () => {
    Object.assign(db.vendors[0], { is_suspended: false, suspended_reason: null });
    Object.assign(db.profiles[0], { is_banned: false, banned_reason: null });
    deletion.calls = [];
    await open(dashboard);
    await press(t("deletion.title"));
    await page.$eval('input[name="confirm"]', (input) => (input.required = false));
    await press(t("deletion.delete"));
    await waitForText(t("deletion.errors.notConfirmed"));
    assert.deepEqual(deletion.calls, []);

    await page.click('input[name="confirm"]');
    await press(t("deletion.delete"));
    await waitForPath(`/${locale}/account?listing=deleted`);
    await waitForText(messages[locale].Account.listingDeleted);
    assert.deepEqual(deletion.calls, ["check", "photos", `delete ${vendorId}`]);
    assert.deepEqual(db.vendor_images, []);
    await open(dashboard);
    await waitForPath(wizard);
  });

  inLocale("a banned user without a vendor cannot use the wizard", async () => {
    db.profiles[0].is_banned = true;
    await open(wizard);
    await waitForText(t("blocked.bannedNew"));
    assert.equal(await page.$("main form"), null);
  });

  inLocale("without the map, the center of the city can be used", async () => {
    resetDatabase();
    mapIsDown = true;
    try {
      await open(wizard);
      await fill("businessName", "A");
      await page.click('[name="categoryIds"]');
      await fill("bioAr", "نبذة");
      await press(t("next"));
      await waitForText(t("map.failed"));
      await page.select('[name="cityId"]', db.cities[0].id);
      await press(t("map.useCityCentre"));
      await waitForText(t("map.placed"));
      await page.evaluate(() => sessionStorage.clear());
    } finally {
      mapIsDown = false;
    }
  });
}

test("every read lists its columns", () => {
  assert.ok(selects.size > 5);
  for (const select of selects) assert.doesNotMatch(select, /\*|null/);
});
