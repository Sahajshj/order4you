-- 1. Alter orders table status constraint and add new columns
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check 
  check (status in ('pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled', 'rejected'));

alter table public.orders add column if not exists cancellation_reason text;
alter table public.orders add column if not exists payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid'));
alter table public.orders add column if not exists order_number serial;

-- 2. Create dining_sessions table
create table if not exists public.dining_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  table_id uuid not null references public.tables(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'closed')),
  started_at timestamptz not null default now(),
  closed_at timestamptz
);

-- Enable RLS on dining_sessions
alter table public.dining_sessions enable row level security;

-- Add session_id reference to orders table
alter table public.orders add column if not exists session_id uuid references public.dining_sessions(id) on delete set null;

-- 3. Trigger to assign or create dining sessions on order insertion
create or replace function public.assign_dining_session_on_order()
returns trigger as $$
declare
  active_session_id uuid;
begin
  select id into active_session_id
  from public.dining_sessions
  where table_id = new.table_id
    and tenant_id = new.tenant_id
    and status = 'active'
  limit 1;

  if active_session_id is null then
    insert into public.dining_sessions (tenant_id, table_id, status, started_at)
    values (new.tenant_id, new.table_id, 'active', now())
    returning id into active_session_id;
  end if;

  new.session_id := active_session_id;
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_assign_dining_session_on_order on public.orders;
create trigger trg_assign_dining_session_on_order
  before insert on public.orders
  for each row execute procedure public.assign_dining_session_on_order();

-- 4. Trigger to check order status transitions
create or replace function public.check_order_status_transition()
returns trigger as $$
begin
  if old.status = new.status then
    return new;
  end if;

  if old.status in ('completed', 'cancelled', 'rejected') then
    raise exception 'Cannot transition order from terminal status %', old.status;
  end if;

  if new.status in ('cancelled', 'rejected') then
    return new;
  end if;

  if old.status = 'pending' and new.status != 'accepted' then
    raise exception 'Invalid status transition from pending to %', new.status;
  elsif old.status = 'accepted' and new.status != 'preparing' then
    raise exception 'Invalid status transition from accepted to %', new.status;
  elsif old.status = 'preparing' and new.status != 'ready' then
    raise exception 'Invalid status transition from preparing to %', new.status;
  elsif old.status = 'ready' and new.status != 'served' then
    raise exception 'Invalid status transition from ready to %', new.status;
  elsif old.status = 'served' and new.status != 'completed' then
    raise exception 'Invalid status transition from served to %', new.status;
  end if;

  if new.status = 'completed' and new.payment_status != 'paid' then
    raise exception 'Cannot mark order as completed because it is unpaid';
  end if;

  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_check_order_status_transition on public.orders;
create trigger trg_check_order_status_transition
  before update of status on public.orders
  for each row execute procedure public.check_order_status_transition();

-- 5. RLS policies for dining_sessions and updated orders policies
-- RLS for dining_sessions
drop policy if exists dining_sessions_staff_all on public.dining_sessions;
create policy dining_sessions_staff_all on public.dining_sessions
  for all using (public.check_tenant_membership(tenant_id, array['admin', 'kitchen']));

drop policy if exists dining_sessions_anon_select on public.dining_sessions;
create policy dining_sessions_anon_select on public.dining_sessions
  for select using (
    status = 'active'
    and table_id in (
      select id from public.tables 
      where qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
  );

-- Update RLS for orders to restrict anon read to active dining session
drop policy if exists orders_anon_select on public.orders;
create policy orders_anon_select on public.orders
  for select using (
    table_id in (
      select id from public.tables 
      where qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
    and exists (
      select 1 from public.dining_sessions
      where dining_sessions.id = orders.session_id
        and dining_sessions.status = 'active'
    )
  );
