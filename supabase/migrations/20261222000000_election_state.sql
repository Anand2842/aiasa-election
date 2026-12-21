-- Everything the site needs to know about the election, in one round trip.
create function public.election_state() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(e) || jsonb_build_object('phase', public.election_phase(), 'started', public.voting_started())
  from public.election e
$$;
revoke execute on function public.election_state() from public, anon, authenticated;
grant execute on function public.election_state() to service_role;
