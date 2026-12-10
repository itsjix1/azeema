-- Halabja, the rules for reviews and reports, and ratings.

-- ---------------------------------------------------------------------------
-- The capital of the 19th governorate. GeoNames, Wikidata and OpenStreetMap
-- agree on it to within a kilometer.
-- ---------------------------------------------------------------------------
insert into public.cities (slug, name_ar, name_en, country_code, location) values (
  'halabja', 'حلبجة', 'Halabja', 'IQ',
  extensions.st_setsrid(extensions.st_makepoint(45.9861, 35.1778), 4326)::extensions.geography
)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
alter table public.reviews
  alter column comment set not null,
  -- Spaces around the text do not count towards the minimum.
  add constraint reviews_comment_length check (
    char_length(comment) <= 1000
    and char_length(regexp_replace(comment, '^\s+|\s+$', '', 'g')) >= 10
  ),
  add constraint reviews_vendor_reply_length check (
    char_length(vendor_reply) <= 1000 and vendor_reply ~ '\S'
  ),
  -- When the rating or the comment last changed. Set by guard_review().
  add column edited_at timestamptz;

create index reviews_vendor_id_created_at_idx
  on public.reviews (vendor_id, created_at desc, id desc);

-- When each user has written reviews lately. Unlike the reviews themselves,
-- users cannot delete this to get around the limit. Not readable by anyone.
create table public.review_log (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index review_log_author_id_idx on public.review_log (author_id, created_at);
alter table public.review_log enable row level security;
revoke all on public.review_log from anon, authenticated;
grant all on public.review_log to service_role;

-- As before, and it now also sets the times, which users must not choose.
create or replace function public.guard_review()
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

  if tg_op = 'UPDATE' then
    new.edited_at := case
      when new.rating is distinct from old.rating or new.comment is distinct from old.comment
      then now()
      else old.edited_at
    end;
  end if;

  if uid is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.vendor_reply is not null then
      raise exception 'only the vendor can reply to a review' using errcode = '42501';
    end if;
    new.created_at := now();
    new.edited_at := null;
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

-- At most 5 new reviews per user in 24 hours, deleted ones included. Runs after
-- the insert, so that refused and repeated reviews do not count. The API
-- answers the error code PT429 with the HTTP status 429.
create function public.limit_reviews()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  -- One at a time per user: simultaneous inserts would not see each other.
  perform pg_advisory_xact_lock(hashtextextended('review:' || new.author_id, 0));
  delete from public.review_log l
  where l.author_id = new.author_id and l.created_at <= now() - interval '24 hours';
  if (select count(*) from public.review_log l where l.author_id = new.author_id) >= 5 then
    raise exception 'too many reviews in 24 hours' using errcode = 'PT429';
  end if;
  insert into public.review_log (author_id) values (new.author_id);
  return null;
end;
$$;

create trigger reviews_limit
  after insert on public.reviews
  for each row execute function public.limit_reviews();

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create type public.report_reason as enum ('spam', 'fake', 'offensive', 'wrong_info', 'other');

alter table public.reports
  alter column reason type public.report_reason using reason::public.report_reason,
  add column details text check (char_length(details) <= 500);

-- One open report per user and target.
create unique index reports_one_open_idx
  on public.reports (reporter_id, target_type, target_id)
  where status = 'open';

-- Users must not choose the time of a report, which the limit relies on.
create function public.guard_report()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.is_admin() then
    new.created_at := now();
  end if;
  return new;
end;
$$;

create trigger reports_guard
  before insert on public.reports
  for each row execute function public.guard_report();

-- At most 10 reports per user in 24 hours, resolved ones included. Users
-- cannot delete reports, so these can be counted themselves.
create function public.limit_reports()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('report:' || new.reporter_id, 0));
  if (
    select count(*) from public.reports r
    where r.reporter_id = new.reporter_id and r.created_at > now() - interval '24 hours'
  ) > 10 then -- with the new one
    raise exception 'too many reports in 24 hours' using errcode = 'PT429';
  end if;
  return null;
end;
$$;

create trigger reports_limit
  after insert on public.reports
  for each row execute function public.limit_reports();

revoke execute on function public.limit_reviews(), public.guard_report(), public.limit_reports()
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ratings
-- ---------------------------------------------------------------------------

-- The ratings of those of the given vendors that have any. `stars` has the
-- number of reviews with 1 to 5 stars, in that order.
--
-- This bypasses row level security, so that the result is the same for
-- everyone and is fast. It therefore repeats what the policies on reviews hide
-- from the public: vendors that are not public, and reviews by banned users.
create function public.get_vendor_ratings(vendor_ids uuid[])
returns table (vendor_id uuid, average numeric, review_count integer, stars integer[])
language sql stable security definer
set search_path = ''
as $$
  select
    v.id,
    round(avg(r.rating), 1),
    count(*)::integer,
    array[
      count(*) filter (where r.rating = 1),
      count(*) filter (where r.rating = 2),
      count(*) filter (where r.rating = 3),
      count(*) filter (where r.rating = 4),
      count(*) filter (where r.rating = 5)
    ]::integer[]
  from (select distinct u.id from unnest(get_vendor_ratings.vendor_ids) as u (id)) v
  join public.reviews r on r.vendor_id = v.id
  join public.profiles author on author.id = r.author_id and not author.is_banned
  where public.is_vendor_public(v.id)
  group by v.id;
$$;

revoke execute on function public.get_vendor_ratings(uuid[]) from public;
grant execute on function public.get_vendor_ratings(uuid[]) to anon, authenticated, service_role;

-- The search again, with ratings. Functions cannot change what they return, so
-- it has to be replaced.
drop function public.search_vendors(
  text, double precision, double precision, text, double precision, boolean,
  boolean, bigint, text, integer
);

-- Public vendors within radius_km of a city's center or, without a city, of a
-- point. Unless include_out_of_range is set, only those whose own service
-- radius reaches it. sort_by is 'distance', 'price' for the lowest first, or
-- 'rating' for the highest first. A vendor without a price or rating comes
-- last, and is left out when there is a budget or minimum rating.
--
-- Like nearby_vendors(), this only uses approx_location: see there why the
-- exact one must not even influence the results. No coordinates are returned.
create function public.search_vendors(
  city_slug text default null,
  lat double precision default null,
  lng double precision default null,
  category_slug text default null,
  radius_km double precision default 50,
  include_out_of_range boolean default false,
  verified_only boolean default false,
  max_budget_iqd bigint default null,
  sort_by text default 'distance',
  max_results integer default 21,
  min_rating numeric default null
)
returns table (
  slug text,
  business_name text,
  is_verified boolean,
  area_label text,
  city_name_ar text,
  city_name_en text,
  price_min integer,
  price_max integer,
  currency text,
  first_image text,
  distance_km double precision,
  is_in_range boolean,
  rating numeric,
  review_count integer
)
language sql stable security invoker
set search_path = ''
as $$
  with origin as (
    select case
      when search_vendors.city_slug is null then
        extensions.st_setsrid(
          extensions.st_makepoint(search_vendors.lng, search_vendors.lat), 4326
        )::extensions.geography
      else (
        select c.location from public.cities c where c.slug = search_vendors.city_slug
      )
    end as point
  ),
  found as materialized (
    select
      v.*,
      extensions.st_distance(v.approx_location, o.point) as meters,
      public.approximate_iqd(coalesce(v.price_min, v.price_max), v.currency) as price_iqd
    from (
      select
        id, slug, business_name, is_verified, area_label, city_id, price_min,
        price_max, currency, approx_location, service_radius_km
      from public.vendors
      where is_active and not is_suspended
    ) v
    cross join origin o
    where extensions.st_dwithin(
        v.approx_location, o.point, search_vendors.radius_km * 1000
      )
      and public.is_vendor_public(v.id)
      and (v.is_verified or not search_vendors.verified_only)
      and (
        search_vendors.category_slug is null
        or exists (
          select 1
          from public.vendor_categories vc
          join public.categories c on c.id = vc.category_id
          where vc.vendor_id = v.id
            and c.slug = search_vendors.category_slug
            and c.is_active
        )
      )
  ),
  ratings as materialized (
    select g.*
    from public.get_vendor_ratings((select array_agg(id) from found)) g
  )
  select
    f.slug, f.business_name, f.is_verified, f.area_label,
    c.name_ar, c.name_en,
    f.price_min, f.price_max, f.currency,
    (
      select i.storage_path
      from public.vendor_images i
      where i.vendor_id = f.id
      order by i.sort_order, i.id
      limit 1
    ),
    round(f.meters / 1000 * 2) / 2,
    f.meters <= f.service_radius_km * 1000,
    r.average,
    coalesce(r.review_count, 0)
  from found f
  left join public.cities c on c.id = f.city_id
  left join ratings r on r.vendor_id = f.id
  where (search_vendors.include_out_of_range or f.meters <= f.service_radius_km * 1000)
    and (
      search_vendors.max_budget_iqd is null
      or f.price_iqd <= search_vendors.max_budget_iqd
    )
    and (
      search_vendors.min_rating is null
      or r.average >= search_vendors.min_rating
    )
  order by
    case when search_vendors.sort_by = 'price' then f.price_iqd end nulls last,
    case when search_vendors.sort_by = 'rating' then r.average end desc nulls last,
    case when search_vendors.sort_by = 'rating' then r.review_count end desc nulls last,
    f.meters,
    f.id
  limit least(greatest(search_vendors.max_results, 0), 501);
$$;

revoke execute on function
  public.search_vendors(
    text, double precision, double precision, text, double precision, boolean,
    boolean, bigint, text, integer, numeric
  )
from public;
grant execute on function
  public.search_vendors(
    text, double precision, double precision, text, double precision, boolean,
    boolean, bigint, text, integer, numeric
  )
to anon, authenticated, service_role;
