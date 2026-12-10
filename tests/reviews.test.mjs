// Writes, answers and reports reviews in an installed Chrome, at the size of a
// small phone, in both languages. The app runs in development mode against an
// imitation of Supabase; supabase/tests/reviews.test.mjs checks the rules of
// the real database.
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
const writer = id("a", 1);
const owners = { ar: id("a", 2), en: id("a", 3) };
const authors = Array.from({ length: 12 }, (_, index) => id("b", index + 1));
const point = { lat: 31.06, lng: 46.26 };
const city = {
  id: id("c", 1),
  slug: "nasiriyah",
  name_ar: "الناصرية",
  name_en: "Nasiriyah",
  location: ewkb(point),
};

function vendor(slug, number, owner_id) {
  return {
    id: id("d", number),
    slug,
    owner_id,
    business_name: `Name of ${slug}`,
    bio_ar: null,
    bio_en: "Cakes",
    city_id: city.id,
    area_label: null,
    service_radius_km: 10,
    price_min: null,
    price_max: null,
    currency: "IQD",
    price_note: null,
    instagram: null,
    is_verified: false,
    is_active: true,
    is_suspended: false,
    suspended_reason: null,
    cities: city,
    vendor_categories: [],
    vendor_images: [],
    vendor_packages: [],
  };
}
const db = {
  cities: [city],
  categories: [],
  vendor_categories: [],
  vendor_contacts: [],
  vendor_images: [],
  vendor_packages: [],
  reports: [],
  public_profiles: [{ id: authors[0], display_name: "Zainab" }],
  vendors: [
    vendor("cakes-ar", 1, owners.ar),
    vendor("cakes-en", 2, owners.en),
    vendor("no-reviews", 3, id("a", 4)),
  ],
  // For each of the first two vendors: 12, from the newest to the oldest.
  reviews: [1, 2].flatMap((number) =>
    authors.map((author_id, index) => ({
      id: id("e", number * 100 + index),
      vendor_id: id("d", number),
      author_id,
      rating: index < 9 ? 5 : 2,
      comment: `Comment number ${index + 1}.`,
      vendor_reply: index === 1 ? "Thank you, dear customer" : null,
      created_at: new Date(Date.UTC(2026, 10, 20 - index)).toISOString(),
      edited_at: index === 2 ? "2026-11-20T00:00:00Z" : null,
    })),
  ),
};
db.profiles = [writer, ...Object.values(owners)].map((id) => ({
  id,
  is_banned: false,
  banned_reason: null,
}));

let refuseReviews = false; // as if the user had written too many

function ratingOf(vendorId) {
  const ratings = db.reviews.filter(({ vendor_id }) => vendor_id === vendorId);
  if (ratings.length === 0) return null;
  const sum = ratings.reduce((total, { rating }) => total + rating, 0);
  return {
    vendor_id: vendorId,
    average: Math.round((sum / ratings.length) * 10) / 10,
    review_count: ratings.length,
    stars: [1, 2, 3, 4, 5].map((stars) => ratings.filter(({ rating }) => rating === stars).length),
  };
}

function search() {
  return db.vendors.map((item) => {
    const rating = ratingOf(item.id);
    return {
      slug: item.slug,
      business_name: item.business_name,
      is_verified: false,
      area_label: null,
      city_name_ar: city.name_ar,
      city_name_en: city.name_en,
      price_min: null,
      price_max: null,
      currency: "IQD",
      first_image: null,
      distance_km: 1,
      is_in_range: true,
      rating: rating?.average ?? null,
      review_count: rating?.review_count ?? 0,
    };
  });
}

const matches = (query) => (row) =>
  [...query].every(([column, filter]) => {
    if (["select", "order", "limit", "offset", "columns"].includes(column)) return true;
    const value = String(row[column]);
    if (filter.startsWith("eq.")) return value === filter.slice(3);
    if (filter.startsWith("in.(")) return filter.slice(4, -1).split(",").includes(value);
    throw new Error(`filter not imitated: ${column}=${filter}`);
  });

function handleTable(table, { method, headers }, query, body, user) {
  const answer = (rows) => {
    if (!headers.accept?.includes("vnd.pgrst.object")) return [200, rows];
    if (rows.length === 1) return [200, rows[0]];
    return [406, { code: "PGRST116", details: `The result contains ${rows.length} rows` }];
  };
  let rows = db[table].filter(matches(query));

  if (method === "GET") {
    if (table === "reviews") {
      rows = rows.toSorted((a, b) => b.created_at.localeCompare(a.created_at));
      const start = Number(query.get("offset") ?? 0);
      rows = rows.slice(start, start + Number(query.get("limit") ?? 1000));
    }
    return answer(rows);
  }
  if (method === "POST" && table === "reviews") {
    if (refuseReviews) return [429, { code: "PT429", message: "too many reviews in 24 hours" }];
    const values = JSON.parse(body);
    assert.equal(values.author_id, user);
    db.reviews.push({
      id: crypto.randomUUID(),
      vendor_reply: null,
      created_at: new Date().toISOString(),
      edited_at: null,
      ...values,
    });
    return [201, null];
  }
  if (method === "POST" && table === "reports") {
    const values = JSON.parse(body);
    assert.equal(values.reporter_id, user);
    const isRepeated = db.reports.some(
      (row) => row.target_id === values.target_id && row.reporter_id === user,
    );
    if (isRepeated) return [409, { code: "23505", message: "duplicate key" }];
    db.reports.push(values);
    return [201, null];
  }
  if (table !== "reviews") return [404, {}];
  const ownedVendors = db.vendors.filter(({ owner_id }) => owner_id === user).map(({ id }) => id);
  if (method === "PATCH") {
    const values = JSON.parse(body);
    rows = rows.filter(
      (row) => row.author_id === user || ("vendor_reply" in values && ownedVendors.includes(row.vendor_id)),
    );
    for (const row of rows) {
      Object.assign(row, values);
      if ("comment" in values) row.edited_at = new Date().toISOString();
    }
    return answer(rows);
  }
  if (method === "DELETE") {
    rows = rows.filter((row) => row.author_id === user);
    db.reviews = db.reviews.filter((row) => !rows.includes(row));
    return answer(rows);
  }
  return [404, {}];
}

function handle(request, pathname, query, body) {
  const user = userOf(request);
  if (pathname === "/auth/v1/user") return [200, { id: user, aud: "authenticated" }];
  if (pathname === "/auth/v1/token") {
    const { value } = sessionCookie(writer);
    return [200, JSON.parse(Buffer.from(value.slice("base64-".length), "base64url").toString())];
  }
  if (pathname === "/rest/v1/rpc/search_vendors") return [200, search()];
  if (pathname === "/rest/v1/rpc/is_vendor_public") return [200, true];
  if (pathname === "/rest/v1/rpc/get_vendor_location") return [200, [point]];
  if (pathname === "/rest/v1/rpc/get_vendor_ratings") {
    const [rating] = JSON.parse(body).vendor_ids.map(ratingOf);
    if (request.headers.accept?.includes("vnd.pgrst.object")) {
      return rating ? [200, rating] : [406, { code: "PGRST116", details: "contains 0 rows" }];
    }
    return [200, rating ? [rating] : []];
  }
  const table = /^\/rest\/v1\/(\w+)$/.exec(pathname)?.[1];
  return table in db ? handleTable(table, request, query, body, user) : [404, {}];
}

const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const [status, content] =
    request.method === "OPTIONS"
      ? [200, null]
      : handle(request, pathname, searchParams, Buffer.concat(chunks).toString());
  response.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "*",
    "access-control-allow-headers": `authorization, ${request.headers["access-control-request-headers"] ?? "*"}`,
  });
  response.end(JSON.stringify(content));
});

// ---------------------------------------------------------------------------
// App and browser
// ---------------------------------------------------------------------------
const screen = { width: 360, height: 740, isMobile: true, hasTouch: true };
let app, page;
let dialogs = []; // what was asked; always confirmed

async function openTab() {
  await page?.close();
  page = await app.browser.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport(screen);
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    dialog.accept();
  });
}

before(async () => {
  app = await startApp({ supabase });
  await openTab();
});
after(() => app?.close());

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const open = (path) => page.goto(app.appUrl + path, { waitUntil: "load" });
const signInAs = (userId) => page.setCookie({ ...sessionCookie(userId), url: app.appUrl });
const signOut = () => page.deleteCookie({ name: "sb-localhost-auth-token", url: app.appUrl });
const get = async (path) => (await fetch(app.appUrl + path)).text();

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

const path = () => {
  const { pathname, search } = new URL(page.url());
  return pathname + search;
};
const untilPath = (expected) => until(async () => path(), expected, "address");

/** The texts of the visible elements, without the marks of text direction. */
const texts = (selector) =>
  page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)]
        .filter((element) => element.checkVisibility())
        .map((element) =>
          (element.getAttribute("aria-label") ?? element.innerText)
            .replace(/[‎‏⁦-⁩]/g, "")
            .replace(/\s+/g, " ")
            .trim(),
        ),
    selector,
  );
const shows = async (text) => (await texts("main")).some((all) => all.includes(text));
const untilShown = (text) => until(() => shows(text), true, `shown: ${text}`);
const untilGone = (text) => until(() => shows(text), false, `gone: ${text}`);

/** The visible element with this text or label, once React is ready for it. */
async function find(selector, text, index = 0) {
  const handle = await page.waitForFunction(
    (selector, text, index) =>
      [...document.querySelectorAll(selector)].filter(
        (element) =>
          element.checkVisibility() &&
          !element.disabled &&
          Object.keys(element).some((key) => key.startsWith("__reactProps")) &&
          (text === undefined ||
            (element.getAttribute("aria-label") ?? element.innerText).trim() === text),
      )[index],
    {},
    selector,
    text,
    index,
  );
  return handle.asElement();
}
const tap = async (selector, text, index) =>
  (await find(selector, text, index)).evaluate((element) => element.click());

async function fill(name, value) {
  const field = await find(`main [name="${name}"]`);
  await field.evaluate((element) => element.select());
  await field.press("Backspace");
  if (value) await field.type(value);
}
const rate = (stars) => tap(`main input[name=rating][value="${stars}"]`);

async function assertFits(description) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= screen.width, `${description} is ${width}px wide`);
}

const items = "section[aria-labelledby=reviews] article";
const jsonLd = (html) =>
  JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)[1]);

// ---------------------------------------------------------------------------
for (const locale of ["ar", "en"]) {
  const t = messages[locale].Reviews;
  const inLocale = (name, run) => test(`${locale}: ${name}`, run);
  const slug = `cakes-${locale}`;
  const vendorPath = `/${locale}/vendors/${slug}`;
  const explorePath = `/${locale}/explore/nasiriyah`;
  const vendorId = db.vendors.find((item) => item.slug === slug).id;
  const countText = (count) => (locale === "ar" ? `${count} تقييمًا` : `${count} reviews`);
  const ownReview = () =>
    db.reviews.find((row) => row.vendor_id === vendorId && row.author_id === writer);
  /** What a visitor gets right now. */
  const publicHtml = () => get(vendorPath);
  const searchHtml = () => get(explorePath);

  // -------------------------------------------------------------------------
  // Reading
  // -------------------------------------------------------------------------
  inLocale("read: the server sends the newest reviews", async () => {
    const html = await publicHtml();
    for (let number = 1; number <= 10; number++) {
      assert.ok(html.includes(`>Comment number ${number}.<`), String(number));
    }
    assert.ok(!html.includes("Comment number 11."));
    assert.ok(!html.includes(authors[0]), "ids of users are not sent");
  });

  inLocale("read: search engines are told the rating, if there is one", async () => {
    assert.deepEqual(jsonLd(await publicHtml()).aggregateRating, {
      "@type": "AggregateRating",
      ratingValue: 4.3,
      reviewCount: 12,
      bestRating: 5,
      worstRating: 1,
    });
    const html = await get(`/${locale}/vendors/no-reviews`);
    assert.equal(jsonLd(html).aggregateRating, undefined);
    assert.ok(html.includes(`>${t.none}<`));
  });

  inLocale("read: the summary", async () => {
    await signOut();
    await open(vendorPath);
    await untilShown(countText(12));
    await untilShown("4.3");
    const counts = (await texts(`[aria-label="${t.distribution}"]`)).length;
    assert.equal(counts, 1);
    const bars = await texts(`[aria-label="${t.distribution}"] li`);
    assert.deepEqual(
      bars.map((text) => text.match(/\d+$/)[0]),
      ["9", "0", "0", "3", "0"],
    );
    await assertFits("reviews");
  });

  inLocale("read: names, edits and replies", async () => {
    const all = await texts(items);
    assert.equal(all.length, 10);
    all.forEach((text, index) => assert.ok(text.includes(`Comment number ${index + 1}.`)));
    assert.ok(all[0].includes("Zainab"));
    assert.ok(all[1].includes(messages[locale].Reviews.anonymousAuthor));
    assert.ok(all[1].includes(t.replyFrom.replace("{name}", `Name of ${slug}`)), all[1]);
    assert.ok(all[1].includes("Thank you, dear customer"));
    assert.deepEqual(
      all.map((text) => text.includes(t.edited)),
      all.map((_, index) => index === 2),
    );
  });

  inLocale("read: 10 at a time", async () => {
    const link = await find("main a", t.loadMore);
    await link.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const before = await page.evaluate(() => window.scrollY);
    await link.evaluate((element) => element.click());
    await until(async () => (await texts(items)).length, 12, "reviews");
    const now = await page.evaluate(() => window.scrollY);
    assert.ok(Math.abs(now - before) < 50, `scrolled from ${before} to ${now}`);
    assert.ok(!(await texts("main a")).includes(t.loadMore));
    await assertFits("all reviews");
  });

  // -------------------------------------------------------------------------
  // Logged out
  // -------------------------------------------------------------------------
  inLocale("logged out: there is nothing to report with", async () => {
    const buttons = await texts("main button");
    for (const label of [t.report.vendor, t.report.review, t.edit, t.delete]) {
      assert.ok(!buttons.includes(label), label);
    }
  });

  inLocale("logged out: writing leads to the login page and back", async () => {
    await open(vendorPath);
    await tap("main a", t.write);
    await untilPath(`/${locale}/login?next=${encodeURIComponent(`/vendors/${slug}`)}`);
    await fill("email", "someone@example.com");
    await fill("password", "password1");
    await tap("main button", messages[locale].Auth.login);
    await untilPath(vendorPath);
    await find("main button", t.write);
    // Chrome offers to save the password. Until that is answered, the tab
    // takes no keys.
    await openTab();
  });

  // -------------------------------------------------------------------------
  // Writing
  // -------------------------------------------------------------------------
  inLocale("write: what is missing is explained", async () => {
    await signInAs(writer);
    // Through the search, to return to it later.
    await open(explorePath);
    await until(async () => (await texts("article")).length, 3, "cards");
    assert.ok((await texts("article")).some((text) => text.includes(countText(12))));
    await tap(`article a[href="${vendorPath}"]`);
    await untilPath(vendorPath);
    await tap("main button", t.write);
    await fill("comment", "Too short");
    await tap("main button", t.save);
    await untilShown(t.fieldErrors.rating);
    await untilShown(t.fieldErrors.comment.replace("{min}", "10").replace("{max}", "1000"));
    await assertFits("form with errors");
    assert.equal(ownReview(), undefined);
  });

  inLocale("write: the limit is explained", async () => {
    refuseReviews = true;
    await rate(4);
    await fill("comment", `A lovely cake in ${locale}`);
    await tap("main button", t.save);
    await untilShown(t.errors.tooManyReviews);
    refuseReviews = false;
    await assertFits("form with the limit");
  });

  inLocale("write: the review shows at once", async () => {
    await tap("main button", t.save);
    await untilShown(t.saved);
    assert.deepEqual(
      [ownReview().rating, ownReview().comment],
      [4, `A lovely cake in ${locale}`],
    );
    await until(
      async () => (await texts(items))[0]?.includes(`A lovely cake in ${locale}`),
      true,
      "first in the list",
    );
    await untilShown(countText(13));
    await untilShown(t.edit);
    await assertFits("own review");
  });

  inLocale("write: also for visitors and in the search", async () => {
    const html = await publicHtml();
    assert.ok(html.includes(`A lovely cake in ${locale}`));
    assert.equal(jsonLd(html).aggregateRating.reviewCount, 13);
    assert.ok((await searchHtml()).includes(countText(13)));
    // The browser must not show the search results it remembers.
    await page.goBack();
    await untilPath(explorePath);
    await until(
      async () => (await texts("article")).some((text) => text.includes(countText(13))),
      true,
      "new count after going back",
    );
  });

  // -------------------------------------------------------------------------
  // Reporting
  // -------------------------------------------------------------------------
  inLocale("report: not one's own review", async () => {
    await open(vendorPath);
    await untilShown(`A lovely cake in ${locale}`);
    await find("main button", t.report.review);
    const buttons = await texts("main button");
    assert.equal(buttons.filter((label) => label === t.report.review).length, 9);
  });

  inLocale("report: a vendor", async () => {
    await tap("main button", t.report.vendor);
    await tap("main button", t.report.send);
    await untilShown(t.fieldErrors.reason);
    await assertFits("report form");
    assert.deepEqual(
      await page.$$eval("select[name=reason] option:not([disabled])", (all) =>
        all.map(({ value }) => value),
      ),
      ["spam", "fake", "offensive", "wrong_info", "other"],
    );
    await page.select("select[name=reason]", "wrong_info");
    await fill("details", "The prices are old");
    await tap("main button", t.report.send);
    await untilShown(t.report.sent);
    assert.deepEqual(db.reports.at(-1), {
      target_type: "vendor",
      target_id: vendorId,
      reason: "wrong_info",
      details: "The prices are old",
      reporter_id: writer,
    });
    await assertFits("report sent");
  });

  inLocale("report: a second time is explained", async () => {
    await open(vendorPath);
    await tap("main button", t.report.vendor);
    await find("select[name=reason]");
    await page.select("select[name=reason]", "spam");
    await tap("main button", t.report.send);
    await untilShown(t.errors.alreadyReported);
  });

  inLocale("report: a review", async () => {
    await open(vendorPath);
    await tap("main button", t.report.review, 0); // of the second review
    await find("select[name=reason]");
    await page.select("select[name=reason]", "offensive");
    await tap("main button", t.report.send);
    await untilShown(t.report.sent);
    const { target_type, target_id, reason, details } = db.reports.at(-1);
    const { id } = db.reviews.find((row) => row.vendor_id === vendorId);
    assert.deepEqual([target_type, target_id, reason, details], ["review", id, "offensive", null]);
    await assertFits("review report");
  });

  // -------------------------------------------------------------------------
  // Editing
  // -------------------------------------------------------------------------
  inLocale("edit: the form has what was written", async () => {
    await open(vendorPath);
    await tap("main button", t.edit);
    const comment = await find("main [name=comment]");
    assert.equal(await comment.evaluate(({ value }) => value), `A lovely cake in ${locale}`);
    assert.equal(await page.$eval("main input[name=rating]:checked", ({ value }) => value), "4");
  });

  inLocale("edit: the change shows at once, marked as edited", async () => {
    await rate(1);
    await fill("comment", "It was not that good");
    await tap("main button", t.save);
    await untilShown(t.saved);
    await until(
      async () => {
        const [first] = await texts(items);
        return first.includes("It was not that good") && first.includes(t.edited);
      },
      true,
      "edited review",
    );
    assert.equal(ownReview().rating, 1);
    const html = await publicHtml();
    assert.ok(html.includes("It was not that good"));
    assert.ok(!html.includes(`A lovely cake in ${locale}`));
    assert.equal(jsonLd(html).aggregateRating.reviewCount, 13);
    await assertFits("edited review");
  });

  // -------------------------------------------------------------------------
  // The vendor
  // -------------------------------------------------------------------------
  inLocale("owner: cannot review or report their own listing", async () => {
    await signInAs(owners[locale]);
    await open(vendorPath);
    await find("main button", t.report.review); // reviews can be reported
    const all = [...(await texts("main button")), ...(await texts("main a"))];
    for (const label of [t.write, t.edit, t.delete, t.report.vendor]) {
      assert.ok(!all.includes(label), label);
    }
  });

  inLocale("reply: from the dashboard", async () => {
    await open(`/${locale}/dashboard`);
    await untilShown("It was not that good");
    await tap("main button", t.reply.write, 0);
    await tap("main button", t.save);
    await untilShown(t.reply.error);
    await fill("reply", "Sorry to hear that");
    await assertFits("reply form");
    await tap("main button", t.save);
    await untilShown(t.reply.saved);
    await untilShown("Sorry to hear that");
    assert.equal(ownReview().vendor_reply, "Sorry to hear that");
    assert.ok((await publicHtml()).includes("Sorry to hear that"));
    await assertFits("dashboard");
  });

  inLocale("reply: it can be changed", async () => {
    await tap("main button", t.reply.edit, 0);
    const field = await find("main [name=reply]");
    assert.equal(await field.evaluate(({ value }) => value), "Sorry to hear that");
    await fill("reply", "We will do better");
    await tap("main button", t.save);
    await untilShown("We will do better");
    await untilGone("Sorry to hear that");
    const html = await publicHtml();
    assert.ok(html.includes("We will do better"));
    assert.ok(!html.includes("Sorry to hear that"));
  });

  inLocale("reply: a hidden listing too", async () => {
    const item = db.vendors.find(({ id }) => id === vendorId);
    item.is_active = false;
    try {
      await open(`/${locale}/dashboard`);
      await tap("main button", t.reply.edit, 0);
      await fill("reply", "We are closed for now");
      await tap("main button", t.save);
      await untilShown("We are closed for now");
      await untilGone("We will do better");
    } finally {
      item.is_active = true;
    }
  });

  inLocale("dashboard: more reviews", async () => {
    await tap("main a", t.loadMore);
    await untilPath(`/${locale}/dashboard?reviews=2`);
    await untilShown("Comment number 12.");
  });

  // -------------------------------------------------------------------------
  // Deleting
  // -------------------------------------------------------------------------
  inLocale("delete: the review is gone at once", async () => {
    await signInAs(writer);
    await open(vendorPath);
    dialogs = [];
    await tap("main button", t.delete);
    await untilShown(t.deleted);
    assert.deepEqual(dialogs, [t.confirmDelete]);
    assert.equal(ownReview(), undefined);
    await untilShown(countText(12));
    await untilGone("It was not that good");
    await find("main button", t.write);
    await assertFits("after deleting");

    const html = await publicHtml();
    assert.ok(!html.includes("It was not that good"));
    assert.equal(jsonLd(html).aggregateRating.reviewCount, 12);
    const results = await searchHtml();
    assert.ok(results.includes(countText(12)) && !results.includes(countText(13)));
  });
}
