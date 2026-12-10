-- Search results: vendors around a city or a point.

-- Amounts in different currencies, made comparable for sorting and filtering.
-- The rates are rough on purpose and never shown. Null for other currencies.
create function public.approximate_iqd(amount integer, currency text)
returns bigint
language sql immutable
set search_path = ''
as $$
  select amount::bigint * case currency
    when 'IQD' then 1
    when 'USD' then 1310
    when 'EUR' then 1500
  end;
$$;

-- Public vendors within radius_km of a city's center or, without a city, of a
-- point. Unless include_out_of_range is set, only those whose own service
-- radius reaches it. sort_by is 'distance', or 'price' for the lowest first.
-- A vendor without a price comes last, and is left out when there is a budget.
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
  max_results integer default 21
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
  is_in_range boolean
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
  found as (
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
    f.meters <= f.service_radius_km * 1000
  from found f
  left join public.cities c on c.id = f.city_id
  where (search_vendors.include_out_of_range or f.meters <= f.service_radius_km * 1000)
    and (
      search_vendors.max_budget_iqd is null
      or f.price_iqd <= search_vendors.max_budget_iqd
    )
  order by
    case when search_vendors.sort_by = 'price' then f.price_iqd end nulls last,
    f.meters,
    f.id
  limit least(greatest(search_vendors.max_results, 0), 501);
$$;

revoke execute on function
  public.approximate_iqd(integer, text),
  public.search_vendors(
    text, double precision, double precision, text, double precision, boolean,
    boolean, bigint, text, integer
  )
from public;
grant execute on function
  public.approximate_iqd(integer, text),
  public.search_vendors(
    text, double precision, double precision, text, double precision, boolean,
    boolean, bigint, text, integer
  )
to anon, authenticated, service_role;
