create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('iat', extract(epoch from now())::bigint + 1000) $$;
create schema pm;
create type pm.employee_status as enum ('active','probation','suspended','terminated');
create type pm.cycle_status as enum ('draft','active','closed');
create type pm.app_role as enum ('employee','manager','hrbp','hr_admin','executive');
create type pm.plan_status as enum ('not_started','goal_draft','goal_pending','goal_approved','self_review','manager_review','calibration','released','acknowledged');
create table pm.employees (id uuid primary key default gen_random_uuid(), user_id uuid unique references auth.users(id) on delete set null,
  employee_code text not null unique, first_name_th text not null, last_name_th text not null, nickname text, email text,
  manager_id uuid references pm.employees(id), status pm.employee_status not null default 'active', created_at timestamptz not null default now());
create table pm.review_cycles (id uuid primary key default gen_random_uuid(), code text unique not null, name_th text not null, year smallint not null,
  start_date date not null, end_date date not null, status pm.cycle_status not null default 'draft');
create table pm.performance_plans (id uuid primary key default gen_random_uuid(), cycle_id uuid not null references pm.review_cycles(id) on delete cascade,
  employee_id uuid not null references pm.employees(id) on delete cascade, manager_id uuid references pm.employees(id), status pm.plan_status not null default 'not_started',
  unique (cycle_id, employee_id));
create table pm.user_roles (id uuid primary key default gen_random_uuid(), employee_id uuid not null references pm.employees(id), role pm.app_role not null);
create function pm.current_employee_id() returns uuid language sql stable security definer set search_path = pm as $$ select id from pm.employees where user_id = auth.uid() $$;
create function pm.hr_account() returns boolean language sql stable as $$ select coalesce(current_setting('request.hr', true), '') = '1' $$;
create function pm.has_role(r pm.app_role) returns boolean language sql stable security definer set search_path = pm as $$
  select exists (select 1 from pm.user_roles ur where ur.employee_id = pm.current_employee_id() and ur.role = r) or (r = 'hr_admin' and pm.hr_account()) $$;
create function pm.is_hr() returns boolean language sql stable security definer set search_path = pm as $$ select pm.has_role('hr_admin') or pm.has_role('hrbp') $$;
create table public.plfl_profile (user_id uuid, name text, role text);
grant usage on schema pm, public, auth to authenticated, anon;
alter table pm.employees add column termination_date date;
