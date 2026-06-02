-- Smart Grain Silo — Supabase schema
-- Run in Supabase SQL Editor or via: supabase db push

create table if not exists public.readings (
  id serial primary key,
  timestamp timestamptz not null default now(),
  temperature_inside double precision not null,
  humidity_inside double precision not null,
  co2 double precision not null,
  grain_moisture double precision not null,
  temperature_outside double precision not null,
  humidity_outside double precision not null,
  status text not null
);

create table if not exists public.alerts (
  id serial primary key,
  created_at timestamptz not null default now(),
  severity text not null,
  status text not null,
  title_ar text not null,
  message_ar text not null
);

create index if not exists readings_timestamp_idx on public.readings (timestamp desc);

alter table public.readings enable row level security;
alter table public.alerts enable row level security;

-- Dashboard: read-only for anon (adjust for production auth)
create policy "readings_select_anon"
  on public.readings for select to anon using (true);

create policy "alerts_select_anon"
  on public.alerts for select to anon using (true);

-- ESP32 / service role inserts via API key on local server (recommended).
-- Optional: allow authenticated inserts only.
create policy "readings_insert_service"
  on public.readings for insert to service_role with check (true);

create policy "alerts_insert_service"
  on public.alerts for insert to service_role with check (true);

-- Realtime for live dashboard
alter publication supabase_realtime add table public.readings;
alter publication supabase_realtime add table public.alerts;
