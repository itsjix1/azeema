// Deleting a listing, and the limits on what owners write through the API.
import { anon, createDatabase, createHelpers, server, superuser, user } from "./database.mjs";

const db = await createDatabase();
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

const person = (number) => user(`00000000-0000-0000-0000-${String(number).padStart(12, "0")}`);
const people = [1, 2, 3, 4, 5, 6].map(person);
const [owner, suspended, banned, admin, other, bannedNew] = people;
for (const { id } of people) await db.exec(`insert into auth.users (id) values ('${id}')`);

const vendorId = (number) => `11111111-1111-1111-1111-${String(number).padStart(12, "0")}`;
const photo = (number) => `${vendorId(number)}/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp`;
const addFile = (number) =>
  `insert into storage.objects (bucket_id, name) values ('vendor-images', '${photo(number)}')`;
const removeFile = (number) => `delete from storage.objects where name = '${photo(number)}'`;
for (const [number, { id }] of [[1, owner], [2, suspended], [3, banned], [4, other]]) {
  await db.exec(`
    insert into public.vendors (id, owner_id, business_name) values ('${vendorId(number)}', '${id}', 'Shop');
    insert into public.vendor_contacts (vendor_id, phone) values ('${vendorId(number)}', '+9647701234567');
    insert into public.reviews (vendor_id, author_id, rating, comment)
      values ('${vendorId(number)}', '${admin.id}', 5, 'A good comment');
    ${addFile(number)}`);
}
await db.exec(`
  update public.profiles set role = 'admin' where id = '${admin.id}';
  update public.profiles set is_banned = true where id in ('${banned.id}', '${bannedNew.id}');
  update public.vendors set is_suspended = true where id = '${vendorId(2)}'`);

const checkCall = (number) => `select public.check_listing_deletion('${vendorId(number)}')`;
const deleteCall = (number) => `select public.delete_own_listing('${vendorId(number)}')`;
const directly = (number) => `delete from public.vendors where id = '${vendorId(number)}'`;
const count = async (table, where) =>
  Number((await rowsOf(`select count(*) from ${table} where ${where}`))[0].count);

// ---------------------------------------------------------------------------
section("Who may not");
for (const call of [checkCall, deleteCall]) {
  await checkSql("visitors", anon, call(1), /ERR permission denied/);
  await checkSql("the server", server, call(1), /ERR permission denied/);
  await checkSql("without a user", user(""), call(1), /ERR not signed in/);
  await checkSql("other users", other, call(1), /ERR there is no such listing/);
  await checkSql("not even admins", admin, call(1), /ERR there is no such listing/);
  await checkSql("a suspended owner", suspended, call(2), /ERR blocked users/);
  await checkSql("a banned owner", banned, call(3), /ERR blocked users/);
}
await checkSql("directly: a suspended owner", suspended, directly(2), /^ok:0$/);
await checkSql("directly: a banned owner", banned, directly(3), /^ok:0$/);
await checkSql("directly: other users", other, directly(1), /^ok:0$/);
await check("nothing is gone", (await count("public.vendors", "true")) === 4);

// ---------------------------------------------------------------------------
section("Photos come first");
await checkSql("the check does not mind them", owner, checkCall(1), /^\[/);
await checkSql("the deletion does", owner, deleteCall(1), /ERR the photos have to be deleted first/);
await checkSql("also directly", owner, directly(1), /ERR the photos have to be deleted first/);
await checkSql("also by an admin", admin, directly(1), /ERR the photos have to be deleted first/);
await checkSql("the owner deletes the file", owner, removeFile(1), /^ok:1$/);

// ---------------------------------------------------------------------------
section("Deletion");
await as(owner, deleteCall(1));
for (const [table, where] of [
  ["public.vendors", `id = '${vendorId(1)}'`],
  ["public.vendor_contacts", `vendor_id = '${vendorId(1)}'`],
  ["public.reviews", `vendor_id = '${vendorId(1)}'`],
  ["public.vendor_images", `vendor_id = '${vendorId(1)}'`],
  ["storage.objects", `name like '${vendorId(1)}/%'`],
]) {
  await check(`nothing is left in ${table}`, (await count(table, where)) === 0);
}
await check("the account is kept", (await count("public.profiles", `id = '${owner.id}'`)) === 1);
await check("so are other listings", (await count("public.vendors", "true")) === 3);
await checkSql("again", owner, deleteCall(1), /ERR there is no such listing/);
await checkSql("a late upload fails", superuser, addFile(1), /ERR images cannot be uploaded/);
await checkSql(
  "a new listing can be made",
  owner,
  `insert into public.vendors (id, owner_id, business_name) values ('${vendorId(5)}', '${owner.id}', 'New')`,
  /^ok:1$/,
);
await checkSql("without photos, it can be deleted directly", owner, directly(5), /^ok:1$/);
await checkSql("maintenance is not restricted", superuser, directly(4), /^ok:1$/);

// ---------------------------------------------------------------------------
section("One listing per owner");
const insertFor = ({ id }) =>
  `insert into public.vendors (owner_id, business_name) values ('${id}', 'Another')`;
await checkSql("the first", other, insertFor(other), /^ok:1$/);
await checkSql("not a second", other, insertFor(other), /ERR one listing per user/);
await checkSql("a suspension cannot be escaped", suspended, insertFor(suspended), /ERR one listing/);
await checkSql("nor two at once", owner, `${insertFor(owner)}, ('${owner.id}', 'Third')`, /ERR one listing/);

await checkSql("nor a ban", bannedNew, insertFor(bannedNew), /ERR.*row-level/);

// ---------------------------------------------------------------------------
section("Limits on what is written");
const change = (column, sql) => `update public.vendors set ${column} = ${sql} where owner_id = '${other.id}'`;
for (const [column, length] of [["business_name", 80], ["bio_ar", 1000], ["bio_en", 1000], ["area_label", 80], ["price_note", 200]]) {
  await checkSql(`${column}: the longest`, other, change(column, `repeat('ع', ${length})`), /^ok:1$/);
  await checkSql(`${column}: longer`, other, change(column, `repeat('a', ${length + 1})`), /ERR.*vendors_lengths/);
}
await checkSql("a blank name", other, change("business_name", "'  '"), /ERR.*vendors_lengths/);
await checkSql("instagram", other, change("instagram", "'um.ali_1'"), /^ok:1$/);
await checkSql("instagram: an address", other, change("instagram", "'../x?y'"), /ERR.*vendors_lengths/);
await checkSql("no values", other, change("bio_ar", "null"), /^ok:1$/);
const insertContact = (phone) =>
  `insert into public.vendor_contacts (vendor_id, phone) select id, '${phone}' from public.vendors where owner_id = '${other.id}'`;
await checkSql("a phone number that is not one", other, insertContact("javascript:1"), /ERR.*vendor_contacts_numbers/);
await checkSql("a phone number", other, insertContact("+9647701234567"), /^ok:1$/);
await checkSql(
  "a package with a long title",
  other,
  `insert into public.vendor_packages (vendor_id, title_en) select id, repeat('a', 81) from public.vendors where owner_id = '${other.id}'`,
  /ERR.*vendor_packages_lengths/,
);
await checkSql(
  "a long display name",
  other,
  `update public.profiles set display_name = repeat('a', 51) where id = '${other.id}'`,
  /ERR.*profiles_lengths/,
);
