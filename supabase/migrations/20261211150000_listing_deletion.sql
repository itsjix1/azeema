-- Lets owners delete their listing without leaving its photos behind, keeps
-- them to one listing, and enforces limits that only the app did until now.

-- ---------------------------------------------------------------------------
-- Deleting a listing
-- ---------------------------------------------------------------------------

-- Raises an error if the signed-in user may not delete the listing. Like
-- check_account_deletion(), the app calls this before it deletes the photos.
create function public.check_listing_deletion(vendor_id uuid)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  is_blocked boolean;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select v.is_suspended or p.is_banned into is_blocked
  from public.vendors v
  join public.profiles p on p.id = v.owner_id
  where v.id = check_listing_deletion.vendor_id and v.owner_id = uid;
  if not found then
    raise exception 'there is no such listing' using errcode = 'PT404';
  end if;
  if is_blocked then
    raise exception 'blocked users cannot delete their listing' using errcode = 'PT403';
  end if;
end;
$$;

create function public.delete_own_listing(vendor_id uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  -- In the same order as delete_own_account(). Admins who are blocking the
  -- user, and uploads, have to wait. Uploads then fail.
  perform 1 from public.profiles p where p.id = (select auth.uid()) for update;
  perform 1 from public.vendors v
  where v.id = delete_own_listing.vendor_id and v.owner_id = (select auth.uid())
  for update;
  perform public.check_listing_deletion(delete_own_listing.vendor_id);
  delete from public.vendors v where v.id = delete_own_listing.vendor_id;
end;
$$;

-- Whichever way a user or admin deletes a listing, its photos have to be gone:
-- files can only be deleted through the Storage API, and nobody could tell
-- whose they were afterwards. The row is locked already at this point, so
-- there can be no upload in progress.
create function public.guard_vendor_deletion()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and exists (select 1 from public.vendor_images i where i.vendor_id = old.id) then
    raise exception 'the photos have to be deleted first' using errcode = 'PT412';
  end if;
  return old;
end;
$$;

create trigger vendors_guard_deletion
  before delete on public.vendors
  for each row execute function public.guard_vendor_deletion();

alter policy "Owners delete their vendors" on public.vendors
  using (
    owner_id = (select auth.uid())
    and not is_suspended
    and not (select public.is_current_user_banned())
  );

-- ---------------------------------------------------------------------------
-- One listing per owner
-- The app never makes a second one, but the API allowed it: a way around a
-- suspension, and around the limit on photos.
-- ---------------------------------------------------------------------------
create function public.guard_vendor_count()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Row level security refuses listings for anyone else.
  if new.owner_id = (select auth.uid()) and not public.is_admin() then
    -- One at a time: simultaneous inserts would not see each other.
    perform 1 from public.profiles p where p.id = new.owner_id for no key update;
    if exists (select 1 from public.vendors v where v.owner_id = new.owner_id) then
      raise exception 'one listing per user' using errcode = 'PT409';
    end if;
  end if;
  return new;
end;
$$;

create trigger vendors_guard_count
  before insert on public.vendors
  for each row execute function public.guard_vendor_count();

-- ---------------------------------------------------------------------------
-- The limits of the forms, for those who use the API without them. Rows that
-- exist already are not checked until they change.
-- ---------------------------------------------------------------------------
alter table public.profiles add constraint profiles_lengths
  check (char_length(display_name) <= 50) not valid;

alter table public.vendors add constraint vendors_lengths check (
  business_name ~ '\S' and char_length(business_name) <= 80
  and (bio_ar is null or char_length(bio_ar) <= 1000)
  and (bio_en is null or char_length(bio_en) <= 1000)
  and (area_label is null or char_length(area_label) <= 80)
  and (price_note is null or char_length(price_note) <= 200)
  and (instagram is null or instagram ~ '^[a-z0-9._]{1,30}$')
) not valid;

alter table public.vendor_contacts add constraint vendor_contacts_numbers check (
  (phone is null or phone ~ '^\+?[0-9]{1,15}$')
  and (whatsapp is null or whatsapp ~ '^\+?[0-9]{1,15}$')
) not valid;

alter table public.vendor_packages add constraint vendor_packages_lengths check (
  (title_ar is null or char_length(title_ar) <= 80)
  and (title_en is null or char_length(title_en) <= 80)
  and (description is null or char_length(description) <= 500)
) not valid;

-- ---------------------------------------------------------------------------
revoke execute on function public.guard_vendor_deletion(), public.guard_vendor_count()
from public, anon, authenticated;

revoke execute on function
  public.check_listing_deletion(uuid), public.delete_own_listing(uuid)
from public, anon, service_role;
grant execute on function
  public.check_listing_deletion(uuid), public.delete_own_listing(uuid)
to authenticated;
