-- Limits how many phone numbers can be collected from one IP address.

-- Not part of the API.
create schema private;
revoke all on schema private from public;

-- Without it, the few possible IPv4 addresses could all be hashed and compared.
create table private.ip_salt (
  is_only boolean primary key default true check (is_only),
  salt text not null
);
insert into private.ip_salt (salt)
values (gen_random_uuid()::text || gen_random_uuid()::text);

create table private.contact_reveals (
  ip_hash bytea not null,
  revealed_at timestamptz not null default now()
);
create index contact_reveals_idx on private.contact_reveals (ip_hash, revealed_at);

alter table private.ip_salt enable row level security;
alter table private.contact_reveals enable row level security;

-- The salted hash of the address that the API request comes from. Null if this
-- is not a request to the API.
create function private.client_ip_hash()
returns bytea
language plpgsql stable security definer
set search_path = ''
as $$
declare
  headers json := nullif(current_setting('request.headers', true), '')::json;
  address text;
  ip inet;
begin
  if headers is null then
    return null;
  end if;
  -- Cloudflare, in front of every Supabase project, sets the first one itself.
  -- To the other it only adds the address at the end: what comes before is
  -- whatever the client claims.
  address := coalesce(
    headers ->> 'cf-connecting-ip',
    regexp_replace(headers ->> 'x-forwarded-for', '^.*,', '')
  );
  begin
    ip := trim(address)::inet;
    -- Whoever has an IPv6 address has at least the 2^64 that start the same.
    if family(ip) = 6 then
      ip := network(set_masklen(ip, 64));
    end if;
    address := ip::text;
  exception when invalid_text_representation then
    address := null;
  end;
  -- Those without an address share one limit, rather than have none.
  return (
    select sha256(convert_to(s.salt || coalesce(address, 'unknown'), 'UTF8'))
    from private.ip_salt s
  );
end;
$$;

-- As before, but at most 30 times per hour and address. The API answers the
-- error code PT429 with the HTTP status 429.
create or replace function public.get_vendor_contact(vendor_id uuid)
returns table (phone text, whatsapp text)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  client bytea := private.client_ip_hash();
begin
  if client is not null then
    -- One at a time per address: simultaneous requests would not see each other.
    perform pg_advisory_xact_lock(hashtextextended('contact:' || encode(client, 'hex'), 0));
    if (
      select count(*) from private.contact_reveals r
      where r.ip_hash = client and r.revealed_at > now() - interval '1 hour'
    ) >= 30 then
      raise exception 'too many contact details in an hour' using errcode = 'PT429';
    end if;
  end if;

  return query
    select c.phone, c.whatsapp
    from public.vendor_contacts c
    where c.vendor_id = get_vendor_contact.vendor_id
      and public.is_vendor_public(c.vendor_id);
  -- Only what was revealed counts.
  if found and client is not null then
    insert into private.contact_reveals (ip_hash) values (client);
  end if;
end;
$$;

-- Called once a day by the app, which has no more rights than its visitors.
-- They may call it too: what it deletes does not count any more.
create function public.delete_old_contact_reveals()
returns void
language sql volatile security definer
set search_path = ''
as $$
  delete from private.contact_reveals where revealed_at <= now() - interval '1 hour';
$$;

revoke execute on function private.client_ip_hash() from public;
revoke execute on function public.delete_old_contact_reveals() from public;
grant execute on function public.delete_old_contact_reveals()
to anon, authenticated, service_role;
