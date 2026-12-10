// What the onboarding wizard and the dashboard write, as the API would run it.
import { anon, createDatabase, createHelpers, superuser, user } from "./database.mjs";

// A vendor whose packages were added before they had an order.
const earlyOwnerId = "00000000-0000-0000-0000-00000000000e";
const earlyVendorId = "22222222-2222-2222-2222-222222222222";
const addEarlyPackages = (db) =>
  db.exec(`
    insert into auth.users(id) values('${earlyOwnerId}');
    insert into public.vendors(id,owner_id,business_name) values('${earlyVendorId}','${earlyOwnerId}','Early');
    insert into public.vendor_packages(vendor_id,title_ar,title_en,price) values
      ('${earlyVendorId}','ا','on-request',null),('${earlyVendorId}','ب','dear',900),('${earlyVendorId}','ج','cheap',100)`);

const db = await createDatabase({
  beforeMigration: { "20261210220000_package_titles_and_order.sql": addEarlyPackages },
});
const { section, as, checkSql } = createHelpers(db);

const owner = user("00000000-0000-0000-0000-00000000000a");
const other = user("00000000-0000-0000-0000-00000000000b");
const banned = user("00000000-0000-0000-0000-00000000000c");
const packageId = "33333333-3333-3333-3333-333333333333";
const otherPackageId = "33333333-3333-3333-3333-333333333334";
await db.exec(
  `insert into auth.users(id) values('${owner.id}'),('${other.id}'),('${banned.id}'); update public.profiles set is_banned=true where id='${banned.id}'`,
);

// The API turns the JSON it receives into rows like this.
const create = (actor) => `
  insert into public.vendors (owner_id, business_name, bio_ar, city_id, location, service_radius_km, currency, instagram, is_active)
  select owner_id, business_name, bio_ar, city_id, location, service_radius_km, currency, instagram, is_active
  from json_to_record(json_build_object(
    'owner_id', '${actor.id}', 'business_name', 'Um Ali', 'bio_ar', 'طبخ',
    'city_id', (select id from public.cities where slug = 'basra'),
    'location', 'SRID=4326;POINT(47.78 30.5)', 'service_radius_km', 10,
    'currency', 'IQD', 'instagram', 'um.ali', 'is_active', false
  )) as r (owner_id uuid, business_name text, bio_ar text, city_id uuid, location extensions.geography,
    service_radius_km numeric, currency text, instagram text, is_active boolean)
  returning id`;
const ownId = (actor) => `(select id from public.vendors where owner_id='${actor.id}')`;

section("Creating a listing");
await checkSql("an owner creates a hidden vendor", owner, create(owner), /"id"/);
await checkSql(
  "nobody else sees it",
  other,
  `select id from public.vendors where owner_id='${owner.id}'`,
  /ok:0/,
);
await checkSql("a banned user cannot", banned, create(banned), /row-level security/);
await checkSql(
  "the owner reads the pin back",
  owner,
  `select lat,lng from public.get_vendor_location(${ownId(owner)})`,
  /"lat":30.5,"lng":47.78/,
);

section("Details");
const addCategory = `insert into public.vendor_categories(vendor_id,category_id) select ${ownId(owner)},id from public.categories where slug='decoration' on conflict (vendor_id,category_id) do nothing`;
await checkSql("a category is added", owner, addCategory, /ok:1/);
await checkSql("adding it again changes nothing", owner, addCategory, /ok:0/);
const saveContacts = (phone) =>
  `insert into public.vendor_contacts(vendor_id,phone,whatsapp) values(${ownId(owner)},'${phone}',null) on conflict (vendor_id) do update set phone=excluded.phone,whatsapp=excluded.whatsapp`;
await checkSql("contact details are added", owner, saveContacts("+9647701234567"), /ok:1/);
await checkSql("and changed", owner, saveContacts("+9647701234568"), /ok:1/);
const savePackage = (actor, id) =>
  `insert into public.vendor_packages(id,vendor_id,title_ar,title_en,price) values('${id}',${ownId(actor)},'باقة','P',null) on conflict (id) do update set vendor_id=excluded.vendor_id,title_ar=excluded.title_ar`;
await checkSql("a package is added", owner, savePackage(owner, packageId), /ok:1/);
await checkSql("and changed", owner, savePackage(owner, packageId), /ok:1/);
await as(other, create(other));
await as(other, savePackage(other, otherPackageId));
await checkSql(
  "a package of another vendor cannot be taken over",
  owner,
  savePackage(owner, otherPackageId),
  /row-level security/,
);

section("Publishing");
const setActive = (active) =>
  `update public.vendors set is_active=${active} where id=${ownId(owner)}`;
const findListing = `select id from public.vendors where owner_id='${owner.id}'`;
await checkSql("the owner publishes", owner, setActive(true), /ok:1/);
await checkSql("everyone sees it", other, findListing, /"id"/);
await checkSql("the owner pauses", owner, setActive(false), /ok:1/);
await checkSql("it is hidden again", other, findListing, /ok:0/);

section("Package titles");
const addTitled = (titleAr, titleEn) =>
  `insert into public.vendor_packages(vendor_id,title_ar,title_en) values(${ownId(owner)},${titleAr},${titleEn})`;
await checkSql("Arabic alone is enough", owner, addTitled("'باقة'", "null"), /ok:1/);
await checkSql("English alone is enough", owner, addTitled("null", "'Package'"), /ok:1/);
for (const [titleAr, titleEn] of [
  ["null", "null"],
  ["''", "''"],
  ["' '", "null"],
  ["null", String.raw`E'\n\t'`],
]) {
  await checkSql(
    `${titleAr} and ${titleEn} are refused`,
    owner,
    addTitled(titleAr, titleEn),
    /vendor_packages_title/,
  );
}
await checkSql(
  "the last title cannot be removed",
  owner,
  `update public.vendor_packages set title_ar=null,title_en=null where id='${packageId}'`,
  /vendor_packages_title/,
);

section("Package order");
const setOrder = (id, position) =>
  `update public.vendor_packages set sort_order=${position} where id='${id}'`;
await checkSql("the owner changes it", owner, setOrder(packageId, 3), /ok:1/);
await checkSql("another user cannot", other, setOrder(packageId, 4), /ok:0/);
await checkSql("nor a visitor", anon, setOrder(packageId, 4), /permission denied/);
await as(owner, setActive(true));
await checkSql(
  "everyone reads it on a public listing",
  anon,
  `select sort_order from public.vendor_packages where id='${packageId}'`,
  /"sort_order":3/,
);
await checkSql(
  "earlier packages keep the order they were shown in",
  superuser,
  `select string_agg(title_en, ' ' order by sort_order) as titles, min(sort_order) as first from public.vendor_packages where vendor_id='${earlyVendorId}'`,
  /"titles":"cheap dear on-request","first":0/,
);
