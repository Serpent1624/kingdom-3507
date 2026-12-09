-- Migration recorded on the Kingdom 3507 Supabase project.
begin;

create table public.kingdom_responses (
  member_id uuid not null,
  event text not null check (event in ('karuak', 'osiris', 'governor')),
  response jsonb not null check (jsonb_typeof(response) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (member_id, event)
);

alter table public.kingdom_responses enable row level security;
revoke all on public.kingdom_responses from public, anon, authenticated;
grant select, insert, update, delete on public.kingdom_responses to service_role;

commit;
