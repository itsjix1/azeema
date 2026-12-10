-- Packages: a title in one language is enough, and owners choose the order.

alter table public.vendor_packages
  alter column title_ar drop not null,
  alter column title_en drop not null,
  -- concat() skips nulls, so this is never null itself.
  add constraint vendor_packages_title check (concat(title_ar, title_en) ~ '\S'),
  add column sort_order integer not null default 0;

-- The order in which packages have been shown until now.
update public.vendor_packages p
set sort_order = o.position
from (
  select
    id,
    row_number() over (partition by vendor_id order by price nulls last, id) - 1 as position
  from public.vendor_packages
) o
where o.id = p.id;
