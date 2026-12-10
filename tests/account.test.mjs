// Logging in with Google and from emailed links, and deleting an account, in an
// installed Chrome. The app runs in development mode against an imitation of
// Supabase. What the database does is tested in supabase/tests.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";
import { startApp } from "./app.mjs";
import { sessionCookie, userOf } from "./fakes.mjs";

const userId = "11111111-1111-1111-1111-111111111111";
const otherId = "11111111-1111-1111-1111-111111111112";
const cookieName = "sb-localhost-auth-token";

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8"));
}
const templates = {};
for (const name of ["confirmation", "magic-link", "recovery", "email-change"]) {
  const file = new URL(`../supabase/templates/${name}.html`, import.meta.url);
  templates[name] = await readFile(file, "utf8");
}

// ---------------------------------------------------------------------------
// Imitation of Supabase
// ---------------------------------------------------------------------------
const photos = ["one.webp", "two.webp"].map((name) => `22222222-2222-2222-2222-222222222221/${name}`);
const vendorRow = (number, slug, owner_id, images) => ({
  id: `22222222-2222-2222-2222-22222222222${number}`,
  slug,
  owner_id,
  business_name: `Name of ${slug}`,
  bio_ar: null,
  bio_en: "Cakes",
  area_label: null,
  price_min: null,
  price_max: null,
  currency: "IQD",
  price_note: null,
  instagram: null,
  is_verified: false,
  cities: null,
  vendor_categories: [],
  vendor_images: images.map((storage_path, index) => ({ id: `${index}`, storage_path, sort_order: index })),
  vendor_packages: [],
});

/** What the server was asked to do, in order. */
let calls, authorization, authRedirects, isCancelled, checkError, storageFails, isDeleted;
function reset() {
  calls = [];
  authorization = null;
  authRedirects = [];
  isCancelled = false;
  checkError = null;
  storageFails = false;
  isDeleted = false;
}

const review = {
  id: "33333333-3333-3333-3333-333333333333",
  vendor_id: "22222222-2222-2222-2222-222222222222",
  author_id: userId,
  rating: 5,
  comment: "A review by the user",
  vendor_reply: null,
  created_at: "2026-12-01T10:00:00Z",
  edited_at: null,
};

const sessionOf = (id) =>
  JSON.parse(Buffer.from(sessionCookie(id).value.slice("base64-".length), "base64url"));

function rowsOf(table) {
  switch (table) {
    case "vendors":
      return [
        ...(isDeleted ? [] : [vendorRow(1, "own", userId, photos)]),
        vendorRow(2, "reviewed", otherId, []),
      ];
    case "reviews":
      return isDeleted ? [] : [{ ...review, vendors: { slug: "reviewed" } }];
    case "profiles":
      return isDeleted
        ? []
        : [{ id: userId, display_name: "Zainab", role: "vendor", is_banned: false }];
    case "cities":
    case "categories":
    case "public_profiles":
      return [];
  }
}

function handle(request, { pathname, searchParams }, body) {
  const args = body ? JSON.parse(body) : {};
  switch (pathname) {
    case "/auth/v1/user":
      return [200, { id: userOf(request), aud: "authenticated" }];
    case "/auth/v1/authorize": {
      authorization = Object.fromEntries(searchParams);
      const back = new URL(authorization.redirect_to);
      if (isCancelled) back.searchParams.set("error", "access_denied");
      else back.searchParams.set("code", "google-code");
      return [302, null, { location: back.href }];
    }
    case "/auth/v1/token": {
      if (searchParams.get("grant_type") !== "pkce") return [400, {}];
      const challenge = createHash("sha256").update(args.code_verifier ?? "").digest("base64url");
      const isRight =
        args.auth_code === "google-code" && challenge === authorization?.code_challenge;
      return isRight ? [200, sessionOf(userId)] : [400, { code: "bad_code_verifier" }];
    }
    case "/auth/v1/signup":
    case "/auth/v1/recover":
      authRedirects.push(searchParams.get("redirect_to"));
      return [200, { id: userId, aud: "authenticated", identities: [] }];
    case "/auth/v1/verify":
      calls.push(`verify ${args.type}`);
      return args.token_hash === `hash-${args.type}`
        ? [200, sessionOf(userId)]
        : [403, { code: "otp_expired", message: "expired" }];
    case "/storage/v1/object/vendor-images":
      calls.push(`${request.method} ${args.prefixes}`);
      return storageFails ? [500, { message: "failed" }] : [200, args.prefixes.map((name) => ({ name }))];
    case "/rest/v1/rpc/check_account_deletion":
      calls.push("check");
      return checkError ? [400, { code: checkError, message: "refused" }] : [204, null];
    case "/rest/v1/rpc/delete_own_account":
      calls.push(`delete ${userOf(request)}`);
      isDeleted = true;
      return [204, null];
    case "/rest/v1/rpc/get_vendor_ratings":
      return [200, request.headers.accept?.includes("vnd.pgrst.object") ? null : []];
    case "/rest/v1/rpc/is_vendor_public":
      return [200, true];
  }
  const table = /^\/rest\/v1\/(\w+)$/.exec(pathname)?.[1];
  const filters = [...searchParams].filter(([, value]) => value.startsWith("eq."));
  const rows = rowsOf(table)?.filter((row) =>
    filters.every(([column, value]) => String(row[column]) === value.slice(3)),
  );
  if (!rows) return [404, {}];
  if (!request.headers.accept?.includes("vnd.pgrst.object")) return [200, rows];
  return rows.length === 1 ? [200, rows[0]] : [406, { code: "PGRST116", details: "0 rows" }];
}

const supabase = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const url = new URL(request.url, "http://localhost");
  const [status, content, headers] =
    request.method === "OPTIONS" ? [200, {}] : handle(request, url, Buffer.concat(chunks).toString());
  response.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "*",
    "access-control-allow-headers": `authorization, ${request.headers["access-control-request-headers"] ?? "*"}`,
    ...headers,
  });
  response.end(content === null ? undefined : JSON.stringify(content));
});

// ---------------------------------------------------------------------------
// App and browser
// ---------------------------------------------------------------------------
let app, page;
before(async () => {
  reset();
  app = await startApp({ supabase });
});
after(() => app?.close());

beforeEach(async () => {
  reset();
  await page?.close();
  page = await app.browser.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true });
  await page.deleteCookie({ name: cookieName, url: app.appUrl });
});

const open = (path) => page.goto(app.appUrl + path, { waitUntil: "load" });
const signIn = () => page.setCookie({ ...sessionCookie(userId), url: app.appUrl });
const isSignedIn = async () =>
  (await page.cookies(app.appUrl)).some(({ name }) => /^sb-localhost-auth-token(\.\d+)?$/.test(name));
/** Where the browser is, within the app. */
const here = () => page.url().slice(app.appUrl.length);
const waitForText = (text) =>
  page.waitForFunction((text) => document.querySelector("main")?.innerText.includes(text), {}, text);
const waitForPath = (path) =>
  page.waitForFunction((path) => location.pathname + location.search === path, {}, path);

const press = (label) =>
  page.waitForFunction(
    (label) => {
      const button = [...document.querySelectorAll("main button")].find(
        (button) =>
          !button.disabled &&
          Object.keys(button).some((key) => key.startsWith("__reactProps")) &&
          button.textContent.trim() === label,
      );
      button?.click();
      return Boolean(button);
    },
    {},
    label,
  );

/** Requests a page of the app without following redirects, as a device without cookies. */
async function get(path) {
  const response = await fetch(new URL(path, app.appUrl), { redirect: "manual" });
  const location = response.headers.get("location");
  return {
    // Anything outside the app remains recognizable.
    location: location && new URL(location, app.appUrl).href.replace(app.appUrl, ""),
    isSignedIn: response.headers.getSetCookie().some((cookie) => cookie.startsWith(`${cookieName}=base64-`)),
  };
}

// ---------------------------------------------------------------------------
for (const locale of ["ar", "en"]) {
  const t = messages[locale].Auth;
  const tDeletion = messages[locale].Account.deletion;
  const inLocale = (name, run) => test(`${locale}: ${name}`, run);

  for (const form of ["login", "signup"]) {
    inLocale(`Google on the ${form} page leads back to the page asked for`, async () => {
      await open(`/${locale}/${form}?next=/account`);
      await press(t.google);
      await waitForPath(`/${locale}/account`);
      assert.ok(await isSignedIn());
      assert.equal(authorization.provider, "google");
      assert.equal(authorization.code_challenge_method, "s256");
      const back = new URL(authorization.redirect_to);
      assert.equal(back.origin + back.pathname, `${app.appUrl}/${locale}/auth/callback`);
    });
  }

  inLocale("cancelling at Google explains it, and keeps the page asked for", async () => {
    isCancelled = true;
    await open(`/${locale}/login?next=/account`);
    await press(t.google);
    await waitForPath(`/${locale}/login?error=google&next=%2Faccount`);
    await waitForText(t.errors.googleFailed);
    assert.ok(!(await isSignedIn()));
  });

  inLocale("the sign-up and login pages link to the legal pages, and fit", async () => {
    for (const form of ["login", "signup"]) {
      await open(`/${locale}/${form}`);
      await waitForText(t.google);
      for (const name of ["terms", "privacy"]) {
        assert.ok(await page.$(`main a[href="/${locale}/${name}"]`), `${form}: ${name}`);
      }
      assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 360);
    }
  });

  // -------------------------------------------------------------------------
  inLocale("an account is deleted with its photos, after confirming", async () => {
    await signIn();
    await open(`/${locale}/account`);
    await press(tDeletion.title);
    await press(tDeletion.delete);
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.deepEqual(calls, [], "not before confirming");

    await page.click('input[name="confirm"]');
    await press(tDeletion.delete);
    await waitForPath(`/${locale}/login?deleted=1`);
    await waitForText(t.accountDeleted);
    assert.deepEqual(calls, ["check", `DELETE ${photos}`, `delete ${userId}`]);
    assert.ok(!(await isSignedIn()));
    await open(`/${locale}/account`);
    assert.equal(here(), `/${locale}/login?next=%2Faccount`);
  });

  for (const [code, key] of [["PT403", "blocked"], ["PT409", "lastAdmin"]]) {
    inLocale(`no photo is lost when the account may not be deleted: ${key}`, async () => {
      checkError = code;
      await signIn();
      await open(`/${locale}/account`);
      await press(tDeletion.title);
      await page.click('input[name="confirm"]');
      await press(tDeletion.delete);
      await waitForText(tDeletion.errors[key]);
      assert.deepEqual(calls, ["check"]);
      assert.ok(await isSignedIn());
    });
  }
}

// ---------------------------------------------------------------------------
test("the account is kept if the photos cannot be deleted", async () => {
  storageFails = true;
  await signIn();
  await open("/en/account");
  await press(messages.en.Account.deletion.title);
  await page.click('input[name="confirm"]');
  await press(messages.en.Account.deletion.delete);
  await waitForText(messages.en.Account.deletion.errors.generic);
  assert.ok(!calls.some((call) => call.startsWith("delete")), calls.join());
  assert.ok(await isSignedIn());
});

test("the server insists on the confirmation too", async () => {
  await signIn();
  await open("/en/account");
  await press(messages.en.Account.deletion.title);
  await page.$eval('input[name="confirm"]', (input) => (input.required = false));
  await press(messages.en.Account.deletion.delete);
  await waitForText(messages.en.Account.deletion.errors.notConfirmed);
  assert.deepEqual(calls, []);
});

test("the reviews of a deleted user are gone from public pages at once", async () => {
  const html = async () => (await fetch(`${app.appUrl}/en/vendors/reviewed`)).text();
  assert.ok((await html()).includes(review.comment));
  await signIn();
  await open("/en/account");
  await press(messages.en.Account.deletion.title);
  await page.click('input[name="confirm"]');
  await press(messages.en.Account.deletion.delete);
  await waitForPath("/en/login?deleted=1");
  assert.ok(!(await html()).includes(review.comment));
});

// ---------------------------------------------------------------------------
// Open redirects
// ---------------------------------------------------------------------------
const outsideAddresses = [
  "https://evil.example/",
  "//evil.example",
  "/\\evil.example",
  "/\t/evil.example",
  "/en//evil.example",
  "javascript:alert(1)",
];

test("Google is never told to lead back to another site", async () => {
  for (const next of outsideAddresses) {
    await page.deleteCookie({ name: cookieName, url: app.appUrl });
    await open(`/en/login?next=${encodeURIComponent(next)}`);
    await press(messages.en.Auth.google);
    await waitForPath("/en");
    assert.equal(new URL(authorization.redirect_to).origin, app.appUrl, next);
    assert.equal(new URL(authorization.redirect_to).searchParams.get("next"), "/", next);
  }
});

test("nor does the callback lead to one", async () => {
  for (const next of outsideAddresses) {
    const query = `next=${encodeURIComponent(next)}`;
    for (const via of ["", "&via=google"]) {
      const link = `/en/auth/callback?${query}&token_hash=hash-email&type=email${via}`;
      assert.deepEqual(await get(link), { location: "/en", isSignedIn: true }, link);
      const failed = `/en/login?error=${via ? "google" : "link"}`;
      assert.equal((await get(`/en/auth/callback?${query}${via}`)).location, failed);
    }
  }
});

// ---------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------
const escapeHtml = (text) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/** The addresses in an email, filled in like Supabase does. */
function linksIn(template, redirectTo) {
  const values = {
    SiteURL: app.appUrl,
    RedirectTo: redirectTo ?? app.appUrl,
    Email: "old@example.com",
    NewEmail: "new@example.com",
  };
  const html = template
    .replace(
      /\{\{ if eq \.RedirectTo \.SiteURL \}\}(.*?)\{\{ else \}\}(.*?)\{\{ end \}\}/g,
      (_, same, different) => (redirectTo ? different : same),
    )
    .replace(/\{\{ \.(\w+) \}\}/g, (_, name) => {
      const value = name === "TokenHash" ? "HASH" : values[name];
      assert.ok(value, name);
      return escapeHtml(value);
    });
  assert.doesNotMatch(html, /\{\{/);
  return [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href.replaceAll("&amp;", "&"));
}

const types = { confirmation: "email", "magic-link": "email", recovery: "recovery", "email-change": "email_change" };

test("emails are in Arabic, then in English, with the same link in both", () => {
  for (const [name, template] of Object.entries(templates)) {
    const [arabic, english] = ['lang="ar" dir="rtl" style', 'lang="en" dir="ltr" style'].map((part) =>
      template.indexOf(part),
    );
    assert.ok(arabic > 0 && english > arabic, name);
    assert.doesNotMatch(template, /ConfirmationURL/);
    assert.match(template, /#7a2e1f/);
    const links = linksIn(template, `${app.appUrl}/en/auth/callback?next=%2Faccount`);
    assert.equal(links.length, 2);
    assert.equal(links[0], links[1]);
  }
});

for (const [name, type] of Object.entries(types)) {
  test(`the link in an email works on another device: ${name}`, async () => {
    const next = type === "recovery" ? "/reset-password" : "/account";
    for (const redirectTo of [
      `${app.appUrl}/en/auth/callback?next=${encodeURIComponent(next)}`,
      null, // sent from the dashboard
    ]) {
      for (const link of linksIn(templates[name], redirectTo)) {
        calls = [];
        const working = await get(link.replace("HASH", `hash-${type}`));
        assert.deepEqual(calls, [`verify ${type}`]);
        assert.ok(working.isSignedIn, link);
        if (redirectTo) assert.equal(working.location, `/en${next}`);
        else assert.match(working.location, type === "recovery" ? /^\/(ar|en)\/reset-password$/ : /^\/(ar|en)$/);

        const expired = await get(link.replace("HASH", "expired"));
        assert.ok(!expired.isSignedIn);
        assert.match(expired.location, /\/(login|forgot-password)\?error=link/);
      }
    }
  });
}

test("the app asks for emails with an address that the templates can add to", async () => {
  for (const [form, label] of [
    ["signup?next=/account", messages.en.Auth.signup],
    ["forgot-password", messages.en.Auth.sendResetLink],
  ]) {
    await open(`/en/${form}`);
    await page.waitForSelector('input[name="email"]');
    await page.waitForFunction(() =>
      Object.keys(document.querySelector('input[name="email"]')).some((key) => key.startsWith("__react")),
    );
    await page.type('input[name="email"]', "someone@example.com");
    if (form.startsWith("signup")) await page.type('input[name="password"]', "a long password");
    await press(label);
    await waitForText(form.startsWith("signup") ? messages.en.Auth.signupSent : messages.en.Auth.resetSent);
  }
  assert.deepEqual(authRedirects, [
    `${app.appUrl}/en/auth/callback?next=%2Faccount`,
    `${app.appUrl}/en/auth/callback?next=%2Freset-password`,
  ]);
});
