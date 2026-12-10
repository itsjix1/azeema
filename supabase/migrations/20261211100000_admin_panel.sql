-- What the admin panel needs: rules for bans and admins, the resolution of
-- reports, the log of admin actions, and the queries of its pages.

-- ---------------------------------------------------------------------------
-- Slugs, which are part of addresses
-- ---------------------------------------------------------------------------
alter table public.categories add constraint categories_slug_format
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60) not valid;
alter table public.event_types add constraint event_types_slug_format
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60) not valid;
-- Two of them would hide behind other pages below /explore.
alter table public.cities add constraint cities_slug_format
  check (
    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60
    and slug not in ('near-me', 'not-found')
  ) not valid;

-- ---------------------------------------------------------------------------
-- Bans and suspensions need a reason
-- Both functions are as before otherwise.
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile()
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
  if new.is_banned and not old.is_banned
     and (select auth.uid()) is not null
     and coalesce(new.banned_reason, '') !~ '\S' then
    raise exception 'a ban needs a reason' using errcode = '23514';
  end if;
  -- Lifting a ban clears its reason.
  if not new.is_banned then
    new.banned_reason := null;
  end if;
  return new;
end;
$$;

create or replace function public.guard_vendor()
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
  if new.is_suspended and not old.is_suspended
     and (select auth.uid()) is not null
     and coalesce(new.suspended_reason, '') !~ '\S' then
    raise exception 'a suspension needs a reason' using errcode = '23514';
  end if;
  -- Lifting a suspension clears its reason.
  if not new.is_suspended then
    new.suspended_reason := null;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- The last admin can be neither demoted, banned nor deleted, by anyone
-- ---------------------------------------------------------------------------
create function public.guard_last_admin()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- One at a time: two admins demoting each other would both see the other.
  perform pg_advisory_xact_lock(hashtextextended('last admin', 0));
  if not exists (
    select 1 from public.profiles p where p.role = 'admin' and not p.is_banned
  ) then
    -- The API answers this error code with the HTTP status 409.
    raise exception 'there has to be an admin' using errcode = 'PT409';
  end if;
  return null;
end;
$$;

create trigger profiles_keep_admin
  after update on public.profiles
  for each row
  when (old.role = 'admin' and not old.is_banned and (new.role <> 'admin' or new.is_banned))
  execute function public.guard_last_admin();
create trigger profiles_keep_admin_on_delete
  after delete on public.profiles
  for each row
  when (old.role = 'admin' and not old.is_banned)
  execute function public.guard_last_admin();

-- ---------------------------------------------------------------------------
-- Resolving reports
-- ---------------------------------------------------------------------------
create type public.report_resolution as enum (
  'dismissed', 'review_deleted', 'vendor_suspended', 'user_banned'
);

alter table public.reports
  add column resolution public.report_resolution,
  add column resolution_note text check (char_length(resolution_note) <= 500),
  add column resolved_by uuid references public.profiles (id) on delete set null,
  add column resolved_at timestamptz;

create index reports_resolved_by_idx on public.reports (resolved_by);
create index reports_open_idx on public.reports (created_at, id) where status = 'open';

-- Reporters read their own reports, but not who resolved them or the note.
revoke select on public.reports from authenticated;
grant select (
  id, target_type, target_id, reason, details, status, reporter_id, created_at
) on public.reports to authenticated;

-- As before, and it now also sets the columns about the resolution.
create or replace function public.guard_report()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null and not public.is_admin() then
      new.created_at := now();
      new.resolution := null;
      new.resolution_note := null;
      new.resolved_by := null;
      new.resolved_at := null;
    end if;
  elsif old.status = 'open' and new.status = 'resolved' then
    new.resolved_by := (select auth.uid());
    new.resolved_at := now();
  elsif old.status = 'resolved' and new.status = 'open' then
    new.resolution := null;
    new.resolution_note := null;
    new.resolved_by := null;
    new.resolved_at := null;
  end if;
  return new;
end;
$$;

create trigger reports_guard_resolution
  before update on public.reports
  for each row execute function public.guard_report();

create function public.require_admin()
returns void
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only for admins' using errcode = '42501';
  end if;
end;
$$;

-- Resolves every open report on the same target. 'vendor_suspended' and
-- 'user_banned' are about the reported vendor and its owner or, for a review,
-- the vendor it is about and its author. The note is shown to whoever is
-- suspended or banned. Returns the slug of the vendor.
--
-- SECURITY INVOKER: row level security applies to all it does.
create function public.resolve_report(
  report_id uuid,
  action public.report_resolution,
  note text default null
)
returns text
language plpgsql volatile security invoker
set search_path = ''
as $$
declare
  report record;
  target record;
  clean_note text := nullif(regexp_replace(note, '^\s+|\s+$', '', 'g'), '');
  shown_reason text;
begin
  perform public.require_admin();

  select r.target_type, r.target_id, r.reason, r.status into report
  from public.reports r
  where r.id = resolve_report.report_id
  for update;
  if not found then
    raise exception 'there is no such report' using errcode = 'PT404';
  end if;
  if report.status <> 'open' then
    raise exception 'the report is already resolved' using errcode = 'PT410';
  end if;

  if report.target_type = 'vendor' then
    select v.id as vendor_id, v.slug, v.owner_id as user_id into target
    from public.vendors v
    where v.id = report.target_id;
  else
    select v.id as vendor_id, v.slug, w.author_id as user_id into target
    from public.reviews w
    join public.vendors v on v.id = w.vendor_id
    where w.id = report.target_id;
  end if;

  if action <> 'dismissed' and target.vendor_id is null then
    raise exception 'what was reported no longer exists' using errcode = 'PT404';
  end if;
  if action = 'review_deleted' and report.target_type <> 'review' then
    raise exception 'the report is not about a review' using errcode = '22023';
  end if;
  if action = 'user_banned' and target.user_id = (select auth.uid()) then
    raise exception 'admins cannot ban themselves' using errcode = '42501';
  end if;

  -- First, while there still is a review that the log can quote.
  update public.reports r
  set status = 'resolved', resolution = resolve_report.action, resolution_note = clean_note
  where r.target_type = report.target_type
    and r.target_id = report.target_id
    and r.status = 'open';

  -- For the log, see log_admin_action().
  perform set_config('app.admin_reason', coalesce(clean_note, ''), true);

  shown_reason := coalesce(clean_note, case report.reason
    when 'spam' then 'بلاغ: محتوى مزعج أو إعلاني · Reported: spam or advertising'
    when 'fake' then 'بلاغ: مزيف أو مضلل · Reported: fake or misleading'
    when 'offensive' then 'بلاغ: محتوى مسيء · Reported: offensive'
    when 'wrong_info' then 'بلاغ: معلومات غير صحيحة · Reported: wrong information'
    else 'بلاغ من مستخدم · Reported by a user'
  end);

  -- A vendor or user who is already blocked keeps the first reason.
  case action
    when 'review_deleted' then
      delete from public.reviews w where w.id = report.target_id;
    when 'vendor_suspended' then
      update public.vendors v
      set is_suspended = true, suspended_reason = shown_reason
      where v.id = target.vendor_id and not v.is_suspended;
    when 'user_banned' then
      update public.profiles p
      set is_banned = true, banned_reason = shown_reason
      where p.id = target.user_id and not p.is_banned;
    else null;
  end case;

  perform set_config('app.admin_reason', '', true);
  return target.slug;
end;
$$;

-- ---------------------------------------------------------------------------
-- The log of admin actions
-- Written by triggers, so nothing an admin does to these tables through the
-- API escapes it, and nobody can change it through the API. It has no foreign
-- keys because it outlives what it is about. Changes by trusted server
-- contexts, which have no auth.uid(), are not logged.
-- ---------------------------------------------------------------------------
create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid not null,
  action text not null, -- such as 'vendor_suspend'
  target_type text not null,
  target_id text not null,
  target_label text, -- its name at the time
  reason text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index admin_actions_created_at_idx on public.admin_actions (created_at desc, id desc);

alter table public.admin_actions enable row level security;
create policy "Admins read the log" on public.admin_actions
  for select to authenticated using ((select public.is_admin()));
revoke all on public.admin_actions from anon, authenticated, service_role;
grant select on public.admin_actions to authenticated, service_role;

-- Its argument is what a row of the table is called in the log. What admins do
-- to their own listing, profile and reviews, as any user may, is not logged.
create function public.log_admin_action()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  entity text := tg_argv[0];
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  any_row jsonb := coalesce(new_row, old_row);
  general_reason text := nullif(current_setting('app.admin_reason', true), '');
  changed text[];
  is_own boolean;
  info jsonb := '{}';
  actions text[] := '{}';
  item text;
begin
  -- An admin who just gave up the role was one until now.
  if uid is null or not (
    public.is_admin()
    or (
      entity = 'user' and old_row ->> 'id' = uid::text
      and old_row ->> 'role' = 'admin' and not (old_row ->> 'is_banned')::boolean
    )
  ) then
    return null;
  end if;

  changed := array(
    select key
    from jsonb_object_keys(any_row) as keys (key)
    where old_row -> key is distinct from new_row -> key
      and key not in ('updated_at', 'edited_at', 'approx_location')
    order by key
  );
  is_own := coalesce(case entity
    when 'vendor' then coalesce(old_row, new_row) ->> 'owner_id' = uid::text
    when 'user' then any_row ->> 'id' = uid::text
    when 'review' then any_row ->> 'author_id' = uid::text or (
      changed = array['vendor_reply']
      and public.owns_vendor((any_row ->> 'vendor_id')::uuid)
    )
  end, false);

  if tg_op <> 'UPDATE' then
    if not is_own then
      actions := array[entity || case tg_op when 'INSERT' then '_create' else '_delete' end];
    end if;
  else
    if entity = 'vendor' then
      if 'is_suspended' = any (changed) then
        actions := array_append(actions, case when (new_row ->> 'is_suspended')::boolean
          then 'vendor_suspend' else 'vendor_unsuspend' end);
        changed := array_remove(array_remove(changed, 'is_suspended'), 'suspended_reason');
      end if;
      if 'is_verified' = any (changed) then
        actions := array_append(actions, case when (new_row ->> 'is_verified')::boolean
          then 'vendor_verify' else 'vendor_unverify' end);
        changed := array_remove(changed, 'is_verified');
      end if;
      -- Owners who are not admins cannot change these.
      is_own := is_own and not changed && array['owner_id', 'slug', 'suspended_reason'];
    elsif entity = 'user' then
      if 'is_banned' = any (changed) then
        actions := array_append(actions, case when (new_row ->> 'is_banned')::boolean
          then 'user_ban' else 'user_unban' end);
        changed := array_remove(array_remove(changed, 'is_banned'), 'banned_reason');
      end if;
      if 'role' = any (changed) and 'admin' in (old_row ->> 'role', new_row ->> 'role') then
        actions := array_append(actions, case when new_row ->> 'role' = 'admin'
          then 'user_promote' else 'user_demote' end);
        changed := array_remove(changed, 'role');
      end if;
    end if;

    if not is_own and (cardinality(changed) > 0 or entity = 'exchange_rate') then
      actions := array_append(actions, entity || '_edit');
      if entity in ('category', 'event_type', 'city', 'exchange_rate') then
        -- The old and new values, other than points.
        select coalesce(jsonb_object_agg(key, jsonb_build_array(old_row -> key, new_row -> key)), '{}')
        into info
        from unnest(changed) as keys (key)
        where key <> 'location';
      else
        -- The values may be private.
        info := jsonb_build_object('fields', changed);
      end if;
    end if;
  end if;

  foreach item in array actions loop
    insert into public.admin_actions
      (admin_id, action, target_type, target_id, target_label, reason, details)
    values (
      uid, item, entity,
      coalesce(any_row ->> 'id', any_row ->> 'currency'),
      case entity
        when 'vendor' then any_row ->> 'business_name'
        when 'user' then any_row ->> 'display_name'
        when 'review' then left(any_row ->> 'comment', 80)
        when 'exchange_rate' then any_row ->> 'currency'
        else any_row ->> 'name_en'
      end,
      case item
        when 'vendor_suspend' then new_row ->> 'suspended_reason'
        when 'user_ban' then new_row ->> 'banned_reason'
        else general_reason
      end,
      case
        when item = 'review_delete' then jsonb_build_object(
          'rating', any_row -> 'rating', 'comment', any_row -> 'comment',
          'vendor_id', any_row -> 'vendor_id', 'author_id', any_row -> 'author_id'
        )
        when item = entity || '_edit' then info
        else '{}'
      end
    );
  end loop;
  return null;
end;
$$;

-- One entry for all the reports on a target that are resolved together.
create function public.log_report_resolutions()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not public.is_admin() then
    return null;
  end if;
  insert into public.admin_actions
    (admin_id, action, target_type, target_id, target_label, reason, details)
  select
    uid,
    case when coalesce(n.resolution, 'dismissed') = 'dismissed'
      then 'report_dismiss' else 'report_resolve' end,
    n.target_type::text,
    n.target_id::text,
    case n.target_type
      when 'vendor' then (select v.business_name from public.vendors v where v.id = n.target_id)
      else (select left(w.comment, 80) from public.reviews w where w.id = n.target_id)
    end,
    n.resolution_note,
    jsonb_build_object('reports', count(*), 'resolution', n.resolution)
  from new_rows n
  join old_rows o on o.id = n.id and o.status = 'open'
  where n.status = 'resolved'
  group by n.target_type, n.target_id, n.resolution, n.resolution_note;
  return null;
end;
$$;

create trigger vendors_log after insert or update or delete on public.vendors
  for each row execute function public.log_admin_action('vendor');
create trigger profiles_log after insert or update or delete on public.profiles
  for each row execute function public.log_admin_action('user');
create trigger reviews_log after insert or update or delete on public.reviews
  for each row execute function public.log_admin_action('review');
create trigger categories_log after insert or update or delete on public.categories
  for each row execute function public.log_admin_action('category');
create trigger event_types_log after insert or update or delete on public.event_types
  for each row execute function public.log_admin_action('event_type');
create trigger cities_log after insert or update or delete on public.cities
  for each row execute function public.log_admin_action('city');
create trigger exchange_rates_log after insert or update or delete on public.exchange_rates
  for each row execute function public.log_admin_action('exchange_rate');
create trigger reports_log_resolution after update on public.reports
  referencing old table as old_rows new table as new_rows
  for each statement execute function public.log_report_resolutions();
create trigger reports_log_edit after update on public.reports
  for each row when (not (old.status = 'open' and new.status = 'resolved'))
  execute function public.log_admin_action('report');
create trigger reports_log_delete after delete on public.reports
  for each row execute function public.log_admin_action('report');

-- ---------------------------------------------------------------------------
-- The pages of the admin panel
-- Everyone else gets an error. Most run with the rights of the caller; those
-- that show email addresses cannot.
-- ---------------------------------------------------------------------------
create function public.admin_overview()
returns table (
  active_vendors bigint,
  hidden_vendors bigint, -- paused, or their owner is banned
  suspended_vendors bigint,
  unverified_vendors bigint,
  open_reports bigint,
  new_reviews bigint,
  new_users bigint
)
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    count(*) filter (where v.is_active and not v.is_suspended and not p.is_banned),
    count(*) filter (where not v.is_suspended and (not v.is_active or p.is_banned)),
    count(*) filter (where v.is_suspended),
    count(*) filter (where not v.is_verified),
    (select count(*) from public.reports r where r.status = 'open'),
    (select count(*) from public.reviews w where w.created_at > now() - interval '7 days'),
    (select count(*) from public.profiles u where u.created_at > now() - interval '7 days')
  from public.vendors v
  join public.profiles p on p.id = v.owner_id;
end;
$$;

-- The newest first. filter_by is 'unverified', 'suspended', 'paused' or null.
create function public.admin_vendors(
  search text default '',
  filter_by text default null,
  max_results integer default 21,
  skip integer default 0
)
returns table (
  id uuid,
  slug text,
  business_name text,
  owner_name text,
  is_owner_banned boolean,
  city_name_ar text,
  city_name_en text,
  is_verified boolean,
  is_active boolean,
  is_suspended boolean,
  suspended_reason text,
  created_at timestamptz,
  open_reports jsonb -- on the vendor itself, the oldest first
)
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    v.id, v.slug, v.business_name, p.display_name, p.is_banned, c.name_ar, c.name_en,
    v.is_verified, v.is_active, v.is_suspended, v.suspended_reason, v.created_at,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', r.id, 'reason', r.reason, 'details', r.details, 'created_at', r.created_at
        )
        order by r.created_at, r.id
      )
      from public.reports r
      where r.target_type = 'vendor' and r.target_id = v.id and r.status = 'open'
    ), '[]')
  from public.vendors v
  join public.profiles p on p.id = v.owner_id
  left join public.cities c on c.id = v.city_id
  where (
      strpos(lower(v.business_name), lower(coalesce(admin_vendors.search, ''))) > 0
      or strpos(v.slug, lower(coalesce(admin_vendors.search, ''))) > 0
    )
    and case admin_vendors.filter_by
      when 'unverified' then not v.is_verified
      when 'suspended' then v.is_suspended
      when 'paused' then not v.is_active
      else true
    end
  order by v.created_at desc, v.id
  limit least(greatest(admin_vendors.max_results, 0), 101)
  offset greatest(admin_vendors.skip, 0);
end;
$$;

-- The open reports, the oldest first. For a report on a review, "vendor" is the
-- one it is about and "person" its author; else the reported one and its owner.
-- They are null if what was reported no longer exists.
create function public.admin_reports(max_results integer default 21, skip integer default 0)
returns table (
  id uuid,
  target_type public.report_target_type,
  reason public.report_reason,
  details text,
  created_at timestamptz,
  reporter_name text,
  other_reports bigint, -- on the same target
  vendor jsonb,
  review jsonb,
  person jsonb
)
language plpgsql stable security invoker
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    r.id, r.target_type, r.reason, r.details, r.created_at, reporter.display_name,
    (
      select count(*) from public.reports o
      where o.target_type = r.target_type and o.target_id = r.target_id
        and o.status = 'open' and o.id <> r.id
    ),
    case when v.id is not null then jsonb_build_object(
      'slug', v.slug, 'business_name', v.business_name, 'bio_ar', v.bio_ar, 'bio_en', v.bio_en,
      'is_verified', v.is_verified, 'is_active', v.is_active, 'is_suspended', v.is_suspended,
      'is_public', public.is_vendor_public(v.id)
    ) end,
    case when w.id is not null then jsonb_build_object(
      'rating', w.rating, 'comment', w.comment, 'reply', w.vendor_reply,
      'created_at', w.created_at
    ) end,
    case when p.id is not null then jsonb_build_object(
      'id', p.id, 'name', p.display_name, 'is_banned', p.is_banned
    ) end
  from public.reports r
  left join public.profiles reporter on reporter.id = r.reporter_id
  left join public.reviews w on r.target_type = 'review' and w.id = r.target_id
  left join public.vendors v
    on v.id = case r.target_type when 'vendor' then r.target_id else w.vendor_id end
  left join public.profiles p
    on p.id = case r.target_type when 'vendor' then v.owner_id else w.author_id end
  where r.status = 'open'
  order by r.created_at, r.id
  limit least(greatest(admin_reports.max_results, 0), 101)
  offset greatest(admin_reports.skip, 0);
end;
$$;

-- The newest first. filter_by is 'admins', 'banned' or null.
create function public.admin_users(
  search text default '',
  filter_by text default null,
  max_results integer default 21,
  skip integer default 0
)
returns table (
  id uuid,
  display_name text,
  email text,
  role public.user_role,
  is_banned boolean,
  banned_reason text,
  created_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select p.id, p.display_name, u.email::text, p.role, p.is_banned, p.banned_reason, p.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  where (
      coalesce(admin_users.search, '') = ''
      or strpos(lower(p.display_name), lower(admin_users.search)) > 0
      or strpos(lower(u.email::text), lower(admin_users.search)) > 0
    )
    and case admin_users.filter_by
      when 'admins' then p.role = 'admin'
      when 'banned' then p.is_banned
      else true
    end
  order by p.created_at desc, p.id
  limit least(greatest(admin_users.max_results, 0), 101)
  offset greatest(admin_users.skip, 0);
end;
$$;

-- The newest first.
create function public.admin_log(max_results integer default 21, skip integer default 0)
returns table (
  id bigint,
  admin_name text, -- or else their email address
  action text,
  target_type text,
  target_id text,
  target_label text,
  reason text,
  details jsonb,
  created_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  return query
  select
    a.id, coalesce(p.display_name, u.email::text), a.action, a.target_type, a.target_id,
    a.target_label, a.reason, a.details, a.created_at
  from public.admin_actions a
  left join public.profiles p on p.id = a.admin_id
  left join auth.users u on u.id = a.admin_id
  order by a.created_at desc, a.id desc
  limit least(greatest(admin_log.max_results, 0), 101)
  offset greatest(admin_log.skip, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Function grants
-- ---------------------------------------------------------------------------
revoke execute on function
  public.guard_last_admin(), public.log_admin_action(), public.log_report_resolutions()
from public, anon, authenticated;

revoke execute on function
  public.require_admin(),
  public.resolve_report(uuid, public.report_resolution, text),
  public.admin_overview(),
  public.admin_vendors(text, text, integer, integer),
  public.admin_reports(integer, integer),
  public.admin_users(text, text, integer, integer),
  public.admin_log(integer, integer)
from public, anon;
grant execute on function
  public.require_admin(),
  public.resolve_report(uuid, public.report_resolution, text),
  public.admin_overview(),
  public.admin_vendors(text, text, integer, integer),
  public.admin_reports(integer, integer),
  public.admin_users(text, text, integer, integer),
  public.admin_log(integer, integer)
to authenticated;
