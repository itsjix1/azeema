// The admin panel: who may use it, the last admin, reports, the log, and rates.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anon, createDatabase, createHelpers, server, superuser, user } from "./database.mjs";

const db = await createDatabase();
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

const person = (number) => user(`00000000-0000-0000-0000-${String(number).padStart(12, "0")}`);
const people = Array.from({ length: 7 }, (_, index) => person(index + 1));
const [admin, secondAdmin, owner, author, reporter, bannedAdmin, otherReporter] = people;
for (const [index, { id }] of people.entries()) {
  await db.exec(`insert into auth.users (id, email) values ('${id}', 'person${index + 1}@example.com')`);
}
await db.exec(`
  update public.profiles set role = 'admin' where id in ('${admin.id}', '${bannedAdmin.id}');
  update public.profiles set is_banned = true where id = '${bannedAdmin.id}';
  update public.profiles set display_name = 'Zainab' where id = '${author.id}';
`);

const vendorId = (number) => `11111111-1111-1111-1111-${String(number).padStart(12, "0")}`;
const reviewId = (number) => `22222222-2222-2222-2222-${String(number).padStart(12, "0")}`;
const reportId = (number) => `33333333-3333-3333-3333-${String(number).padStart(12, "0")}`;
for (const number of [1, 2, 3]) {
  await db.exec(`insert into public.vendors
      (id, owner_id, business_name, slug, location, service_radius_km, created_at)
    values ('${vendorId(number)}', '${owner.id}', 'Shop ${number}', 'shop-${number}',
      'SRID=4326;POINT(46.26 31.06)', 30, now() - interval '${number} hours')`);
}
const addReview = (number) =>
  db.exec(`insert into public.reviews (id, vendor_id, author_id, rating, comment)
    values ('${reviewId(number)}', '${vendorId(number)}', '${author.id}', 2, 'Comment of review ${number}')`);
await addReview(1);

const vendorSql = (change, number = 1) =>
  `update public.vendors set ${change} where id = '${vendorId(number)}'`;
const userSql = (change, { id }) => `update public.profiles set ${change} where id = '${id}'`;

const logSql = "select action, target_type, target_id, target_label, reason, details, admin_id from public.admin_actions order by id";
const clearLog = () => db.exec("truncate public.admin_actions");
/** Tests what has been logged since the last time, as "action: reason". */
async function checkLog(name, ...expected) {
  const rows = await rowsOf(logSql);
  await clearLog();
  check(
    name,
    JSON.stringify(rows.map(({ action, reason }) => (reason ? `${action}: ${reason}` : action))) ===
      JSON.stringify(expected),
    rows,
  );
  return rows;
}

const others = [
  ["anon", anon],
  ["customer", reporter],
  ["vendor", owner],
  ["banned admin", bannedAdmin],
];

// ---------------------------------------------------------------------------
section("Only admins");
const calls = [
  "admin_overview()",
  "admin_vendors()",
  "admin_reports()",
  "admin_users()",
  "admin_log()",
  "require_admin()",
  `resolve_report('${reportId(1)}', 'dismissed')`,
];
await db.exec(`insert into public.reports (id, target_type, target_id, reason)
  values ('${reportId(1)}', 'vendor', '${vendorId(1)}', 'spam')`);
for (const call of calls) {
  for (const [who, actor] of others) {
    await checkSql(`${call}: ${who}`, actor, `select * from public.${call}`, /ERR (only for admins|permission denied)/);
  }
}
for (const [who, actor] of others) {
  for (const [what, sql] of [
    ["verify", vendorSql("is_verified = true")],
    ["suspend", vendorSql("is_suspended = true, suspended_reason = 'x'")],
    ["ban", userSql("is_banned = true, banned_reason = 'x'", author)],
    ["promote", userSql("role = 'admin'", author)],
    ["change their own role", userSql("role = case role when 'admin' then 'vendor' else 'admin' end::public.user_role", actor.id ? actor : author)],
    ["change their own ban", userSql("is_banned = not is_banned", actor.id ? actor : author)],
    ["resolve reports", "update public.reports set status = 'resolved'"],
    ["delete a review", `delete from public.reviews where id = '${reviewId(1)}'`],
    ["edit categories", "update public.categories set is_active = false"],
    ["add a category", "insert into public.categories (slug, name_ar, name_en) values ('x', 'x', 'x')"],
    ["edit event types", "update public.event_types set is_active = false"],
    ["add an event type", "insert into public.event_types (slug, name_ar, name_en) values ('x', 'x', 'x')"],
    ["edit cities", "update public.cities set name_en = 'x'"],
    ["add a city", "insert into public.cities (slug, name_ar, name_en, country_code, location) values ('x', 'x', 'x', 'IQ', 'SRID=4326;POINT(44 33)')"],
    ["change rates", "update public.exchange_rates set iqd_per_unit = 1"],
    ["add a rate", "insert into public.exchange_rates (currency, iqd_per_unit) values ('GBP', 1)"],
    ["delete rates", "delete from public.exchange_rates"],
    ["read the log", "select * from public.admin_actions"],
    ["write the log", "insert into public.admin_actions (admin_id, action, target_type, target_id) values (gen_random_uuid(), 'x', 'x', 'x')"],
    ["read emails", "select email from auth.users"],
  ]) {
    await checkSql(`${who} cannot ${what}`, actor, sql, /^(ERR .*(permission denied|only admins|row-level security)|ok:0)/);
  }
}
check("nothing changed", (await rowsOf(`select 1 from public.reports where status = 'open'`)).length === 1);
await checkLog("nor was anything logged");

for (const [what, sql] of [
  ["change", "update public.admin_actions set reason = 'x'"],
  ["empty", "delete from public.admin_actions"],
  ["truncate", "truncate public.admin_actions"],
  ["forge", "insert into public.admin_actions (admin_id, action, target_type, target_id) values (gen_random_uuid(), 'x', 'x', 'x')"],
]) {
  for (const [who, actor] of [["admins", admin], ["the server", server]]) {
    await checkSql(`${who} cannot ${what} the log`, actor, sql, /ERR permission denied/);
  }
}

// ---------------------------------------------------------------------------
section("Last admin");
const refused = /ERR there has to be an admin/;
const roleOf = `select role, is_banned from public.profiles where id = '${admin.id}'`;
for (const [who, actor] of [["themselves", admin], ["the SQL editor", superuser], ["the server", server]]) {
  await checkSql(`not demoted by ${who}`, actor, userSql("role = 'customer'", admin), refused);
  await checkSql(`not banned by ${who}`, actor, userSql("is_banned = true, banned_reason = 'x'", admin), refused);
  await checkSql(`not deleted by ${who}`, actor, `delete from public.profiles where id = '${admin.id}'`, refused);
}
await checkSql("not by deleting the account", superuser, `delete from auth.users where id = '${admin.id}'`, refused);
await checkSql("is still there", superuser, roleOf, /"role":"admin","is_banned":false/);
await checkSql("may change their name", admin, userSql("display_name = 'Admin'", admin), /^ok:1$/);
await as(admin, userSql("role = 'admin'", secondAdmin));
await checkSql("not two at once", superuser, "update public.profiles set role = 'customer' where role = 'admin'", refused);
await checkSql("not even if one is banned and one demoted", superuser,
  `update public.profiles set
     role = case when id = '${admin.id}' then 'customer'::public.user_role else role end,
     is_banned = id <> '${admin.id}'
   where role = 'admin'`, refused);
await checkSql("another admin can be demoted", admin, userSql("role = 'customer'", secondAdmin), /^ok:1$/);
await as(admin, userSql("role = 'admin'", secondAdmin));
await checkSql("or banned", admin, userSql("is_banned = true, banned_reason = 'x'", secondAdmin), /^ok:1$/);
await checkSql("then the other is the last one", admin, userSql("role = 'customer'", admin), refused);
await as(admin, userSql("is_banned = false", secondAdmin));
await clearLog();
await checkSql("admins can step down while there is another", secondAdmin, userSql("role = 'customer'", secondAdmin), /^ok:1$/);
await checkLog("which is logged", "user_demote");
await as(admin, userSql("role = 'admin'", secondAdmin));

// ---------------------------------------------------------------------------
section("Reasons");
await checkSql("a suspension without one", admin, vendorSql("is_suspended = true"), /ERR a suspension needs a reason/);
await checkSql("a blank one", admin, vendorSql("is_suspended = true, suspended_reason = ' '"), /ERR a suspension needs a reason/);
await checkSql("a ban without one", admin, userSql("is_banned = true", author), /ERR a ban needs a reason/);
await checkSql("a blank one for a ban", admin, userSql("is_banned = true, banned_reason = E'\\n'", author), /ERR a ban needs a reason/);

// ---------------------------------------------------------------------------
section("Log");
await clearLog();
await as(admin, vendorSql("is_verified = true"));
const [entry] = await checkLog("verify", "vendor_verify");
check("who, what and which", entry.admin_id === admin.id && entry.target_type === "vendor" && entry.target_id === vendorId(1) && entry.target_label === "Shop 1", entry);
await as(admin, vendorSql("is_verified = true"));
await checkLog("nothing for no change");
await as(admin, vendorSql("is_verified = false"));
await checkLog("unverify", "vendor_unverify");
await as(admin, vendorSql("is_suspended = true, suspended_reason = 'Spam'"));
await checkLog("suspend", "vendor_suspend: Spam");
await as(admin, vendorSql("is_suspended = false"));
await checkLog("unsuspend", "vendor_unsuspend");
await as(admin, vendorSql("is_suspended = true, suspended_reason = 'A', is_verified = true"));
await checkLog("two in one", "vendor_suspend: A", "vendor_verify");
await as(admin, vendorSql("is_suspended = false, is_verified = false"));
await clearLog();
await as(admin, vendorSql("business_name = 'Shop 1!'"));
const [edit] = await checkLog("other changes to a listing", "vendor_edit");
check("name the fields", JSON.stringify(edit.details) === '{"fields":["business_name"]}', edit.details);
await as(admin, vendorSql("location = 'SRID=4326;POINT(46.2612345 31.0612345)'"));
const [move] = await checkLog("a new place", "vendor_edit");
check("without the place itself", JSON.stringify(move.details) === '{"fields":["location"]}', move.details);
await as(admin, userSql("is_banned = true, banned_reason = 'Rude'", author));
await checkLog("ban", "user_ban: Rude");
await as(admin, userSql("is_banned = false", author));
await checkLog("unban", "user_unban");
await as(admin, userSql("role = 'admin'", author));
await checkLog("promote", "user_promote");
await as(admin, userSql("role = 'customer'", author));
const [demotion] = await checkLog("demote", "user_demote");
check("has the name, not the email", demotion.target_label === "Zainab", demotion);
await as(admin, "insert into public.categories (slug, name_ar, name_en) values ('tents', 'خيم', 'Tents')");
await as(admin, "update public.categories set is_active = false where slug = 'tents'");
const taxonomyLog = await checkLog("category", "category_create", "category_edit");
check("old and new values", JSON.stringify(taxonomyLog[1].details) === '{"is_active":[true,false]}', taxonomyLog[1].details);
await as(admin, "insert into public.event_types (slug, name_ar, name_en) values ('expo', 'معرض', 'Expo')");
await as(admin, "update public.event_types set sort_order = 9 where slug = 'expo'");
await checkLog("event type", "event_type_create", "event_type_edit");
await as(admin, "insert into public.cities (slug, name_ar, name_en, country_code, location) values ('zakho', 'زاخو', 'Zakho', 'IQ', 'SRID=4326;POINT(42.68 37.14)')");
await as(admin, "update public.cities set location = 'SRID=4326;POINT(42.69 37.14)' where slug = 'zakho'");
await checkLog("city", "city_create", "city_edit");
await as(admin, "delete from public.cities where slug = 'zakho'");
await as(admin, "delete from public.categories where slug = 'tents'");
await checkLog("deletions", "city_delete", "category_delete");
await as(admin, "update public.exchange_rates set iqd_per_unit = 1400 where currency = 'USD'");
const [rate] = await checkLog("rate", "exchange_rate_edit");
check("old and new rate", JSON.stringify(rate.details.iqd_per_unit) === "[1310,1400]" && rate.target_id === "USD", rate);
await as(admin, "update public.exchange_rates set iqd_per_unit = 1310 where currency = 'USD'");
await clearLog();

await as(owner, vendorSql("business_name = 'Shop 1'"));
await as(author, userSql("display_name = 'Zainab'", author));
await as(superuser, vendorSql("is_verified = true"));
await as(superuser, vendorSql("is_verified = false"));
await checkLog("nothing by users, or in the SQL editor");
await as(admin, userSql("display_name = 'Boss'", admin));
await as(admin, `insert into public.vendors (id, owner_id, business_name) values ('${vendorId(9)}', '${admin.id}', 'Mine')`);
await as(admin, vendorSql("business_name = 'My shop', is_active = false", 9));
await as(admin, `insert into public.reviews (vendor_id, author_id, rating, comment) values ('${vendorId(2)}', '${admin.id}', 5, 'A good comment')`);
await as(admin, `delete from public.reviews where author_id = '${admin.id}'`);
await checkLog("nor what admins do as any user may");
await as(admin, vendorSql("is_verified = true", 9));
await checkLog("but verifying their own listing", "vendor_verify");
await as(admin, `delete from public.vendors where id = '${vendorId(9)}'`);
await clearLog();

// ---------------------------------------------------------------------------
section("Reports");
let nextReport = 100;
async function report(type, targetId, by = reporter, hoursAgo = 0) {
  const id = reportId(nextReport++);
  await db.exec(`insert into public.reports (id, target_type, target_id, reason, reporter_id, created_at)
    values ('${id}', '${type}', '${targetId}', 'offensive', '${by.id}', now() - interval '${hoursAgo} hours')`);
  return id;
}
const resolve = (id, action, note) =>
  `select public.resolve_report('${id}', '${action}'${note === undefined ? "" : `, '${note}'`}) as slug`;
const stateOf = (id) =>
  `select status, resolution, resolution_note, resolved_by, resolved_at is not null as has_time from public.reports where id = '${id}'`;
const resolvedAs = (resolution, note) =>
  new RegExp(`"status":"resolved","resolution":"${resolution}","resolution_note":${note ? `"${note}"` : "null"},"resolved_by":"${admin.id}","has_time":true`);
const isOpen = /"status":"open","resolution":null,"resolution_note":null,"resolved_by":null,"has_time":false/;
const clearReports = () => db.exec("delete from public.reports");

await checkSql("reporters cannot set the resolution", reporter,
  `insert into public.reports (id, target_type, target_id, reason, reporter_id, resolution, resolution_note, resolved_by, resolved_at)
   values ('${reportId(50)}', 'vendor', '${vendorId(3)}', 'spam', '${reporter.id}', 'dismissed', 'x', '${admin.id}', now())`, /^ok:1$/);
await checkSql("it is left out", superuser, stateOf(reportId(50)), isOpen);
for (const column of ["resolution", "resolution_note", "resolved_by", "resolved_at", "*"]) {
  await checkSql(`reporters cannot read ${column}`, reporter, `select ${column} from public.reports`, /ERR permission denied/);
}
await checkSql("they can read the rest", reporter, "select status, reason from public.reports", /"status":"open"/);
await clearReports();
await clearLog();

let [first, second, third, other] = [
  await report("vendor", vendorId(1), reporter, 3),
  await report("vendor", vendorId(1), otherReporter, 1),
  await report("review", reviewId(1), reporter, 2),
  await report("vendor", vendorId(2), reporter, 4),
];
await checkSql("the queue has the oldest first", admin, "select string_agg(id::text, ' ') as ids from public.admin_reports()",
  new RegExp([other, first, third, second].join(" ")));
await checkSql("and counts the others on the same target", admin, `select other_reports from public.admin_reports() where id = '${first}'`, /"other_reports":1/);
await checkSql("with the vendor", admin, `select vendor->>'business_name' as name, review, person->>'id' as person from public.admin_reports() where id = '${first}'`,
  new RegExp(`"name":"Shop 1","review":null,"person":"${owner.id}"`));
await checkSql("or the review", admin, `select vendor->>'slug' as slug, review->>'comment' as comment, person->>'name' as person from public.admin_reports() where id = '${third}'`,
  /"slug":"shop-1","comment":"Comment of review 1","person":"Zainab"/);

await checkSql("dismiss", admin, resolve(first, "dismissed", "  Not true  "), /"slug":"shop-1"/);
for (const id of [first, second]) await checkSql("all on the same target are resolved", superuser, stateOf(id), resolvedAs("dismissed", "Not true"));
for (const id of [third, other]) await checkSql("others are not", superuser, stateOf(id), isOpen);
const [dismissal] = await checkLog("one entry in the log", "report_dismiss: Not true");
check("with the number of reports", dismissal.details.reports === 2 && dismissal.target_id === vendorId(1), dismissal);
await checkSql("not a second time", admin, resolve(first, "dismissed"), /ERR the report is already resolved/);
await checkSql("an unknown report", admin, resolve(reportId(99), "dismissed"), /ERR there is no such report/);
await checkSql("a note that is too long", admin, resolve(other, "dismissed", "x".repeat(501)), /ERR.*check/);
await checkSql("a vendor is not a review", admin, resolve(other, "review_deleted"), /ERR the report is not about a review/);
await checkSql("after an error it is still open", superuser, stateOf(other), isOpen);

second = await report("review", reviewId(1), otherReporter);
await checkSql("delete the review", admin, resolve(third, "review_deleted", "Rude"), /"slug":"shop-1"/);
check("it is gone", (await rowsOf(`select 1 from public.reviews where id = '${reviewId(1)}'`)).length === 0);
for (const id of [third, second]) await checkSql("both reports are resolved", superuser, stateOf(id), resolvedAs("review_deleted", "Rude"));
const deletion = await checkLog("logged with the note", "report_resolve: Rude", "review_delete: Rude");
check("and what it said", deletion[0].target_label === "Comment of review 1" && deletion[1].details.comment === "Comment of review 1", deletion);

await checkSql("suspend the vendor, without a note", admin, resolve(other, "vendor_suspended"), /"slug":"shop-2"/);
await checkSql("the reason of the report is shown", anon, `select * from public.search_vendors(city_slug => 'nasiriyah') where slug = 'shop-2'`, /^ok:0$/);
await checkSql("to the owner", owner, `select is_suspended, suspended_reason from public.vendors where slug = 'shop-2'`, /"is_suspended":true,"suspended_reason":"بلاغ: محتوى مسيء · Reported: offensive"/);
await checkSql("resolved", superuser, stateOf(other), resolvedAs("vendor_suspended"));
await checkLog("logged", "report_resolve", "vendor_suspend: بلاغ: محتوى مسيء · Reported: offensive");
other = await report("vendor", vendorId(2));
await checkSql("again, with another reason", admin, resolve(other, "vendor_suspended", "Other"), /"slug"/);
await checkSql("keeps the first one", owner, `select suspended_reason from public.vendors where slug = 'shop-2'`, /offensive/);
await as(admin, vendorSql("is_suspended = false", 2));

await addReview(2);
await clearReports();
await clearLog();
first = await report("review", reviewId(2));
await checkSql("ban the author of a review", admin, resolve(first, "user_banned", "Abuse"), /"slug":"shop-2"/);
await checkSql("with the note as the reason", author, "select is_banned, banned_reason from public.profiles", /"is_banned":true,"banned_reason":"Abuse"/);
await checkLog("logged", "report_resolve: Abuse", "user_ban: Abuse");
await checkSql("the review is hidden", anon, "select * from public.reviews", /^ok:0$/);
await as(admin, userSql("is_banned = false", author));
first = await report("vendor", vendorId(3));
await checkSql("ban the owner of a vendor", admin, resolve(first, "user_banned"), /"slug":"shop-3"/);
await checkSql("all their listings are hidden", anon, "select * from public.search_vendors(city_slug => 'nasiriyah')", /^ok:0$/);
await as(admin, userSql("is_banned = false", owner));

await as(superuser, `insert into public.vendors (id, owner_id, business_name, slug) values ('${vendorId(8)}', '${admin.id}', 'Mine', 'mine')`);
first = await report("vendor", vendorId(8));
await checkSql("admins cannot ban themselves by mistake", admin, resolve(first, "user_banned"), /ERR admins cannot ban themselves/);
await db.exec(`delete from public.vendors where id = '${vendorId(8)}'`);
for (const action of ["vendor_suspended", "user_banned"]) {
  await checkSql(`${action}: what was reported is gone`, admin, resolve(first, action), /ERR what was reported no longer exists/);
}
await checkSql("it still is in the queue", admin, "select vendor, review, person from public.admin_reports()", /"vendor":null,"review":null,"person":null/);
await checkSql("and can be dismissed", admin, resolve(first, "dismissed"), /"slug":null/);

first = await report("vendor", vendorId(1));
await as(admin, `update public.reports set status = 'resolved' where id = '${first}'`);
await checkSql("who and when is recorded without the function too", superuser, stateOf(first), new RegExp(`"resolved_by":"${admin.id}","has_time":true`));
await as(admin, `update public.reports set status = 'open' where id = '${first}'`);
await checkSql("reopening clears it", superuser, stateOf(first), isOpen);
await checkSql("an admin who resolved reports can be deleted", superuser, `delete from auth.users where id = '${secondAdmin.id}'`, /^ok:1$/);

// ---------------------------------------------------------------------------
section("Overview");
await clearReports();
await db.exec("delete from public.reviews");
await report("vendor", vendorId(1));
await addReview(1);
await addReview(2);
await db.exec(`update public.reviews set created_at = now() - interval '8 days' where id = '${reviewId(2)}';
  update public.profiles set created_at = now() - interval '8 days' where id <> '${author.id}';
  update public.vendors set is_active = false, is_verified = true where id = '${vendorId(2)}';
  update public.vendors set is_active = false, is_suspended = true where id = '${vendorId(3)}'`);
await checkSql("counts", admin, "select * from public.admin_overview()",
  /"active_vendors":1,"hidden_vendors":1,"suspended_vendors":1,"unverified_vendors":2,"open_reports":1,"new_reviews":1,"new_users":1/);
await as(admin, userSql("is_banned = true, banned_reason = 'x'", owner));
await checkSql("those of banned owners are hidden", admin, "select * from public.admin_overview()", /"active_vendors":0,"hidden_vendors":2,"suspended_vendors":1/);
await as(admin, userSql("is_banned = false", owner));

section("Vendors");
const vendorsFound = (args) => `select string_agg(slug, ' ') as found from public.admin_vendors(${args})`;
for (const [name, args, expected] of [
  ["all, the newest first", "", "shop-1 shop-2 shop-3"],
  ["by name, in any case", "search => 'SHOP 2'", "shop-2"],
  ["by slug", "search => 'shop-3'", "shop-3"],
  ["wildcards are plain text", "search => '%'", null],
  ["unverified", "filter_by => 'unverified'", "shop-1 shop-3"],
  ["suspended", "filter_by => 'suspended'", "shop-3"],
  ["paused", "filter_by => 'paused'", "shop-2 shop-3"],
  ["both", "search => 'shop', filter_by => 'suspended'", "shop-3"],
  ["a page", "max_results => 1, skip => 1", "shop-2"],
]) {
  await checkSql(name, admin, vendorsFound(args), new RegExp(`"found":${expected === null ? null : `"${expected}"`}}`));
}
await checkSql("with their open reports", admin, "select slug, jsonb_array_length(open_reports) as n from public.admin_vendors() order by slug", /"shop-1","n":1.*"shop-2","n":0/);

section("Users");
const usersFound = (args) => `select string_agg(email, ' ' order by email) as found from public.admin_users(${args})`;
for (const [name, args, expected] of [
  ["by email", "search => 'PERSON4@'", "person4@example.com"],
  ["by name", "search => 'zain'", "person4@example.com"],
  ["admins", "filter_by => 'admins'", "person1@example.com person6@example.com"],
  ["banned", "filter_by => 'banned'", "person6@example.com"],
  ["wildcards are plain text", "search => '_____'", null],
]) {
  await checkSql(name, admin, usersFound(args), new RegExp(`"found":${expected === null ? null : `"${expected}"`}}`));
}
await checkSql("the log page has the admin's name", admin, "select admin_name, action from public.admin_log(1)", /"admin_name":"Boss"/);

// ---------------------------------------------------------------------------
section("Taxonomy");
await as(superuser, `insert into public.vendor_categories select '${vendorId(1)}', id from public.categories where slug = 'decoration'`);
const inCategory = "select slug from public.search_vendors(city_slug => 'nasiriyah', category_slug => 'decoration')";
await checkSql("search finds an active category", anon, inCategory, /shop-1/);
await as(admin, "update public.categories set is_active = false where slug = 'decoration'");
await checkSql("but not an inactive one", anon, inCategory, /^ok:0$/);
await checkSql("which is hidden", anon, "select slug from public.categories where slug = 'decoration'", /^ok:0$/);
await checkSql("links to it are kept", superuser, `select 1 as kept from public.vendor_categories where vendor_id = '${vendorId(1)}'`, /"kept":1/);
await as(admin, "update public.categories set is_active = true where slug = 'decoration'");
await checkSql("and work again later", anon, inCategory, /shop-1/);
for (const table of ["categories", "event_types"]) {
  await checkSql(`a bad slug in ${table}`, admin, `insert into public.${table} (slug, name_ar, name_en) values ('Bad slug', 'x', 'x')`, /ERR.*slug_format/);
}
for (const slug of ["Bad", "near-me", "not-found"]) {
  await checkSql(`a city cannot be ${slug}`, admin, `insert into public.cities (slug, name_ar, name_en, country_code, location) values ('${slug}', 'x', 'x', 'IQ', 'SRID=4326;POINT(44 33)')`, /ERR.*slug_format/);
}

// ---------------------------------------------------------------------------
section("Exchange rates");
await db.exec(`update public.vendors set is_active = true, is_suspended = false;
  update public.vendors set price_min = 100, currency = 'USD' where id = '${vendorId(1)}';
  update public.vendors set price_min = 140000, currency = 'IQD' where id = '${vendorId(2)}';
  update public.vendors set price_min = 90, currency = 'EUR' where id = '${vendorId(3)}';
  update public.exchange_rates set updated_at = '2020-01-01'`);
// The trigger has set the date again.
await db.exec("alter table public.exchange_rates disable trigger user; update public.exchange_rates set updated_at = '2020-01-01'; alter table public.exchange_rates enable trigger user");
const byPrice = "select string_agg(slug, ' ') as found from public.search_vendors(city_slug => 'nasiriyah', sort_by => 'price')";
const within = "select string_agg(slug, ' ' order by slug) as found from public.search_vendors(city_slug => 'nasiriyah', max_budget_iqd => 138000)";
await checkSql("as before: 131,000, 135,000 and 140,000", anon, byPrice, /"shop-1 shop-3 shop-2"/);
await checkSql("within a budget", anon, within, /"shop-1 shop-3"/);
await as(admin, "update public.exchange_rates set iqd_per_unit = 1450.5 where currency = 'USD'");
await checkSql("a new rate changes the order", anon, byPrice, /"shop-3 shop-2 shop-1"/);
await checkSql("and the budget", anon, within, /"shop-3"/);
await checkSql("rounded to dinars", anon, "select public.approximate_iqd(3, 'USD')", /:4352}/);
await checkSql("dinars have no rate", anon, "select public.approximate_iqd(1000000000, 'IQD')", /:1000000000}/);
await checkSql("large amounts", anon, "select public.approximate_iqd(1000000000, 'USD')", /:1450500000000}/);
await checkSql("an unknown currency", anon, "select public.approximate_iqd(5, 'GBP') as x", /"x":null/);
const dates = await rowsOf("select currency, updated_at > now() - interval '1 hour' as is_new from public.exchange_rates order by currency");
test("Exchange rates: only the changed one has a new date", () =>
  assert.deepEqual(dates, [{ currency: "EUR", is_new: false }, { currency: "USD", is_new: true }]));
for (const value of ["0", "-5", "null"]) {
  await checkSql(`${value} is refused`, admin, `update public.exchange_rates set iqd_per_unit = ${value}`, /ERR.*(check|not-null)/);
}
await checkSql("admins cannot choose the date", admin, "update public.exchange_rates set updated_at = now()", /ERR permission denied/);
