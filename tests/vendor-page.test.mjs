// Uses the public page of a vendor in an installed Chrome, at the size of a
// small phone, in both languages. The app runs in development mode against
// imitations of Supabase and of the map's server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { startApp } from "./app.mjs";
import { ewkb, mapStyle, mapStyleUrl, sessionCookie, userOf } from "./fakes.mjs";

const ownerId = "11111111-1111-1111-1111-111111111111";
const otherId = "11111111-1111-1111-1111-111111111112";
const adminId = "11111111-1111-1111-1111-111111111113";
const bannedId = "11111111-1111-1111-1111-111111111114";
const cityId = "44444444-4444-4444-4444-444444444444";
const exact = { lat: 30.512345, lng: 47.787654 };
const approximate = { lat: 30.51, lng: 47.79 };
const phone = "+9647701234567";
const whatsapp = "+9647809876543";

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8"));
}

// ---------------------------------------------------------------------------
// Imitation of Supabase. Each listing belongs to a test: the app remembers
// the public ones.
// ---------------------------------------------------------------------------
const [sweets, decoration] = [
  ["حلويات", "Sweets"],
  ["ديكور", "Decoration"],
].map(([name_ar, name_en], index) => ({
  id: `33333333-3333-3333-3333-33333333333${index}`,
  name_ar,
  name_en,
  is_active: true,
  sort_order: index,
}));
const basra = { id: cityId, slug: "basra", country_code: "IQ", name_ar: "البصرة", name_en: "Basra", location: ewkb(approximate) };

let lastId = 0;
function listing(slug, changes = {}) {
  const id = `22222222-2222-2222-2222-${String(++lastId).padStart(12, "0")}`;
  return {
    id,
    slug,
    owner_id: bannedId,
    business_name: `Name of ${slug}`,
    bio_ar: null,
    bio_en: "Cakes for <every> party",
    city_id: cityId,
    area_label: "Al Ashar",
    service_radius_km: 10,
    price_min: 250000,
    price_max: 500000,
    currency: "IQD",
    price_note: "per person",
    instagram: "um.ali",
    is_verified: true,
    is_active: true,
    is_suspended: false,
    suspended_reason: null,
    approx_location: ewkb(approximate),
    // From other tables:
    categories: [decoration, sweets],
    contact: { vendor_id: id, phone, whatsapp },
    images: [2, 1, 3].map((number) => ({
      id: `image-${number}`,
      storage_path: `${id}/photo-${number}.webp`,
      sort_order: number,
    })),
    packages: [
      { title_ar: null, title_en: "Second", price: null, description: null, sort_order: 1 },
      { title_ar: "الأولى", title_en: null, price: 75000, description: "Wow", sort_order: 0 },
    ].map((item, index) => ({ id: `55555555-5555-5555-5555-55555555555${index}`, ...item })),
    ...changes,
  };
}

const anyOwner = "11111111-1111-1111-1111-111111111115";
const editors = {
  ar: "11111111-1111-1111-1111-111111111116",
  en: "11111111-1111-1111-1111-111111111117",
};
const vendors = [
  listing("public-page", { owner_id: anyOwner }),
  listing("arabic-bio", { owner_id: anyOwner, bio_ar: "نبذة", bio_en: null, images: [] }),
  listing("no-contact", { owner_id: anyOwner, contact: null }),
  listing("paused", { owner_id: ownerId, is_active: false }),
  listing("suspended", { owner_id: ownerId, is_suspended: true }),
  listing("banned"),
];
const noWhatsapp = listing("no-whatsapp", { owner_id: anyOwner });
noWhatsapp.contact.whatsapp = null;
vendors.push(noWhatsapp);

const isPublic = (vendor) =>
  vendor.is_active && !vendor.is_suspended && vendor.owner_id !== bannedId;

let contactRequests = 0;
let locationRequests = 0;
let contactFails = false;
let isLimited = false;

/** The rows of a table that a user can read. */
function rowsOf(table, user) {
  const readable = vendors.filter(
    (vendor) => isPublic(vendor) || vendor.owner_id === user || user === adminId,
  );
  const children = (key) =>
    readable.flatMap((vendor) => vendor[key].map((row) => ({ vendor_id: vendor.id, ...row })));
  switch (table) {
    case "vendors":
      return readable;
    case "cities":
      return [basra];
    case "categories":
      return [sweets, decoration];
    case "vendor_categories":
      return children("categories").map(({ vendor_id, id }) => ({ vendor_id, category_id: id }));
    case "vendor_images":
      return children("images").sort((a, b) => a.sort_order - b.sort_order);
    case "vendor_packages":
      return children("packages").sort((a, b) => a.sort_order - b.sort_order);
    case "vendor_contacts":
      return readable.filter(({ owner_id }) => owner_id === user).map(({ contact }) => contact);
    case "reviews":
    case "public_profiles":
      return []; // See reviews.test.mjs.
    case "profiles":
      return [{ id: user, is_banned: user === bannedId, banned_reason: null }];
  }
}

/** With the rows of other tables, in no particular order. */
const embed = (vendor) => ({
  ...vendor,
  cities: basra,
  vendor_categories: vendor.categories.map((categories) => ({ categories })),
  vendor_images: vendor.images,
  vendor_packages: vendor.packages,
});

function handle(request, pathname, query, body) {
  const user = userOf(request);
  if (pathname === "/auth/v1/user") return [200, { id: user, aud: "authenticated" }];

  const args = body ? JSON.parse(body) : null;
  const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(pathname)?.[1];
  if (rpc) {
    const vendor = vendors.find(({ id }) => id === args.vendor_id);
    switch (rpc) {
      case "is_vendor_public":
        return [200, isPublic(vendor)];
      case "get_vendor_location":
        return [200, vendor.owner_id === user ? [exact] : []];
      case "get_vendor_contact": {
        contactRequests++;
        if (isLimited) return [429, { code: "PT429", message: "too many" }];
        if (contactFails) return [500, { message: "failed" }];
        const { contact } = vendor;
        return answer(request, isPublic(vendor) && contact ? [contact] : []);
      }
      case "get_vendor_ratings":
        return answer(request, []);
      case "reorder_vendor_images":
        for (const image of vendors.flatMap(({ images }) => images)) {
          const position = args.paths.indexOf(image.storage_path);
          if (position >= 0) image.sort_order = position;
        }
        return [204, null];
    }
  }

  const table = /^\/rest\/v1\/(\w+)$/.exec(pathname)?.[1];
  const filters = [...query].filter(([, value]) => value.startsWith("eq."));
  const rows = rowsOf(table, user)?.filter((row) =>
    filters.every(([column, value]) => String(row[column]) === value.slice(3)),
  );
  if (!rows) return [404, {}];
  if (request.method === "GET") {
    if (query.get("select") === "approx_location") locationRequests++;
    return answer(request, table === "vendors" ? rows.map(embed) : rows);
  }
  if (request.method === "PATCH" && table === "vendors") {
    for (const row of rows) Object.assign(row, args);
    return answer(request, rows);
  }
  if (request.method === "POST" && table === "vendor_packages") {
    for (const { vendor_id, ...values } of args) {
      const { packages } = vendors.find(({ id }) => id === vendor_id);
      Object.assign(
        packages.find(({ id }) => id === values.id),
        values,
      );
    }
    return [201, null];
  }
  return [201, null]; // The other writes change nothing that is tested here.
}

function answer({ headers }, rows) {
  if (!headers.accept?.includes("vnd.pgrst.object")) return [200, rows];
  if (rows.length === 1) return [200, rows[0]];
  return [406, { code: "PGRST116", details: `The result contains ${rows.length} rows` }];
}

const image = await sharp({ create: { width: 80, height: 60, channels: 3, background: "#a33" } })
  .webp()
  .toBuffer();

const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const isImage = pathname.startsWith("/storage/v1/object/public/vendor-images/");

  let status = 200;
  let content = null;
  if (isImage) content = image;
  else if (request.method !== "OPTIONS") {
    [status, content] = handle(request, pathname, searchParams, Buffer.concat(chunks).toString());
  }
  response.writeHead(status, {
    "content-type": isImage ? "image/webp" : "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "*",
    "access-control-allow-headers": `authorization, ${request.headers["access-control-request-headers"] ?? "*"}`,
  });
  if (status === 204) response.end();
  else response.end(isImage ? content : JSON.stringify(content));
});

// ---------------------------------------------------------------------------
// App and browser
// ---------------------------------------------------------------------------
const screen = { width: 360, height: 740, isMobile: true, hasTouch: true };
const outside = []; // what the browser asked other sites for
let app, page;

function intercept(request) {
  const url = new URL(request.url());
  if (url.hostname === "localhost" || !url.protocol.startsWith("http")) return request.continue();
  outside.push(url.href);
  // The browser stays on a page when the next one answers with status 204.
  if (url.hostname === "wa.me") return request.respond({ status: 204 });
  const headers = { "access-control-allow-origin": "*" };
  if (url.href === mapStyleUrl) {
    return request.respond({
      headers,
      contentType: "application/json",
      body: JSON.stringify(mapStyle(approximate)),
    });
  }
  return request.respond({ status: 404, headers, body: "" });
}

async function openTab() {
  await page?.close();
  page = await app.browser.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport(screen);
  await page.setRequestInterception(true);
  page.on("request", intercept);
}

before(async () => {
  app = await startApp({
    supabase,
    // Chrome without a graphics card only offers WebGL when asked.
    chromeArgs: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  await openTab();
});

after(() => app?.close());

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function until(condition, description) {
  for (let i = 0; i < 300; i++) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`never happened: ${description}`);
}

/** The page as the server sends it, to nobody in particular or to a user. */
async function get(path, userId) {
  const cookie = userId && sessionCookie(userId);
  const response = await fetch(app.appUrl + path, {
    headers: cookie ? { cookie: `${cookie.name}=${cookie.value}` } : {},
    redirect: "manual",
  });
  return { status: response.status, html: await response.text() };
}

const open = (path) => page.goto(app.appUrl + path, { waitUntil: "load" });

async function openAs(userId, path) {
  await page.setCookie({ ...sessionCookie(userId), url: app.appUrl });
  await open(path);
}
const signOut = () => page.deleteCookie({ name: "sb-localhost-auth-token", url: app.appUrl });

const waitForText = (text) =>
  page.waitForFunction((text) => document.querySelector("main")?.innerText.includes(text), {}, text);

/** Presses the button with this text or label, once it can be pressed. */
const press = (label) =>
  page.waitForFunction(
    (label) => {
      const button = [...document.querySelectorAll("main button")].find(
        (button) =>
          button.checkVisibility() &&
          !button.disabled &&
          // React has to be ready for it.
          Object.keys(button).some((key) => key.startsWith("__reactProps")) &&
          (button.getAttribute("aria-label") ?? button.textContent.trim()) === label,
      );
      button?.click();
      return Boolean(button);
    },
    {},
    label,
  );

async function assertFits(description) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= screen.width, `${description} is ${width}px wide`);
}

/** The attribute of the elements in a page's HTML that match a pattern. */
const tags = (html, pattern) => [...html.matchAll(/<(?:meta|link)\b[^>]*>/g)]
  .map(([tag]) => tag)
  .filter((tag) => pattern.test(tag))
  .map((tag) => /(?:content|href)="([^"]*)"/.exec(tag)[1]);

// ---------------------------------------------------------------------------
for (const locale of ["ar", "en"]) {
  const t = messages[locale].VendorPage;
  const tListing = messages[locale].Listing;
  const inLocale = (name, run) => test(`${locale}: ${name}`, run);
  const path = `/${locale}/vendors/public-page`;

  inLocale("the server sends the whole listing", async () => {
    const { status, html } = await get(path);
    assert.equal(status, 200);
    for (const text of [
      "Name of public-page",
      locale === "ar" ? "حلويات" : "Sweets",
      locale === "ar" ? "البصرة" : "Basra",
      "Al Ashar",
      "Cakes for &lt;every&gt; party",
      t.verified,
      "الأولى",
      "Second",
    ]) {
      assert.ok(html.includes(text), text);
    }
  });

  inLocale("the HTML has no phone number and no coordinates", async () => {
    const before = contactRequests;
    const { html } = await get(path);
    for (const secret of [phone, whatsapp, "7701234567", "7809876543", "wa.me", "tel:"]) {
      assert.ok(!html.includes(secret), secret);
    }
    const { lat, lng } = approximate;
    for (const secret of [lat, lng, exact.lat, exact.lng, ewkb(approximate)]) {
      assert.ok(!html.includes(String(secret)), String(secret));
    }
    assert.equal(contactRequests, before);
  });

  inLocale("what search engines are told", async () => {
    const { html } = await get(path);
    const category = locale === "ar" ? "حلويات" : "Sweets";
    const city = locale === "ar" ? "البصرة" : "Basra";
    const title =
      locale === "ar"
        ? `Name of public-page - ${category} في ${city} | عزيمة`
        : `Name of public-page - ${category} in ${city} | Azeema`;
    assert.equal(/<title[^>]*>([^<]*)</.exec(html)[1], title);
    assert.deepEqual(tags(html, /name="description"/), ["Cakes for &lt;every&gt; party"]);
    assert.deepEqual(tags(html, /property="og:title"/), [title]);
    assert.match(tags(html, /property="og:image"/)[0], /\/photo-1\.webp$/);

    const origin = new URL(tags(html, /rel="canonical"/)[0]).origin;
    assert.equal(tags(html, /rel="canonical"/)[0], origin + path);
    const alternate = (language) => tags(html, new RegExp(`hrefLang="${language}"`, "i"))[0];
    assert.equal(alternate("ar"), `${origin}/ar/vendors/public-page`);
    assert.equal(alternate("en"), `${origin}/en/vendors/public-page`);

    const json = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1];
    const { image, url, ...data } = JSON.parse(json);
    assert.deepEqual(data, {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Name of public-page",
      description: "Cakes for <every> party",
      address: {
        "@type": "PostalAddress",
        addressLocality: city,
        addressRegion: city, // has the same name
        addressCountry: "IQ",
      },
      areaServed: { "@type": "City", name: city },
    });
    // The owner chose to show it, but it is more precise than a city.
    assert.ok(!json.includes("Al Ashar"));
    assert.equal(image.length, 3);
    assert.equal(new URL(url).pathname, path);
  });

  inLocale("a listing without photos is shared with the default image", async () => {
    const { html } = await get(`/${locale}/vendors/arabic-bio`);
    assert.match(tags(html, /property="og:image"/)[0], /\/og\.png$/);
    assert.deepEqual(tags(html, /name="twitter:card"/), ["summary_large_image"]);
  });

  inLocale("the page fits a small phone", async () => {
    await signOut();
    outside.length = 0;
    await open(path);
    await waitForText("Name of public-page");
    await assertFits("page");
  });

  inLocale("prices are in the vendor's currency, and packages in order", async () => {
    const text = await page.$eval("main", (main) => main.innerText.replace(/[‎‏]/g, ""));
    const prices =
      locale === "ar"
        ? ["250,000 د.ع.", "500,000 د.ع.", "75,000 د.ع."]
        : ["IQD 250,000", "IQD 500,000", "IQD 75,000"];
    for (const price of prices) assert.ok(text.replace(/\s/g, " ").includes(price), price);
    assert.ok(text.includes(tListing.onRequest));
    const titles = await page.$$eval("main h3", (all) => all.map((item) => item.textContent));
    assert.deepEqual(titles, ["الأولى", "Second"]);
  });

  inLocale("a bio in the other language is marked", async () => {
    const marked = await page.$eval("main", (main) => main.innerText);
    assert.equal(marked.includes(t.englishOnly), locale === "ar");
    const { html } = await get(`/${locale}/vendors/arabic-bio`);
    assert.equal(html.includes(`>${t.arabicOnly}<`), locale === "en");
  });

  inLocale("gallery: photos are in order, and load when they are needed", async () => {
    const photos = await page.$$eval("main ul img", (all) =>
      all.map(({ src, loading }) => [src.slice(-12), loading]),
    );
    assert.deepEqual(photos, [
      ["photo-1.webp", "eager"],
      ["photo-2.webp", "lazy"],
      ["photo-3.webp", "lazy"],
    ]);
  });

  inLocale("gallery: swiping shows the next photo", async () => {
    await waitForText("1 / 3");
    const box = await (await page.$("main ul:has(img)")).boundingBox();
    const y = box.y + box.height / 2;
    // Right-to-left, the next photo comes from the left.
    const [from, to] = locale === "ar" ? [60, 300] : [300, 60];
    const touch = await page.touchscreen.touchStart(from, y);
    for (let step = 1; step <= 10; step++) {
      await touch.move(from + ((to - from) * step) / 10, y);
    }
    await touch.end();
    await waitForText("2 / 3");
    await assertFits("page after swiping");
  });

  inLocale("contact: Instagram is a plain link", async () => {
    await page.waitForSelector('a[href="https://www.instagram.com/um.ali/"]');
  });

  inLocale("contact: tapping WhatsApp fetches the number and opens it", async () => {
    contactRequests = 0;
    await press(tListing.whatsapp);
    await until(() => outside.some((url) => url.startsWith("https://wa.me/")), "WhatsApp opened");
    assert.equal(contactRequests, 1);
    const url = new URL(outside.find((url) => url.startsWith("https://wa.me/")));
    assert.equal(url.pathname, `/${whatsapp.slice(1)}`);
    assert.match(url.searchParams.get("text"), /عزيمة[^]*Azeema/);
  });

  inLocale("contact: the number is not fetched again", async () => {
    await page.waitForSelector(`a[href="tel:${phone}"]`);
    await page.waitForSelector('a[href^="https://wa.me/"]');
    await waitForText(phone);
    assert.equal(contactRequests, 1);
    await assertFits("page with the number");
  });

  inLocale("contact: tapping Call fetches the number too", async () => {
    contactRequests = 0;
    await open(`/${locale}/vendors/no-whatsapp`);
    await press(t.call);
    await page.waitForSelector(`a[href="tel:${phone}"]`);
    assert.equal(contactRequests, 1);
    await waitForText(t.noWhatsapp);
  });

  inLocale("contact: a failure can be tried again", async () => {
    await open(path);
    contactFails = true;
    await press(t.call);
    await waitForText(t.contactError);
    contactFails = false;
    await press(t.call);
    await page.waitForSelector(`a[href="tel:${phone}"]`);
  });

  inLocale("contact: whoever asks for too many is told to wait", async () => {
    await open(path);
    isLimited = true;
    for (const label of [t.call, tListing.whatsapp]) {
      await press(label);
      await waitForText(t.contactLimit);
    }
    isLimited = false;
    await assertFits("page with the limit");
  });

  inLocale("contact: missing details are reported", async () => {
    await open(`/${locale}/vendors/no-contact`);
    await press(t.call);
    await waitForText(t.contactUnavailable);
    // Chrome asks whether to make the calls above. Until that is answered, the
    // tab takes no more touches or keys.
    await openTab();
  });

  inLocale("map: nothing is loaded before it is asked for", async () => {
    outside.length = 0;
    locationRequests = 0;
    await open(path);
    await waitForText(t.showMap);
    assert.deepEqual(outside, []);
    assert.equal(locationRequests, 0);
    assert.equal(await page.$(".maplibregl-map"), null);
  });

  inLocale("map: it shows an area, without a pin", async () => {
    await press(t.showMap);
    await waitForText(t.mapNote);
    await page.waitForSelector(".maplibregl-canvas");
    await until(() => outside.includes(mapStyleUrl), "map loaded");
    assert.equal(locationRequests, 1);
    await waitForText("OpenStreetMap");
    assert.equal(await page.$(".maplibregl-marker"), null);
    await assertFits("map");
  });

  // -------------------------------------------------------------------------
  for (const slug of ["paused", "suspended", "banned", "no-such-listing", "not-found"]) {
    inLocale(`${slug}: not found by visitors, other users and admins`, async () => {
      for (const userId of [null, otherId, adminId]) {
        const { status, html } = await get(`/${locale}/vendors/${slug}`, userId);
        assert.equal(status, 404);
        assert.ok(!html.includes("Name of"));
        assert.match(html, /<meta name="robots" content="noindex/);
      }
    });
  }

  inLocale("not found: the page says so", async () => {
    await signOut();
    await open(`/${locale}/vendors/paused`);
    await waitForText(t.notFoundTitle);
    assert.equal(await page.$eval("html", (html) => html.lang), locale);
    await assertFits("not found");
  });

  for (const [slug, userId] of [
    ["paused", ownerId],
    ["suspended", ownerId],
    ["banned", bannedId],
  ]) {
    inLocale(`${slug}: the owner sees it, and that it is not published`, async () => {
      await openAs(userId, `/${locale}/vendors/${slug}`);
      await waitForText(`Name of ${slug}`);
      await waitForText(t.notPublished);
      await page.waitForSelector(`main a[href="/${locale}/dashboard"]`);
      await assertFits("banner");
      const { status, html } = await get(`/${locale}/vendors/${slug}`, userId);
      assert.equal(status, 200);
      assert.ok(!html.includes("application/ld+json"));
      assert.match(html, /<meta name="robots" content="noindex/);
    });
  }

  inLocale("a public listing has no banner, not even for its owner", async () => {
    for (const userId of [null, otherId, anyOwner]) {
      // The translations that come with every page are in a script.
      const { html } = await get(path, userId);
      assert.ok(!html.replace(/<script.*?<\/script>/gs, "").includes(t.notPublishedText));
    }
    await openAs(anyOwner, path);
    await waitForText("Name of public-page");
    const text = await page.$eval("main", (main) => main.innerText);
    assert.ok(!text.includes(t.notPublished));
  });

  // -------------------------------------------------------------------------
  // The dashboard's changes show at once
  // -------------------------------------------------------------------------
  const slug = `edited-${locale}`;
  const edited = listing(slug, { owner_id: editors[locale] });
  const editedPath = `/${locale}/vendors/${slug}`;
  const editing = (section) =>
    tListing.editSection.replace("{section}", tListing.steps[section]);
  const isShown = (text) => async () => (await get(editedPath)).html.includes(text);

  inLocale("edits: the page is remembered until something changes", async () => {
    vendors.push(edited);
    await until(isShown(`Name of ${slug}`), "page opened");
    edited.business_name = "Not through the dashboard";
    assert.ok(await isShown(`Name of ${slug}`)());
  });

  inLocale("edits: a saved section shows at once", async () => {
    await openAs(edited.owner_id, `/${locale}/dashboard`);
    await press(editing("basics"));
    const field = await page.waitForSelector('[name="businessName"]');
    await field.evaluate((element) => element.select());
    await field.type("New name");
    await press(tListing.save);
    await waitForText(tListing.saved);
    const { html } = await get(editedPath);
    assert.ok(html.includes("New name"));
    assert.ok(!html.includes("Not through the dashboard"));
  });

  inLocale("edits: packages are put in another order", async () => {
    await press(editing("prices"));
    await press(tListing.movePackageDown.replace("{number}", "1"));
    const titles = await page.$$eval('[name="packageTitleAr"]', (all) =>
      all.map(({ value }) => value),
    );
    assert.deepEqual(titles, ["", "الأولى"]);
    await assertFits("packages");
    await press(tListing.save);
    await page.waitForFunction(() => !document.querySelector("main form"));
    const { html } = await get(editedPath);
    assert.ok(html.indexOf(">Second<") < html.indexOf(">الأولى<"));
  });

  inLocale("edits: photos are put in another order", async () => {
    await press(messages[locale].VendorImages.moveLater.replace("{number}", "1"));
    await until(async () => {
      const { html } = await get(editedPath);
      return /photo-2\.webp$/.test(tags(html, /property="og:image"/)[0]);
    }, "new order shown");
  });

  inLocale("edits: pausing hides the page at once, and publishing shows it", async () => {
    await press(tListing.pause);
    await waitForText(tListing.status.hidden);
    assert.equal((await get(editedPath)).status, 404);
    const own = await get(editedPath, edited.owner_id);
    assert.equal(own.status, 200);
    assert.ok(own.html.includes(`>${t.notPublishedText}<`));

    await press(tListing.unpause);
    await waitForText(tListing.status.live);
    const { status, html } = await get(editedPath);
    assert.equal(status, 200);
    assert.ok(html.includes("New name"));
  });
}
