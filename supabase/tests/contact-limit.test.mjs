// The limit on how many phone numbers one IP address gets.
import { anon, createDatabase, createHelpers, server, user } from "./database.mjs";

const db = await createDatabase();
const { section, as, checkSql, check, rowsOf } = createHelpers(db);

const owner = user("00000000-0000-0000-0000-000000000001");
const vendorId = "11111111-1111-1111-1111-111111111111";
const hiddenId = "11111111-1111-1111-1111-111111111112";
await db.exec(`insert into auth.users (id) values ('${owner.id}')`);
for (const id of [vendorId, hiddenId]) {
  await db.exec(`
    insert into public.vendors (id, owner_id, business_name, is_active)
      values ('${id}', '${owner.id}', 'Shop', ${id === vendorId});
    insert into public.vendor_contacts (vendor_id, phone) values ('${id}', '+9647701234567')`);
}

/** Pretends that the next statements are requests with these headers. */
const from = (headers) =>
  db.query("select set_config('request.headers', $1, false)", [headers ? JSON.stringify(headers) : ""]);
const ip = (address) => ({ "cf-connecting-ip": address });
const reveal = `select * from public.get_vendor_contact('${vendorId}')`;
const revealTimes = (times) =>
  `select count(c.phone) n from generate_series(1, ${times}) i
   cross join lateral public.get_vendor_contact(case when i > 0 then '${vendorId}'::uuid end) c`;
const tooMany = /ERR too many contact details/;
const works = /\+9647701234567/;
const rowCount = async () =>
  Number((await rowsOf("select count(*) from private.contact_reveals"))[0].count);

// ---------------------------------------------------------------------------
section("The limit");
await from(ip("203.0.113.1"));
for (let i = 1; i <= 30; i++) await as(anon, reveal);
await checkSql("the 31st is refused", anon, reveal, tooMany);
await checkSql("also when signed in", owner, reveal, tooMany);
await check("refused ones are not counted", (await rowCount()) === 30);
await from(ip("203.0.113.2"));
await checkSql("another address is not affected", anon, reveal, works);
await checkSql(
  "a listing that is hidden reveals nothing",
  anon,
  `select * from public.get_vendor_contact('${hiddenId}')`,
  /^ok:0$/,
);
await check("and does not count", (await rowCount()) === 31);
await checkSql("many in one statement count too", anon, revealTimes(30), tooMany);

section("Where a request comes from");
await from({ "cf-connecting-ip": "203.0.113.1", "x-forwarded-for": "9.9.9.9" });
await checkSql("a forwarded address does not help", anon, reveal, tooMany);
await from({ "x-forwarded-for": "9.9.9.9, 203.0.113.1" });
await checkSql("nor does a made-up one in front", anon, reveal, tooMany);
await from(ip("2001:db8:1:2::1"));
await as(anon, revealTimes(30));
await from(ip("2001:db8:1:2:ffff::9"));
await checkSql("IPv6 addresses of one network share a limit", anon, reveal, tooMany);
await from(ip("2001:db8:1:3::1"));
await checkSql("those of another do not", anon, reveal, works);
await from({ host: "example.com" });
await as(anon, revealTimes(30));
await checkSql("requests without an address share one", anon, reveal, tooMany);
await from(ip("not an address"));
await checkSql("so do those with an invalid one", anon, reveal, tooMany);
await from(null);
await checkSql("what is not a request has no limit", server, revealTimes(31), /"n":31/);

// ---------------------------------------------------------------------------
section("What is stored");
const leaked = await rowsOf(
  "select 1 from private.contact_reveals where position('203.0.113'::bytea in ip_hash) > 0",
);
await check("no address", leaked.length === 0);
const stored = JSON.stringify(await rowsOf("select encode(ip_hash, 'hex') h from private.contact_reveals"));
await check(
  "the hash cannot be recomputed without the salt",
  !stored.includes((await rowsOf("select encode(sha256('203.0.113.1'::bytea), 'hex') h"))[0].h),
);
for (const actor of [anon, owner]) {
  for (const sql of [
    "select * from private.contact_reveals",
    "delete from private.contact_reveals",
    "select * from private.ip_salt",
    "select private.client_ip_hash()",
  ]) {
    await checkSql(`${actor.role} may not: ${sql}`, actor, sql, /ERR permission denied/);
  }
}

section("Old rows");
await from(ip("203.0.113.1"));
await db.exec("update private.contact_reveals set revealed_at = now() - interval '59 minutes'");
const before = await rowCount();
await as(anon, "select public.delete_old_contact_reveals()");
await check("those that still count stay", (await rowCount()) === before);
await checkSql("and still count", anon, reveal, tooMany);
await db.exec("update private.contact_reveals set revealed_at = now() - interval '61 minutes'");
await checkSql("after an hour it works again", anon, reveal, works);
await as(anon, "select public.delete_old_contact_reveals()");
await check("old ones are deleted", (await rowCount()) === 1);
