// The cities, and the search for vendors around one of them or a point.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anon, createDatabase, createHelpers, superuser, user } from "./database.mjs";

// A city that was already there, with other values than in the migration.
const db = await createDatabase({
  beforeMigration: {
    "20261210230000_governorate_capitals.sql": (db) =>
      db.exec(`insert into public.cities (slug, name_ar, name_en, country_code, location)
        values ('kirkuk', 'قديم', 'Old', 'IQ', 'SRID=4326;POINT(44 35)')`),
  },
});
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

section("Cities");
// Independent of the migration: GeoNames, https://download.geonames.org/export/dump/IQ.zip
const geonames = {
  amarah: [31.83561, 47.14483],
  baghdad: [33.34058, 44.40088],
  baqubah: [33.75403, 44.60518],
  basra: [30.50852, 47.7804],
  diwaniyah: [31.99289, 44.92552],
  duhok: [36.86608, 42.9879],
  erbil: [36.19117, 44.00943],
  halabja: [35.17778, 45.98611],
  hillah: [32.46367, 44.41963],
  karbala: [32.61603, 44.02488],
  kirkuk: [35.46806, 44.39222],
  kut: [32.5128, 45.81817],
  mosul: [36.335, 43.11889],
  najaf: [32.02594, 44.34625],
  nasiriyah: [31.05799, 46.25726],
  ramadi: [33.42056, 43.30778],
  samawah: [31.33198, 45.2944],
  sulaymaniyah: [35.56496, 45.4329],
  tikrit: [34.61581, 43.67861],
};
const cities = await rowsOf(
  `select slug, name_ar, name_en, country_code,
     extensions.st_y(location::extensions.geometry) as lat,
     extensions.st_x(location::extensions.geometry) as lng
   from public.cities order by slug`,
);
test("Cities: all 19 are there, and nothing else", () =>
  assert.deepEqual(
    cities.map(({ slug }) => slug),
    Object.keys(geonames),
  ));
for (const { slug, name_ar, name_en, country_code, lat, lng } of cities) {
  if (slug === "kirkuk") continue;
  const [expectedLat, expectedLng] = geonames[slug];
  const km = Math.hypot(
    (lat - expectedLat) * 111.32,
    (lng - expectedLng) * 111.32 * Math.cos((lat * Math.PI) / 180),
  );
  check(`${slug} is where GeoNames has it`, km < 5, km);
  check(`${slug} has both names`, /^[؀-ۿ ]+$/.test(name_ar) && /^[A-Za-z ]+$/.test(name_en));
  check(`${slug} is in Iraq`, country_code === "IQ");
}
check(
  "a city that was already there is unchanged",
  cities.find(({ slug }) => slug === "kirkuk").name_en === "Old",
);

// ---------------------------------------------------------------------------
const owner = user("00000000-0000-0000-0000-00000000000a");
const bannedOwner = user("00000000-0000-0000-0000-00000000000b");
await db.exec(`insert into auth.users(id) values ('${owner.id}'), ('${bannedOwner.id}')`);

// Nasiriyah is at 31.0580, 46.2573. A degree of latitude is about 111 km.
const exactLat = { near: 31.067891, mid: 31.107891, far: 31.257891, distant: 31.857891 };
let number = 0;
async function add(name, lat, { owner: by = owner, category = "home-cooking", ...columns } = {}) {
  const id = `11111111-1111-1111-1111-${String(++number).padStart(12, "0")}`;
  const values = {
    id,
    owner_id: by.id,
    business_name: name,
    slug: name,
    service_radius_km: 30,
    location: `SRID=4326;POINT(46.257654 ${lat})`,
    ...columns,
  };
  await db.exec(`insert into public.vendors (${Object.keys(values)})
    values (${Object.values(values).map((value) => `'${value}'`)})`);
  await db.exec(`insert into public.vendor_categories
    select '${id}', id from public.categories where slug = '${category}'`);
  return id;
}

const nearId = await add("near", exactLat.near, { price_min: 100, currency: "USD" }); // ~131,000 IQD
await add("mid", exactLat.mid, { price_min: 50000, price_max: 90000, is_verified: true });
await add("far", exactLat.far, { category: "decoration", price_max: 200000 });
await add("distant", exactLat.distant);
await add("too-local", exactLat.mid, { service_radius_km: 1 });
await add("paused", exactLat.near, { is_active: false });
await add("suspended", exactLat.near, { is_suspended: true });
await add("banned", exactLat.near, { owner: bannedOwner });
await db.exec(`update public.profiles set is_banned = true where id = '${bannedOwner.id}'`);
await db.exec(`insert into public.vendors (owner_id, business_name, slug)
  values ('${owner.id}', 'nowhere', 'nowhere')`);

const search = (args, columns = "string_agg(slug, ' ') as found") =>
  `select ${columns} from public.search_vendors(${args})`;
const finds = (name, args, expected, actor = anon) =>
  checkSql(name, actor, search(args), new RegExp(`"found":${expected ? `"${expected}"` : null}`));
const inNasiriyah = "city_slug => 'nasiriyah'";

section("Search");
await finds("the nearest first, only those that serve the place", inNasiriyah, "near mid far");
await finds("the same for a point", "lat => 31.058, lng => 46.2573", "near mid far");
await finds("hidden ones are not even shown to their owner", inNasiriyah, "near mid far", owner);
await finds("by category", `${inNasiriyah}, category_slug => 'decoration'`, "far");
await finds("an unknown category", `${inNasiriyah}, category_slug => 'none'`, "");
await finds("an unknown city", "city_slug => 'none'", "");
await finds("no place at all", "radius_km => 100", "");
await finds("a smaller radius", `${inNasiriyah}, radius_km => 10`, "near mid");
await finds(
  "a wider area has vendors that serve another one",
  `${inNasiriyah}, radius_km => 100, include_out_of_range => true`,
  "near mid too-local far distant",
);
await checkSql(
  "which are marked",
  anon,
  search(
    `${inNasiriyah}, radius_km => 100, include_out_of_range => true`,
    "string_agg(slug, ' ') filter (where not is_in_range) as found",
  ),
  /"found":"too-local distant"/,
);
await finds("verified only", `${inNasiriyah}, verified_only => true`, "mid");
await finds("a budget, across currencies", `${inNasiriyah}, max_budget_iqd => 140000`, "near mid");
await finds("a lower budget", `${inNasiriyah}, max_budget_iqd => 100000`, "mid");
await finds(
  "without a price, a vendor is not within a budget",
  `${inNasiriyah}, radius_km => 100, include_out_of_range => true, max_budget_iqd => 2000000000000`,
  "near mid far",
);
await finds(
  "the lowest price first, and unknown ones last",
  `${inNasiriyah}, radius_km => 100, include_out_of_range => true, sort_by => 'price'`,
  "mid near far too-local distant",
);
await finds("a number of results", `${inNasiriyah}, max_results => 2`, "near mid");
await finds("a negative number of results", `${inNasiriyah}, max_results => -1`, "");

section("Result");
for (const order of [1, 0]) {
  const path = `${nearId}/${"0".repeat(8)}-0000-0000-0000-00000000000${order}.webp`;
  await as(
    superuser,
    `insert into storage.objects (bucket_id, name) values ('vendor-images', '${path}')`,
  );
  await as(
    superuser,
    `update public.vendor_images set sort_order = ${order} where storage_path = '${path}'`,
  );
}
await checkSql(
  "the first photo",
  anon,
  search(`${inNasiriyah}, max_results => 1`, "first_image"),
  /0000-000000000000\.webp"/,
);
await checkSql(
  "distances are rounded to half a kilometer",
  anon,
  search(inNasiriyah, "bool_and(distance_km * 2 = round(distance_km * 2)) as rounded"),
  /"rounded":true/,
);

const [row] = await rowsOf(search(`${inNasiriyah}, max_results => 1`, "*"));
test("Result: no coordinates, ids or contact details", () =>
  assert.deepEqual(Object.keys(row).sort(), [
    "area_label",
    "business_name",
    "city_name_ar",
    "city_name_en",
    "currency",
    "distance_km",
    "first_image",
    "is_in_range",
    "is_verified",
    "price_max",
    "price_min",
    "rating",
    "review_count",
    "slug",
  ]));

section("Privacy");
// 31.0651 and 31.0749 are on the same point of the public grid.
const probe = `select json_agg(r) as rows from public.search_vendors(lat => 31.0712345, lng => 46.2612345) r
  where slug = 'near'`;
await as(owner, `update public.vendors set location = 'SRID=4326;POINT(46.2551 31.0651)' where id = '${nearId}'`);
const [before] = await rowsOf(probe);
await as(owner, `update public.vendors set location = 'SRID=4326;POINT(46.2649 31.0749)' where id = '${nearId}'`);
const [after] = await rowsOf(probe);
test("Privacy: the exact location does not change the result", () => {
  assert.ok(before.rows);
  assert.deepEqual(after, before);
});
