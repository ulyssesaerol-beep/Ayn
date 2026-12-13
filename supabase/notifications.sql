-- Ayn crew notifications.
-- Run this once in the Supabase SQL editor, after schema.sql. It is safe to
-- run again.
--
-- One row per message to the crew: an automatic heads-up ('warning') or a
-- page from the console button or the dashboard ('dispatch'). The server
-- writes rows with the service role key; dashboards read them and follow
-- changes over realtime, so an acknowledgement tapped in Telegram shows up on
-- every screen.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  -- 'warning': automatic heads-up when the intake first turns amber in a run
  -- 'dispatch': a person paged the crew (console button or dashboard)
  kind text not null,
  -- 'auto', 'dashboard' or 'console'
  source text,
  train_id text not null,
  plant_id text not null,
  -- forecast hour on screen when it was sent
  hour integer not null check (hour between 0 and 72),
  message text not null,
  -- stops the same heads-up being sent twice in one playback run
  dedupe_key text unique,
  telegram_chat_id text,
  telegram_message_id bigint,
  sent_at timestamptz not null default now(),
  delivered boolean not null default false,
  acknowledged_at timestamptz,
  acknowledged_by text
);

-- Upgrades a table made by an earlier version of this file.
alter table public.notifications add column if not exists source text;
alter table public.notifications add column if not exists progress jsonb not null default '[]'::jsonb;
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in ('warning', 'dispatch', 'auto', 'manual'));

create index if not exists notifications_sent_at_idx on public.notifications (sent_at desc);

alter table public.notifications enable row level security;

drop policy if exists "notifications are public" on public.notifications;
create policy "notifications are public"
  on public.notifications for select
  to anon, authenticated
  using (true);

grant select on public.notifications to anon, authenticated;
grant all on public.notifications to service_role;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then null;
end $$;
