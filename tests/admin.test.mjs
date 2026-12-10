// The admin panel in an installed Chrome, at the size of a small phone and of
// a desktop, in both languages. The app runs in development mode against an
// imitation of Supabase; supabase/tests/admin.test.mjs checks the rules of the
// real database.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { startApp } from "./app.mjs";
import { ewkb, sessionCookie, userOf } from "./fakes.mjs";

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8"));
}

// ---------------------------------------------------------------------------
// Imitation of Supabase
// ---------------------------------------------------------------------------
const id = (kind, number) => `${kind.repeat(8)}-0000-4000-8000-${String(number).padStart(12, "0")}`;
const [admin, customer, bannedAdmin] = [1, 2, 3].map((number) => id("a", number));
const owners = { ar: id("a", 4), en: id("a", 5) };
const authors = { ar: id("a", 6), en: id("a", 7) };
const point = { lat: 31.06, lng: 46.26 };
const long = "word ".repeat(40) + "w".repeat(80); // must not make a page wider

const profile = (id, display_name, changes = {}) => ({
  id,
  display_name,
  email: `${id.slice(-2)}@example.com`,
  role: "customer",
  is_banned: false,
  banned_reason: null,
  created_at: "2026-12-01T08:00:00Z",
  ...changes,
});
const city = {
  id: id("c", 1),
  slug: "nasiriyah",
  name_ar: "الناصرية",
  name_en: "Nasiriyah",
  country_code: "IQ",
  location: ewkb(point),
};
const category = {
  id: id("c", 2),
  slug: "home-cooking",
  name_ar: "طبخ منزلي",
  name_en: "Home cooking",
  sort_order: 1,
  is_active: true,
};
const birthday = { ...category, id: id("c", 3), slug: "birthday", name_ar: "عيد ميلاد", name_en: "Birthday" };
const vendor = (number, slug, owner_id, changes = {}) => ({
  id: id("d", number),
  slug,
  owner_id,
  business_name: `Name of ${slug}`,
  bio_ar: null,
  bio_en: `Bio of ${slug}`,
  area_label: null,
  price_min: null,
  price_max: null,
  currency: "IQD",
  price_note: null,
  instagram: null,
  is_verified: false,
  is_active: true,
  is_suspended: false,
  suspended_reason: null,
  created_at: "2026-12-01T08:00:00Z",
  ...changes,
});
const review = (number, vendorNumber, author_id) => ({
  id: id("e", number),
  vendor_id: id("d", vendorNumber),
  author_id,
  rating: 2,
  comment: `Comment number ${number}.`,
  vendor_reply: null,
  created_at: "2026-12-02T08:00:00Z",
  edited_at: null,
});

const db = {
  profiles: [
    profile(admin, "Boss", { role: "admin" }),
    profile(customer, null),
    profile(bannedAdmin, "Old boss", { role: "admin", is_banned: true, banned_reason: long }),
    profile(owners.ar, "Owner ar", { role: "vendor" }),
    profile(owners.en, "Owner en", { role: "vendor" }),
    profile(authors.ar, "Author ar"),
    profile(authors.en, "Author en"),
    profile(id("a", 8), "Third"),
  ],
  cities: [city],
  categories: [category],
  event_types: [birthday],
  exchange_rates: [
    { currency: "USD", iqd_per_unit: 1310, updated_at: "2026-01-02T08:00:00Z" },
    { currency: "EUR", iqd_per_unit: 1500, updated_at: "2026-01-02T08:00:00Z" },
  ],
  vendors: [
    vendor(1, "shop-ar", owners.ar),
    vendor(2, "shop-en", owners.en),
    vendor(3, "paused", id("a", 8), { is_active: false, is_verified: true, business_name: long }),
  ],
  reviews: [
    review(1, 1, authors.ar),
    review(2, 2, authors.en),
    review(3, 1, authors.ar),
    review(4, 2, authors.en),
  ],
  reports: [],
  log: [],
};

const find = (table, value, column = "id") => db[table].find((row) => row[column] === value);
const isAdmin = (user) => {
  const row = find("profiles", user);
  return row?.role === "admin" && !row.is_banned;
};
const isBanned = (user) => find("profiles", user).is_banned;
const isPublic = (row) => row.is_active && !row.is_suspended && !isBanned(row.owner_id);
const refused = [403, { code: "42501", message: "only for admins" }];

let nextReport = 1;
function addReport(target_type, target_id, details = null) {
  const number = nextReport++;
  const report = {
    id: id("f", number),
    target_type,
    target_id,
    reason: "fake",
    details,
    status: "open",
    created_at: new Date(Date.UTC(2026, 11, 3, 8, number)).toISOString(),
  };
  db.reports.push(report);
  return report;
}
const openReports = () => db.reports.filter(({ status }) => status === "open");

const adminFunctions = {
  admin_overview: () => [
    {
      active_vendors: db.vendors.filter(isPublic).length,
      hidden_vendors: 11,
      suspended_vendors: 12,
      unverified_vendors: 13,
      open_reports: openReports().length,
      new_reviews: 15,
      new_users: 1600,
    },
  ],
  admin_vendors: ({ search, filter_by }) =>
    db.vendors
      .filter((row) =>
        `${row.business_name} ${row.slug}`.toLowerCase().includes(search.toLowerCase()),
      )
      .filter((row) => {
        if (filter_by === "unverified") return !row.is_verified;
        if (filter_by === "suspended") return row.is_suspended;
        return filter_by === "paused" ? !row.is_active : true;
      })
      .map((row) => ({
        ...row,
        owner_name: find("profiles", row.owner_id).display_name,
        is_owner_banned: isBanned(row.owner_id),
        city_name_ar: city.name_ar,
        city_name_en: city.name_en,
        open_reports: openReports().filter(({ target_id }) => target_id === row.id),
      })),
  admin_reports: () =>
    openReports().map((report) => {
      const review = find("reviews", report.target_id);
      const vendor = find("vendors", review?.vendor_id ?? report.target_id);
      const person = find("profiles", review?.author_id ?? vendor?.owner_id);
      return {
        ...report,
        reporter_name: null,
        other_reports:
          openReports().filter(({ target_id }) => target_id === report.target_id).length - 1,
        vendor: vendor ? { ...vendor, is_public: isPublic(vendor) } : null,
        review: review ? { ...review, reply: review.vendor_reply } : null,
        person: person
          ? { id: person.id, name: person.display_name, is_banned: person.is_banned }
          : null,
      };
    }),
  admin_users: ({ search, filter_by }) =>
    db.profiles
      .filter((row) =>
        `${row.display_name} ${row.email}`.toLowerCase().includes(search.toLowerCase()),
      )
      .filter((row) => {
        if (filter_by === "admins") return row.role === "admin";
        return filter_by === "banned" ? row.is_banned : true;
      }),
  admin_log: ({ max_results, skip }) => db.log.slice(skip, skip + max_results),
  resolve_report: ({ report_id, action, note }) => {
    const report = find("reports", report_id);
    const review = find("reviews", report.target_id);
    const vendor = find("vendors", review?.vendor_id ?? report.target_id);
    for (const row of openReports()) {
      if (row.target_id === report.target_id) {
        Object.assign(row, { status: "resolved", action, note });
      }
    }
    if (action === "review_deleted") db.reviews = db.reviews.filter((row) => row !== review);
    if (action === "vendor_suspended") {
      Object.assign(vendor, { is_suspended: true, suspended_reason: note });
    }
    if (action === "user_banned") {
      const person = find("profiles", review?.author_id ?? vendor.owner_id);
      Object.assign(person, { is_banned: true, banned_reason: note });
    }
    return vendor.slug;
  },
};

const publicReviews = (vendorId) =>
  db.reviews.filter((row) => row.vendor_id === vendorId && !isBanned(row.author_id));

function callFunction(name, args, user, wantsObject) {
  if (name === "is_admin") return [200, isAdmin(user)];
  if (name === "is_vendor_public") return [200, isPublic(find("vendors", args.vendor_id))];
  if (name === "get_vendor_ratings") {
    const [vendor_id] = args.vendor_ids;
    const count = publicReviews(vendor_id).length;
    const rows =
      count === 0
        ? []
        : [{ vendor_id, average: 2, review_count: count, stars: [0, count, 0, 0, 0] }];
    if (!wantsObject) return [200, rows];
    return rows[0] ? [200, rows[0]] : [406, { code: "PGRST116", details: "contains 0 rows" }];
  }
  if (name === "search_vendors") {
    const results = db.vendors.filter(isPublic).map((row) => ({
      ...row,
      city_name_ar: city.name_ar,
      city_name_en: city.name_en,
      first_image: null,
      distance_km: 1,
      is_in_range: true,
      rating: null,
      review_count: publicReviews(row.id).length,
    }));
    return [200, results];
  }
  if (!adminFunctions[name]) return [404, {}];
  return isAdmin(user) ? [200, adminFunctions[name](args)] : refused;
}

const matches = (query) => (row) =>
  [...query].every(([column, filter]) => {
    if (["select", "order", "limit", "offset", "columns"].includes(column)) return true;
    const value = String(row[column]);
    if (filter.startsWith("eq.")) return value === filter.slice(3);
    if (filter.startsWith("in.(")) return filter.slice(4, -1).split(",").includes(value);
    throw new Error(`filter not imitated: ${column}=${filter}`);
  });

/** The rows that the user may read. */
function readable(table, user) {
  if (table === "public_profiles") return db.profiles.filter((row) => !row.is_banned);
  if (isAdmin(user)) return db[table];
  switch (table) {
    case "categories":
    case "event_types":
      return db[table].filter((row) => row.is_active);
    case "vendors":
      return db.vendors.filter((row) => isPublic(row) || row.owner_id === user);
    case "reviews":
      return db.reviews.filter((row) => !isBanned(row.author_id));
    case "profiles":
      return db.profiles.filter((row) => row.id === user);
    default:
      return db[table];
  }
}

const embed = (row) => ({
  ...row,
  cities: city,
  vendor_categories: [{ categories: category }],
  vendor_images: [],
  vendor_packages: [],
});

function handleTable(table, { method }, query, body, user, wantsObject) {
  const answer = (rows) => {
    if (!wantsObject) return [200, rows];
    if (rows.length === 1) return [200, rows[0]];
    return [406, { code: "PGRST116", details: `The result contains ${rows.length} rows` }];
  };
  const rows = readable(table, user).filter(matches(query));
  if (method === "GET") return answer(table === "vendors" ? rows.map(embed) : rows);
  if (!isAdmin(user)) return refused;

  const values = JSON.parse(body);
  if (values.location) {
    const [lng, lat] = values.location.match(/-?[\d.]+(?= |\))/g).map(Number);
    values.location = ewkb({ lat, lng });
  }
  const changed = method === "PATCH" ? rows : [];
  const isTaken = db[table].some(
    (row) => values.slug && row.slug === values.slug && !changed.includes(row),
  );
  if (isTaken) return [409, { code: "23505", message: "duplicate key" }];
  if (method === "POST") {
    db[table].push({ id: crypto.randomUUID(), ...values });
    return [201, null];
  }
  if (table === "profiles" && "role" in values && values.role !== "admin") {
    if (!db.profiles.some((row) => isAdmin(row.id) && !rows.includes(row))) {
      return [409, { code: "PT409", message: "there has to be an admin" }];
    }
  }
  if (table === "exchange_rates") values.updated_at = new Date().toISOString();
  for (const row of rows) Object.assign(row, values);
  return answer(rows);
}

function handle(request, pathname, query, body) {
  const user = userOf(request);
  const wantsObject = request.headers.accept?.includes("vnd.pgrst.object");
  if (pathname === "/auth/v1/user") return [200, { id: user, aud: "authenticated" }];
  const name = /^\/rest\/v1\/rpc\/(\w+)$/.exec(pathname)?.[1];
  if (name) return callFunction(name, body ? JSON.parse(body) : {}, user, wantsObject);
  const table = /^\/rest\/v1\/(\w+)$/.exec(pathname)?.[1];
  if (!(table in db) && table !== "public_profiles") return [404, {}];
  return handleTable(table, request, query, body, user, wantsObject);
}

const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const [status, content] = handle(
    request,
    pathname,
    searchParams,
    Buffer.concat(chunks).toString(),
  );
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(content));
});

// ---------------------------------------------------------------------------
// App and browser
// ---------------------------------------------------------------------------
const phone = { width: 360, height: 740, isMobile: true, hasTouch: true };
const desktop = { width: 1280, height: 800 };
let app, page;

before(async () => {
  app = await startApp({ supabase });
  page = await app.browser.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport(phone);
});
after(() => app?.close());

const open = (path) => page.goto(app.appUrl + path, { waitUntil: "load" });
const signInAs = (userId) => page.setCookie({ ...sessionCookie(userId), url: app.appUrl });

/** What somebody gets right now, without a browser. */
async function get(path, userId) {
  const cookie = userId && sessionCookie(userId);
  const response = await fetch(app.appUrl + path, {
    redirect: "manual",
    headers: cookie ? { cookie: `${cookie.name}=${cookie.value}` } : {},
  });
  const location = response.headers.get("location");
  return { status: response.status, location, html: await response.text() };
}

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

/** The texts of the visible elements, without the marks of text direction. */
const texts = (selector) =>
  page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)]
        .filter((element) => element.checkVisibility())
        .map((element) =>
          element.innerText
            .replace(/[‎‏⁦-⁩]/g, "")
            .replace(/\s+/g, " ")
            .trim(),
        ),
    selector,
  );
const shows = async (text) => (await texts("main")).some((all) => all.includes(text));
const untilShown = (text) => until(() => shows(text), true, `shown: ${text}`);
const untilGone = (text) => until(() => shows(text), false, `gone: ${text}`);

/**
 * The visible element with this text or label, once React is ready for it. If
 * `within` is given, in the card that has this text.
 */
async function element(selector, text, within) {
  const handle = await page.waitForFunction(
    (selector, text, within) =>
      [...document.querySelectorAll(selector)].find(
        (element) =>
          element.checkVisibility() &&
          !element.disabled &&
          Object.keys(element).some((key) => key.startsWith("__reactProps")) &&
          (!text || (element.getAttribute("aria-label") ?? element.innerText).trim() === text) &&
          (!within || element.closest("article")?.innerText.includes(within)),
      ),
    {},
    selector,
    text ?? null,
    within ?? null,
  );
  return handle.asElement();
}
const click = async (...args) => (await element(...args)).evaluate((found) => found.click());
const tap = (text, within) => click("main button", text, within);
/** Presses the button that confirms an open form. */
const confirm = () => click("main form:not([role=search]) button[type=submit]");
async function fill(name, value) {
  const field = await element(`main [name="${name}"]`);
  await field.evaluate((found) => found.select());
  await field.press("Backspace");
  if (value) await field.type(value);
}

async function assertFits(description) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= page.viewport().width, `${description} is ${width}px wide`);
}

const pages = {
  overview: "",
  vendors: "/vendors",
  reports: "/reports",
  users: "/users",
  taxonomy: "/taxonomy",
  rates: "/rates",
  log: "/log",
};

// ---------------------------------------------------------------------------
for (const locale of ["ar", "en"]) {
  const t = messages[locale].Admin;
  const tReasons = messages[locale].Reviews.report.reasons;
  const inLocale = (name, run) => test(`${locale}: ${name}`, run);
  const panel = `/${locale}/admin`;
  const slug = `shop-${locale}`;
  const name = `Name of ${slug}`;
  const owner = `Owner ${locale}`;
  const reviewNumbers = locale === "ar" ? [1, 3] : [2, 4];
  const item = () => find("vendors", slug, "slug");
  const account = (id) => find("profiles", id);
  const vendorPage = () => get(`/${locale}/vendors/${slug}`);
  /** What a visitor sees right now. */
  async function assertPublic(expected) {
    assert.equal((await vendorPage()).status, expected ? 200 : 404, "public page");
    const { html } = await get(`/${locale}/explore/nasiriyah`);
    assert.equal(html.includes(name), expected, "in search");
  }

  // -------------------------------------------------------------------------
  // Access
  // -------------------------------------------------------------------------
  inLocale("access: visitors have to log in", async () => {
    for (const path of Object.values(pages)) {
      const { status, location } = await get(panel + path);
      assert.equal(status, 307);
      const { pathname, search } = new URL(location, app.appUrl);
      const next = encodeURIComponent(`/admin${path}`);
      assert.equal(pathname + search, `/${locale}/login?next=${next}`);
    }
  });

  for (const [who, userId] of [
    ["customers", customer],
    ["vendors", owners[locale]],
    ["banned admins", bannedAdmin],
  ]) {
    inLocale(`access: nothing for ${who}`, async () => {
      for (const path of Object.values(pages)) {
        const { status, html } = await get(panel + path, userId);
        assert.equal(status, 404, path);
        assert.ok(html.includes(t.notFoundTitle), path);
        assert.ok(!html.includes("@example.com") && !html.includes("data-count"), path);
      }
    });
  }

  inLocale("access: only admins find the link in their account", async () => {
    const link = `href="${panel}"`;
    assert.ok((await get(`/${locale}/account`, admin)).html.includes(link));
    assert.ok(!(await get(`/${locale}/account`, customer)).html.includes(link));
  });

  inLocale("access: an action is refused once one is no longer an admin", async () => {
    await signInAs(admin);
    await open(`${panel}/vendors`);
    await element("main button", t.vendors.verify, name);
    account(admin).role = "customer";
    try {
      await tap(t.vendors.verify, name);
      const isRefused = async () =>
        (await texts("main [role=alert]")).length > 0 ||
        (await texts("h1")).includes(t.notFoundTitle);
      await until(isRefused, true, "refused");
      assert.equal(item().is_verified, false);
    } finally {
      account(admin).role = "admin";
    }
  });

  // -------------------------------------------------------------------------
  // Pages
  // -------------------------------------------------------------------------
  for (const [key, path] of Object.entries(pages)) {
    inLocale(`page: ${key}`, async () => {
      db.reports = [];
      addReport("vendor", id("d", 3), long);
      db.log = [
        {
          id: 1,
          admin_name: "Boss",
          action: "vendor_suspend",
          target_type: "vendor",
          target_id: "x",
          target_label: long,
          reason: long,
          details: {},
          created_at: "2026-12-03T08:00:00Z",
        },
      ];
      const errors = [];
      const listen = (message) => {
        // The site has no icon yet.
        const isIcon = message.location().url?.endsWith("/favicon.ico");
        if (message.type() === "error" && !isIcon) errors.push(message.text());
      };
      page.on("console", listen);
      try {
        for (const size of [desktop, phone]) {
          await page.setViewport(size);
          await open(panel + path);
          await until(() => texts("h1"), [t.pages[key]], "title");
          await until(() => texts("nav [aria-current=page]"), [t.pages[key]], "navigation");
          if (["vendors", "reports", "log"].includes(key)) await untilShown(long.slice(0, 50));
          assert.ok(!(await shows(t.loadError)), "loaded");
          await assertFits(`${key} at ${size.width}`);
        }
      } finally {
        page.off("console", listen);
        await page.setViewport(phone);
        db.reports = [];
      }
      assert.deepEqual(errors, []);
    });
  }

  inLocale("overview: counts", async () => {
    await open(panel);
    const counts = () =>
      page.$$eval("[data-count]", (all) =>
        all.map(({ dataset, textContent }) => `${dataset.count} ${textContent}`),
      );
    await until(
      counts,
      [
        "open_reports 0",
        "unverified_vendors 13",
        "active_vendors 2",
        "hidden_vendors 11",
        "suspended_vendors 12",
        "new_reviews 15",
        "new_users 1,600",
      ],
      "counts",
    );
  });

  // -------------------------------------------------------------------------
  // Vendors
  // -------------------------------------------------------------------------
  inLocale("vendors: search and filters", async () => {
    await open(`${panel}/vendors`);
    await until(async () => (await texts("main article")).length, 3, "all");
    await fill("q", "SHOP-");
    await page.select("main [name=filter]", "unverified");
    await click("main [role=search] button");
    await until(
      async () => (await texts("main article h2")).sort(),
      ["Name of shop-ar", "Name of shop-en"],
      "found",
    );
    assert.equal(new URL(page.url()).search, "?q=SHOP-&filter=unverified");
    for (const [filter, count] of [
      ["paused", 1],
      ["suspended", 0],
    ]) {
      await open(`${panel}/vendors?filter=${filter}`);
      await until(async () => (await texts("main article")).length, count, filter);
    }
    await untilShown(t.none);
  });

  inLocale("vendors: verify, and no longer", async () => {
    const badge = `${messages[locale].VendorPage.verified}</span>`;
    assert.ok(!(await vendorPage()).html.includes(badge));
    await open(`${panel}/vendors`);
    await tap(t.vendors.verify, name);
    await element("main button", t.vendors.unverify, name);
    assert.equal(item().is_verified, true);
    assert.ok((await vendorPage()).html.includes(badge));
    await tap(t.vendors.unverify, name);
    await element("main button", t.vendors.verify, name);
    assert.equal(item().is_verified, false);
    assert.ok(!(await vendorPage()).html.includes(badge));
  });

  inLocale("vendors: a suspension needs a reason, and hides the vendor at once", async () => {
    await assertPublic(true);
    await tap(t.vendors.suspend, name);
    await confirm();
    await untilShown(t.reasonRequired);
    await assertFits("suspension form");
    assert.equal(item().is_suspended, false);
    await fill("reason", "Not real");
    await confirm();
    await element("main button", t.vendors.unsuspend, name);
    await untilShown("Not real");
    assert.deepEqual([item().is_suspended, item().suspended_reason], [true, "Not real"]);
    await assertPublic(false);
    await tap(t.vendors.unsuspend, name);
    await element("main button", t.vendors.suspend, name);
    await assertPublic(true);
  });

  inLocale("vendors: their open reports", async () => {
    addReport("vendor", item().id, "The photos are stolen");
    await open(`${panel}/vendors`);
    await untilShown("The photos are stolen");
    await untilShown(t.vendors.openReports.replace("{number}", "1"));
    db.reports = [];
  });

  // -------------------------------------------------------------------------
  // Reports
  // -------------------------------------------------------------------------
  inLocale("reports: dismissing one resolves those on the same vendor", async () => {
    const first = addReport("vendor", item().id, "First details");
    const second = addReport("vendor", item().id, "Second details");
    const other = addReport("review", id("e", reviewNumbers[0]));
    await open(`${panel}/reports`);
    await until(async () => (await texts("main article h2")).length, 3, "reports");
    const all = await texts("main article");
    assert.ok(all[0].includes("First details") && all[1].includes("Second details"), "order");
    assert.ok(all[0].includes(`Bio of ${slug}`) && all[0].includes(tReasons.fake), "context");
    assert.ok(all[0].includes(t.reports.others.replace("{number}", "1")), "others");
    assert.ok(all[2].includes(`Comment number ${reviewNumbers[0]}.`), "review");
    await tap(t.reports.dismiss, "First details");
    await assertFits("dismissal form");
    await fill("note", "Looks fine");
    await confirm();
    await untilGone("Second details");
    assert.deepEqual(
      [first, second, other].map(({ status }) => status),
      ["resolved", "resolved", "open"],
    );
    assert.deepEqual([first.action, first.note], ["dismissed", "Looks fine"]);
    await assertPublic(true);
  });

  inLocale("reports: deleting a review", async () => {
    const comment = `Comment number ${reviewNumbers[0]}.`;
    assert.ok((await vendorPage()).html.includes(comment));
    await open(`${panel}/reports`);
    await tap(t.reports.deleteReview, comment);
    await confirm(); // the note is optional
    await untilShown(t.reports.none);
    assert.ok(!find("reviews", id("e", reviewNumbers[0])));
    const { html } = await vendorPage();
    assert.ok(!html.includes(comment), "comment");
    assert.match(html, /"reviewCount":1\b/);
  });

  inLocale("reports: banning the author of a review", async () => {
    const comment = `Comment number ${reviewNumbers[1]}.`;
    addReport("review", id("e", reviewNumbers[1]));
    assert.ok((await vendorPage()).html.includes(comment));
    await open(`${panel}/reports`);
    await tap(t.reports.banAuthor, comment);
    await fill("note", "Abuse");
    await confirm();
    await untilShown(t.reports.none);
    assert.equal(account(authors[locale]).banned_reason, "Abuse");
    assert.ok(!(await vendorPage()).html.includes(comment));
  });

  inLocale("reports: suspending the vendor", async () => {
    addReport("vendor", item().id);
    await open(`${panel}/reports`);
    await tap(t.reports.suspendVendor, name);
    await fill("note", "Spam");
    await confirm();
    await untilShown(t.reports.none);
    await assertPublic(false);
    await open(`${panel}/vendors`);
    await tap(t.vendors.unsuspend, name);
    await element("main button", t.vendors.suspend, name);
    await assertPublic(true);
  });

  inLocale("reports: what no longer exists can only be dismissed", async () => {
    addReport("review", id("e", 99));
    await open(`${panel}/reports`);
    await untilShown(t.reports.gone);
    assert.deepEqual(await texts("main article button"), [t.reports.dismiss]);
    db.reports = [];
  });

  // -------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------
  inLocale("users: search by name or email", async () => {
    const found = () => texts("main article h2");
    await open(`${panel}/users?q=07%40EXAMPLE`);
    await until(found, ["Author en"], "found by email");
    await untilShown("07@example.com");
    await open(`${panel}/users?q=owner`);
    await until(found, ["Owner ar", "Owner en"], "found by name");
    await open(`${panel}/users?filter=admins`);
    await until(found, ["Boss", "Old boss"], "admins");
  });

  inLocale("users: lifting a ban shows their reviews again", async () => {
    const author = `Author ${locale}`;
    await open(`${panel}/users`);
    await tap(t.users.unban, author);
    await element("main button", t.users.ban, author);
    assert.ok((await vendorPage()).html.includes("Comment number"));
  });

  inLocale("users: a ban needs a reason, and hides their listing at once", async () => {
    await assertPublic(true);
    await tap(t.users.ban, owner);
    await confirm();
    await untilShown(t.reasonRequired);
    await fill("reason", "Fraud");
    await confirm();
    await element("main button", t.users.unban, owner);
    const { is_banned, banned_reason } = account(owners[locale]);
    assert.deepEqual([is_banned, banned_reason], [true, "Fraud"]);
    await assertPublic(false);
    await tap(t.users.unban, owner);
    await element("main button", t.users.ban, owner);
    await assertPublic(true);
  });

  inLocale("users: making somebody an admin, and no longer, is confirmed first", async () => {
    const role = () => account(owners[locale]).role;
    await tap(t.users.promote, owner);
    await untilShown(t.users.confirmPromote.replace("{name}", owner));
    await assertFits("confirmation");
    assert.equal(role(), "vendor");
    await tap(t.cancel);
    await tap(t.users.promote, owner);
    await confirm();
    await element("main button", t.users.demote, owner);
    assert.equal(role(), "admin");
    await tap(t.users.demote, owner);
    await untilShown(t.users.confirmDemote.replace("{name}", owner));
    assert.equal(role(), "admin");
    await confirm();
    await element("main button", t.users.promote, owner);
    assert.equal(role(), "vendor", "they have a listing");
  });

  inLocale("users: the last admin stays, and cannot ban themselves", async () => {
    await open(`${panel}/users?filter=admins`);
    await element("main button", t.users.demote, "01@example.com");
    const own = await page.evaluate(() =>
      [...document.querySelectorAll("main article")]
        .find((article) => article.innerText.includes("01@example.com"))
        .querySelectorAll("button").length,
    );
    assert.equal(own, 1, "only one button");
    await tap(t.users.demote, "01@example.com");
    await untilShown(t.users.confirmDemoteSelf);
    await confirm();
    await untilShown(t.errors.lastAdmin);
    assert.equal(account(admin).role, "admin");
    await assertFits("refusal");
  });

  // -------------------------------------------------------------------------
  // Lists
  // -------------------------------------------------------------------------
  const tTaxonomy = t.taxonomy;
  const tents = { ar: "خيم", en: "Tents" };
  const tentSlug = `tents-${locale}`;
  const isOnHomePage = async () => (await get(`/${locale}`)).html.includes(`>${tents[locale]}<`);
  const tentPage = () => get(`/${locale}/explore/nasiriyah/${tentSlug}`);

  inLocale("taxonomy: a new category shows at once", async () => {
    assert.ok(!(await isOnHomePage()));
    await open(`${panel}/taxonomy`);
    await tap(tTaxonomy.add.categories);
    await confirm();
    await untilShown(tTaxonomy.fieldErrors.slug);
    await assertFits("category form");
    await fill("nameAr", tents.ar);
    await fill("nameEn", tents.en);
    await fill("slug", "home-cooking");
    await confirm();
    await untilShown(t.errors.slugTaken);
    await fill("slug", tentSlug);
    await fill("sortOrder", "٧");
    await confirm();
    await untilShown(t.saved);
    const { name_ar, name_en, sort_order, is_active } = find("categories", tentSlug, "slug");
    assert.deepEqual([name_ar, name_en, sort_order, is_active], [tents.ar, tents.en, 7, true]);
    assert.ok(await isOnHomePage());
    assert.equal((await tentPage()).status, 200);
  });

  inLocale("taxonomy: an inactive one is hidden at once", async () => {
    await tap(tTaxonomy.editNamed.replace("{name}", tents[locale]));
    await click("main [name=isActive]");
    await confirm();
    await untilShown(`(${tTaxonomy.inactive})`);
    assert.equal(find("categories", tentSlug, "slug").is_active, false);
    assert.ok(!(await isOnHomePage()));
    assert.equal((await tentPage()).status, 404);
    db.categories = [category];
  });

  inLocale("taxonomy: event types", async () => {
    await tap(tTaxonomy.add.event_types);
    await fill("nameAr", "حفل");
    await fill("nameEn", "Party");
    await fill("slug", `party-${locale}`);
    await confirm();
    await untilShown(`party-${locale}`);
    assert.equal(find("event_types", `party-${locale}`, "slug").name_en, "Party");
  });

  inLocale("taxonomy: cities, which change on public pages at once", async () => {
    const label = { ar: "الناصرية", en: "Nasiriyah" }[locale];
    const changed = { ar: "مدينة جديدة", en: "New city" }[locale];
    await open(`${panel}/taxonomy`);
    assert.ok((await vendorPage()).html.includes(label));
    await tap(tTaxonomy.editNamed.replace("{name}", label));
    await fill("lat", "200");
    await confirm();
    await untilShown(tTaxonomy.fieldErrors.lat);
    await fill("lat", "31.5");
    await fill(locale === "ar" ? "nameAr" : "nameEn", changed);
    await assertFits("city form");
    await confirm();
    await untilShown(t.saved);
    assert.equal(city.location, ewkb({ lat: 31.5, lng: point.lng }));
    const { html } = await vendorPage();
    assert.ok(html.includes(changed) && !html.includes(label));
    Object.assign(city, { [`name_${locale}`]: label, location: ewkb(point) });

    await tap(tTaxonomy.add.cities);
    await fill("nameAr", "زاخو");
    await fill("nameEn", "Zakho");
    await fill("slug", `zakho-${locale}`);
    await fill("lat", "37.14");
    await fill("lng", "42.68");
    await confirm();
    await untilShown(`zakho-${locale}`);
    const added = find("cities", `zakho-${locale}`, "slug");
    assert.equal(added.location, ewkb({ lat: 37.14, lng: 42.68 }));
    assert.equal((await get(`/${locale}/explore/zakho-${locale}`)).status, 200);
  });

  // -------------------------------------------------------------------------
  // Rates and log
  // -------------------------------------------------------------------------
  inLocale("rates: they are checked and saved, with a new date", async () => {
    const usd = find("exchange_rates", "USD", "currency");
    Object.assign(usd, { iqd_per_unit: 1310, updated_at: "2026-01-02T08:00:00Z" });
    await open(`${panel}/rates`);
    await until(async () => (await texts("main form")).length, 2, "rates");
    const [before] = await texts("main form");
    assert.match(before, /2026/);
    await fill("USD", "0");
    await tap(t.save);
    await untilShown(t.rates.invalid);
    await fill("USD", "١٬٤٥٠٫٥");
    await tap(t.save);
    await untilShown(t.saved);
    assert.equal(usd.iqd_per_unit, 1450.5);
    await until(() => shows(before), false, "new date");
    await assertFits("rates");
  });

  inLocale("log: what was done, read-only", async () => {
    const entry = {
      admin_name: "Boss",
      target_type: "x",
      target_id: "y",
      details: {},
      reason: null,
      created_at: "2026-12-03T08:00:00Z",
    };
    const rate = { iqd_per_unit: [1310, 1400] };
    db.log = [
      { ...entry, id: 30, action: "user_ban", target_label: "Somebody", reason: "Rude" },
      { ...entry, id: 29, action: "exchange_rate_edit", target_label: "USD", details: rate },
      ...Array.from({ length: 20 }, (_, index) => ({
        ...entry,
        id: index,
        action: "city_edit",
        target_label: `City ${index}`,
      })),
    ];
    await open(`${panel}/log`);
    await untilShown(`${t.log.actions.user_ban}: Somebody`);
    await untilShown("Rude");
    await untilShown("1310 → 1400");
    assert.deepEqual(await texts("main button"), []);
    assert.equal((await texts("main article")).length, 20);
    await click("main a", t.next);
    await untilShown("City 19");
    await untilGone("Somebody");
    assert.equal((await texts("main article")).length, 2);
  });
}
