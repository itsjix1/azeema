// An in-memory Postgres with PostGIS, holding every migration and the seed.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";

const supabaseDir = new URL("../", import.meta.url);
const migrationsDir = new URL("migrations/", supabaseDir);

// The parts of a Supabase project that the migrations rely on. auth.uid()
// returns the user chosen by as(). Storage is only its tables: the service
// itself (uploads, file size and type limits) is not emulated.
const supabaseSetup = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key,
    raw_user_meta_data jsonb default '{}',
    email text
  );
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  grant usage on schema auth to public;

  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key,
    name text not null unique,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    owner_id text,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    metadata jsonb,
    version text,
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated, service_role;

  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

export async function readMigration(name) {
  return readFile(new URL(name, migrationsDir), "utf8");
}

/**
 * Applies all the migrations in order, then the seed.
 * `beforeMigration` maps a migration's file name to a function to call with
 * the database just before it, for example to add rows that it must handle.
 */
export async function createDatabase({ beforeMigration = {} } = {}) {
  const db = await PGlite.create({ extensions: { postgis } });
  await db.exec(supabaseSetup);

  const migrations = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of Object.keys(beforeMigration)) {
    assert.ok(migrations.includes(name), `no migration is named ${name}`);
  }
  for (const name of migrations) {
    await beforeMigration[name]?.(db);
    try {
      await db.exec(await readMigration(name));
    } catch (error) {
      throw new Error(`migration ${name} failed: ${error.message}`, { cause: error });
    }
  }

  const seed = await readFile(new URL("seed.sql", supabaseDir), "utf8");
  await db.exec(seed);
  await db.exec(seed); // it must be safe to run more than once
  return db;
}

// Who runs a statement.
export const anon = { role: "anon", id: "" };
export const server = { role: "service_role", id: "" };
export const superuser = { role: "postgres", id: "" };
export const user = (id) => ({ role: "authenticated", id });

/**
 * Helpers bound to a database. Tests run in order and share its data, so they
 * must be awaited.
 */
export function createHelpers(db) {
  let sectionName = "";
  const inSection = (name) => (sectionName ? `${sectionName}: ${name}` : name);

  /** The rows as JSON, "ok:<affected rows>" when there are none, or "ERR <message>". */
  async function attempt(actor, sql) {
    await db.exec("reset role");
    await db.query("select set_config('request.uid', $1, false)", [actor.id]);
    await db.exec(`set role ${actor.role}`);
    try {
      const { rows, affectedRows } = await db.query(sql);
      return rows.length ? JSON.stringify(rows) : `ok:${affectedRows}`;
    } catch (error) {
      return `ERR ${error.message}`;
    } finally {
      await db.exec("reset role; select set_config('request.uid', '', false)");
    }
  }

  return {
    /** Starts a group of tests. */
    section(name) {
      sectionName = name;
    },

    /** Runs a statement that only prepares the next tests, and has to succeed. */
    async as(actor, sql) {
      const result = await attempt(actor, sql);
      if (result.startsWith("ERR")) throw new Error(`${result}\n${sql}`);
    },

    /** Tests the result of a statement, in the form returned by attempt(). */
    checkSql(name, actor, sql, expected) {
      return test(inSection(name), async () => assert.match(await attempt(actor, sql), expected));
    },

    /** Tests a condition. `actual` is shown when it fails. */
    check(name, condition, actual) {
      return test(inSection(name), () =>
        assert.ok(condition, actual === undefined ? undefined : JSON.stringify(actual)),
      );
    },

    /** The rows of a query, with no restrictions. */
    async rowsOf(sql) {
      await db.exec("reset role; select set_config('request.uid', '', false)");
      return (await db.query(sql)).rows;
    },
  };
}
