-- Phase 1 schema: profiles, catalogue, vendors, reviews and reports.

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('customer', 'vendor', 'admin');
create type public.report_target_type as enum ('vendor', 'review');
create type public.report_status as enum ('open', 'resolved');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text, -- null until the user chooses a name
  role public.user_role not null default 'customer',
  is_banned boolean not null default false, -- set by admins only
  banned_reason text,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null,
  name_en text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true
);

create table public.event_types (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null,
  name_en text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true
);

create table public.cities (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null,
  name_en text not null,
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  location extensions.geography(Point, 4326) not null
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  business_name text not null,
  bio_ar text,
  bio_en text,
  city_id uuid references public.cities (id) on delete restrict,
  area_label text,
  -- Exact point: never publicly readable, see the column grants below and
  -- get_vendor_location().
  location extensions.geography(Point, 4326),
  -- Public point: the exact one snapped to a 0.01 degree (about 1 km) grid.
  approx_location extensions.geography(Point, 4326) generated always as (
    extensions.st_snaptogrid(location::extensions.geometry, 0.01)::extensions.geography(Point, 4326)
  ) stored,
  service_radius_km numeric(6, 2) not null default 10 check (service_radius_km > 0),
  price_min integer check (price_min >= 0),
  price_max integer check (price_max >= 0),
  currency text not null default 'IQD' check (currency ~ '^[A-Z]{3}$'),
  price_note text,
  instagram text,
  is_verified boolean not null default false,
  is_active boolean not null default true, -- the owner's own pause switch
  is_suspended boolean not null default false, -- set by admins only
  suspended_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vendors_price_range check (price_min <= price_max)
);

create table public.vendor_categories (
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  primary key (vendor_id, category_id)
);

-- Kept apart from vendors so that contact details are never publicly selectable.
create table public.vendor_contacts (
  vendor_id uuid primary key references public.vendors (id) on delete cascade,
  phone text,
  whatsapp text
);

create table public.vendor_images (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  storage_path text not null,
  sort_order integer not null default 0
);

create table public.vendor_packages (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  title_ar text not null,
  title_en text not null,
  price integer check (price >= 0),
  description text
);
comment on column public.vendor_packages.price is
  'In the currency of the vendor. NULL means price on request.';
comment on column public.vendors.currency is
  'ISO 4217 code for price_min, price_max and vendor_packages.price.';

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  vendor_reply text,
  created_at timestamptz not null default now(),
  unique (vendor_id, author_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  target_type public.report_target_type not null,
  target_id uuid not null, -- vendors.id or reviews.id, depending on target_type
  reason text not null,
  status public.report_status not null default 'open',
  reporter_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index vendors_approx_location_idx on public.vendors using gist (approx_location);
create index vendors_owner_id_idx on public.vendors (owner_id);
create index vendors_city_id_idx on public.vendors (city_id);
create index vendor_categories_category_id_idx on public.vendor_categories (category_id);
create index vendor_images_vendor_id_idx on public.vendor_images (vendor_id);
create index vendor_packages_vendor_id_idx on public.vendor_packages (vendor_id);
create index reviews_author_id_idx on public.reviews (author_id);
create index reports_reporter_id_idx on public.reports (reporter_id);
create index reports_target_idx on public.reports (target_type, target_id);

-- ---------------------------------------------------------------------------
-- Helper functions used by policies
-- SECURITY DEFINER so that they do not recurse into the policies calling them.
-- ---------------------------------------------------------------------------
create function public.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and not p.is_banned
  );
$$;

create function public.is_current_user_banned()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_banned
  );
$$;

create function public.owns_vendor(vendor_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.vendors v
    where v.id = owns_vendor.vendor_id and v.owner_id = (select auth.uid())
  );
$$;

-- The single definition of a publicly visible vendor: not paused, not suspended
-- and not owned by a banned user.
create function public.is_vendor_public(vendor_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.vendors v
    join public.profiles p on p.id = v.owner_id
    where v.id = is_vendor_public.vendor_id
      and v.is_active
      and not v.is_suspended
      and not p.is_banned
  );
$$;

-- Takes a review rather than a user, so that it cannot be used to look up
-- whether a given user is banned.
create function public.is_review_author_banned(review_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.reviews r
    join public.profiles p on p.id = r.author_id
    where r.id = is_review_author_banned.review_id and p.is_banned
  );
$$;

-- ---------------------------------------------------------------------------
-- Public names of reviewers
-- Only users with at least one visible review are listed. display_name is null
-- until the user sets it; the app then shows a generic label.
--
-- The view deliberately runs with its owner's rights so that it can read the
-- private profiles table. It must stay limited to these two columns and must
-- never be granted more than select: writes through a view like this one would
-- bypass row level security.
-- ---------------------------------------------------------------------------
create view public.public_profiles
with (security_invoker = false, security_barrier = true)
as
  select p.id, p.display_name
  from public.profiles p
  where not p.is_banned and exists (
    select 1 from public.reviews r
    where r.author_id = p.id and public.is_vendor_public(r.vendor_id)
  );

-- ---------------------------------------------------------------------------
-- Triggers
-- Vendor and review guards apply to signed-in users who are not admins. Trusted
-- server contexts (SQL editor, service role) have no auth.uid() and are not
-- restricted.
-- ---------------------------------------------------------------------------

-- Create a profile on signup. Nothing is copied from the user metadata or email:
-- the role must not be self-assigned, and a real name must not become public
-- without the user choosing it.
create function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger vendors_set_updated_at
  before update on public.vendors
  for each row execute function public.set_updated_at();

-- Users cannot change their own role or ban. SECURITY INVOKER so that current_user is
-- the role running the statement: API requests run as anon or authenticated,
-- while the SQL editor and promote_vendor_owner() run as postgres.
create function public.guard_profile()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  if (new.role is distinct from old.role
      or new.is_banned is distinct from old.is_banned
      or new.banned_reason is distinct from old.banned_reason)
     and current_user not in ('postgres', 'service_role')
     and not public.is_admin() then
    raise exception 'only admins can change roles or bans' using errcode = '42501';
  end if;
  -- Lifting a ban clears its reason.
  if not new.is_banned then
    new.banned_reason := null;
  end if;
  return new;
end;
$$;

create trigger profiles_guard
  before update on public.profiles
  for each row execute function public.guard_profile();

-- A customer becomes a vendor when their first vendor is created.
create function public.promote_vendor_owner()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.profiles
  set role = 'vendor'
  where id = new.owner_id and role = 'customer';
  return new;
end;
$$;

create trigger vendors_promote_owner
  after insert on public.vendors
  for each row execute function public.promote_vendor_owner();

-- Owners cannot verify, hand over or unsuspend their own vendor.
create function public.guard_vendor()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin()
     and (new.is_verified is distinct from old.is_verified
          or new.owner_id is distinct from old.owner_id
          or new.is_suspended is distinct from old.is_suspended
          or new.suspended_reason is distinct from old.suspended_reason) then
    raise exception 'only admins can change verification, ownership or suspension' using errcode = '42501';
  end if;
  -- Lifting a suspension clears its reason.
  if not new.is_suspended then
    new.suspended_reason := null;
  end if;
  return new;
end;
$$;

create trigger vendors_guard
  before update on public.vendors
  for each row execute function public.guard_vendor();

-- Nobody reviews their own vendor; authors edit rating and comment, vendor
-- owners edit vendor_reply.
create function public.guard_review()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if exists (
    select 1 from public.vendors v
    where v.id = new.vendor_id and v.owner_id = new.author_id
  ) then
    raise exception 'vendor owners cannot review their own vendor' using errcode = '42501';
  end if;

  if uid is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.vendor_reply is not null then
      raise exception 'only the vendor can reply to a review' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.vendor_id is distinct from old.vendor_id
     or new.author_id is distinct from old.author_id
     or new.created_at is distinct from old.created_at then
    raise exception 'a review cannot be reassigned' using errcode = '42501';
  end if;
  if (new.rating is distinct from old.rating or new.comment is distinct from old.comment)
     and uid <> old.author_id then
    raise exception 'only the author can edit a review' using errcode = '42501';
  end if;
  if new.vendor_reply is distinct from old.vendor_reply
     and not public.owns_vendor(old.vendor_id) then
    raise exception 'only the vendor can reply to a review' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger reviews_guard
  before insert or update on public.reviews
  for each row execute function public.guard_review();

-- ---------------------------------------------------------------------------
-- Public API functions
-- ---------------------------------------------------------------------------

-- The only public way to read contact details: one public vendor at a time.
create function public.get_vendor_contact(vendor_id uuid)
returns table (phone text, whatsapp text)
language sql stable security definer
set search_path = ''
as $$
  select c.phone, c.whatsapp
  from public.vendor_contacts c
  where c.vendor_id = get_vendor_contact.vendor_id
    and public.is_vendor_public(c.vendor_id);
$$;

-- The only way to read an exact location, for the vendor's owner and admins.
create function public.get_vendor_location(vendor_id uuid)
returns table (lat double precision, lng double precision)
language sql stable security definer
set search_path = ''
as $$
  select
    extensions.st_y(v.location::extensions.geometry),
    extensions.st_x(v.location::extensions.geometry)
  from public.vendors v
  where v.id = get_vendor_location.vendor_id
    and v.location is not null
    and (v.owner_id = (select auth.uid()) or public.is_admin());
$$;

-- Public vendors whose service radius covers the given point, nearest first.
-- A null category_slug matches every category. max_km bounds the search.
--
-- Only approx_location is used, on purpose. Filtering or sorting by the exact
-- location would reveal it even with rounded distances: a caller could narrow
-- max_km, or move the search point, until a vendor drops out of the results and
-- so measure the exact distance from several places. SECURITY INVOKER keeps
-- this enforced, because callers have no privilege on vendors.location.
create function public.nearby_vendors(
  lat double precision,
  lng double precision,
  category_slug text default null,
  max_km double precision default 100
)
returns table (
  id uuid,
  business_name text,
  bio_ar text,
  bio_en text,
  city_id uuid,
  area_label text,
  price_min integer,
  price_max integer,
  currency text,
  price_note text,
  is_verified boolean,
  approx_lat double precision,
  approx_lng double precision,
  distance_km double precision
)
language sql stable security invoker
set search_path = ''
as $$
  with origin as (
    select extensions.st_setsrid(
      extensions.st_makepoint(nearby_vendors.lng, nearby_vendors.lat), 4326
    )::extensions.geography as point
  )
  select
    v.id, v.business_name, v.bio_ar, v.bio_en, v.city_id, v.area_label,
    v.price_min, v.price_max, v.currency, v.price_note, v.is_verified,
    extensions.st_y(v.approx_location::extensions.geometry) as approx_lat,
    extensions.st_x(v.approx_location::extensions.geometry) as approx_lng,
    round(extensions.st_distance(v.approx_location, o.point) / 1000 * 2) / 2 as distance_km
  from public.vendors v
  cross join origin o
  where v.is_active
    and not v.is_suspended
    and public.is_vendor_public(v.id)
    and extensions.st_dwithin(v.approx_location, o.point, nearby_vendors.max_km * 1000)
    and extensions.st_dwithin(v.approx_location, o.point, (v.service_radius_km * 1000)::double precision)
    and (
      nearby_vendors.category_slug is null
      or exists (
        select 1
        from public.vendor_categories vc
        join public.categories c on c.id = vc.category_id
        where vc.vendor_id = v.id
          and c.slug = nearby_vendors.category_slug
          and c.is_active
      )
    )
  order by extensions.st_distance(v.approx_location, o.point), v.id;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.event_types enable row level security;
alter table public.cities enable row level security;
alter table public.vendors enable row level security;
alter table public.vendor_categories enable row level security;
alter table public.vendor_contacts enable row level security;
alter table public.vendor_images enable row level security;
alter table public.vendor_packages enable row level security;
alter table public.reviews enable row level security;
alter table public.reports enable row level security;

-- Admins manage everything.
create policy "Admins manage profiles" on public.profiles
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage categories" on public.categories
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage event types" on public.event_types
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage cities" on public.cities
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage vendors" on public.vendors
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage vendor categories" on public.vendor_categories
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage vendor contacts" on public.vendor_contacts
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage vendor images" on public.vendor_images
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage vendor packages" on public.vendor_packages
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage reviews" on public.reviews
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins manage reports" on public.reports
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- profiles: private to their owner.
create policy "Users read their own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));
create policy "Users update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Reference data: public read.
create policy "Anyone reads active categories" on public.categories
  for select to anon, authenticated using (is_active);
create policy "Anyone reads active event types" on public.event_types
  for select to anon, authenticated using (is_active);
create policy "Anyone reads cities" on public.cities
  for select to anon, authenticated using (true);

-- vendors
create policy "Anyone reads public vendors" on public.vendors
  for select to anon, authenticated using (is_active and not is_suspended and public.is_vendor_public(id));
create policy "Owners read their vendors" on public.vendors
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Users create their own vendor" on public.vendors
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and not is_verified
    and not is_suspended
    and suspended_reason is null
    and not (select public.is_current_user_banned())
  );
create policy "Owners update their vendors" on public.vendors
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- A suspended vendor cannot be deleted and recreated to escape the suspension.
create policy "Owners delete their vendors" on public.vendors
  for delete to authenticated
  using (owner_id = (select auth.uid()) and not is_suspended);

-- Vendor child tables: public read for public vendors, owners manage.
create policy "Anyone reads public vendor categories" on public.vendor_categories
  for select to anon, authenticated using (public.is_vendor_public(vendor_id));
create policy "Owners manage their vendor categories" on public.vendor_categories
  for all to authenticated
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));

create policy "Anyone reads public vendor images" on public.vendor_images
  for select to anon, authenticated using (public.is_vendor_public(vendor_id));
create policy "Owners manage their vendor images" on public.vendor_images
  for all to authenticated
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));

create policy "Anyone reads public vendor packages" on public.vendor_packages
  for select to anon, authenticated using (public.is_vendor_public(vendor_id));
create policy "Owners manage their vendor packages" on public.vendor_packages
  for all to authenticated
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));

-- vendor_contacts: no public select, see get_vendor_contact().
create policy "Owners manage their vendor contacts" on public.vendor_contacts
  for all to authenticated
  using (public.owns_vendor(vendor_id)) with check (public.owns_vendor(vendor_id));

-- reviews (column-level rules are enforced by guard_review)
-- Reviews by a banned user are hidden from everyone but that user and admins.
-- Rating averages must be computed under these policies, or repeat the check.
create policy "Anyone reads reviews of public vendors" on public.reviews
  for select to anon, authenticated
  using (public.is_vendor_public(vendor_id) and not public.is_review_author_banned(id));
create policy "Authors and vendor owners read their reviews" on public.reviews
  for select to authenticated
  using (
    author_id = (select auth.uid())
    or (public.owns_vendor(vendor_id) and not public.is_review_author_banned(id))
  );
create policy "Users review public vendors they do not own" on public.reviews
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.is_vendor_public(vendor_id)
    and not public.owns_vendor(vendor_id)
    and not (select public.is_current_user_banned())
  );
create policy "Authors update their reviews" on public.reviews
  for update to authenticated
  using (author_id = (select auth.uid()) and not (select public.is_current_user_banned()))
  with check (author_id = (select auth.uid()) and not (select public.is_current_user_banned()));
create policy "Vendor owners reply to reviews" on public.reviews
  for update to authenticated
  using (public.owns_vendor(vendor_id) and not public.is_review_author_banned(id))
  with check (public.owns_vendor(vendor_id));
create policy "Authors delete their reviews" on public.reviews
  for delete to authenticated
  using (author_id = (select auth.uid()) and not (select public.is_current_user_banned()));

-- reports
create policy "Users read their own reports" on public.reports
  for select to authenticated using (reporter_id = (select auth.uid()));
create policy "Users create open reports" on public.reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and status = 'open'
    and not (select public.is_current_user_banned())
  );

-- ---------------------------------------------------------------------------
-- Grants
-- Start from nothing so the result does not depend on project defaults; RLS
-- then narrows each grant down to rows.
-- ---------------------------------------------------------------------------
grant usage on schema public, extensions to anon, authenticated, service_role;

revoke all on
  public.profiles, public.categories, public.event_types, public.cities,
  public.vendors, public.vendor_categories, public.vendor_contacts,
  public.vendor_images, public.vendor_packages, public.reviews, public.reports,
  public.public_profiles
from anon, authenticated;

grant select on
  public.categories, public.event_types, public.cities,
  public.vendor_categories, public.vendor_images, public.vendor_packages,
  public.reviews
to anon;

grant select on public.public_profiles to anon, authenticated, service_role;

-- vendors is readable column by column: every column except location. Queries
-- must therefore name their columns, "select *" is refused. New columns have to
-- be added here to become readable. suspended_reason is for owners and admins.
grant select (
  id, owner_id, business_name, bio_ar, bio_en, city_id, area_label,
  approx_location, service_radius_km, price_min, price_max, currency,
  price_note, instagram, is_verified, is_active, is_suspended, created_at,
  updated_at
) on public.vendors to anon;

grant select (
  id, owner_id, business_name, bio_ar, bio_en, city_id, area_label,
  approx_location, service_radius_km, price_min, price_max, currency,
  price_note, instagram, is_verified, is_active, is_suspended,
  suspended_reason, created_at, updated_at
), insert, update, delete on public.vendors to authenticated;

grant select, insert, update, delete on
  public.profiles, public.categories, public.event_types, public.cities,
  public.vendor_categories, public.vendor_contacts,
  public.vendor_images, public.vendor_packages, public.reviews, public.reports
to authenticated;

grant all on
  public.profiles, public.categories, public.event_types, public.cities,
  public.vendors, public.vendor_categories, public.vendor_contacts,
  public.vendor_images, public.vendor_packages, public.reviews, public.reports
to service_role;

-- Trigger functions are never called directly.
revoke execute on function
  public.handle_new_user(), public.set_updated_at(), public.guard_profile(),
  public.promote_vendor_owner(), public.guard_vendor(), public.guard_review()
from public, anon, authenticated;

revoke execute on function
  public.is_admin(), public.is_current_user_banned(),
  public.owns_vendor(uuid), public.is_vendor_public(uuid),
  public.is_review_author_banned(uuid),
  public.get_vendor_contact(uuid),
  public.nearby_vendors(double precision, double precision, text, double precision)
from public;

grant execute on function
  public.is_admin(), public.is_current_user_banned(),
  public.owns_vendor(uuid), public.is_vendor_public(uuid),
  public.is_review_author_banned(uuid),
  public.get_vendor_contact(uuid),
  public.nearby_vendors(double precision, double precision, text, double precision)
to anon, authenticated, service_role;

revoke execute on function public.get_vendor_location(uuid) from public, anon;
grant execute on function public.get_vendor_location(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Promoting the first admin
-- Roles cannot be changed through the API by anyone but an admin, so the first
-- one has to be set by hand. Sign up normally, then run this in the Supabase
-- SQL editor with the right email address:
--
--   update public.profiles
--   set role = 'admin'
--   where id = (select id from auth.users where email = 'admin@example.com');
-- ---------------------------------------------------------------------------
