// Deleting one's own account, and the profiles of people who sign up with Google.
import { anon, createDatabase, createHelpers, server, superuser, user } from "./database.mjs";

const db = await createDatabase();
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

const person = (number) => user(`00000000-0000-0000-0000-${String(number).padStart(12, "0")}`);
const people = [1, 2, 3, 4, 5, 6, 7].map(person);
const [owner, author, admin, secondAdmin, banned, suspended, bystander] = people;
for (const { id } of people) await db.exec(`insert into auth.users (id) values ('${id}')`);

const vendorId = (number) => `11111111-1111-1111-1111-${String(number).padStart(12, "0")}`;
const photo = `${vendorId(1)}/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.webp`;
const otherPhoto = `${vendorId(3)}/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.webp`;
for (const [number, { id }] of [[1, owner], [2, suspended], [3, bystander]]) {
  await db.exec(`
    insert into public.vendors (id, owner_id, business_name) values ('${vendorId(number)}', '${id}', 'Shop ${number}');
    insert into public.vendor_contacts (vendor_id, phone) values ('${vendorId(number)}', '+9647701234567');
    insert into public.vendor_packages (vendor_id, title_en) values ('${vendorId(number)}', 'Package');
    insert into public.vendor_categories (vendor_id, category_id)
      select '${vendorId(number)}', id from public.categories where slug = 'decoration'`);
}
await db.exec(`
  insert into storage.objects (bucket_id, name) values ('vendor-images', '${photo}'), ('vendor-images', '${otherPhoto}');
  insert into public.reviews (vendor_id, author_id, rating, comment) values
    ('${vendorId(1)}', '${author.id}', 5, 'About the owner'),
    ('${vendorId(3)}', '${author.id}', 5, 'About the bystander'),
    ('${vendorId(3)}', '${owner.id}', 4, 'Written by the owner');
  insert into public.review_log (author_id) values ('${owner.id}');
  insert into public.reports (target_type, target_id, reason, reporter_id)
    values ('vendor', '${vendorId(3)}', 'spam', '${owner.id}');
  update public.profiles set role = 'admin' where id = '${admin.id}';
  update public.profiles set is_banned = true where id = '${banned.id}';
  update public.vendors set is_suspended = true where id = '${vendorId(2)}'`);

const checkCall = "select public.check_account_deletion()";
const deleteCall = "select public.delete_own_account()";
const count = async (table, where) =>
  Number((await rowsOf(`select count(*) from ${table} where ${where}`))[0].count);
const exists = async ({ id }) => (await count("auth.users", `id = '${id}'`)) === 1;

// ---------------------------------------------------------------------------
section("Who may not");
for (const sql of [checkCall, deleteCall]) {
  await checkSql("visitors", anon, sql, /ERR permission denied/);
  await checkSql("the server", server, sql, /ERR permission denied/);
  await checkSql("without a user", user(""), sql, /ERR not signed in/);
  await checkSql("banned users", banned, sql, /ERR blocked users/);
  await checkSql("owners of a suspended listing", suspended, sql, /ERR blocked users/);
  await checkSql("the last admin", admin, sql, /ERR there has to be an admin/);
}
await db.exec(`update public.profiles set role = 'admin' where id = '${banned.id}'`);
await checkSql("a banned admin is not another one", admin, deleteCall, /ERR there has to be an admin/);
for (const actor of [banned, suspended, admin]) await check("nobody is gone", await exists(actor));
await checkSql(
  "nor can users delete their profile or somebody's account directly",
  owner,
  `delete from public.profiles where id = '${owner.id}'`,
  /^ok:0$/,
);
await checkSql("auth.users", owner, "delete from auth.users", /ERR permission denied/);

// ---------------------------------------------------------------------------
section("Photos come first");
await checkSql("the check does not mind them", owner, checkCall, /^\[/);
await checkSql("the deletion does", owner, deleteCall, /ERR the photos have to be deleted first/);
await check("nothing is gone", (await exists(owner)) && (await count("public.vendors", "true")) === 3);
// Like the Storage service does it, for a user who may.
await checkSql(
  "the owner may delete the files",
  owner,
  `delete from storage.objects where bucket_id = 'vendor-images'`,
  /^ok:1$/,
);

// ---------------------------------------------------------------------------
section("Deletion");
await as(owner, deleteCall);
await check("the user is gone", !(await exists(owner)));
for (const [table, where] of [
  ["public.profiles", `id = '${owner.id}'`],
  ["public.vendors", `owner_id = '${owner.id}'`],
  ["public.vendor_contacts", `vendor_id = '${vendorId(1)}'`],
  ["public.vendor_packages", `vendor_id = '${vendorId(1)}'`],
  ["public.vendor_categories", `vendor_id = '${vendorId(1)}'`],
  ["public.vendor_images", `vendor_id = '${vendorId(1)}'`],
  ["storage.objects", `name like '${vendorId(1)}/%'`],
  ["public.reviews", `author_id = '${owner.id}' or vendor_id = '${vendorId(1)}'`],
  ["public.review_log", `author_id = '${owner.id}'`],
]) {
  const left = await count(table, where);
  await check(`nothing is left in ${table}`, left === 0, left);
}
await check(
  "a report is kept without its sender",
  (await count("public.reports", "reporter_id is null")) === 1,
);
for (const [name, table, where] of [
  ["users", "auth.users", "true"],
  ["profiles", "public.profiles", "true"],
]) {
  await check(`all the other ${name} are still there`, (await count(table, where)) === people.length - 1);
}
await check(
  "so is what belongs to them",
  (await count("public.vendors", "true")) === 2 &&
    (await count("public.vendor_contacts", "true")) === 2 &&
    (await count("public.vendor_images", "true")) === 1 &&
    (await count("storage.objects", "true")) === 1 &&
    (await count("public.reviews", `author_id = '${author.id}'`)) === 1,
);
await checkSql("again, with the token that is still valid", owner, deleteCall, /^\[/);
await checkSql(
  "which cannot make a new listing",
  owner,
  `insert into public.vendors (owner_id, business_name) values ('${owner.id}', 'Again')`,
  /ERR.*foreign key/,
);
await checkSql(
  "nor upload",
  superuser,
  `insert into storage.objects (bucket_id, name) values ('vendor-images', '${photo}')`,
  /ERR images cannot be uploaded/,
);

await as(author, deleteCall);
await check("a customer can too", !(await exists(author)));
await check("and their reviews go", (await count("public.reviews", "true")) === 0);

await db.exec(`update public.profiles set role = 'admin' where id = '${secondAdmin.id}'`);
await as(admin, deleteCall);
await check("an admin can, if there is another", !(await exists(admin)));
await checkSql("who is then the last", secondAdmin, deleteCall, /ERR there has to be an admin/);

// ---------------------------------------------------------------------------
section("Signing up with Google");
const googleUser = person(8);
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${googleUser.id}', 'real.name@gmail.com',
  '{"full_name": "Real Name", "avatar_url": "https://example.com/a.png", "role": "admin"}')`);
await checkSql(
  "gives the same profile as with an email address",
  googleUser,
  "select display_name, role, is_banned from public.profiles",
  /^\[\{"display_name":null,"role":"customer","is_banned":false\}\]$/,
);
