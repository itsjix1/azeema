// The limits on reviews and reports, and what counts towards a rating.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anon, createDatabase, createHelpers, server, superuser, user } from "./database.mjs";

const db = await createDatabase();
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

const person = (number) => user(`00000000-0000-0000-0000-${String(number).padStart(12, "0")}`);
const people = [1, 2, 3, 4, 5, 6].map(person);
const [owner, author, second, third, admin, reporter] = people;
for (const { id } of people) await db.exec(`insert into auth.users (id) values ('${id}')`);
await db.exec(`update public.profiles set role = 'admin' where id = '${admin.id}'`);

const vendorId = (number) => `11111111-1111-1111-1111-${String(number).padStart(12, "0")}`;
for (let number = 1; number <= 12; number++) {
  await db.exec(`insert into public.vendors
      (id, owner_id, business_name, slug, location, service_radius_km)
    values ('${vendorId(number)}', '${owner.id}', 'v', 'v${number}',
      'SRID=4326;POINT(46.26 31.06)', 30)`);
}

const good = "A good comment";
const review = (by, number, { rating = 5, comment = good, columns = "", values = "" } = {}) =>
  `insert into public.reviews (vendor_id, author_id, rating, comment${columns})
   values ('${vendorId(number)}', '${by.id}', ${rating},
     ${comment === null ? "null" : `'${comment}'`}${values})`;
const cleanUp = () => db.exec("delete from public.reviews; delete from public.review_log");
const ago = (hours) => `now() - interval '${hours} hours'`;

// ---------------------------------------------------------------------------
section("Comment");
for (const [name, comment, expected] of [
  ["missing", null, /ERR.*not-null/],
  ["empty", "", /ERR.*reviews_comment_length/],
  ["9 characters", "a".repeat(9), /ERR.*reviews_comment_length/],
  [
    "9 characters between spaces and lines",
    `  \n${"a".repeat(9)}\n\t  `,
    /ERR.*reviews_comment_length/,
  ],
  ["1001 characters", "a".repeat(1001), /ERR.*reviews_comment_length/],
  ["10 characters", "a".repeat(10), /^ok:1$/],
  ["1000 characters", "ع".repeat(1000), /^ok:1$/],
]) {
  await cleanUp();
  await checkSql(name, author, review(author, 1, { comment }), expected);
}
await checkSql(
  "editing has the same rule",
  author,
  "update public.reviews set comment = 'short'",
  /ERR.*reviews_comment_length/,
);

section("Rating");
for (const rating of [0, 6, "null"]) {
  await checkSql(String(rating), author, review(author, 2, { rating }), /ERR.*(check|not-null)/);
}

section("Reply");
for (const [reply, expected] of [
  ["", /ERR.*reply_length/],
  ["  ", /ERR.*reply_length/],
  ["a".repeat(1001), /ERR.*reply_length/],
  ["a".repeat(1000), /^ok:1$/],
  ["Thank you", /^ok:1$/],
]) {
  await checkSql(
    `${reply.length} characters`,
    owner,
    `update public.reviews set vendor_reply = '${reply}'`,
    expected,
  );
}

// ---------------------------------------------------------------------------
section("Times");
await cleanUp();
await as(
  author,
  review(author, 1, { columns: ", created_at, edited_at", values: `, ${ago(48)}, now()` }),
);
await checkSql(
  "authors do not choose them",
  anon,
  `select edited_at, created_at > ${ago(1)} as is_new from public.reviews`,
  /"edited_at":null,"is_new":true/,
);
await as(owner, "update public.reviews set vendor_reply = 'Thank you', edited_at = now()");
const edited = "select edited_at is not null as edited from public.reviews";
await checkSql("a reply is not an edit", anon, edited, /"edited":false/);
await as(author, `update public.reviews set rating = 5, comment = '${good}'`);
await checkSql("nor is saving without a change", anon, edited, /"edited":false/);
await as(author, "update public.reviews set rating = 3");
await checkSql("a new rating is", anon, edited, /"edited":true/);
await as(author, "update public.reviews set edited_at = null");
await checkSql("which authors cannot hide", anon, edited, /"edited":true/);
await cleanUp();
await as(author, review(author, 1));
await as(author, "update public.reviews set comment = 'Another comment'");
await checkSql("a new comment is an edit", anon, edited, /"edited":true/);
await checkSql(
  "a review cannot be moved back in time",
  author,
  `update public.reviews set created_at = ${ago(48)}`,
  /ERR a review cannot be reassigned/,
);

// ---------------------------------------------------------------------------
section("Review limit");
const tooMany = /ERR too many reviews/;
await cleanUp();
for (let number = 1; number <= 5; number++) {
  await checkSql(`review ${number}`, author, review(author, number), /^ok:1$/);
}
await checkSql("review 6 is refused", author, review(author, 6), tooMany);
await checkSql(
  "whatever its time is said to be",
  author,
  review(author, 6, { columns: ", created_at", values: `, ${ago(48)}` }),
  tooMany,
);
await as(author, `delete from public.reviews where vendor_id = '${vendorId(1)}'`);
await checkSql("deleting one makes no room", author, review(author, 1), tooMany);
await checkSql(
  "others can still be edited",
  author,
  `update public.reviews set rating = 4 where author_id = '${author.id}'`,
  /^ok:4$/,
);
await checkSql("another user is not affected", second, review(second, 1), /^ok:1$/);
await checkSql(
  "several at once are counted too",
  second,
  `insert into public.reviews (vendor_id, author_id, rating, comment)
   select id, '${second.id}', 5, '${good}' from public.vendors where slug <> 'v1' limit 5`,
  tooMany,
);
await checkSql("the server has no limit", server, review(author, 6), /^ok:1$/);
await as(
  superuser,
  `update public.review_log set created_at = ${ago(23.9)} where author_id = '${author.id}'`,
);
await checkSql("just within 24 hours", author, review(author, 7), tooMany);
await as(
  superuser,
  `update public.review_log set created_at = ${ago(24.1)}
   where id = (select min(id) from public.review_log where author_id = '${author.id}')`,
);
await checkSql("after 24 hours there is room for one", author, review(author, 7), /^ok:1$/);
await checkSql("and no more", author, review(author, 8), tooMany);

await cleanUp();
for (let number = 1; number <= 4; number++) await as(author, review(author, number));
await checkSql("a repeated review is refused", author, review(author, 1), /ERR duplicate/);
await checkSql(
  "updating by upsert is not a new review",
  author,
  `${review(author, 1)} on conflict (vendor_id, author_id) do update set rating = 2`,
  /^ok:1$/,
);
await checkSql("neither of which count", author, review(author, 5), /^ok:1$/);
await checkSql("one's own vendor is refused", owner, review(owner, 5), /ERR vendor owners/);

for (const [who, actor] of [
  ["anon", anon],
  ["user", author],
]) {
  for (const sql of [
    "select * from public.review_log",
    "delete from public.review_log",
    `update public.review_log set created_at = ${ago(48)}`,
  ]) {
    await checkSql(`the log is closed: ${who}, ${sql.split(" ")[0]}`, actor, sql, /ERR permission/);
  }
}

// ---------------------------------------------------------------------------
section("Reports");
const report = (
  number,
  { by = reporter, type = "vendor", reason = "spam", columns = "", values = "" } = {},
) =>
  `insert into public.reports (target_type, target_id, reason, reporter_id${columns})
   values ('${type}', '${vendorId(number)}', '${reason}', '${by.id}'${values})`;
const clearReports = () => db.exec("delete from public.reports");

for (const reason of ["spam", "fake", "offensive", "wrong_info", "other"]) {
  await clearReports();
  await checkSql(`reason ${reason}`, reporter, report(1, { reason }), /^ok:1$/);
}
await clearReports();
for (const reason of ["", "boring"]) {
  await checkSql(`reason "${reason}" is refused`, reporter, report(1, { reason }), /ERR.*enum/);
}
const details = (length) => ({ columns: ", details", values: `, '${"ع".repeat(length)}'` });
await checkSql("details of 501 characters", reporter, report(1, details(501)), /ERR.*check/);
await checkSql("details of 500 characters", reporter, report(1, details(500)), /^ok:1$/);

await checkSql("a second open report is refused", reporter, report(1), /ERR duplicate/);
await checkSql("for any reason", reporter, report(1, { reason: "fake" }), /ERR duplicate/);
await checkSql("another target", reporter, report(2), /^ok:1$/);
await checkSql("the same id as a review", reporter, report(1, { type: "review" }), /^ok:1$/);
await checkSql("another user", second, report(1, { by: second }), /^ok:1$/);
await checkSql(
  "users cannot resolve it themselves",
  reporter,
  "update public.reports set status = 'resolved'",
  /^ok:0$/,
);
await checkSql("nor delete it", reporter, "delete from public.reports", /^ok:0$/);
await checkSql(
  "nor send a resolved one",
  reporter,
  report(3, { columns: ", status", values: ", 'resolved'" }),
  /ERR.*row-level/,
);
await as(admin, "update public.reports set status = 'resolved'");
await checkSql("once resolved, it can be sent again", reporter, report(1), /^ok:1$/);
await checkSql("anon cannot report", anon, report(4), /ERR permission/);

section("Report limit");
await clearReports();
for (let number = 1; number <= 10; number++) {
  await checkSql(`report ${number}`, reporter, report(number), /^ok:1$/);
}
const tooManyReports = /ERR too many reports/;
await checkSql("report 11 is refused", reporter, report(11), tooManyReports);
await checkSql(
  "whatever its time is said to be",
  reporter,
  report(11, { columns: ", created_at", values: `, ${ago(48)}` }),
  tooManyReports,
);
await as(admin, "update public.reports set status = 'resolved'");
await checkSql("resolved ones count too", reporter, report(11), tooManyReports);
await checkSql("another user is not affected", second, report(1, { by: second }), /^ok:1$/);
await as(
  superuser,
  `update public.reports set created_at = ${ago(24.1)}
   where reporter_id = '${reporter.id}' and target_id = '${vendorId(1)}'`,
);
await checkSql("after 24 hours there is room for one", reporter, report(11), /^ok:1$/);
await checkSql("and no more", reporter, report(12), tooManyReports);

// ---------------------------------------------------------------------------
section("Ratings");
await cleanUp();
await as(author, review(author, 1, { rating: 5 }));
await as(second, review(second, 1, { rating: 4 }));
await as(third, review(third, 1, { rating: 1 }));
await as(author, review(author, 2, { rating: 4 }));
const ratings = (...numbers) =>
  `select vendor_id, average::float8, review_count, stars from public.get_vendor_ratings(
     array[${numbers.map((number) => `'${vendorId(number)}'`)}]::uuid[])`;
const searchOf = (number) =>
  `select rating::float8, review_count
   from public.search_vendors(city_slug => 'nasiriyah', max_results => 100)
   where slug = 'v${number}'`;
const everyone = [
  ["anon", anon],
  ["an author", author],
  ["the owner", owner],
  ["an admin", admin],
];
for (const [who, actor] of everyone) {
  await checkSql(
    `average, count and distribution: ${who}`,
    actor,
    ratings(1),
    /"average":3.3,"review_count":3,"stars":\[1,0,0,1,1\]/,
  );
  await checkSql(`in search: ${who}`, actor, searchOf(1), /"rating":3.3,"review_count":3/);
}
await checkSql("without reviews", anon, ratings(3), /^ok:0$/);
await checkSql("without reviews, in search", anon, searchOf(3), /"rating":null,"review_count":0/);
await checkSql("no vendors", anon, ratings(), /^ok:0$/);
await checkSql("null", anon, "select * from public.get_vendor_ratings(null)", /^ok:0$/);
const several = await rowsOf(ratings(1, 2, 2, 3));
test("Ratings: several vendors, each once", () =>
  assert.deepEqual(several.map(({ vendor_id, review_count }) => [vendor_id, review_count]).sort(), [
    [vendorId(1), 3],
    [vendorId(2), 1],
  ]));

const ban = (who, isBanned) =>
  as(admin, `update public.profiles set is_banned = ${isBanned}, banned_reason = 'abuse' where id = '${who.id}'`);

section("Ratings without banned users");
await ban(third, true);
for (const [who, actor] of [...everyone, ["the banned user", third]]) {
  await checkSql(
    `their review does not count: ${who}`,
    actor,
    ratings(1),
    /"average":4.5,"review_count":2,"stars":\[0,0,0,1,1\]/,
  );
  await checkSql(`nor in search: ${who}`, actor, searchOf(1), /"rating":4.5,"review_count":2/);
}
await ban(author, true);
await checkSql("with no other review, there is no rating", anon, ratings(2), /^ok:0$/);
await checkSql("nor in search", anon, searchOf(2), /"rating":null,"review_count":0/);
await ban(author, false);
await ban(third, false);
await checkSql("it counts again after the ban", anon, ratings(1), /"average":3.3,"review_count":3/);

section("Ratings of hidden vendors");
const setVendor = (actor, change) =>
  as(actor, `update public.vendors set ${change} where id = '${vendorId(1)}'`);
for (const [state, hide, show] of [
  [
    "paused",
    () => setVendor(owner, "is_active = false"),
    () => setVendor(owner, "is_active = true"),
  ],
  [
    "suspended",
    () => setVendor(admin, "is_suspended = true, suspended_reason = 'spam'"),
    () => setVendor(admin, "is_suspended = false"),
  ],
  ["owner banned", () => ban(owner, true), () => ban(owner, false)],
]) {
  await hide();
  for (const [who, actor] of everyone) {
    await checkSql(`${state}: ${who}`, actor, ratings(1), /^ok:0$/);
    await checkSql(`${state}, in search: ${who}`, actor, searchOf(1), /^ok:0$/);
  }
  await show();
  await checkSql(`no longer ${state}`, anon, ratings(1), /"review_count":3/);
}

// ---------------------------------------------------------------------------
section("Search by rating");
await cleanUp();
await as(author, review(author, 1, { rating: 4 }));
await as(author, review(author, 2, { rating: 5 }));
await as(author, review(author, 3, { rating: 4 }));
await as(second, review(second, 3, { rating: 4 }));
await as(author, review(author, 4, { rating: 3 }));
await as(second, review(second, 4, { rating: 4 }));
const found = async (args) =>
  (await rowsOf(`select slug from public.search_vendors(city_slug => 'nasiriyah', ${args})`))
    .map(({ slug }) => slug)
    .join(" ");
const highest = await found("sort_by => 'rating', max_results => 4");
check("the highest first, then the most reviews", highest === "v2 v3 v1 v4", highest);
const all = await found("sort_by => 'rating', max_results => 100");
check("those without reviews are last, not left out", all.split(" ").length === 12, all);
const four = await found("sort_by => 'rating', min_rating => 4");
check("4 stars and up", four === "v2 v3 v1", four);
