// Profiles, vendors, reviews and reports: who can read and change what.
import { test } from "node:test";
import assert from "node:assert/strict";
import { anon, createDatabase, createHelpers, readMigration, server, user } from "./database.mjs";

const db = await createDatabase();
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

const owner = user("00000000-0000-0000-0000-00000000000a");
const customer = user("00000000-0000-0000-0000-00000000000b");
const admin = user("00000000-0000-0000-0000-00000000000c");
const bannedOwner = user("00000000-0000-0000-0000-0000000000e1");
const reviewer = user("00000000-0000-0000-0000-0000000000f1");
const secondAdmin = user("00000000-0000-0000-0000-0000000000b1");
const newUser = user("00000000-0000-0000-0000-0000000000a1");
const vendorId = "11111111-1111-1111-1111-111111111111",
  smallVendorId = "11111111-1111-1111-1111-111111111112",
  farVendorId = "11111111-1111-1111-1111-111111111113",
  bannedVendorId = "11111111-1111-1111-1111-111111111119";

await db.exec(
  `insert into auth.users values('${owner.id}','{"display_name":"Owner","role":"admin"}'),('${customer.id}','{}'),('${admin.id}','{}'); update public.profiles set role='admin' where id='${admin.id}'`,
);

section("Basics");
const point = (g, a) =>
  `extensions.st_setsrid(extensions.st_makepoint(${g},${a}),4326)::extensions.geography`;
const insertVendor = (id, o, r, loc) =>
  `insert into public.vendors(id,owner_id,business_name,service_radius_km,location) values('${id}','${o}','v',${r},${loc})`;
await checkSql(
  "profile from signup",
  server,
  `select display_name,role from public.profiles where id='${owner.id}'`,
  /"display_name":null,"role":"customer"/,
);
await checkSql(
  "owner inserts vendor",
  owner,
  insertVendor(vendorId, owner.id, 20, point(46.26, 31.06)),
  /ok:1/,
);
await checkSql(
  "the owner has another vendor with a small radius", // which only the server can add
  server,
  insertVendor(smallVendorId, owner.id, 1, point(46.4, 31.06)),
  /ok:1/,
);
await checkSql(
  "and one far away",
  server,
  insertVendor(farVendorId, owner.id, 20, point(44.36, 33.31)),
  /ok:1/,
);
await checkSql(
  "cannot insert a vendor for another user",
  customer,
  insertVendor(owner.id, owner.id, 1, point(1, 1)),
  /ERR.*row-level/,
);
await checkSql(
  "cannot insert a verified vendor",
  customer,
  `insert into public.vendors(owner_id,business_name,is_verified) values('${customer.id}','x',true)`,
  /ERR.*row-level/,
);
await checkSql(
  "owner cannot verify their vendor",
  owner,
  `update public.vendors set is_verified=true`,
  /ERR only admins/,
);
await checkSql(
  "admin verifies",
  admin,
  `update public.vendors set is_verified=true where id='${vendorId}'`,
  /ok:1/,
);
await checkSql(
  "user cannot become admin",
  customer,
  `update public.profiles set role='admin' where id='${customer.id}'`,
  /ERR only admins/,
);
await checkSql(
  "user sets their own display name",
  customer,
  `update public.profiles set display_name='b' where id='${customer.id}'`,
  /ok:1/,
);
await checkSql(
  "profiles private",
  customer,
  `select count(*)::int n from public.profiles`,
  /"n":1/,
);
await checkSql(
  "admin sees profiles",
  admin,
  `select count(*)::int n from public.profiles`,
  /"n":3/,
);
await checkSql(
  "anon cannot read profiles",
  anon,
  `select * from public.profiles`,
  /ERR permission/,
);
await checkSql(
  "other cannot edit vendor",
  customer,
  `update public.vendors set business_name='h'`,
  /ok:0/,
);
await checkSql(
  "owner adds contact details",
  owner,
  `insert into public.vendor_contacts values('${vendorId}','07','08')`,
  /ok:1/,
);
await checkSql(
  "other user reads no contact details",
  customer,
  `select count(*)::int n from public.vendor_contacts`,
  /"n":0/,
);
await checkSql(
  "anon cannot read the contact table",
  anon,
  `select * from public.vendor_contacts`,
  /ERR permission/,
);
await checkSql(
  "anon reads a contact through the function",
  anon,
  `select * from public.get_vendor_contact('${vendorId}')`,
  /"phone":"07"/,
);
await checkSql(
  "owner links a category",
  owner,
  `insert into public.vendor_categories select '${vendorId}',id from public.categories where slug='home-cooking'`,
  /ok:1/,
);
await checkSql(
  "nearby returns only covering vendors",
  anon,
  `select id,distance_km from public.nearby_vendors(31.0580,46.2573)`,
  /^\[\{"id":"1{8}-1111-1111-1111-1{12}","distance_km":0\.5\}\]$/,
);
await checkSql(
  "nearby search by category",
  anon,
  `select count(*)::int n from public.nearby_vendors(31.0580,46.2573,'home-cooking',50)`,
  /"n":1/,
);
await checkSql(
  "nearby search by another category",
  anon,
  `select count(*)::int n from public.nearby_vendors(31.0580,46.2573,'decoration',50)`,
  /"n":0/,
);
await checkSql(
  "nearby search respects max_km",
  anon,
  `select count(*)::int n from public.nearby_vendors(31.0580,46.2573,null,0.01)`,
  /"n":0/,
);
const insertReview = (a, x = "") =>
  `insert into public.reviews(vendor_id,author_id,comment,rating${x ? ",vendor_reply" : ""}) values('${vendorId}','${a}','A good comment',5${x})`;
await checkSql("own review denied", owner, insertReview(owner.id), /ERR vendor owners/);
await checkSql(
  "own review via service denied",
  server,
  insertReview(owner.id),
  /ERR vendor owners/,
);
await checkSql(
  "review cannot include a vendor reply",
  customer,
  insertReview(customer.id, ",'x'"),
  /ERR only the vendor/,
);
await checkSql(
  "rating above 5 refused",
  customer,
  insertReview(customer.id).replace(",5)", ",6)"),
  /ERR.*check/,
);
await checkSql("customer reviews a vendor", customer, insertReview(customer.id), /ok:1/);
await checkSql(
  "second review of a vendor refused",
  customer,
  insertReview(customer.id),
  /ERR duplicate/,
);
await checkSql(
  "author cannot reply",
  customer,
  `update public.reviews set vendor_reply='x'`,
  /ERR only the vendor/,
);
await checkSql(
  "vendor owner cannot change a rating",
  owner,
  `update public.reviews set rating=1`,
  /ERR only the author/,
);
await checkSql("owner replies", owner, `update public.reviews set vendor_reply='thx'`, /ok:1/);
await checkSql("owner cannot delete review", owner, `delete from public.reviews`, /ok:0/);
await checkSql("author edits their review", customer, `update public.reviews set rating=4`, /ok:1/);
await checkSql("anon insert review denied", anon, insertReview(customer.id), /ERR permission/);
await checkSql(
  "user reports a vendor",
  customer,
  `insert into public.reports(target_type,target_id,reason,reporter_id) values('vendor','${vendorId}','spam','${customer.id}')`,
  /ok:1/,
);
await checkSql(
  "cannot report as another user",
  customer,
  `insert into public.reports(target_type,target_id,reason,reporter_id) values('vendor','${vendorId}','spam','${owner.id}')`,
  /ERR.*row-level/,
);
await checkSql(
  "other users do not see the report",
  owner,
  `select count(*)::int n from public.reports`,
  /"n":0/,
);
await checkSql(
  "admin resolves a report",
  admin,
  `update public.reports set status='resolved'`,
  /ok:1/,
);
await checkSql(
  "anon reads seeded categories",
  anon,
  `select count(*)::int n from public.categories`,
  /"n":5/,
);
await checkSql(
  "anon cannot change categories",
  anon,
  `delete from public.categories`,
  /ERR permission/,
);
await checkSql("user cannot change categories", customer, `delete from public.categories`, /ok:0/);
await checkSql(
  "owner deactivates",
  owner,
  `update public.vendors set is_active=false where id='${vendorId}'`,
  /ok:1/,
);
await checkSql(
  "inactive hidden",
  anon,
  `select count(*)::int n from public.vendors where id='${vendorId}'`,
  /"n":0/,
);
await checkSql(
  "inactive contact hidden",
  anon,
  `select count(*)::int n from public.get_vendor_contact('${vendorId}')`,
  /"n":0/,
);
await checkSql(
  "inactive reviews hidden",
  anon,
  `select count(*)::int n from public.reviews`,
  /"n":0/,
);
await checkSql(
  "trigger functions cannot be called",
  anon,
  `select public.handle_new_user()`,
  /ERR/,
);

section("Location privacy");
await db.exec("update public.vendors set is_active=true");
await db.exec(
  `update public.vendors set location=${point(46.253714, 31.047382)} where id='${vendorId}'`,
);
const exact = /ERR permission denied for table vendors/;
for (const [who, actor] of [
  ["anon", anon],
  ["other user", customer],
  ["owner", owner],
  ["admin", admin],
]) {
  await checkSql(
    "exact location column refused: " + who,
    actor,
    "select location from public.vendors",
    exact,
  );
  await checkSql(
    "select * on vendors refused: " + who,
    actor,
    "select * from public.vendors",
    exact,
  );
}
await checkSql(
  "exact location refused in WHERE: anon",
  anon,
  "select id from public.vendors where location is not null",
  exact,
);
await checkSql(
  "exact location refused in ORDER BY: anon",
  anon,
  "select id from public.vendors order by extensions.st_distance(location," + point(1, 1) + ")",
  exact,
);
await checkSql(
  "exact location refused in UPDATE RETURNING: owner",
  owner,
  `update public.vendors set business_name='v' where id='${vendorId}' returning location`,
  exact,
);
const readLocation = `select * from public.get_vendor_location('${vendorId}')`;
await checkSql("get_vendor_location: anon refused", anon, readLocation, /ERR permission/);
await checkSql("get_vendor_location: other user gets nothing", customer, readLocation, /^ok:0$/);
await checkSql(
  "get_vendor_location: owner reads exact",
  owner,
  readLocation,
  /"lat":31.047382,"lng":46.253714/,
);
await checkSql(
  "get_vendor_location: admin reads exact",
  admin,
  readLocation,
  /"lat":31.047382,"lng":46.253714/,
);
await checkSql(
  "approx location public and snapped",
  anon,
  `select extensions.st_y(approx_location::extensions.geometry) a,extensions.st_x(approx_location::extensions.geometry) g from public.vendors where id='${vendorId}'`,
  /"a":31.05,"g":46.25\}/,
);
await checkSql(
  "approx location cannot be written by owner",
  owner,
  `update public.vendors set approx_location=${point(1, 1)} where id='${vendorId}'`,
  /ERR.*generated|ERR.*can only be updated to DEFAULT/,
);
await checkSql(
  "owner can move exact location",
  owner,
  `update public.vendors set location=${point(46.264, 31.064)} where id='${vendorId}'`,
  /ok:1/,
);
await checkSql(
  "approx follows a move",
  anon,
  `select extensions.st_astext(approx_location) p from public.vendors where id='${vendorId}'`,
  /POINT\(46.26 31.06\)/,
);
await checkSql(
  "nearby output has only approx columns",
  anon,
  "select * from public.nearby_vendors(31.10,46.30)",
  /"currency":"IQD".*"approx_lat":31.06,"approx_lng":46.26,"distance_km":6\}/,
);
{
  // two exact points in the same grid cell must be indistinguishable
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const qs = Array.from({ length: 400 }, () => [30.8 + rnd() * 0.5, 46 + rnd() * 0.5, rnd() * 25]);
  const run = async () => {
    const o = [];
    await db.exec("select set_config('request.uid','',false); set role anon");
    for (const q of qs)
      o.push((await db.query("select * from public.nearby_vendors($1,$2,null,$3)", q)).rows);
    await db.exec("reset role");
    return o;
  };
  const a = await run();
  await db.exec(
    `update public.vendors set location=${point(46.2561, 31.0559)} where id='${vendorId}'`,
  );
  const b = await run();
  const ds = a.flat().map((x) => x.distance_km);
  const ok = JSON.stringify(a) === JSON.stringify(b) && a.flat().length > 50;
  await check("400 random searches cannot tell apart two exact points in one grid cell", ok);
  const ok2 = ds.every((d) => Number.isInteger(d * 2));
  await check("all distances are multiples of 0.5 km", ok2);
}

section("Moderation");
const updateVendor = (x, id = vendorId) => `update public.vendors set ${x} where id='${id}'`;
const countVendor = `select count(*)::int n from public.vendors where id='${vendorId}'`;
await checkSql("new vendor public immediately", anon, countVendor, /"n":1/);
await checkSql(
  "insert suspended flag refused",
  customer,
  `insert into public.vendors(owner_id,business_name,is_suspended) values('${customer.id}','x',true)`,
  /ERR.*row-level/,
);
await checkSql(
  "insert suspended_reason refused",
  customer,
  `insert into public.vendors(owner_id,business_name,suspended_reason) values('${customer.id}','x','y')`,
  /ERR.*row-level/,
);
await checkSql("owner cannot suspend", owner, updateVendor("is_suspended=true"), /ERR only admins/);
await checkSql("other user cannot suspend", customer, updateVendor("is_suspended=true"), /ok:0/);
await checkSql(
  "admin suspends",
  admin,
  updateVendor("is_suspended=true,suspended_reason='spam'"),
  /ok:1/,
);
await checkSql(
  "owner cannot unsuspend",
  owner,
  updateVendor("is_suspended=false"),
  /ERR only admins/,
);
await checkSql(
  "owner cannot edit suspended_reason",
  owner,
  updateVendor("suspended_reason='none'"),
  /ERR only admins/,
);
await checkSql(
  "owner cannot unsuspend via is_active",
  owner,
  updateVendor("is_active=true"),
  /ok:1/,
);
await checkSql(
  "owner cannot delete suspended vendor",
  owner,
  `delete from public.vendors where id='${vendorId}'`,
  /ok:0/,
);
await checkSql(
  "owner reads suspension and reason",
  owner,
  `select is_suspended,suspended_reason from public.vendors where id='${vendorId}'`,
  /true.*spam/,
);
await checkSql(
  "anon cannot read suspended_reason",
  anon,
  "select suspended_reason from public.vendors",
  exact,
);
await checkSql("suspended hidden: vendors (anon)", anon, countVendor, /"n":0/);
await checkSql("suspended hidden: vendors (other user)", customer, countVendor, /"n":0/);
await checkSql(
  "suspended hidden: nearby_vendors",
  anon,
  "select count(*)::int n from public.nearby_vendors(31.06,46.26)",
  /"n":0/,
);
await checkSql(
  "suspended hidden: nearby_vendors (owner too)",
  owner,
  "select count(*)::int n from public.nearby_vendors(31.06,46.26)",
  /"n":0/,
);
await checkSql(
  "suspended hidden: contact",
  anon,
  `select count(*)::int n from public.get_vendor_contact('${vendorId}')`,
  /"n":0/,
);
await checkSql(
  "suspended hidden: reviews",
  anon,
  "select count(*)::int n from public.reviews",
  /"n":0/,
);
await checkSql(
  "suspended hidden: vendor categories",
  anon,
  "select count(*)::int n from public.vendor_categories",
  /"n":0/,
);
await checkSql(
  "suspended cannot be reviewed",
  customer,
  insertReview(customer.id),
  /ERR.*row-level/,
);
await checkSql("admin unsuspends", admin, updateVendor("is_suspended=false"), /ok:1/);
await checkSql(
  "unsuspending clears reason",
  admin,
  `select suspended_reason from public.vendors where id='${vendorId}'`,
  /null/,
);
await checkSql("unsuspended visible again", anon, countVendor, /"n":1/);
await checkSql("owner pauses own listing", owner, updateVendor("is_active=false"), /ok:1/);
await checkSql("paused hidden", anon, countVendor, /"n":0/);
await checkSql("owner unpauses own listing", owner, updateVendor("is_active=true"), /ok:1/);
await checkSql(
  "owner deletes unsuspended vendor",
  owner,
  `delete from public.vendors where id='${farVendorId}'`,
  /ok:1/,
);

section("Roles");
const readRole = (id) => `select role from public.profiles where id='${id}'`;
await checkSql(
  "signup metadata cannot set role (first vendor gave vendor)",
  server,
  readRole(owner.id),
  /"vendor"/,
);
await checkSql("customer before first vendor", customer, readRole(customer.id), /"customer"/);
for (const x of ["admin", "vendor"])
  await checkSql(
    "customer cannot become " + x,
    customer,
    `update public.profiles set role='${x}' where id='${customer.id}'`,
    /ERR only admins/,
  );
await checkSql(
  "vendor cannot become admin",
  owner,
  `update public.profiles set role='admin' where id='${owner.id}'`,
  /ERR only admins/,
);
await checkSql(
  "cannot become admin via upsert",
  customer,
  `insert into public.profiles(id,role) values('${customer.id}','admin') on conflict (id) do update set role='admin'`,
  /ERR/,
);
await checkSql(
  "cannot become admin via delete and re-insert",
  customer,
  `delete from public.profiles where id='${customer.id}'`,
  /ok:0/,
);
await checkSql(
  "cannot change another user",
  customer,
  `update public.profiles set role='admin' where id='${owner.id}'`,
  /ok:0/,
);
await checkSql(
  "anon cannot change roles",
  anon,
  "update public.profiles set role='admin'",
  /ERR permission/,
);
await checkSql(
  "still no extra admins",
  server,
  "select count(*)::int n from public.profiles where role='admin'",
  /"n":1/,
);
await checkSql(
  "owner cannot set is_verified",
  owner,
  updateVendor("is_verified=false"),
  /ERR only admins/,
);
await checkSql(
  "admin changes a role",
  admin,
  `update public.profiles set role='customer' where id='${owner.id}'`,
  /ok:1/,
);
await checkSql(
  "first vendor promotes customer",
  customer,
  `insert into public.vendors(owner_id,business_name) values('${customer.id}','mine')`,
  /ok:1/,
);
await checkSql("promoted to vendor", customer, readRole(customer.id), /"vendor"/);
await checkSql(
  "a second vendor is refused",
  customer,
  `insert into public.vendors(owner_id,business_name) values('${customer.id}','mine2')`,
  /ERR one listing per user/,
);
await checkSql("role still vendor", customer, readRole(customer.id), /"vendor"/);
await checkSql(
  "admin creating a vendor",
  admin,
  `insert into public.vendors(owner_id,business_name) values('${admin.id}','adm')`,
  /ok:1/,
);
await checkSql("admin stays admin", admin, readRole(admin.id), /"admin"/);

section("Public_profiles");
for (const [who, actor] of [
  ["anon", anon],
  ["user", customer],
]) {
  await checkSql(
    "reads names: " + who,
    actor,
    `select * from public.public_profiles where id='${customer.id}'`,
    /^\[\{"id":"[^"]+","display_name":"b"\}\]$/,
  );
  await checkSql(
    "cannot update through view: " + who,
    actor,
    "update public.public_profiles set display_name='h'",
    /ERR permission/,
  );
  await checkSql(
    "cannot insert through view: " + who,
    actor,
    "insert into public.public_profiles values(gen_random_uuid(),'h')",
    /ERR permission/,
  );
  await checkSql(
    "cannot delete through view: " + who,
    actor,
    "delete from public.public_profiles",
    /ERR permission/,
  );
}
await checkSql(
  "profiles table still private: anon",
  anon,
  "select * from public.profiles",
  /ERR permission/,
);
await checkSql(
  "profiles table still private: user",
  customer,
  "select count(*)::int n from public.profiles",
  /"n":1/,
);
await checkSql(
  "review joins reviewer name",
  anon,
  "select p.display_name from public.reviews r join public.public_profiles p on p.id=r.author_id",
  /"display_name":"b"/,
);

section("Contact");
await checkSql(
  "get_vendor_contact callable by anon",
  anon,
  `select * from public.get_vendor_contact('${vendorId}')`,
  /"phone":"07","whatsapp":"08"/,
);
await checkSql(
  "vendor_contacts table still refused: anon",
  anon,
  "select * from public.vendor_contacts",
  /ERR permission/,
);

section("Currency");
await checkSql(
  "defaults to IQD",
  anon,
  `select currency from public.vendors where id='${vendorId}'`,
  /"IQD"/,
);
await checkSql("accepts USD", owner, updateVendor("currency='USD'"), /ok:1/);
for (const x of ["usd", "US", "USDT", "U1D", ""])
  await checkSql('rejects "' + x + '"', owner, updateVendor(`currency='${x}'`), /ERR.*check/);
await checkSql("rejects null", owner, updateVendor("currency=null"), /ERR.*not-null/);

section("First admin snippet");
const snippet = (await readMigration("20261210090000_phase_1_schema.sql"))
  .split("Promoting the first admin")[1]
  .split(/\r?\n/)
  .filter((l) => /^--   \S/.test(l))
  .map((l) => l.replace(/^-- +/, ""))
  .join("\n");
await db.exec(
  "select set_config('request.uid','',false); update auth.users set email='admin@example.com' where id='" +
    owner.id +
    "'",
);
const snippetResult = await db.query(snippet);
await check("snippet from the migration runs", snippetResult.affectedRows === 1);
await checkSql("snippet made that user admin", owner, readRole(owner.id), /"admin"/);

section("Account bans");
await db.exec(
  `insert into auth.users(id) values('${bannedOwner.id}'),('${reviewer.id}'),('${secondAdmin.id}'); update public.profiles set role='admin' where id='${secondAdmin.id}'`,
);
const updateProfile = (x, id = bannedOwner.id) =>
  `update public.profiles set ${x} where id='${id}'`;
const newVendor = `insert into public.vendors(owner_id,business_name) values('${bannedOwner.id}','new')`;
const reviewBy = (a, v) =>
  `insert into public.reviews(vendor_id,author_id,comment,rating) values('${v}','${a}','A good comment',5)`;
const newReport = (v) =>
  `insert into public.reports(target_type,target_id,reason,reporter_id) values('vendor','${v}','spam','${bannedOwner.id}')`;
await as(bannedOwner, insertVendor(bannedVendorId, bannedOwner.id, 20, point(46.0, 30.5)));
await as(bannedOwner, `insert into public.vendor_contacts values('${bannedVendorId}','1','2')`);
await as(
  bannedOwner,
  `insert into public.vendor_categories select '${bannedVendorId}',id from public.categories limit 1`,
);
await as(
  bannedOwner,
  `insert into storage.objects(bucket_id,name) values('vendor-images','${bannedVendorId}/${bannedVendorId}.webp')`,
);
await as(
  bannedOwner,
  `insert into public.vendor_packages(vendor_id,title_ar,title_en) values('${bannedVendorId}','a','b')`,
);
await as(reviewer, reviewBy(reviewer.id, bannedVendorId));
const countRows = (tb, c) => `select count(*)::int n from public.${tb} where ${c}`;
const places = [
  ["vendors", countRows("vendors", `id='${bannedVendorId}'`)],
  ["nearby_vendors", `select count(*)::int n from public.nearby_vendors(30.5,46.0)`],
  ["contact", `select count(*)::int n from public.get_vendor_contact('${bannedVendorId}')`],
  ...["vendor_categories", "vendor_images", "vendor_packages", "reviews"].map((x) => [
    x,
    countRows(x, `vendor_id='${bannedVendorId}'`),
  ]),
];
for (const [p, q] of places) await checkSql("before ban, visible: " + p, anon, q, /"n":1/);
await checkSql("before ban, can report", bannedOwner, newReport(smallVendorId), /ok:1/);
await checkSql("user cannot ban another user", reviewer, updateProfile("is_banned=true,banned_reason='abuse'"), /ok:0/);
await checkSql(
  "admin bans user",
  admin,
  updateProfile("is_banned=true,banned_reason='abuse'"),
  /ok:1/,
);
await checkSql("banned user cannot create another vendor", bannedOwner, newVendor, /ERR one listing per user/);
await checkSql(
  "banned user cannot review",
  bannedOwner,
  reviewBy(bannedOwner.id, smallVendorId),
  /ERR.*row-level/,
);
await checkSql(
  "banned user cannot report",
  bannedOwner,
  newReport(farVendorId),
  /ERR.*row-level/,
);
await checkSql(
  "banned user cannot unban themselves",
  bannedOwner,
  updateProfile("is_banned=false"),
  /ERR only admins/,
);
await checkSql(
  "banned user cannot edit banned_reason",
  bannedOwner,
  updateProfile("banned_reason=null"),
  /ERR only admins/,
);
await checkSql(
  "banned user cannot unban via re-insert",
  bannedOwner,
  `delete from public.profiles where id='${bannedOwner.id}'`,
  /ok:0/,
);
await checkSql(
  "banned user can read own ban reason",
  bannedOwner,
  `select is_banned,banned_reason from public.profiles`,
  /true.*abuse/,
);
for (const [p, q] of places) await checkSql("banned, hidden from anon: " + p, anon, q, /"n":0/);
await checkSql("banned, hidden from other user: vendors", reviewer, places[0][1], /"n":0/);
await checkSql("banned, hidden from owner: nearby_vendors", bannedOwner, places[1][1], /"n":0/);
await checkSql(
  "banned, owner cannot unhide vendor",
  bannedOwner,
  `update public.vendors set is_active=true where id='${bannedVendorId}'`,
  /ok:1/,
);
await checkSql("banned, still hidden after owner edit", anon, places[0][1], /"n":0/);
await checkSql(
  "banned, vendor cannot be reviewed",
  customer,
  reviewBy(customer.id, bannedVendorId),
  /ERR.*row-level/,
);
await checkSql("admin still sees banned vendor", admin, places[0][1], /"n":1/);
await checkSql("admin unbans user", admin, updateProfile("is_banned=false"), /ok:1/);
await checkSql(
  "unbanning clears reason",
  admin,
  `select banned_reason from public.profiles where id='${bannedOwner.id}'`,
  /null/,
);
for (const [p, q] of places) await checkSql("unbanned, visible again: " + p, anon, q, /"n":1/);
await as(server, newVendor);
await checkSql(
  "unbanned user can review",
  bannedOwner,
  reviewBy(bannedOwner.id, smallVendorId),
  /ok:1/,
);
await checkSql("unbanned user can report", bannedOwner, newReport(farVendorId), /ok:1/);
await checkSql(
  "admin bans another admin",
  admin,
  updateProfile("is_banned=true,banned_reason='abuse'", secondAdmin.id),
  /ok:1/,
);
await checkSql(
  "banned admin cannot unban themselves",
  secondAdmin,
  updateProfile("is_banned=false", secondAdmin.id),
  /ERR only admins/,
);
await checkSql(
  "banned admin loses admin access",
  secondAdmin,
  `select count(*)::int n from public.profiles`,
  /"n":1/,
);

section("Public names");
await db.exec(
  `insert into auth.users values('${newUser.id}','{"display_name":"Real","full_name":"Real Name","name":"Real","role":"admin"}','real.name@example.com')`,
);
await checkSql(
  "signup ignores metadata and email: name is null",
  newUser,
  "select display_name from public.profiles",
  /^\[\{"display_name":null\}\]$/,
);
const publicName = (id) => `select * from public.public_profiles where id='${id}'`;
await checkSql("user without reviews not listed: anon", anon, publicName(newUser.id), /^ok:0$/);
await checkSql("user without reviews not listed: user", reviewer, publicName(newUser.id), /^ok:0$/);
await as(newUser, reviewBy(newUser.id, bannedVendorId));
await checkSql(
  "listed after first review, name null",
  anon,
  publicName(newUser.id),
  /"display_name":null/,
);
await checkSql(
  "user sets own name",
  newUser,
  `update public.profiles set display_name='Chosen' where id='${newUser.id}'`,
  /ok:1/,
);
await checkSql("chosen name is public", anon, publicName(newUser.id), /"display_name":"Chosen"/);
await as(admin, updateVendor("is_suspended=true,suspended_reason='spam'", bannedVendorId));
await checkSql(
  "not listed while reviewed vendor is suspended",
  anon,
  publicName(newUser.id),
  /^ok:0$/,
);
await as(admin, updateVendor("is_suspended=false", bannedVendorId));
await as(bannedOwner, updateVendor("is_active=false", bannedVendorId));
await checkSql(
  "not listed while reviewed vendor is paused",
  anon,
  publicName(newUser.id),
  /^ok:0$/,
);
await as(bannedOwner, updateVendor("is_active=true", bannedVendorId));
await as(admin, updateProfile("is_banned=true,banned_reason='abuse'"));
await checkSql(
  "not listed while reviewed vendor owner is banned",
  anon,
  publicName(newUser.id),
  /^ok:0$/,
);
await as(admin, updateProfile("is_banned=false"));
await checkSql("listed again once vendor is visible", anon, publicName(newUser.id), /"Chosen"/);
await as(newUser, `delete from public.reviews where author_id='${newUser.id}'`);
await checkSql("not listed after deleting the review", anon, publicName(newUser.id), /^ok:0$/);

section("Reviews by banned users");
await as(
  newUser,
  `insert into public.reviews(vendor_id,author_id,comment,rating) values('${bannedVendorId}','${newUser.id}','A bad comment',1)`,
);
await as(reviewer, `update public.profiles set display_name='Fr' where id='${reviewer.id}'`);
const countReview = countRows("reviews", `author_id='${reviewer.id}'`),
  averageRating = `select avg(rating)::float8 a from public.reviews where vendor_id='${bannedVendorId}'`;
const viewers = [
  ["anon", anon],
  ["other user", customer],
  ["vendor owner", bannedOwner],
];
for (const [who, actor] of viewers)
  await checkSql("before ban, review visible: " + who, actor, countReview, /"n":1/);
await checkSql(
  "before ban, author listed in public_profiles",
  anon,
  publicName(reviewer.id),
  /"Fr"/,
);
await checkSql("before ban, average counts the review", anon, averageRating, /"a":3\}/);
await as(admin, updateProfile("is_banned=true,banned_reason='abuse'", reviewer.id));
for (const [who, actor] of viewers)
  await checkSql("banned author, review hidden: " + who, actor, countReview, /"n":0/);
for (const [who, actor] of viewers)
  await checkSql(
    "banned author, not in public_profiles: " + who,
    actor,
    publicName(reviewer.id),
    /^ok:0$/,
  );
for (const [who, actor] of viewers)
  await checkSql(
    "banned author, average excludes the review: " + who,
    actor,
    averageRating,
    /"a":1\}/,
  );
await checkSql(
  "banned author cannot edit review",
  reviewer,
  `update public.reviews set rating=2 where author_id='${reviewer.id}'`,
  /^ok:0$/,
);
await checkSql(
  "banned author cannot delete review",
  reviewer,
  `delete from public.reviews where author_id='${reviewer.id}'`,
  /^ok:0$/,
);
await checkSql(
  "banned author cannot replace review by upsert",
  reviewer,
  reviewBy(reviewer.id, bannedVendorId) +
    " on conflict (vendor_id,author_id) do update set rating=2",
  /ERR.*row-level/,
);
await checkSql(
  "vendor owner cannot reply to hidden review",
  bannedOwner,
  `update public.reviews set vendor_reply='x' where author_id='${reviewer.id}'`,
  /^ok:0$/,
);
await checkSql("admin still sees hidden review", admin, countReview, /"n":1/);
await as(admin, updateProfile("is_banned=false", reviewer.id));
for (const [who, actor] of viewers)
  await checkSql("unbanned author, review visible again: " + who, actor, countReview, /"n":1/);
await checkSql(
  "unbanned author, review unchanged",
  anon,
  `select rating,vendor_reply from public.reviews where author_id='${reviewer.id}'`,
  /^\[\{"rating":5,"vendor_reply":null\}\]$/,
);
await checkSql(
  "unbanned author listed in public_profiles again",
  anon,
  publicName(reviewer.id),
  /"Fr"/,
);
await checkSql("unbanned author, average counts the review again", anon, averageRating, /"a":3\}/);
await checkSql(
  "unbanned author can edit review",
  reviewer,
  `update public.reviews set rating=4 where author_id='${reviewer.id}'`,
  /^ok:1$/,
);
await checkSql(
  "unbanned author can delete review",
  reviewer,
  `delete from public.reviews where author_id='${reviewer.id}'`,
  /^ok:1$/,
);

section("");
test("every public table has row level security", async () => {
  assert.deepEqual(
    await rowsOf(
      "select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity",
    ),
    [],
  );
});
