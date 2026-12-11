// Vendor slugs, the image bucket, its policies and the limit of 12 images.
// What the Storage service itself does cannot be tested here.
import { anon, createDatabase, createHelpers, server, superuser, user } from "./database.mjs";

const admin = user("00000000-0000-0000-0000-00000000000c");
const newUser = user("00000000-0000-0000-0000-0000000000a1");
const owner = user("00000000-0000-0000-0000-00000000d001");
const otherOwner = user("00000000-0000-0000-0000-00000000d002");
const earlyOwnerId = "00000000-0000-0000-0000-0000000000fe";

// Vendors that exist before slugs do.
const addEarlyVendors = (db) =>
  db.exec(
    `insert into auth.users(id) values('${earlyOwnerId}'); insert into public.vendors(owner_id,business_name) select '${earlyOwnerId}',n from unnest(array['عزيمة','عزيمة','','!!!']) n`,
  );
const db = await createDatabase({
  beforeMigration: { "20261210200000_vendor_images.sql": addEarlyVendors },
});
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

const backfilledSlugs = (await rowsOf("select slug from public.vendors")).map((r) => r.slug);
await db.exec(
  `insert into auth.users(id) values('${admin.id}'),('${newUser.id}'); update public.profiles set role='admin' where id='${admin.id}'`,
);

section("Slugs");
await check(
  "backfill gives every existing vendor a unique slug",
  new Set(backfilledSlugs).size === 4 &&
    backfilledSlugs.every((x) => /^(azyma-)?[0-9a-f]{8}$/.test(x)),
  backfilledSlugs,
);
await check(
  "slug column is not null",
  (
    await rowsOf(
      "select attnotnull n from pg_attribute where attrelid='public.vendors'::regclass and attname='slug'",
    )
  )[0].n,
);
for (const [i, o] of [
  ["عزيمة", "azyma"],
  ["حلويات أم علي", "hlwyat-am-aly"],
  ["Café Zoë", "cafe-zoe"],
  ["شُغْل خَاص", "shghl-khas"],
  ["كعــك", "kak"],
  ["قاعة ٢٤", "qaaa-24"],
  ["چێشتی کوردی", "cheshty-kwrdy"],
  ["ﻻ", "la"],
  ["🎂🎉", ""],
  ["", ""],
  ["日本", ""],
  ["  --Sweets & Cakes!!--  ", "sweets-cakes"],
  ["../../etc/passwd?x=1#<b>", "etc-passwd-x-1-b"],
  ["admin", "admin"],
  ["x".repeat(200), "x".repeat(40)],
  ["a".repeat(39) + " bcd", "a".repeat(39)],
]) {
  const r = (await db.query("select public.latinize($1) v", [i])).rows[0].v;
  await check("latinize " + JSON.stringify(i.slice(0, 24)) + " -> " + o.slice(0, 20), r === o, r);
}
const vendorId = "22222222-2222-2222-2222-222222222221",
  otherVendorId = "22222222-2222-2222-2222-222222222222",
  thirdVendorId = "22222222-2222-2222-2222-222222222223";
await db.exec(`insert into auth.users(id) values('${owner.id}'),('${otherOwner.id}')`);
const insertVendor = (id, o, nm, x = "") =>
  `insert into public.vendors(id,owner_id,business_name${x ? ",slug" : ""}) values('${id}','${o}','${nm}'${x})`;
await checkSql(
  "owner inserts without slug",
  owner,
  insertVendor(vendorId, owner.id, "ورد"),
  /ok:1/,
);
await checkSql(
  "slug generated",
  anon,
  `select slug from public.vendors where id='${vendorId}'`,
  /"wrd-[0-9a-f]{8}"/,
);
await checkSql(
  "owner inserting a chosen slug",
  otherOwner,
  insertVendor(otherVendorId, otherOwner.id, "Roses", ",'admin'"),
  /ok:1/,
);
await checkSql(
  "chosen slug replaced",
  anon,
  `select slug from public.vendors where id='${otherVendorId}'`,
  /"roses-[0-9a-f]{8}"/,
);
await checkSql(
  "trusted server context may choose",
  server,
  insertVendor(thirdVendorId, otherOwner.id, "Roses", ",'my-slug'"),
  /ok:1/,
);
await checkSql(
  "trusted choice kept",
  server,
  `select slug from public.vendors where id='${thirdVendorId}'`,
  /"my-slug"/,
);
await checkSql(
  "duplicate slug refused",
  server,
  `update public.vendors set slug='my-slug' where id='${otherVendorId}'`,
  /ERR duplicate/,
);
await checkSql(
  "owner cannot change slug",
  owner,
  `update public.vendors set slug='nice' where id='${vendorId}'`,
  /ERR only admins can change a slug/,
);
await checkSql(
  "owner cannot null slug",
  owner,
  `update public.vendors set slug=null where id='${vendorId}'`,
  /ERR only admins/,
);
await checkSql(
  "owner cannot change slug by upsert",
  owner,
  insertVendor(vendorId, owner.id, "z") + " on conflict (id) do update set slug='nice'",
  /ERR one listing per user/,
);
await checkSql(
  "other user cannot change slug",
  otherOwner,
  `update public.vendors set slug='nice' where id='${vendorId}'`,
  /^ok:0$/,
);
const slugBefore = (await rowsOf(`select slug from public.vendors where id='${vendorId}'`))[0].slug;
await checkSql(
  "owner renames business",
  owner,
  `update public.vendors set business_name='جديد' where id='${vendorId}'`,
  /ok:1/,
);
await check(
  "rename keeps slug",
  (await rowsOf(`select slug from public.vendors where id='${vendorId}'`))[0].slug === slugBefore,
);
await checkSql(
  "saving the same slug is allowed",
  owner,
  `update public.vendors set slug='${slugBefore}' where id='${vendorId}'`,
  /ok:1/,
);
await checkSql(
  "admin changes slug",
  admin,
  `update public.vendors set slug='by-admin' where id='${vendorId}'`,
  /ok:1/,
);
for (const x of ["Bad", "a b", "a--b", "-a", "a-", "", "a/b", "عزيمة", "x".repeat(61)])
  await checkSql(
    "format refuses " + JSON.stringify(x.slice(0, 10)),
    admin,
    `update public.vendors set slug='${x}' where id='${vendorId}'`,
    /ERR.*vendors_slug_format/,
  );
await checkSql(
  "200 vendors with the same name",
  server,
  `insert into public.vendors(owner_id,business_name) select '${owner.id}','same' from generate_series(1,200)`,
  /ok:200/,
);
await check(
  "200 distinct slugs",
  (
    await rowsOf(
      "select count(distinct slug)::int n from public.vendors where business_name='same'",
    )
  )[0].n === 200,
);
for (const f of ["latinize('x')", "generate_vendor_slug('x')"])
  await checkSql("not callable: " + f, owner, `select public.${f}`, /ERR permission/);

section("Bucket and paths");
await check(
  "bucket settings",
  JSON.stringify(
    await rowsOf(
      "select public,file_size_limit::int s,allowed_mime_types m from storage.buckets where id='vendor-images'",
    ),
  ) === '[{"public":true,"s":2097152,"m":["image/webp","image/jpeg"]}]',
);
await db.exec("insert into storage.buckets(id,name) values('other','other')");
const fileId = (i) => "aaaaaaaa-0000-0000-0000-" + String(i).padStart(12, "0");
const imagePath = (v, i, e = "webp") => `${v}/${fileId(i)}.${e}`;
const upload = (path, b = "vendor-images") =>
  `insert into storage.objects(bucket_id,name) values('${b}','${path}')`;
const removeFile = (path) => `delete from storage.objects where name='${path}'`;
const imageRows = (v) =>
  rowsOf(
    `select storage_path p,sort_order s from public.vendor_images where vendor_id='${v}' order by sort_order`,
  );
await checkSql("owner uploads webp", owner, upload(imagePath(vendorId, 1)), /ok:1/);
await checkSql("owner uploads jpg", owner, upload(imagePath(vendorId, 2, "jpg")), /ok:1/);
await check(
  "rows created in order",
  JSON.stringify(await imageRows(vendorId)) ===
    JSON.stringify([
      { p: imagePath(vendorId, 1), s: 0 },
      { p: imagePath(vendorId, 2, "jpg"), s: 1 },
    ]),
  await imageRows(vendorId),
);
const bad = {
  "no folder": fileId(3) + ".webp",
  png: imagePath(vendorId, 3, "png"),
  svg: imagePath(vendorId, 3, "svg"),
  jpeg: imagePath(vendorId, 3, "jpeg"),
  "no extension": vendorId + "/" + fileId(3),
  "double extension": imagePath(vendorId, 3) + ".html",
  "not a uuid": vendorId + "/photo.webp",
  nested: vendorId + "/x/" + fileId(3) + ".webp",
  "leading slash": "/" + imagePath(vendorId, 3),
  traversal: vendorId + "/../" + imagePath(otherVendorId, 3),
  "upper case": imagePath(vendorId, 3).toUpperCase(),
  "trailing newline": imagePath(vendorId, 3) + "\n",
  empty: "",
  "unknown vendor": imagePath(fileId(9), 3),
};
for (const [k, x] of Object.entries(bad)) {
  await checkSql("owner, bad path refused: " + k, owner, upload(x), /ERR.*row-level/);
  await checkSql("elevated insert, bad path refused: " + k, server, upload(x), /ERR images cannot/);
}
await checkSql(
  "other vendor folder refused",
  otherOwner,
  upload(imagePath(vendorId, 3)),
  /ERR.*row-level/,
);
await checkSql(
  "user without a vendor cannot upload",
  newUser,
  upload(imagePath(vendorId, 3)),
  /ERR.*row-level/,
);
await checkSql(
  "anon upload refused",
  anon,
  upload(imagePath(vendorId, 3)),
  /ERR.*(row-level|permission)/,
);
await checkSql(
  "other bucket refused",
  owner,
  upload(imagePath(vendorId, 3), "other"),
  /ERR.*row-level/,
);
await checkSql(
  "other buckets unaffected by the triggers",
  server,
  upload("anything.txt", "other"),
  /ok:1/,
);
await check("no row from another bucket", (await imageRows(vendorId)).length === 2);
await checkSql("duplicate path refused", owner, upload(imagePath(vendorId, 1)), /ERR duplicate/);
await checkSql(
  "owner cannot rename/replace a file",
  owner,
  `update storage.objects set name='${imagePath(vendorId, 50)}' where name='${imagePath(vendorId, 1)}'`,
  /^ok:0$/,
);
const countFiles =
  "select count(*)::int n from storage.objects where bucket_id='vendor-images' and name like '" +
  vendorId +
  "%'";
await checkSql("owner lists own files", owner, countFiles, /"n":2/);
await checkSql("other user cannot list", otherOwner, countFiles, /"n":0/);
await checkSql("anon cannot list", anon, countFiles, /"n":0|ERR/);
await checkSql("admin lists", admin, countFiles, /"n":2/);

section("Image rows");
await checkSql(
  "owner cannot insert a row",
  owner,
  `insert into public.vendor_images(vendor_id,storage_path) values('${vendorId}','${imagePath(vendorId, 3)}')`,
  /ERR permission/,
);
await checkSql(
  "owner cannot delete only the row",
  owner,
  `delete from public.vendor_images where vendor_id='${vendorId}'`,
  /ERR permission/,
);
await checkSql(
  "owner cannot repoint a row",
  owner,
  `update public.vendor_images set storage_path='${imagePath(vendorId, 3)}'`,
  /ERR permission/,
);
await checkSql(
  "owner cannot move a row to another vendor",
  owner,
  `update public.vendor_images set vendor_id='${otherVendorId}'`,
  /ERR permission/,
);
const insertImageRow = (v, x) =>
  `insert into public.vendor_images(vendor_id,storage_path) values('${v}','${x}')`;
await checkSql(
  "server: row without file refused",
  server,
  insertImageRow(vendorId, imagePath(vendorId, 77)),
  /ERR the image file does not exist/,
);
await checkSql(
  "server: row of another folder refused",
  server,
  insertImageRow(otherVendorId, imagePath(vendorId, 1)),
  /ERR.*(own_folder|duplicate)/,
);
await checkSql(
  "server: adds the same path to another bucket",
  server,
  upload(imagePath(vendorId, 78), "other"),
  /ok:1/,
);
await checkSql(
  "server: row for a file in another bucket refused",
  server,
  insertImageRow(vendorId, imagePath(vendorId, 78)),
  /ERR the image file/,
);
await checkSql(
  "server: repointing to missing file refused",
  server,
  `update public.vendor_images set storage_path='${imagePath(vendorId, 79)}' where storage_path='${imagePath(vendorId, 1)}'`,
  /ERR the image file/,
);
await checkSql(
  "public reads rows",
  anon,
  `select count(*)::int n from public.vendor_images where vendor_id='${vendorId}'`,
  /"n":2/,
);

section("Reorder");
const reorder = (a) =>
  `select public.reorder_vendor_images(array[${a.map((x) => `'${x}'`)}]::text[])`;
await checkSql(
  "owner reorders",
  owner,
  reorder([imagePath(vendorId, 2, "jpg"), imagePath(vendorId, 1)]),
  /reorder/,
);
await check(
  "new order",
  JSON.stringify((await imageRows(vendorId)).map((x) => x.p)) ===
    JSON.stringify([imagePath(vendorId, 2, "jpg"), imagePath(vendorId, 1)]),
  await imageRows(vendorId),
);
await checkSql(
  "other user reorder runs",
  otherOwner,
  reorder([imagePath(vendorId, 1), imagePath(vendorId, 2, "jpg")]),
  /reorder/,
);
await check(
  "reorder by another user changes nothing",
  (await imageRows(vendorId))[0].p === imagePath(vendorId, 2, "jpg"),
);
await checkSql("anon cannot reorder", anon, reorder([imagePath(vendorId, 1)]), /ERR permission/);
await checkSql("reordering unknown paths is harmless", owner, reorder(["x"]), /reorder/);
await checkSql("reordering nothing is harmless", owner, reorder([]), /reorder/);

section("Limit of 12");
for (let i = 3; i <= 11; i++) await as(owner, upload(imagePath(vendorId, i)));
await checkSql("12th image accepted", owner, upload(imagePath(vendorId, 12)), /ok:1/);
await check(
  "exactly 12 rows, unique order",
  (await imageRows(vendorId)).length === 12 &&
    new Set((await imageRows(vendorId)).map((x) => x.s)).size === 12,
);
await checkSql(
  "13th refused: owner",
  owner,
  upload(imagePath(vendorId, 13)),
  /ERR vendor_image_limit_reached/,
);
await checkSql(
  "13th refused: elevated insert",
  server,
  upload(imagePath(vendorId, 13)),
  /ERR vendor_image_limit_reached/,
);
await checkSql(
  "13th refused: superuser",
  superuser,
  upload(imagePath(vendorId, 13)),
  /ERR vendor_image_limit_reached/,
);
await check(
  "refused upload leaves no file",
  (
    await rowsOf(
      `select 1 from storage.objects where name='${imagePath(vendorId, 13)}' and bucket_id='vendor-images'`,
    )
  ).length === 0,
);
await checkSql(
  "another vendor has its own limit",
  otherOwner,
  upload(imagePath(otherVendorId, 1)),
  /ok:1/,
);
await checkSql(
  "bulk insert of 13 refused whole",
  otherOwner,
  `insert into storage.objects(bucket_id,name) select 'vendor-images','${thirdVendorId}/aaaaaaaa-0000-0000-0000-'||lpad(i::text,12,'0')||'.webp' from generate_series(1,13) i`,
  /ERR vendor_image_limit/,
);
await check(
  "no image of the refused bulk insert is kept",
  (await imageRows(thirdVendorId)).length === 0,
);
await checkSql("reorder works at the limit", owner, reorder([imagePath(vendorId, 12)]), /reorder/);
await checkSql("owner deletes one", owner, removeFile(imagePath(vendorId, 5)), /ok:1/);
await check("row removed with the file", (await imageRows(vendorId)).length === 11);
await checkSql("a place is free again", owner, upload(imagePath(vendorId, 13)), /ok:1/);
await checkSql(
  "upload refused when full again",
  owner,
  upload(imagePath(vendorId, 14)),
  /ERR vendor_image_limit/,
);

section("Deleting, suspension, bans");
await checkSql(
  "other user cannot delete",
  otherOwner,
  removeFile(imagePath(vendorId, 1)),
  /^ok:0$/,
);
await checkSql("anon cannot delete", anon, removeFile(imagePath(vendorId, 1)), /^ok:0$|ERR/);
await checkSql("admin deletes any", admin, removeFile(imagePath(vendorId, 1)), /ok:1/);
await checkSql(
  "admin cannot upload to another vendor",
  admin,
  upload(imagePath(vendorId, 1)),
  /ERR.*row-level/,
);
await as(admin, `update public.vendors set is_suspended=true,suspended_reason='spam' where id='${vendorId}'`);
await checkSql(
  "suspended: owner cannot upload",
  owner,
  upload(imagePath(vendorId, 20)),
  /ERR.*row-level/,
);
await checkSql(
  "suspended: late elevated insert refused (signed URL)",
  server,
  upload(imagePath(vendorId, 20)),
  /ERR images cannot/,
);
await checkSql(
  "suspended: rows hidden",
  anon,
  `select count(*)::int n from public.vendor_images where vendor_id='${vendorId}'`,
  /"n":0/,
);
await as(admin, `update public.vendors set is_suspended=false where id='${vendorId}'`);
await checkSql("unsuspended: upload works", owner, upload(imagePath(vendorId, 20)), /ok:1/);
await checkSql(
  "deleting an image to free a place",
  owner,
  removeFile(imagePath(vendorId, 20)),
  /ok:1/,
);
await as(admin, `update public.profiles set is_banned=true,banned_reason='abuse' where id='${owner.id}'`);
await checkSql(
  "banned: owner cannot upload",
  owner,
  upload(imagePath(vendorId, 21)),
  /ERR.*row-level/,
);
await checkSql(
  "banned: late elevated insert refused",
  server,
  upload(imagePath(vendorId, 21)),
  /ERR images cannot/,
);
await as(admin, `update public.profiles set is_banned=false where id='${owner.id}'`);
await checkSql("unbanned: upload works", owner, upload(imagePath(vendorId, 21)), /ok:1/);
await checkSql(
  "owner pauses their vendor",
  owner,
  `update public.vendors set is_active=false where id='${otherVendorId}' or id='${vendorId}'`,
  /ok:1/,
);
await checkSql("paused: deleting an image", owner, removeFile(imagePath(vendorId, 21)), /ok:1/);
await checkSql("paused: upload works", owner, upload(imagePath(vendorId, 22)), /ok:1/);
await checkSql(
  "owner cannot delete a vendor with images",
  owner,
  `delete from public.vendors where id='${vendorId}'`,
  /ERR the photos have to be deleted first/,
);
await checkSql(
  "the server can, by mistake",
  server,
  `delete from public.vendors where id='${vendorId}'`,
  /ok:1/,
);
await check("rows gone with the vendor", (await imageRows(vendorId)).length === 0);
await checkSql(
  "files of a deleted vendor: former owner cannot delete",
  owner,
  removeFile(imagePath(vendorId, 22)),
  /^ok:0$/,
);
await checkSql(
  "files of a deleted vendor: admin can",
  admin,
  `delete from storage.objects where name like '${vendorId}/%'`,
  /ok:12/,
);
