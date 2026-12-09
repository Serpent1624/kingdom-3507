create table public.kingdom_response_round (
  id smallint primary key check (id = 1),
  round integer not null check (round > 0)
);
insert into public.kingdom_response_round (id, round) values (1, 1);

create table public.kingdom_response_archive (
  round integer primary key,
  archived_at timestamptz not null default now(),
  responses jsonb not null check (jsonb_typeof(responses) = 'array')
);

alter table public.kingdom_response_round enable row level security;
alter table public.kingdom_response_archive enable row level security;
revoke all on public.kingdom_response_round, public.kingdom_response_archive from public, anon, authenticated;
grant select, update on public.kingdom_response_round to service_role;
grant select, insert on public.kingdom_response_archive to service_role;

create function public.kingdom_reset_responses(expected_round integer) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  next_round integer;
  archived_count integer;
begin
  update public.kingdom_response_round as state
  set round = state.round + 1
  where state.id = 1 and state.round = expected_round
  returning state.round into next_round;

  if not found then return null; end if;

  lock table public.kingdom_responses in share row exclusive mode;
  with archived as (
    delete from public.kingdom_responses returning *
  )
  insert into public.kingdom_response_archive (round, responses)
  select expected_round, coalesce(jsonb_agg(to_jsonb(archived)), '[]'::jsonb) from archived
  returning jsonb_array_length(responses) into archived_count;

  return jsonb_build_object('round', next_round, 'archived', archived_count);
end;
$$;

create function public.kingdom_change_response(
  expected_round integer, player_id uuid, event_id text, response_value jsonb
) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.kingdom_response_round
  where id = 1 and round = expected_round for share;
  if not found then return false; end if;

  if response_value is null then
    delete from public.kingdom_responses where member_id = player_id and event = event_id;
  else
    insert into public.kingdom_responses (member_id, event, response, updated_at)
    values (player_id, event_id, response_value, now())
    on conflict (member_id, event) do update
    set response = excluded.response, updated_at = excluded.updated_at;
  end if;
  return true;
end;
$$;

revoke all on function public.kingdom_reset_responses(integer) from public, anon, authenticated;
revoke all on function public.kingdom_change_response(integer, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.kingdom_reset_responses(integer) to service_role;
grant execute on function public.kingdom_change_response(integer, uuid, text, jsonb) to service_role;
