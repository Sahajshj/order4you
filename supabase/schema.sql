-- Order4you Database Schema & Policies

-- Enable uuid-ossp if not already enabled
create extension if not exists "uuid-ossp";

-- Drop existing triggers/functions if they exist to allow clean runs
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop function if exists public.check_tenant_membership(uuid, text[]);

-- Drop tables if they exist (in reverse dependency order)
drop table if exists public.service_requests cascade;
drop table if exists public.order_items cascade;
drop table if exists public.orders cascade;
drop table if exists public.menu_items cascade;
drop table if exists public.menu_categories cascade;
drop table if exists public.tables cascade;
drop table if exists public.tenant_memberships cascade;
drop table if exists public.profiles cascade;
drop table if exists public.tenants cascade;

--------------------------------------------------
-- 1. TENANTS TABLE
--------------------------------------------------
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  primary_color text not null default '#4f46e5',
  currency text not null default 'USD',
  tax_percent numeric not null default 0.00
);

--------------------------------------------------
-- 2. PROFILES TABLE (Linked to auth.users)
--------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  full_name text
);

--------------------------------------------------
-- 3. TENANT MEMBERSHIPS TABLE
--------------------------------------------------
create table public.tenant_memberships (
  user_id uuid references public.profiles(id) on delete cascade,
  tenant_id uuid references public.tenants(id) on delete cascade,
  role text not null check (role in ('admin', 'kitchen')),
  primary key (user_id, tenant_id)
);

--------------------------------------------------
-- 4. TABLES TABLE
--------------------------------------------------
create table public.tables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  qr_token uuid not null unique default gen_random_uuid()
);

--------------------------------------------------
-- 4.1. DINING SESSIONS TABLE
--------------------------------------------------
create table public.dining_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  table_id uuid not null references public.tables(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'closed')),
  started_at timestamptz not null default now(),
  closed_at timestamptz
);

--------------------------------------------------
-- 5. MENU CATEGORIES TABLE
--------------------------------------------------
create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0
);

--------------------------------------------------
-- 6. MENU ITEMS TABLE
--------------------------------------------------
create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  category_id uuid not null references public.menu_categories(id) on delete cascade,
  name text not null,
  description text,
  price_cents integer not null check (price_cents >= 0),
  image_url text,
  is_available boolean not null default true
);

--------------------------------------------------
-- 7. ORDERS TABLE
--------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number serial,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  table_id uuid not null references public.tables(id) on delete cascade,
  session_id uuid references public.dining_sessions(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'preparing', 'ready', 'served', 'completed', 'cancelled', 'rejected')),
  notes text,
  cancellation_reason text,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid')),
  created_at timestamptz not null default now()
);

--------------------------------------------------
-- 8. ORDER ITEMS TABLE
--------------------------------------------------
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  name_snapshot text not null,
  price_snapshot integer not null check (price_snapshot >= 0),
  quantity integer not null check (quantity > 0),
  notes text
);

--------------------------------------------------
-- 9. SERVICE REQUESTS TABLE
--------------------------------------------------
create table public.service_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  table_id uuid not null references public.tables(id) on delete cascade,
  type text not null check (type in ('call_waiter', 'request_bill')),
  status text not null default 'pending' check (status in ('pending', 'acknowledged', 'completed')),
  created_at timestamptz not null default now()
);

--------------------------------------------------
-- SECURITY DEFINER HELPER FUNCTION FOR RLS
--------------------------------------------------
create or replace function public.check_tenant_membership(t_id uuid, roles text[])
returns boolean security definer language plpgsql as $$
begin
  return exists (
    select 1 from public.tenant_memberships
    where tenant_memberships.user_id = auth.uid()
      and tenant_memberships.tenant_id = t_id
      and tenant_memberships.role = any(roles)
  );
end;
$$;

--------------------------------------------------
-- ROW LEVEL SECURITY (RLS) ACTIVATION
--------------------------------------------------
alter table public.tenants enable row level security;
alter table public.profiles enable row level security;
alter table public.tenant_memberships enable row level security;
alter table public.tables enable row level security;
alter table public.dining_sessions enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.service_requests enable row level security;

--------------------------------------------------
-- POLICIES
--------------------------------------------------

-- Tenants policies
create policy tenants_public_select on public.tenants
  for select using (true);

create policy tenants_admin_all on public.tenants
  for all using (public.check_tenant_membership(id, array['admin']));

-- Profiles policies
create policy profiles_select on public.profiles
  for select using (
    auth.uid() = id 
    or exists (select 1 from public.tenant_memberships where tenant_memberships.user_id = auth.uid())
  );

create policy profiles_update on public.profiles
  for update using (auth.uid() = id);

-- Tenant Memberships policies
create policy memberships_select on public.tenant_memberships
  for select using (
    user_id = auth.uid()
    or public.check_tenant_membership(tenant_id, array['admin'])
  );

create policy memberships_admin_all on public.tenant_memberships
  for all using (public.check_tenant_membership(tenant_id, array['admin']));

-- Tables policies
create policy tables_public_select on public.tables
  for select using (true);

create policy tables_admin_all on public.tables
  for all using (public.check_tenant_membership(tenant_id, array['admin']));

-- Dining Sessions policies
create policy dining_sessions_staff_all on public.dining_sessions
  for all using (public.check_tenant_membership(tenant_id, array['admin', 'kitchen']));

create policy dining_sessions_anon_select on public.dining_sessions
  for select using (
    status = 'active'
    and table_id in (
      select id from public.tables 
      where qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
  );

-- Menu Categories policies
create policy categories_public_select on public.menu_categories
  for select using (true);

create policy categories_admin_all on public.menu_categories
  for all using (public.check_tenant_membership(tenant_id, array['admin']));

-- Menu Items policies
create policy items_public_select on public.menu_items
  for select using (true);

create policy items_admin_all on public.menu_items
  for all using (public.check_tenant_membership(tenant_id, array['admin']));

-- Orders policies
create policy orders_staff_select on public.orders
  for select using (public.check_tenant_membership(tenant_id, array['admin', 'kitchen']));

create policy orders_staff_update on public.orders
  for update using (public.check_tenant_membership(tenant_id, array['admin', 'kitchen']));

create policy orders_anon_insert on public.orders
  for insert with check (
    exists (
      select 1 from public.tables 
      where tables.id = table_id 
        and tables.tenant_id = orders.tenant_id
        and tables.qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
  );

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

-- Order Items policies
create policy items_staff_select on public.order_items
  for select using (
    exists (
      select 1 from public.orders 
      where orders.id = order_items.order_id 
        and public.check_tenant_membership(orders.tenant_id, array['admin', 'kitchen'])
    )
  );

create policy order_items_anon_insert on public.order_items
  for insert with check (
    exists (
      select 1 from public.orders
      join public.tables on orders.table_id = tables.id
      where orders.id = order_items.order_id 
        and tables.qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
  );

create policy order_items_anon_select on public.order_items
  for select using (
    exists (
      select 1 from public.orders
      join public.tables on orders.table_id = tables.id
      where orders.id = order_items.order_id 
        and tables.qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
  );

-- Service Requests policies
create policy service_requests_staff_select on public.service_requests
  for select using (public.check_tenant_membership(tenant_id, array['admin', 'kitchen']));

create policy service_requests_staff_update on public.service_requests
  for update using (public.check_tenant_membership(tenant_id, array['admin', 'kitchen']));

create policy service_requests_anon_insert on public.service_requests
  for insert with check (
    exists (
      select 1 from public.tables 
      where tables.id = table_id 
        and tables.tenant_id = service_requests.tenant_id
        and tables.qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
  );

create policy service_requests_anon_select on public.service_requests
  for select using (
    table_id in (
      select id from public.tables 
      where qr_token = coalesce(nullif(current_setting('request.headers', true)::json->>'x-qr-token', ''), null)::uuid
    )
  );

--------------------------------------------------
-- TRIGGERS FOR PROFILES INTEGRATION
--------------------------------------------------
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id, 
    new.email, 
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

--------------------------------------------------
-- TRIGGERS FOR DINING SESSIONS & TRANSITIONS
--------------------------------------------------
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

create trigger trg_assign_dining_session_on_order
  before insert on public.orders
  for each row execute procedure public.assign_dining_session_on_order();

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

create trigger trg_check_order_status_transition
  before update of status on public.orders
  for each row execute procedure public.check_order_status_transition();

--------------------------------------------------
-- ENABLE REALTIME ON KEY TABLES
--------------------------------------------------
begin;
  -- Try adding tables to realtime publication (or create publication if missing, but it is default on Supabase)
  alter publication supabase_realtime add table public.orders;
  alter publication supabase_realtime add table public.service_requests;
commit;
