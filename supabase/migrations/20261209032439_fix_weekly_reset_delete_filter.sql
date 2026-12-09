create or replace function public.kingdom_reset_responses(expected_round integer) returns jsonb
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
    delete from public.kingdom_responses
    where event in ('karuak', 'osiris', 'governor')
    returning *
  )
  insert into public.kingdom_response_archive (round, responses)
  select expected_round, coalesce(jsonb_agg(to_jsonb(archived)), '[]'::jsonb) from archived
  returning jsonb_array_length(responses) into archived_count;

  return jsonb_build_object('round', next_round, 'archived', archived_count);
end;
$$;
