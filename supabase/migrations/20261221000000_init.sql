-- AIASA election portal. One database = one election.
-- Every table is locked down with RLS and no policies: only the server (service_role)
-- can reach data, and even it can touch ballots only through the functions below.

-- ───────────────────────────── tables ─────────────────────────────

create table public.election (
  id int primary key default 1 check (id = 1),
  title text not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'paused', 'closed')),
  photo_policy text not null default 'optional' check (photo_policy in ('off', 'optional', 'required')),
  support_email text,
  closed_at timestamptz,
  results_published_at timestamptz,
  check (closes_at > opens_at)
);

insert into public.election (title, opens_at, closes_at)
values ('AIASA Election 2026', '2026-12-24 10:00+05:30', '2026-12-24 16:00+05:30');

create table public.admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  full_name text not null,
  auth_user_id uuid unique references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.voters (
  id uuid primary key default gen_random_uuid(),
  membership_id text not null unique check (membership_id = upper(membership_id) and membership_id !~ '\s'),
  email text not null unique check (email = lower(email)),
  full_name text not null,
  mobile text,
  institution text,
  is_active boolean not null default true,
  invite_token_hash text unique,
  invite_sent_at timestamptz,
  invite_used_at timestamptz,
  auth_user_id uuid unique references auth.users (id) on delete set null,
  verified_at timestamptz,
  photo_status text not null default 'none' check (photo_status in ('none', 'submitted', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  position int not null default 0
);

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id) on delete restrict,
  full_name text not null,
  institution text,
  vision text not null,
  mission text not null,
  goals text not null,
  photo_path text not null,
  manifesto_path text not null,
  is_active boolean not null default true,
  position int not null default 0,
  unique (id, category_id)
);
create index on public.candidates (category_id);

-- Who has voted in which category. Deliberately has no timestamp: a time here could be
-- matched against request logs or the ballot box.
create table public.vote_receipts (
  voter_id uuid not null references public.voters (id) on delete restrict,
  category_id uuid not null references public.categories (id) on delete restrict,
  primary key (voter_id, category_id)
);

-- What was voted. No voter reference, no timestamp.
create table public.ballots (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null,
  candidate_id uuid not null,
  foreign key (candidate_id, category_id) references public.candidates (id, category_id) on delete restrict
);
create index on public.ballots (category_id, candidate_id);

create table public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('invite', 'login', 'admin')),
  email text not null,
  voter_id uuid references public.voters (id) on delete cascade,
  admin_id uuid references public.admins (id) on delete cascade,
  attempts int not null default 0,
  expires_at timestamptz not null default now() + interval '10 minutes',
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.otp_challenges (email, created_at desc);

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);

create table public.security_events (
  id bigint generated always as identity primary key,
  type text not null,
  voter_id uuid references public.voters (id) on delete set null,
  ip_hash text,
  detail text,
  created_at timestamptz not null default now()
);
create index on public.security_events (created_at desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  admin_email text not null,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ───────────────────────────── election state ─────────────────────────────

create function public.election_phase() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when status = 'draft' then 'draft'
    when status = 'closed' or clock_timestamp() >= closes_at then 'closed'
    when status = 'paused' then 'paused'
    when clock_timestamp() < opens_at then 'upcoming'
    else 'live'
  end from public.election
$$;

-- True from the moment voting could have begun. Freezes the voter list, the candidates
-- and the election settings.
create function public.voting_started() returns boolean
language sql stable security definer set search_path = '' as $$
  select (status <> 'draft' and clock_timestamp() >= opens_at)
      or status = 'closed'
      or exists (select 1 from public.ballots)
  from public.election
$$;

create function public.guard_election() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.title, new.opens_at, new.closes_at, new.photo_policy)
     is distinct from (old.title, old.opens_at, old.closes_at, old.photo_policy)
     and public.voting_started() then
    raise exception 'Election settings are locked once voting has started.';
  end if;

  if new.status <> old.status then
    if old.status = 'closed' then
      raise exception 'A closed election cannot be reopened.';
    end if;
    if new.status = 'draft' and public.voting_started() then
      raise exception 'Voting has started, so the election cannot return to draft.';
    end if;
    if new.status = 'paused' and old.status = 'draft' then
      raise exception 'Only an approved election can be paused.';
    end if;
    if new.status = 'closed' and old.status = 'draft' then
      raise exception 'Only an approved election can be closed.';
    end if;
    if new.status = 'scheduled' and old.status = 'draft' then
      if new.closes_at <= clock_timestamp() then
        raise exception 'The closing time is already in the past.';
      end if;
      if not exists (select 1 from public.voters where is_active) then
        raise exception 'Import the voter list first.';
      end if;
      if not exists (select 1 from public.categories) then
        raise exception 'Add at least one category first.';
      end if;
      if exists (
        select 1 from public.categories c
        where not exists (select 1 from public.candidates x where x.category_id = c.id and x.is_active)
      ) then
        raise exception 'Every category needs at least one active candidate.';
      end if;
    end if;
    if new.status = 'closed' then new.closed_at := clock_timestamp(); end if;
  end if;

  if new.results_published_at is distinct from old.results_published_at then
    if old.results_published_at is not null then
      raise exception 'Results have already been published.';
    end if;
    if public.election_phase() <> 'closed' then
      raise exception 'Results can be published only after voting has closed.';
    end if;
  end if;
  return new;
end $$;
create trigger guard before update on public.election
  for each row execute function public.guard_election();

create function public.guard_frozen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.voting_started() then
    raise exception 'Voting has started: % can no longer be changed.',
      case when tg_table_name = 'voters' then 'the voter list' else 'categories and candidates' end;
  end if;
  return coalesce(new, old);
end $$;
create trigger frozen before insert or update or delete on public.categories
  for each row execute function public.guard_frozen();
create trigger frozen before insert or update or delete on public.candidates
  for each row execute function public.guard_frozen();
create trigger frozen before insert or delete on public.voters
  for each row execute function public.guard_frozen();

-- An email change moves a person's right to vote, so it is impossible once the member has
-- verified, and it kills any outstanding invitation.
create function public.guard_voter_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.membership_id <> old.membership_id then
    raise exception 'A membership ID cannot be changed.';
  end if;
  if new.email <> old.email then
    if old.verified_at is not null then
      raise exception 'This member has already verified, so their email cannot be changed.';
    end if;
    new.invite_token_hash := null;
    new.invite_sent_at := null;
  end if;
  return new;
end $$;
create trigger guard_email before update on public.voters
  for each row execute function public.guard_voter_email();

create function public.reject_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% records are permanent and cannot be changed or deleted.', tg_table_name;
end $$;
create trigger immutable before update or delete on public.ballots
  for each row execute function public.reject_change();
create trigger immutable_truncate before truncate on public.ballots
  for each statement execute function public.reject_change();
create trigger immutable before update or delete on public.vote_receipts
  for each row execute function public.reject_change();
create trigger immutable_truncate before truncate on public.vote_receipts
  for each statement execute function public.reject_change();
create trigger immutable before update or delete on public.audit_log
  for each row execute function public.reject_change();
create trigger immutable_truncate before truncate on public.audit_log
  for each statement execute function public.reject_change();

-- ───────────────────────────── voting ─────────────────────────────

-- The only way a ballot can be created. One transaction: the receipt's primary key claims
-- the voter's single vote in this category, then the anonymous ballot is dropped in.
create function public.cast_vote(p_auth_user_id uuid, p_category_id uuid, p_candidate_id uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_voter public.voters;
  v_policy text;
begin
  -- Blocks a concurrent close/pause until this vote is in (and vice versa).
  select photo_policy into v_policy from public.election for share;
  if public.election_phase() <> 'live' then return 'not_open'; end if;

  select * into v_voter from public.voters
  where auth_user_id = p_auth_user_id and is_active and verified_at is not null
  for share;
  if not found then return 'not_eligible'; end if;

  if v_policy = 'required' and v_voter.photo_status not in ('submitted', 'approved') then
    return 'photo_required';
  end if;

  if not exists (
    select 1 from public.candidates
    where id = p_candidate_id and category_id = p_category_id and is_active
  ) then return 'invalid_candidate'; end if;

  insert into public.vote_receipts (voter_id, category_id)
  values (v_voter.id, p_category_id) on conflict do nothing;
  if not found then return 'already_voted'; end if;

  insert into public.ballots (category_id, candidate_id) values (p_category_id, p_candidate_id);
  return 'ok';
end $$;

-- ───────────────────────────── sign-in ─────────────────────────────

-- Records a code request. Unknown emails get a row too, so the response never reveals
-- whether an address is registered.
create function public.create_otp_challenge(p_purpose text, p_email text, p_voter_id uuid, p_admin_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_count int;
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('otp:' || p_email));
  select max(created_at), count(*) into v_last, v_count
  from public.otp_challenges where email = p_email and created_at > now() - interval '1 hour';
  if v_last > now() - interval '60 seconds' then
    return jsonb_build_object('error', 'cooldown',
      'wait', ceil(extract(epoch from v_last + interval '60 seconds' - now())));
  end if;
  if v_count >= 8 then return jsonb_build_object('error', 'too_many'); end if;
  insert into public.otp_challenges (purpose, email, voter_id, admin_id)
  values (p_purpose, p_email, p_voter_id, p_admin_id) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- Spends one of five attempts before the code is checked, so parallel guesses can't
-- exceed the limit.
create function public.use_otp_attempt(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.otp_challenges;
begin
  update public.otp_challenges set attempts = attempts + 1
  where id = p_id and consumed_at is null and expires_at > now() and attempts < 5
  returning * into v;
  if found then
    return jsonb_build_object('email', v.email, 'purpose', v.purpose,
      'known', v.voter_id is not null or v.admin_id is not null,
      'voter_id', v.voter_id, 'left', 5 - v.attempts);
  end if;
  select * into v from public.otp_challenges where id = p_id;
  if found and v.attempts >= 5 then
    return jsonb_build_object('error', 'locked', 'voter_id', v.voter_id);
  end if;
  return jsonb_build_object('error', 'expired');
end $$;

-- Called after Supabase Auth has accepted the code. Links the auth account to the voter or
-- admin and uses up the invitation.
create function public.complete_otp_challenge(p_id uuid, p_auth_user_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v public.otp_challenges;
begin
  update public.otp_challenges set consumed_at = now()
  where id = p_id and consumed_at is null returning * into v;
  if not found then return false; end if;

  if v.purpose = 'invite' then
    update public.voters
    set auth_user_id = p_auth_user_id, verified_at = now(), invite_used_at = now()
    where id = v.voter_id and email = v.email and is_active
      and invite_token_hash is not null and invite_used_at is null;
  elsif v.purpose = 'login' then
    update public.voters set auth_user_id = p_auth_user_id
    where id = v.voter_id and email = v.email and is_active and verified_at is not null;
  else
    update public.admins set auth_user_id = p_auth_user_id
    where id = v.admin_id and email = v.email;
  end if;
  return found;
end $$;

create function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_hits int;
begin
  insert into public.rate_limits as r (key) values (p_key)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- ───────────────────────────── administration ─────────────────────────────

create function public.import_voters(p_rows jsonb, p_admin_email text) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.voters (membership_id, full_name, email, mobile, institution)
  select membership_id, full_name, email, mobile, institution
  from jsonb_to_recordset(p_rows)
    as t(membership_id text, full_name text, email text, mobile text, institution text)
  on conflict do nothing;
  get diagnostics v_count = row_count;
  insert into public.audit_log (admin_email, action, details)
  values (p_admin_email, 'voters.import',
    jsonb_build_object('submitted', jsonb_array_length(p_rows), 'added', v_count));
  return v_count;
end $$;

create function public.set_invite_tokens(p_rows jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.voters v set invite_token_hash = t.hash
  from jsonb_to_recordset(p_rows) as t(id uuid, hash text)
  where v.id = t.id and v.invite_used_at is null
$$;

create function public.set_election_status(p_status text, p_admin_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old text;
begin
  select status into v_old from public.election for update;
  update public.election set status = p_status where id = 1;
  insert into public.audit_log (admin_email, action, details)
  values (p_admin_email, 'election.status', jsonb_build_object('from', v_old, 'to', p_status));
end $$;

create function public.election_results() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.election_phase() <> 'closed' then
    raise exception 'Results are sealed until voting has closed.';
  end if;
  return jsonb_build_object(
    'eligible', (select count(*) from public.voters where is_active
                   or id in (select voter_id from public.vote_receipts)),
    'participated', (select count(distinct voter_id) from public.vote_receipts),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name,
        'ballots', (select count(*) from public.ballots b where b.category_id = c.id),
        'receipts', (select count(*) from public.vote_receipts r where r.category_id = c.id),
        'candidates', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', x.id, 'name', x.full_name, 'institution', x.institution,
            'photo_path', x.photo_path, 'votes', x.votes)
            order by x.votes desc, x.full_name), '[]')
          from (
            select k.*, (select count(*) from public.ballots b where b.candidate_id = k.id) as votes
            from public.candidates k where k.category_id = c.id and k.is_active
          ) x)
      ) order by c.position, c.name) from public.categories c), '[]')
  );
end $$;

create function public.publish_results(p_admin_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.categories c
    where (select count(*) from public.ballots b where b.category_id = c.id)
       <> (select count(*) from public.vote_receipts r where r.category_id = c.id)
  ) then
    raise exception 'Integrity check failed: ballots and voter receipts do not match.';
  end if;
  update public.election set results_published_at = now() where id = 1;
  insert into public.audit_log (admin_email, action) values (p_admin_email, 'results.publish');
end $$;

create function public.admin_overview() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'registered', (select count(*) from public.voters),
    'eligible', (select count(*) from public.voters where is_active
                   or id in (select voter_id from public.vote_receipts)),
    'invited', (select count(*) from public.voters where is_active and invite_sent_at is not null),
    'verified', (select count(*) from public.voters where is_active and verified_at is not null),
    'photos_pending', (select count(*) from public.voters where photo_status = 'submitted'),
    'participated', (select count(distinct voter_id) from public.vote_receipts),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
        'candidates', (select count(*) from public.candidates k where k.category_id = c.id and k.is_active),
        'votes', (select count(*) from public.vote_receipts r where r.category_id = c.id)
      ) order by c.position, c.name) from public.categories c), '[]')
  )
$$;

-- One JSON value, so PostgREST's 1000-row cap can't silently truncate an export.
create function public.participation_report() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'membership_id', v.membership_id, 'full_name', v.full_name, 'institution', v.institution,
    'active', v.is_active, 'invited', v.invite_sent_at is not null,
    'verified', v.verified_at is not null, 'photo_status', v.photo_status,
    'voted', (select coalesce(jsonb_agg(r.category_id), '[]') from public.vote_receipts r where r.voter_id = v.id)
  ) order by v.membership_id), '[]') from public.voters v
$$;

-- Connections from which many different members have verified. Often a hostel or campus
-- network, so this is a prompt to look, not proof of misuse.
create function public.shared_connections() returns table (ip_hash text, members bigint, last_seen timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.ip_hash, count(distinct e.voter_id), max(e.created_at)
  from public.security_events e
  where e.type = 'voter_verified' and e.ip_hash is not null
  group by e.ip_hash having count(distinct e.voter_id) >= 5
  order by 2 desc limit 20
$$;

-- ───────────────────────────── privileges ─────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['election', 'admins', 'voters', 'categories', 'candidates', 'vote_receipts',
    'ballots', 'otp_challenges', 'rate_limits', 'security_events', 'audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, service_role', t);
  end loop;
end $$;

grant select, update on public.election to service_role;
grant select, insert, delete on public.admins to service_role;
grant select, update on public.voters to service_role;
grant select, insert, update, delete on public.categories, public.candidates to service_role;
grant select on public.vote_receipts to service_role;
grant select, insert on public.security_events, public.audit_log to service_role;
-- ballots, otp_challenges, rate_limits: no direct access, functions only.

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- ───────────────────────────── storage ─────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('candidates', 'candidates', true, 5242880, array['image/jpeg', 'application/pdf']),
  ('voter-photos', 'voter-photos', false, 2097152, array['image/jpeg']);
