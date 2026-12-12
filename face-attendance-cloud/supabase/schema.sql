create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.attendance_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'staff')),
  created_at timestamptz not null default now()
);

create table if not exists public.face_embeddings (
  user_id text primary key,
  name text not null,
  embedding extensions.vector(512) not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance_events (
  id bigint generated always as identity primary key,
  user_id text not null,
  name text not null,
  confidence real not null check (confidence between 0 and 1),
  bbox jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists attendance_events_created_at_idx
  on public.attendance_events (created_at desc);
create index if not exists attendance_events_user_created_idx
  on public.attendance_events (user_id, created_at desc);

alter table public.attendance_staff enable row level security;
alter table public.face_embeddings enable row level security;
alter table public.attendance_events enable row level security;

revoke all on public.attendance_staff from anon, authenticated;
revoke all on public.face_embeddings from anon, authenticated;
revoke all on public.attendance_events from anon, authenticated;
grant all on public.attendance_staff to service_role;
grant all on public.face_embeddings to service_role;
grant all on public.attendance_events to service_role;
grant usage, select on sequence public.attendance_events_id_seq to service_role;

create or replace function public.record_attendance_once(
  p_user_id text,
  p_name text,
  p_confidence real,
  p_bbox jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_user_id));

  if exists (
    select 1
    from public.attendance_events
    where user_id = p_user_id
      and created_at >= now() - interval '1 minute'
  ) then
    return false;
  end if;

  insert into public.attendance_events (user_id, name, confidence, bbox)
  values (p_user_id, p_name, p_confidence, p_bbox);
  return true;
end;
$$;

revoke all on function public.record_attendance_once(text, text, real, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_attendance_once(text, text, real, jsonb)
  to service_role;
