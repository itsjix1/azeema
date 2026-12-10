-- Exchange rates that admins can change, in place of fixed ones.

-- Every currency but the dinar, which the others are converted to.
create table public.exchange_rates (
  currency text primary key check (currency ~ '^[A-Z]{3}$' and currency <> 'IQD'),
  iqd_per_unit numeric(14, 4) not null check (iqd_per_unit > 0),
  updated_at timestamptz not null default now()
);

insert into public.exchange_rates (currency, iqd_per_unit) values ('USD', 1310), ('EUR', 1500);

-- Saving the same rate again confirms that it is still right.
create trigger exchange_rates_set_updated_at
  before update on public.exchange_rates
  for each row execute function public.set_updated_at();

-- The search runs with the rights of the visitor, who therefore reads the rates.
alter table public.exchange_rates enable row level security;
create policy "Anyone reads exchange rates" on public.exchange_rates
  for select to anon, authenticated using (true);
create policy "Admins update exchange rates" on public.exchange_rates
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on public.exchange_rates from anon, authenticated;
grant select on public.exchange_rates to anon, authenticated;
grant update (iqd_per_unit) on public.exchange_rates to authenticated;
grant all on public.exchange_rates to service_role;

-- Amounts in different currencies, made comparable for sorting and filtering.
-- Null for currencies without a rate.
create or replace function public.approximate_iqd(amount integer, currency text)
returns bigint
language sql stable
set search_path = ''
as $$
  select round(approximate_iqd.amount * case
    when approximate_iqd.currency = 'IQD' then 1
    else (
      select r.iqd_per_unit
      from public.exchange_rates r
      where r.currency = approximate_iqd.currency
    )
  end)::bigint;
$$;
