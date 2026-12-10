-- Lets users delete their own accounts.

-- Raises an error if the signed-in user may not delete their account. The app
-- calls this first: it has to delete the photos before the account, and must
-- not delete them for nothing. The API answers the codes with the HTTP
-- statuses 403 and 409.
create function public.check_account_deletion()
returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- They could otherwise sign up again to escape the ban or suspension.
  if exists (select 1 from public.profiles p where p.id = uid and p.is_banned)
     or exists (select 1 from public.vendors v where v.owner_id = uid and v.is_suspended) then
    raise exception 'blocked users cannot delete their account' using errcode = 'PT403';
  end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.role = 'admin')
     and not exists (
       select 1 from public.profiles p
       where p.id <> uid and p.role = 'admin' and not p.is_banned
     ) then
    raise exception 'there has to be an admin' using errcode = 'PT409';
  end if;
end;
$$;

-- Deletes the signed-in user. Everything that belongs to them goes with it, by
-- foreign keys: sessions, profile, listing, contacts, packages and reviews.
-- Reports that they sent are kept, without who sent them.
--
-- Files can only be deleted through the Storage API, and nobody could tell
-- whose they were afterwards, so their photos have to be gone already.
create function public.delete_own_account()
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  -- Admins who are blocking the user, and uploads, have to wait. Uploads then
  -- fail, see sync_vendor_image().
  perform 1 from public.profiles p where p.id = uid for update;
  perform 1 from public.vendors v where v.owner_id = uid for update;
  perform public.check_account_deletion();

  if exists (
    select 1
    from public.vendor_images i
    join public.vendors v on v.id = i.vendor_id
    where v.owner_id = uid
  ) then
    raise exception 'the photos have to be deleted first' using errcode = 'PT412';
  end if;

  delete from auth.users u where u.id = uid;
end;
$$;

revoke execute on function public.check_account_deletion(), public.delete_own_account()
from public, anon, service_role;
grant execute on function public.check_account_deletion(), public.delete_own_account()
to authenticated;
