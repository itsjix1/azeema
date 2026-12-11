// The icons, sharing image, legal pages, sitemap and robots.txt. The app runs
// in development mode against an imitation of Supabase.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { governorates } from "../src/lib/governorates.ts";
import { startApp } from "./app.mjs";

const messages = {};
for (const locale of ["ar", "en"]) {
  const file = new URL(`../messages/${locale}.json`, import.meta.url);
  messages[locale] = JSON.parse(await readFile(file, "utf8"));
}
const publicFile = (name) => readFile(new URL(`../public/${name}`, import.meta.url));

// ---------------------------------------------------------------------------
// Imitation of Supabase
// ---------------------------------------------------------------------------
const row = (slug) => ({ slug, name_ar: `${slug} ar`, name_en: `${slug} en` });
const tables = {
  cities: [row("basra"), row("erbil")],
  categories: [row("decoration")],
  // More than the API returns at once.
  vendors: Array.from({ length: 1001 }, (_, index) => ({
    slug: `vendor-${index}`,
    updated_at: "2026-12-01T10:00:00+00:00",
  })),
};
let vendorQueries = [];
let fails = false;
let cleanups = 0;
const supabase = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const name = pathname.split("/").at(-1);
  let rows = tables[name];
  if (name === "delete_old_contact_reveals") {
    cleanups++;
    rows = null;
    if (!fails) return response.writeHead(204).end();
  }
  if (name === "vendors") {
    vendorQueries.push({ searchParams, authorization: request.headers.authorization });
    const start = Number(searchParams.get("offset"));
    rows = rows.slice(start, start + Math.min(1000, Number(searchParams.get("limit"))));
  }
  const status = fails ? 500 : rows ? 200 : 404;
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(status === 200 ? rows : { message: "failed" }));
});

let app;
before(async () => {
  process.env.CRON_SECRET = "cron-secret";
  app = await startApp({ supabase });
});
after(() => app?.close());

const get = async (path) => {
  const response = await fetch(app.appUrl + path);
  return { status: response.status, type: response.headers.get("content-type"), text: await response.text() };
};

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------
const brown = [0x7a, 0x2e, 0x1f];
const isBrown = (pixel) => brown.every((value, index) => Math.abs(pixel[index] - value) <= 3);

test("images of the brand have the right sizes", async () => {
  for (const [name, width, height] of [
    ["apple-touch-icon.png", 180, 180],
    ["icon-maskable.png", 512, 512],
    ["og.png", 1200, 630],
  ]) {
    const metadata = await sharp(await publicFile(name)).metadata();
    assert.deepEqual([metadata.width, metadata.height], [width, height], name);
  }
  const ico = await publicFile("favicon.ico");
  assert.deepEqual([ico.readUInt16LE(2), ico.readUInt16LE(4)], [1, 3]);
  assert.deepEqual([0, 1, 2].map((index) => ico.readUInt8(6 + 16 * index)), [16, 32, 48]);
});

test("the maskable icon is filled to the edges, and its glyph is in the safe zone", async () => {
  const { data, info } = await sharp(await publicFile("icon-maskable.png"))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let glyphPixels = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const pixel = data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4);
      assert.equal(pixel[3], 255, "opaque");
      if (isBrown(pixel)) continue;
      glyphPixels++;
      assert.ok(Math.hypot(x + 0.5 - 256, y + 0.5 - 256) <= 0.4 * 512, `${x}, ${y}`);
    }
  }
  assert.ok(glyphPixels > 10_000);
});

test("every icon that a page or the manifest names is served", async () => {
  const { text } = await get("/en");
  const icons = [...text.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="([^"]*)"/g)].map(([, href]) => href);
  assert.deepEqual(icons.sort(), ["/apple-touch-icon.png", "/favicon.ico", "/icon.svg", "/manifest.webmanifest"]);
  const manifest = JSON.parse((await get("/manifest.webmanifest")).text);
  assert.ok(manifest.icons.some(({ purpose }) => purpose === "maskable"));
  for (const path of [...icons, ...manifest.icons.map(({ src }) => src), "/og.png"]) {
    assert.equal((await get(path)).status, 200, path);
  }
});

test("the header has the same logo as the icon", async () => {
  const shapes = (svg) => [...svg.matchAll(/\b(?:d|cx|cy|r|rx|fill|width|height|x|y)="[^"]*"/g)].map(([match]) => match);
  const icon = shapes((await publicFile("icon.svg")).toString());
  for (const locale of ["ar", "en"]) {
    const header = /<header.*?<\/header>/s.exec((await get(`/${locale}`)).text)[0];
    assert.deepEqual(shapes(/<svg aria-hidden.*?<\/svg>/s.exec(header)[0]), icon);
  }
});

for (const path of ["/ar", "/en", "/en/explore", "/ar/explore/basra", "/en/explore/basra/decoration", "/ar/terms"]) {
  test(`shared links to ${path} show the default image`, async () => {
    const { text } = await get(path);
    assert.match(text, /<meta property="og:image" content="[^"]*\/og\.png"/);
    assert.match(text, /<meta name="twitter:card" content="summary_large_image"/);
  });
}

// ---------------------------------------------------------------------------
// Legal pages
// ---------------------------------------------------------------------------
for (const locale of ["ar", "en"]) {
  test(`${locale}: legal pages`, async () => {
    const t = messages[locale].Legal;
    for (const name of ["privacy", "terms"]) {
      const { status, text } = await get(`/${locale}/${name}`);
      assert.equal(status, 200);
      assert.ok(text.includes(`<h1 class="font-display text-3xl font-bold sm:text-4xl">${t[name]}</h1>`));
      assert.match(text, /href="mailto:[^"]+@[^"]+"/);
      assert.match(text, /rel="canonical"/);
      assert.match(text, /hrefLang="(ar|en)"/i);
    }
    const footer = /<footer.*?<\/footer>/s.exec((await get(`/${locale}`)).text)[0];
    for (const name of ["privacy", "terms"]) {
      assert.ok(footer.includes(`href="/${locale}/${name}"`), name);
    }
  });
}

test("legal texts have the same structure in both languages", async () => {
  for (const name of ["privacy", "terms"]) {
    const { [name]: document } = await import(`../src/lib/legal/${name}.ts`);
    const shape = ({ sections }) =>
      sections.map(({ body }) => body.map((part) => (Array.isArray(part) ? part.length : "text")));
    assert.deepEqual(shape(document.ar), shape(document.en), name);
  }
});

test("legal pages fit a small phone", async () => {
  const page = await app.browser.newPage();
  await page.setViewport({ width: 320, height: 640, isMobile: true });
  for (const path of ["/ar/privacy", "/en/privacy", "/ar/terms", "/en/terms", "/ar", "/en"]) {
    await page.goto(app.appUrl + path, { waitUntil: "load" });
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width <= 320, `${path} is ${width}px wide`);
  }
  await page.close();
});

// ---------------------------------------------------------------------------
// Pages that are not found, and errors
// ---------------------------------------------------------------------------
async function inPage(path, run) {
  const page = await app.browser.newPage();
  page.setDefaultTimeout(60_000); // the first load compiles the page
  await page.setViewport({ width: 320, height: 640, isMobile: true });
  const response = await page.goto(app.appUrl + path, { waitUntil: "load" });
  const see = (text) =>
    page.waitForFunction((text) => document.querySelector("main")?.innerText.includes(text), {}, text);
  await run({ page, status: response.status(), see });
  assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 320, path);
  await page.close();
}

for (const [path, locale] of [
  ["/ar/nothing", "ar"],
  ["/en/nothing/at/all", "en"],
  ["/en/nothing.php", "en"],
  ["/nothing.txt", "ar"],
  ["/wp-admin/setup.php", "ar"],
  ["/api/nothing", "ar"],
]) {
  test(`not found: ${path}`, async () => {
    await inPage(path, async ({ page, status, see }) => {
      assert.equal(status, 404);
      await see(messages[locale].Status.notFoundTitle);
      assert.equal(await page.$eval("html", ({ lang, dir }) => lang + dir), locale === "ar" ? "arrtl" : "enltr");
      assert.ok(await page.$(`main a[href="/${locale}"]`));
    });
  });
}

for (const locale of ["ar", "en"]) {
  test(`${locale}: error page`, async () => {
    const t = messages[locale].Status;
    await inPage(`/${locale}/test-pages/error`, async ({ page, see }) => {
      await page.waitForFunction(() => {
        const button = document.querySelector("main button");
        const isReady = button && Object.keys(button).some((key) => key.startsWith("__reactProps"));
        if (isReady) button.click();
        return isReady;
      });
      await see(t.errorTitle);
      await see(t.backHome);
      assert.ok(!(await page.$eval("main", (main) => main.innerText)).includes("On purpose"));
    });
  });
}

// ---------------------------------------------------------------------------
// Security
// ---------------------------------------------------------------------------
test("every answer has the security headers", async () => {
  for (const path of ["/ar", "/en/nothing", "/nothing.txt", "/robots.txt", "/icon.svg", "/api/cron/keep-alive"]) {
    const { headers } = await fetch(app.appUrl + path);
    const policy = headers.get("content-security-policy");
    for (const part of ["default-src 'self';", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"]) {
      assert.ok(policy?.includes(part), `${path}: ${part}`);
    }
    // No more than the site itself, Supabase and the map.
    const hosts = new Set(policy.match(/https?:\/\/[^\s;]+/g));
    assert.deepEqual([...hosts], [process.env.NEXT_PUBLIC_SUPABASE_URL, "https://tiles.openfreemap.org"]);
    assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(headers.get("permissions-policy"), /geolocation=\(self\), camera=\(self\)/);
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("x-powered-by"), null);
  }
});

test("the policy is in force: scripts and requests to other sites are refused", async () => {
  await inPage("/en", async ({ page }) => {
    const refused = await page.evaluate(async () => {
      const uris = [];
      document.addEventListener("securitypolicyviolation", ({ blockedURI }) => uris.push(blockedURI));
      await fetch("https://evil.example/data").catch(() => {});
      const script = document.createElement("script");
      script.src = "https://evil.example/x.js";
      const isDone = new Promise((resolve) => (script.onerror = resolve));
      document.head.append(script);
      await isDone;
      return uris;
    });
    assert.deepEqual(refused, ["https://evil.example/data", "https://evil.example/x.js"]);
  });
  app.forgetViolations();
});

// ---------------------------------------------------------------------------
// The daily job
// ---------------------------------------------------------------------------
const runJob = (authorization) =>
  fetch(`${app.appUrl}/api/cron/keep-alive`, { headers: authorization ? { authorization } : {} });

test("the daily job needs the secret", async () => {
  cleanups = 0;
  for (const authorization of [undefined, "cron-secret", "Bearer", "Bearer wrong", "Bearer undefined"]) {
    assert.equal((await runJob(authorization)).status, 401, authorization);
  }
  delete process.env.CRON_SECRET;
  for (const authorization of ["Bearer ", "Bearer undefined"]) {
    assert.equal((await runJob(authorization)).status, 401, "nothing works without a secret");
  }
  process.env.CRON_SECRET = "cron-secret";
  assert.equal(cleanups, 0);
});

test("the daily job reads from the database and cleans up", async () => {
  const response = await runJob("Bearer cron-secret");
  assert.deepEqual([response.status, await response.json()], [200, { ok: true }]);
  assert.equal(cleanups, 1);
});

test("the daily job reports a failure", async () => {
  fails = true;
  const { status } = await runJob("Bearer cron-secret");
  fails = false;
  assert.equal(status, 500);
});

test("the daily job is scheduled at an address that exists, once a day", async () => {
  const { crons } = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(crons.map(({ path }) => path), ["/api/cron/keep-alive"]);
  assert.match(crons[0].schedule, /^\d+ \d+ \* \* \*$/);
});

// ---------------------------------------------------------------------------
// Search engines
// ---------------------------------------------------------------------------
test("sitemap: no answer rather than half of one", async () => {
  fails = true;
  const { status } = await get("/sitemap.xml");
  fails = false;
  assert.equal(status, 500);
});

test("sitemap: every public page in both languages", async () => {
  vendorQueries = [];
  const { status, type, text } = await get("/sitemap.xml");
  assert.equal(status, 200);
  assert.match(type, /xml/);
  const entries = [...text.matchAll(/<url>(.*?)<\/url>/gs)].map(([, entry]) => ({
    url: /<loc>(.*?)<\/loc>/.exec(entry)[1],
    languages: Object.fromEntries(
      [...entry.matchAll(/hreflang="([^"]*)" href="([^"]*)"/g)].map(([, language, href]) => [language, href]),
    ),
    lastModified: /<lastmod>(.*?)<\/lastmod>/.exec(entry)?.[1],
  }));
  const { origin } = new URL(entries[0].url);
  const paths = [
    "",
    "/privacy",
    "/terms",
    ...["basra", "erbil"].flatMap((city) => [`/explore/${city}`, `/explore/${city}/decoration`]),
    ...tables.vendors.map(({ slug }) => `/vendors/${slug}`),
  ];
  assert.deepEqual(
    entries.map(({ url }) => url),
    paths.flatMap((path) => [`${origin}/ar${path}`, `${origin}/en${path}`]),
  );
  entries.forEach(({ languages, lastModified }, index) => {
    const path = paths[Math.floor(index / 2)];
    assert.deepEqual(languages, {
      ar: `${origin}/ar${path}`,
      en: `${origin}/en${path}`,
      "x-default": `${origin}/ar${path}`,
    });
    if (path.startsWith("/vendors")) assert.match(lastModified, /^2026-12-01/);
  });
  // Nobody is signed in, so the database only returns public listings.
  assert.ok(vendorQueries.length >= 2);
  for (const { authorization } of vendorQueries) assert.equal(authorization, "Bearer test-key");
});

test("robots.txt keeps private pages out, and only those", async () => {
  const { status, text } = await get("/robots.txt");
  assert.equal(status, 200);
  const disallowed = [...text.matchAll(/^Disallow: (.*)$/gm)].map(([, path]) => path);
  const isAllowed = (path) => !disallowed.some((start) => path.startsWith(start));
  for (const locale of ["ar", "en"]) {
    for (const path of ["/admin", "/admin/users", "/dashboard", "/account", "/explore/near-me", "/explore/near-me/decoration", "/auth/callback", "/login", "/signup", "/forgot-password", "/reset-password"]) {
      assert.ok(!isAllowed(`/${locale}${path}`), path);
    }
    for (const path of ["", "/explore", "/explore/basra", "/explore/basra/decoration", "/vendors/someone", "/privacy", "/terms"]) {
      assert.ok(isAllowed(`/${locale}${path}`), path);
    }
  }
  for (const path of ["/sitemap.xml", "/og.png", "/_next/static/x.js"]) assert.ok(isAllowed(path), path);
  assert.match(text, /^Sitemap: https?:\/\/.*\/sitemap\.xml$/m);
});

test("the governorate of every city that migrations add is known", async () => {
  const directory = new URL("../supabase/migrations/", import.meta.url);
  const sql = await Promise.all((await readdir(directory)).map((name) => readFile(new URL(name, directory), "utf8")));
  const slugs = sql.flatMap((text) => [
    ...[...text.matchAll(/^\s+\('([a-z]+)',\s+'[^']+',\s+'[^']+',\s+\d+\.\d+, \d+\.\d+\)/gm)],
    ...[...text.matchAll(/^\s+'([a-z]+)', '[^']+', '[^']+', 'IQ',/gm)],
  ].map(([, slug]) => slug));
  assert.equal(slugs.length, 19);
  assert.deepEqual(Object.keys(governorates).sort(), slugs.sort());
});
