// Searches for vendors in an installed Chrome, at the size of a small phone, in
// both languages. The app runs in development mode against an imitation of
// Supabase, which filters and sorts the way supabase/tests/search.test.mjs
// checks that the database does.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { startApp } from "./app.mjs";
import { ewkb } from "./fakes.mjs";

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8"));
}

// ---------------------------------------------------------------------------
// Imitation of Supabase
// ---------------------------------------------------------------------------
const center = { lat: 31.0581234, lng: 46.2571234 };
const visitor = { latitude: 30.5123456, longitude: 47.7876543 };
const rounded = { lat: "30.51", lng: "47.79" };

const row = (slug, name_ar, name_en) => ({ slug, name_ar, name_en });
// If the app asks for where the cities are, the tests notice.
const cities = [
  row("basra", "البصرة", "Basra"),
  row("nasiriyah", "الناصرية", "Nasiriyah"),
  row("samawah", "السماوة", "Samawah"),
].map((city) => ({ ...city, location: ewkb(center) }));
const categories = [
  row("home-cooking", "طبخ منزلي", "Home cooking"),
  row("decoration", "ديكور وتزيين", "Decoration"),
  row("hospitality", "ضيافة", "Hospitality"),
].map((category) => ({ ...category, is_active: true }));

function vendor(slug, distance_km, changes = {}) {
  return {
    slug,
    business_name: `Name of ${slug}`,
    is_verified: false,
    area_label: "Al Shamiyah",
    city_name_ar: "الناصرية",
    city_name_en: "Nasiriyah",
    price_min: null,
    price_max: null,
    currency: "IQD",
    first_image: null,
    distance_km,
    is_in_range: true,
    rating: null,
    review_count: 0,
    // Not part of a result:
    category: "home-cooking",
    iqd: null,
    ...changes,
  };
}
const photo = "22222222-2222-2222-2222-222222222222/photo.webp";
const vendors = {
  nasiriyah: [
    vendor("middle", 7, { price_min: 50000, price_max: 90000, iqd: 50000, first_image: photo, rating: 3.9, review_count: 1 }),
    vendor("nearest", 0, { price_min: 300000, iqd: 300000, is_verified: true }),
    vendor("farthest", 12.5, { category: "decoration", rating: 4.7, review_count: 12 }),
  ],
  samawah: Array.from({ length: 45 }, (_, index) => vendor(`many-${index}`, index / 2)),
  basra: [vendor("outside", 80, { is_in_range: false })],
  near: [vendor("around", 2.5)],
};

let searches = [];
let searchFails = false;
function search(args) {
  searches.push(args);
  return vendors[args.city_slug ?? "near"]
    .filter(
      (item) =>
        (item.is_in_range || args.include_out_of_range) &&
        item.distance_km <= args.radius_km &&
        (item.is_verified || !args.verified_only) &&
        (args.min_rating === null || (item.rating ?? 0) >= args.min_rating) &&
        (!args.category_slug || item.category === args.category_slug) &&
        (args.max_budget_iqd === null || (item.iqd !== null && item.iqd <= args.max_budget_iqd)),
    )
    .sort(
      (a, b) =>
        (args.sort_by === "price" ? (a.iqd ?? Infinity) - (b.iqd ?? Infinity) || 0 : 0) ||
        (args.sort_by === "rating" ? (b.rating ?? 0) - (a.rating ?? 0) : 0) ||
        a.distance_km - b.distance_km,
    )
    .slice(0, args.max_results)
    .map(({ category, iqd, ...result }) => (void category, void iqd, result));
}

function handle(pathname, query, body) {
  if (pathname === "/rest/v1/rpc/search_vendors") {
    if (searchFails) return [500, { message: "failed" }];
    return [200, search(JSON.parse(body))];
  }
  const table = { "/rest/v1/cities": cities, "/rest/v1/categories": categories }[pathname];
  if (!table) return [404, {}];
  const columns = query.get("select").split(",").map((column) => column.trim());
  const filters = [...query].filter(([, value]) => value.startsWith("eq."));
  return [
    200,
    table
      .filter((item) => filters.every(([column, value]) => String(item[column]) === value.slice(3)))
      .map((item) => Object.fromEntries(columns.map((column) => [column, item[column]]))),
  ];
}

const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const [status, content] = handle(pathname, searchParams, Buffer.concat(chunks).toString());
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(content));
});

// ---------------------------------------------------------------------------
// App and browser
// ---------------------------------------------------------------------------
const screen = { width: 360, height: 740, isMobile: true, hasTouch: true };
let app, page;

/** A tab without cookies. */
async function openTab({ geolocation = "denied" } = {}) {
  await page?.browserContext().close();
  const context = await app.browser.createBrowserContext();
  page = await context.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport(screen);
  await context.setPermission(app.appUrl, {
    permission: { name: "geolocation" },
    state: geolocation,
  });
  if (geolocation === "granted") await page.setGeolocation(visitor);
}

before(async () => {
  app = await startApp({ supabase });
});
after(() => app?.close());

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const tags = (html, pattern) =>
  [...html.matchAll(/<(?:meta|link)\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => pattern.test(tag))
    .map((tag) => /(?:content|href)="([^"]*)"/.exec(tag)[1].replaceAll("&amp;", "&"));

async function get(path) {
  const response = await fetch(app.appUrl + path, { redirect: "manual" });
  const location = response.headers.get("location");
  return { status: response.status, location, html: await response.text() };
}

const open = (path) => page.goto(app.appUrl + path, { waitUntil: "load" });

/** The app hides the pages it may return to, instead of removing them. */
const visible = (selector) =>
  page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)]
        .filter((element) => element.checkVisibility())
        .map((element) => ({
          text: element.innerText.replace(/[‎‏⁦-⁩]/g, ""),
          href: element.getAttribute("href"),
          value: element.value,
        })),
    selector,
  );
const hrefs = async (selector) => (await visible(selector)).map(({ href }) => href);
const names = async () =>
  (await visible("article h2")).map(({ text }) => text.replace("Name of ", ""));

async function until(read, expected, description) {
  let actual;
  for (let i = 0; i < 300; i++) {
    // Fails while a page is being replaced.
    actual = await read().catch(() => undefined);
    try {
      assert.deepEqual(actual, expected);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  assert.deepEqual(actual, expected, description);
}
const untilNames = (expected) => until(names, expected, "results");
const untilPath = (expected) =>
  until(
    async () => {
      const { pathname, search } = new URL(page.url());
      return pathname + search;
    },
    expected,
    "address",
  );
const untilPlace = (expected) =>
  until(async () => (await visible("[role=combobox]"))[0]?.value, expected, "chosen place");

/** The visible element with this text, once React is ready for it. */
const find = async (selector, text) => {
  const handle = await page.waitForFunction(
    (selector, text) =>
      [...document.querySelectorAll(selector)].find(
        (element) =>
          element.checkVisibility() &&
          Object.keys(element).some((key) => key.startsWith("__reactProps")) &&
          (text === undefined || (element.getAttribute("aria-label") ?? element.innerText).trim() === text),
      ),
    {},
    selector,
    text,
  );
  return handle.asElement();
};
const tap = async (selector, text) => (await find(selector, text)).evaluate((item) => item.click());

async function pickCity(typed, name) {
  const input = await find("[role=combobox]");
  await input.tap();
  await page.waitForFunction(() =>
    [...document.querySelectorAll("[role=option]")].some((item) => item.checkVisibility()),
  );
  await input.type(typed);
  await until(
    async () => (await visible("[role=option] span:first-child")).map(({ text }) => text),
    [name],
    "cities found",
  );
  await page.keyboard.press("Enter");
}

async function assertFits(description) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= screen.width, `${description} is ${width}px wide`);
}

const slugs = ["home-cooking", "sweets-cakes", "decoration", "photography", "hospitality"];
const tiles = "section[aria-labelledby=categories] a";

// ---------------------------------------------------------------------------
for (const locale of ["ar", "en"]) {
  const t = messages[locale].Explore;
  const tHome = messages[locale].Home;
  const inLocale = (name, run) => test(`${locale}: ${name}`, run);
  const nasiriyah = locale === "ar" ? "الناصرية" : "Nasiriyah";
  const basra = locale === "ar" ? "البصرة" : "Basra";
  const cooking = locale === "ar" ? "طبخ منزلي" : "Home cooking";
  const explore = `/${locale}/explore`;

  // -------------------------------------------------------------------------
  // Home
  // -------------------------------------------------------------------------
  inLocale("home: with no place, the tiles lead to where one is chosen", async () => {
    await openTab();
    await open(`/${locale}`);
    await until(() => hrefs(tiles), slugs.map((slug) => `${explore}?category=${slug}`), "tiles");
    await untilPlace("");
    await assertFits("home");
  });

  inLocale("home: the search button then opens the list of cities", async () => {
    await tap("button", tHome.searchButton);
    await until(async () => (await visible("[role=option]")).length, 3, "cities");
    await assertFits("list of cities");
    await page.keyboard.press("Escape");
    await until(async () => (await visible("[role=option]")).length, 0, "closed list");
  });

  inLocale("home: a city is found in either language", async () => {
    await pickCity(locale === "ar" ? "nasi" : "ناصر", nasiriyah);
    await untilPlace(nasiriyah);
    await until(() => hrefs(tiles), slugs.map((slug) => `${explore}/nasiriyah/${slug}`), "tiles");
  });

  inLocale("home: the city is remembered, also by the server", async () => {
    const cookies = await page.browserContext().cookies();
    const cookie = cookies.find(({ name }) => name === "azeema-place");
    assert.equal(cookie.value, "nasiriyah");
    const response = await page.reload({ waitUntil: "load" });
    const html = await response.text();
    assert.ok(html.includes(`value="${nasiriyah}"`));
    assert.ok(html.includes(`href="${explore}/nasiriyah/decoration"`));
    await untilPlace(nasiriyah);
  });

  inLocale("home: the search button leads to the city", async () => {
    await tap("button", tHome.searchButton);
    await untilPath(`${explore}/nasiriyah`);
    await untilNames(["nearest", "middle", "farthest"]);
  });

  inLocale("home: a tile leads to a category in the city", async () => {
    await open(`/${locale}`);
    await until(async () => (await hrefs(tiles))[0], `${explore}/nasiriyah/home-cooking`, "tile");
    await tap(tiles);
    await untilPath(`${explore}/nasiriyah/home-cooking`);
    await untilNames(["nearest", "middle"]);
  });

  inLocale("choosing: the page of all cities", async () => {
    await openTab();
    await open(`${explore}?category=decoration`);
    const links = ["basra", "nasiriyah", "samawah"].map((slug) => `${explore}/${slug}/decoration`);
    await until(async () => (await hrefs("main ul a")).sort(), links, "cities");
    await assertFits("cities");
    await tap(`main ul a[href="${links[1]}"]`);
    await untilNames(["farthest"]);
    await open(`/${locale}`);
    await untilPlace(nasiriyah);
  });

  // -------------------------------------------------------------------------
  // Results in a city
  // -------------------------------------------------------------------------
  inLocale("results: the server sends them, the nearest first", async () => {
    const { status, html } = await get(`${explore}/nasiriyah`);
    assert.equal(status, 200);
    const positions = ["nearest", "middle", "farthest"].map((slug) =>
      html.indexOf(`href="/${locale}/vendors/${slug}"`),
    );
    assert.ok(positions[0] > 0);
    assert.deepEqual(
      positions,
      positions.toSorted((a, b) => a - b),
    );
  });

  inLocale("results: what search engines are told", async () => {
    for (const [path, title] of [
      [
        "/nasiriyah/home-cooking",
        locale === "ar" ? "طبخ منزلي في الناصرية | عزيمة" : "Home cooking in Nasiriyah | Azeema",
      ],
      [
        "/nasiriyah",
        locale === "ar" ? "خدمات المناسبات في الناصرية | عزيمة" : "Event services in Nasiriyah | Azeema",
      ],
    ]) {
      const { html } = await get(`${explore}${path}?sort=price&page=2`);
      assert.equal(/<title[^>]*>([^<]*)</.exec(html)[1], title);
      const [canonical] = tags(html, /rel="canonical"/);
      const { origin } = new URL(canonical);
      assert.equal(canonical, `${origin}${explore}${path}`);
      for (const language of ["ar", "en"]) {
        assert.deepEqual(tags(html, new RegExp(`hrefLang="${language}"`, "i")), [
          `${origin}/${language}/explore${path}`,
        ]);
      }
      assert.deepEqual(tags(html, /name="robots"/), []);
      assert.equal(tags(html, /name="description"/).length, 1);
    }
  });

  inLocale("results: no coordinates in the HTML", async () => {
    for (const path of ["", "/nasiriyah", "/nasiriyah/home-cooking"]) {
      const { html } = await get(explore + path);
      for (const secret of ["31.05", "46.25", ewkb(center), "approx_location"]) {
        assert.ok(!html.includes(secret), `${secret} in ${path}`);
      }
    }
  });

  inLocale("results: cards", async () => {
    await openTab();
    await open(`${explore}/nasiriyah`);
    await untilNames(["nearest", "middle", "farthest"]);
    const cards = (await visible("article")).map(({ text }) => text.replace(/\s+/g, " "));
    const km = (value) => t.distance.replace("{km}", value);
    for (const text of [messages[locale].VendorPage.verified, km("0.5"), "Al Shamiyah", nasiriyah]) {
      assert.ok(cards[0].includes(text), text);
    }
    assert.ok(cards[1].includes(km("7")));
    assert.ok(!cards[1].includes(messages[locale].VendorPage.verified));
    for (const price of locale === "ar" ? ["50,000 د.ع", "90,000 د.ع"] : ["IQD 50,000", "IQD 90,000"]) {
      assert.ok(cards[1].includes(price), price);
    }
    assert.ok(cards[2].includes(km("12.5")));
    const isNew = cards.map((text) => text.includes(t.new));
    assert.deepEqual(isNew, [true, false, false]);
    const one = locale === "ar" ? "تقييم واحد" : "1 review";
    const twelve = locale === "ar" ? "12 تقييمًا" : "12 reviews";
    assert.ok(cards[1].includes("3.9") && cards[1].includes(one), cards[1]);
    assert.ok(cards[2].includes("4.7") && cards[2].includes(twelve), cards[2]);
    assert.deepEqual(
      await hrefs("article a"),
      ["nearest", "middle", "farthest"].map((slug) => `/${locale}/vendors/${slug}`),
    );
    const images = await page.$$eval("article img", (all) =>
      all.map(({ src, loading }) => [src, loading]),
    );
    assert.equal(images.length, 1);
    assert.ok(images[0][0].endsWith(`/${photo}`));
    assert.equal(images[0][1], "lazy");
    await assertFits("results");
  });

  inLocale("results: the lowest price first", async () => {
    await find("select"); // React is ready
    await page.select("select[name=sort]", "price");
    await untilPath(`${explore}/nasiriyah?sort=price`);
    await untilNames(["middle", "nearest", "farthest"]);
  });

  inLocale("results: the highest rated first", async () => {
    await page.select("select[name=sort]", "rating");
    await untilPath(`${explore}/nasiriyah?sort=rating`);
    await untilNames(["farthest", "middle", "nearest"]);
  });

  inLocale("filters: 4 stars and up", async () => {
    await tap("input[name=rating]");
    await untilPath(`${explore}/nasiriyah?sort=rating&rating=4`);
    await untilNames(["farthest"]);
    await assertFits("filter by rating");
    await tap("input[name=rating]");
    await untilNames(["farthest", "middle", "nearest"]);
    await page.select("select[name=sort]", "price");
    await untilNames(["middle", "nearest", "farthest"]);
  });

  inLocale("filters: categories, which keep the order", async () => {
    await tap("nav a", cooking);
    await untilPath(`${explore}/nasiriyah/home-cooking?sort=price`);
    await untilNames(["middle", "nearest"]);
    await until(async () => (await visible("nav a[aria-current=page]"))[0]?.text, cooking, "chip");
  });

  inLocale("filters: verified only", async () => {
    await tap("input[name=verified]");
    await untilPath(`${explore}/nasiriyah/home-cooking?sort=price&verified=1`);
    await untilNames(["nearest"]);
    await tap("input[name=verified]");
    await untilNames(["middle", "nearest"]);
  });

  inLocale("filters: a budget, in Arabic digits too", async () => {
    await (await find("input[name=budget]")).type("١٠٠٠٠٠");
    await tap("button", t.apply);
    await untilPath(`${explore}/nasiriyah/home-cooking?sort=price&budget=100000`);
    await untilNames(["middle"]);
    await assertFits("filters");
  });

  inLocale("filters: going back undoes them", async () => {
    await page.goBack();
    await untilNames(["middle", "nearest"]);
    await until(async () => (await visible("input[name=budget]"))[0]?.value, "", "budget");
  });

  inLocale("filters: they can be cleared when nothing is left", async () => {
    await open(`${explore}/nasiriyah/home-cooking?budget=1`);
    await tap("a", t.clearFilters);
    await untilPath(`${explore}/nasiriyah/home-cooking`);
    await untilNames(["nearest", "middle"]);
    await until(async () => (await visible("input[name=budget]"))[0]?.value, "", "budget");
  });

  inLocale("results: another city can be chosen", async () => {
    await pickCity("بصر", basra);
    await untilPath(`${explore}/basra/home-cooking`);
    await untilPlace(basra);
    await open(`/${locale}`);
    await untilPlace(basra);
  });

  inLocale("results: 20 at a time", async () => {
    await open(`${explore}/samawah`);
    const all = vendors.samawah.map(({ slug }) => slug);
    await untilNames(all.slice(0, 20));
    for (const count of [40, 45]) {
      const link = await find("a", t.loadMore);
      await link.evaluate((element) => element.scrollIntoView({ block: "center" }));
      const before = await page.evaluate(() => window.scrollY);
      await link.evaluate((element) => element.click());
      await untilNames(all.slice(0, count));
      const now = await page.evaluate(() => window.scrollY);
      assert.ok(Math.abs(now - before) < 50, `scrolled from ${before} to ${now}`);
    }
    assert.equal((await visible("main a")).some(({ text }) => text === t.loadMore), false);
  });

  // -------------------------------------------------------------------------
  inLocale("empty: what is offered instead", async () => {
    await openTab();
    await open(`${explore}/basra`);
    await find("a", t.wider);
    const text = (await visible("main"))[0].text;
    assert.ok(text.includes(t.empty) && text.includes(t.emptyQuestion));
    const links = await visible("main a");
    assert.equal(links.find(({ text }) => text === t.listNow).href, `/${locale}/vendor/new`);
    await assertFits("empty");
  });

  inLocale("empty: a wider area", async () => {
    await tap("a", t.wider);
    await untilPath(`${explore}/basra?radius=100`);
    await untilNames(["outside"]);
    const text = (await visible("main"))[0].text;
    assert.ok(text.includes(t.outOfRange) && text.includes(t.within.replace("{km}", "100")));
    const { radius_km, include_out_of_range } = searches.at(-1);
    assert.deepEqual([radius_km, include_out_of_range], [100, true]);
  });

  inLocale("empty: there is an end to it", async () => {
    await open(`${explore}/basra/decoration?radius=200`);
    await until(async () => (await visible("main"))[0]?.text.includes(t.empty), true, "empty");
    assert.equal((await visible("main a")).some(({ text }) => text === t.wider), false);
  });

  inLocale("a failed search says so", async () => {
    searchFails = true;
    try {
      await open(`${explore}/nasiriyah`);
      await until(async () => (await visible("[role=alert]"))[0]?.text, t.error, "error");
    } finally {
      searchFails = false;
    }
  });

  // -------------------------------------------------------------------------
  // Near the visitor
  // -------------------------------------------------------------------------
  inLocale("near me: a refusal is explained", async () => {
    await openTab({ geolocation: "denied" });
    await open(`/${locale}`);
    await tap("button", t.useMyLocation);
    await until(async () => (await visible("main [role=alert]"))[0]?.text, t.denied, "explanation");
  });

  inLocale("near me: the location is remembered, but not exactly", async () => {
    await openTab({ geolocation: "granted" });
    await open(`/${locale}`);
    await tap("button", t.useMyLocation);
    await untilPlace(t.myLocation);
    const query = `lat=${rounded.lat}&lng=${rounded.lng}`;
    await until(
      async () => (await hrefs(tiles))[0],
      `${explore}/near-me/home-cooking?${query}`,
      "tile",
    );
    await page.reload({ waitUntil: "load" });
    await untilPlace(t.myLocation);
    await tap("button", tHome.searchButton);
    await untilPath(`${explore}/near-me?${query}`);
    await untilNames(["around"]);
    const { city_slug, lat, lng } = searches.at(-1);
    assert.deepEqual([city_slug, lat, lng], [undefined, 30.51, 47.79]);
    await assertFits("near me");
  });

  inLocale("near me: not for search engines, and no exact coordinates", async () => {
    const query = `lat=${rounded.lat}&lng=${rounded.lng}`;
    for (const path of ["/near-me", "/near-me/home-cooking"]) {
      const { status, html } = await get(`${explore}${path}?${query}`);
      assert.equal(status, 200);
      assert.match(tags(html, /name="robots"/)[0], /noindex/);
      assert.deepEqual(tags(html, /rel="canonical"/), []);
      assert.ok(!html.includes(ewkb(center)) && !html.includes("31.05"));

      const exact = await get(
        `${explore}${path}?lat=${visitor.latitude}&lng=${visitor.longitude}&sort=price`,
      );
      assert.equal(exact.status, 307);
      const { pathname, search } = new URL(exact.location, app.appUrl);
      assert.equal(pathname + search, `${explore}${path}?${query}&sort=price`);
    }
  });

  inLocale("near me: without a location, it is asked for", async () => {
    await openTab();
    await open(`${explore}/near-me/home-cooking`);
    await until(
      async () => (await visible("main"))[0]?.text.includes(t.nearNoLocation),
      true,
      "explanation",
    );
    await pickCity("nasi", nasiriyah);
    await untilPath(`${explore}/nasiriyah/home-cooking`);
  });

  // -------------------------------------------------------------------------
  for (const path of ["/atlantis", "/not-found", "/nasiriyah/atlantis", "/near-me/atlantis"]) {
    inLocale(`not found: ${path}`, async () => {
      const { status, html } = await get(explore + path);
      assert.equal(status, 404);
      assert.match(tags(html, /name="robots"/)[0], /noindex/);
    });
  }

  inLocale("not found: the page says so", async () => {
    await open(`${explore}/atlantis`);
    await until(async () => (await visible("main h1"))[0]?.text, t.notFoundTitle, "title");
    await assertFits("not found");
  });
}
