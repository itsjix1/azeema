-- Vendor slugs and image storage.

-- ---------------------------------------------------------------------------
-- Vendor slugs
-- "<latinized name>-<random id>", or only the random id when nothing in the
-- name can be latinized. Renaming the business does not change the slug.
-- ---------------------------------------------------------------------------

-- A rough transliteration of Arabic and Kurdish letters, for URLs only.
create function public.latinize(value text)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  -- Letters written with two Latin ones.
  pairs constant text[] := array[
    ['ث', 'th'], ['خ', 'kh'], ['ذ', 'dh'], ['ش', 'sh'], ['غ', 'gh'],
    ['چ', 'ch'], ['ژ', 'zh']
  ];
  -- The others, one Arabic string per row of Latin letters.
  letters constant text[] := array[
    ['ابتجحدرزسصضطظعفقكلمنهةويى', 'abtjhdrzssdtzafqklmnhawya'],
    ['پڤگکیێۆەھڕڵ', 'pvgkyeoehrl'],
    ['٠١٢٣٤٥٦٧٨٩', '0123456789'],
    ['۰۱۲۳۴۵۶۷۸۹', '0123456789']
  ];
  pair text[];
  -- NFKD splits accents, hamzas and ligatures into separate characters.
  result text := lower(normalize(value, NFKD));
begin
  -- Drop accents, Arabic vowel marks, elongation and zero-width characters.
  result := regexp_replace(
    result, '[̀-ͯـً-ٰٟ​-‏]', '', 'g'
  );
  foreach pair slice 1 in array pairs loop
    result := replace(result, pair[1], pair[2]);
  end loop;
  foreach pair slice 1 in array letters loop
    result := translate(result, pair[1], pair[2]);
  end loop;
  result := regexp_replace(result, '[^a-z0-9]+', '-', 'g');
  return trim(both '-' from left(trim(both '-' from result), 40));
end;
$$;

create function public.generate_vendor_slug(business_name text)
returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  base text := public.latinize(business_name);
  result text;
begin
  loop
    result := concat_ws('-', nullif(base, ''), left(gen_random_uuid()::text, 8));
    exit when not exists (select 1 from public.vendors v where v.slug = result);
  end loop;
  return result;
end;
$$;

alter table public.vendors add column slug text;
update public.vendors set slug = public.generate_vendor_slug(business_name);
alter table public.vendors
  alter column slug set not null,
  add constraint vendors_slug_key unique (slug),
  add constraint vendors_slug_format
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60);

-- Owners never choose a slug: one sent with an insert is replaced. Admins and
-- trusted server contexts may set or change it.
create function public.guard_vendor_slug()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  is_restricted boolean := (select auth.uid()) is not null and not public.is_admin();
begin
  if tg_op = 'INSERT' then
    if new.slug is null or is_restricted then
      new.slug := public.generate_vendor_slug(new.business_name);
    end if;
  elsif is_restricted and new.slug is distinct from old.slug then
    raise exception 'only admins can change a slug' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger vendors_guard_slug
  before insert or update on public.vendors
  for each row execute function public.guard_vendor_slug();

grant select (slug) on public.vendors to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage bucket
-- Public: anyone with the URL of an image can read it.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vendor-images', 'vendor-images', true,
  2 * 1024 * 1024, array['image/webp', 'image/jpeg']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Image paths: "<vendor_id>/<uuid>.webp" or "<vendor_id>/<uuid>.jpg"
-- ---------------------------------------------------------------------------

-- The vendor a path belongs to, or null if the path is not a valid one.
create function public.vendor_id_from_image_path(path text)
returns uuid
language sql immutable
set search_path = ''
as $$
  select case
    when path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(webp|jpg)$'
    then split_part(path, '/', 1)::uuid
  end;
$$;

-- Whether the signed-in user may upload to this path.
create function public.can_upload_vendor_image(path text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.vendors v
    join public.profiles p on p.id = v.owner_id
    where v.id = public.vendor_id_from_image_path(path)
      and v.owner_id = (select auth.uid())
      and not v.is_suspended
      and not p.is_banned
  );
$$;

-- ---------------------------------------------------------------------------
-- vendor_images
-- One row per file in the bucket. The rows are added and removed by the
-- triggers on storage.objects below; owners can only reorder them.
-- ---------------------------------------------------------------------------
alter table public.vendor_images
  add constraint vendor_images_storage_path_key unique (storage_path),
  add constraint vendor_images_own_folder check (
    public.vendor_id_from_image_path(storage_path) is not distinct from vendor_id
  );

revoke insert, update, delete on public.vendor_images from authenticated;
grant update (sort_order) on public.vendor_images to authenticated;

create function public.guard_vendor_image()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'vendor-images' and o.name = new.storage_path
  ) then
    raise exception 'the image file does not exist' using errcode = '23503';
  end if;

  -- Locking the vendor makes simultaneous uploads wait for each other, so that
  -- they cannot all see a free place.
  perform 1 from public.vendors v where v.id = new.vendor_id for no key update;
  if (
    select count(*) from public.vendor_images i
    where i.vendor_id = new.vendor_id and i.id <> new.id
  ) >= 12 then
    raise exception 'vendor_image_limit_reached' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger vendor_images_guard
  before insert or update of vendor_id, storage_path on public.vendor_images
  for each row execute function public.guard_vendor_image();

-- Adds and removes the row of a file. The Storage service writes the final row
-- of an upload with elevated rights, possibly long after it checked the
-- policies (signed upload URLs), so the rules are checked here again. An error
-- here makes the upload fail.
create function public.sync_vendor_image()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  image_vendor_id uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.vendor_images where storage_path = old.name;
    return null;
  end if;

  select v.id into image_vendor_id
  from public.vendors v
  join public.profiles p on p.id = v.owner_id
  where v.id = public.vendor_id_from_image_path(new.name)
    and not v.is_suspended
    and not p.is_banned
  for no key update of v;
  if not found then
    raise exception 'images cannot be uploaded to this path' using errcode = '42501';
  end if;

  insert into public.vendor_images (vendor_id, storage_path, sort_order)
  select image_vendor_id, new.name, coalesce(max(i.sort_order) + 1, 0)
  from public.vendor_images i
  where i.vendor_id = image_vendor_id;
  return null;
end;
$$;

create trigger vendor_images_file_added
  after insert on storage.objects
  for each row when (new.bucket_id = 'vendor-images')
  execute function public.sync_vendor_image();

create trigger vendor_images_file_removed
  after delete on storage.objects
  for each row when (old.bucket_id = 'vendor-images')
  execute function public.sync_vendor_image();

-- Puts images in the order of the given paths, in one statement. SECURITY
-- INVOKER: row level security limits it to the caller's own images.
create function public.reorder_vendor_images(paths text[])
returns void
language sql volatile security invoker
set search_path = ''
as $$
  update public.vendor_images i
  set sort_order = o.position
  from unnest(paths) with ordinality as o (path, position)
  where i.storage_path = o.path;
$$;

-- ---------------------------------------------------------------------------
-- Storage policies
-- There is no update policy, so files cannot be replaced, moved or renamed.
-- Public reads by URL do not use these policies. The select policy is needed
-- to delete, and does not let the public list the bucket.
-- ---------------------------------------------------------------------------
create policy "Owners and admins read vendor image files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'vendor-images'
    and (
      public.owns_vendor(public.vendor_id_from_image_path(name))
      or (select public.is_admin())
    )
  );
create policy "Owners upload vendor image files" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'vendor-images' and public.can_upload_vendor_image(name)
  );
create policy "Owners and admins delete vendor image files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'vendor-images'
    and (
      public.owns_vendor(public.vendor_id_from_image_path(name))
      or (select public.is_admin())
    )
  );

-- ---------------------------------------------------------------------------
-- Function grants
-- ---------------------------------------------------------------------------
revoke execute on function
  public.latinize(text), public.generate_vendor_slug(text),
  public.guard_vendor_slug(), public.guard_vendor_image(),
  public.sync_vendor_image()
from public, anon, authenticated;

-- service_role needs the first one for the check constraint on vendor_images.
revoke execute on function
  public.vendor_id_from_image_path(text), public.can_upload_vendor_image(text),
  public.reorder_vendor_images(text[])
from public, anon;
grant execute on function
  public.vendor_id_from_image_path(text), public.can_upload_vendor_image(text),
  public.reorder_vendor_images(text[])
to authenticated, service_role;
