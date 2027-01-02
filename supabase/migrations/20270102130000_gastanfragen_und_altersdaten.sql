-- BadminOne: Turnieranfragen ohne Konto und Schutz der Geburtsjahre
-- ENTWURF - erst nach Freigabe in Supabase einspielen.

begin;

-- ---------------------------------------------------------------------------
-- 1) Altersdaten
--    Altersklasse oeffentlich, Geburtsjahr nur ueber eine gepruefte Funktion.
-- ---------------------------------------------------------------------------
grant select (turnierde_age_class) on public.players to anon;

-- Spaltenrechte statt Tabellenrecht: alles ausser turnierde_birth_year.
-- Hinweis: Neue Spalten in players muessen kuenftig einzeln freigegeben werden.
revoke select on public.players from authenticated;
grant select (
  id, team, name, ranking_position, gender, sheet_key, active, user_id,
  created_at, updated_at, source_key, source_row, synced_at,
  ranking_team_start, club_id,
  turnierde_player_id, turnierde_gender, turnierde_youth, turnierde_age_class,
  turnierde_games_played, turnierde_source_url, turnierde_imported_at,
  skill_check_status, skill_checked_at, skill_checked_by, skill_check_note,
  skill_checked_team_id, skill_checked_league, skill_checked_league_level,
  skill_checked_season, is_external_profile, external_profile_created_at
) on public.players to authenticated;

-- Erwachsene: fuer alle Angemeldeten. Jugend (bis einschliesslich des Jahres,
-- in dem die Person 18 wird): nur die Person selbst, der eigene Verein,
-- die Leitung eines Turniers mit dieser Meldung und Admins.
create or replace function public.get_player_birth_years(p_player_ids bigint[])
returns table (player_id bigint, birth_year integer)
language sql stable security definer set search_path to ''
as $$
  select p.id, p.turnierde_birth_year
  from public.players p
  where auth.uid() is not null
    and p.id = any (coalesce(p_player_ids, '{}'::bigint[]))
    and p.active is true
    and p.turnierde_birth_year is not null
    and (
      extract(year from now())::integer - p.turnierde_birth_year > 18
      or p.user_id = auth.uid()
      or exists (
        select 1 from public.player_accounts pa
        where pa.player_id = p.id and pa.user_id = auth.uid() and pa.active is true
      )
      or public.is_club_member(p.club_id, auth.uid())
      or public.manages_club(p.club_id)
      or exists (
        select 1
        from public.tournament_registration_members m
        join public.tournament_registrations r on r.id = m.registration_id
        join public.tournament_competitions c on c.id = r.competition_id
        where m.player_id = p.id
          and r.status in ('pending', 'confirmed', 'waitlisted')
          and public.can_manage_tournament(c.tournament_id, 'registrations')
      )
    );
$$;
revoke all on function public.get_player_birth_years(bigint[]) from public, anon;
grant execute on function public.get_player_birth_years(bigint[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Turnieranfragen ohne Konto
-- ---------------------------------------------------------------------------
create table public.tournament_guest_requests (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  competition_id uuid not null references public.tournament_competitions(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  contact_name text not null,
  contact_email text not null,
  contact_phone text,
  team_name text,
  players jsonb not null check (jsonb_typeof(players) = 'array'),
  message text,
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  registration_id uuid references public.tournament_registrations(id) on delete set null
);
create index tournament_guest_requests_tournament_idx
  on public.tournament_guest_requests (tournament_id, status, created_at);
create index tournament_guest_requests_competition_idx
  on public.tournament_guest_requests (competition_id);
-- Je E-Mail und Wettbewerb nur eine offene Anfrage.
create unique index tournament_guest_requests_one_open_idx
  on public.tournament_guest_requests (competition_id, lower(contact_email))
  where status = 'pending';

alter table public.tournament_guest_requests enable row level security;
revoke all on public.tournament_guest_requests from anon, authenticated;
grant select on public.tournament_guest_requests to authenticated;
create policy tournament_guest_requests_manager_read
  on public.tournament_guest_requests for select to authenticated
  using (public.can_manage_tournament(tournament_id, 'registrations'));

-- Prueft und bereinigt die Spielerliste nach den Regeln des Wettbewerbs.
create or replace function private.clean_guest_request_players(
  p_competition_id uuid, p_players jsonb
) returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare
  c public.tournament_competitions%rowtype;
  v_item jsonb;
  v_result jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_name text; v_key text; v_gender text; v_league text; v_club text;
  v_n integer; v_women integer := 0; v_men integer := 0;
begin
  select * into c from public.tournament_competitions where id = p_competition_id;
  if not found then raise exception 'Wettbewerb nicht gefunden.'; end if;
  if jsonb_typeof(p_players) is distinct from 'array' then
    raise exception 'Die Spielerliste ist ungültig.';
  end if;
  v_n := jsonb_array_length(p_players);

  if c.discipline = 'singles' and v_n <> 1 then
    raise exception 'Für Einzel bitte genau eine Person angeben.';
  elsif c.discipline in ('doubles', 'mixed') and v_n <> 2 then
    raise exception 'Für Doppel und Mixed bitte genau zwei Personen angeben.';
  elsif c.discipline = 'team' then
    if v_n < greatest(coalesce(c.team_min_players, 1), 1)
       or v_n > least(coalesce(c.team_max_players, 20), 20) then
      raise exception 'Für diesen Wettbewerb sind % bis % Spieler vorgesehen.',
        greatest(coalesce(c.team_min_players, 1), 1), least(coalesce(c.team_max_players, 20), 20);
    end if;
    if not coalesce(c.team_allow_partial, true)
       and (c.team_max_players is null or v_n <> c.team_max_players) then
      raise exception 'Bitte die vollständige Mannschaft angeben.';
    end if;
  end if;

  for v_item in select value from jsonb_array_elements(p_players) loop
    v_name := regexp_replace(btrim(coalesce(v_item->>'name', '')), '\s+', ' ', 'g');
    if char_length(v_name) < 3 or char_length(v_name) > 120 or position(' ' in v_name) = 0 then
      raise exception 'Bitte für jede Person Vor- und Nachnamen angeben.';
    end if;
    v_key := lower(v_name);
    if v_key = any (v_seen) then raise exception '% ist doppelt eingetragen.', v_name; end if;
    v_seen := v_seen || v_key;

    v_gender := v_item->>'gender';
    if v_gender is null or v_gender not in ('women', 'men') then
      raise exception 'Bitte für % Damen oder Herren auswählen.', v_name;
    end if;
    if v_gender = 'women' then v_women := v_women + 1; else v_men := v_men + 1; end if;

    v_club := nullif(btrim(coalesce(v_item->>'club', '')), '');
    if char_length(v_club) > 120 then raise exception 'Der Vereinsname ist zu lang.'; end if;

    v_league := public.normalize_tournament_league(v_item->>'league');
    if nullif(btrim(coalesce(v_item->>'league', '')), '') is not null and v_league is null then
      raise exception 'Ungültige Liga bei %.', v_name;
    end if;
    if c.discipline = 'team' then
      if v_league is null then raise exception 'Bitte für % eine Liga auswählen.', v_name; end if;
      if public.get_tournament_field_for_league(c.id, v_league) is null then
        raise exception 'Die Liga % ist für diesen Wettbewerb nicht zugelassen.', v_league;
      end if;
    end if;

    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'name', v_name, 'gender', v_gender, 'league', v_league, 'club', v_club));
  end loop;

  if c.discipline = 'mixed' and (v_women <> 1 or v_men <> 1) then
    raise exception 'Mixed besteht aus einer Dame und einem Herrn.';
  end if;
  if c.discipline in ('singles', 'doubles')
     and ((c.gender_category = 'women' and v_men > 0) or (c.gender_category = 'men' and v_women > 0)) then
    raise exception 'Die Angaben passen nicht zur Damen- bzw. Herrenkonkurrenz.';
  end if;
  if c.discipline = 'team'
     and (v_women < coalesce(c.team_min_women, 0) or v_women > coalesce(c.team_max_women, 99)
       or v_men < coalesce(c.team_min_men, 0) or v_men > coalesce(c.team_max_men, 99)) then
    raise exception 'Die Zusammensetzung (% Damen, % Herren) passt nicht zur Ausschreibung.', v_women, v_men;
  end if;
  return v_result;
end;
$$;
revoke all on function private.clean_guest_request_players(uuid, jsonb) from public, anon, authenticated;

-- Eingang fuer Besucher: legt nur eine unverbindliche Anfrage an.
create or replace function public.submit_tournament_guest_request(
  p_competition_id uuid, p_contact jsonb, p_players jsonb,
  p_team_name text default null, p_message text default null, p_consent boolean default false
) returns boolean
language plpgsql security definer set search_path to ''
as $$
declare
  v_t public.tournaments%rowtype;
  v_c public.tournament_competitions%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p_contact->>'name', '')), '\s+', ' ', 'g');
  v_email text := lower(btrim(coalesce(p_contact->>'email', '')));
  v_phone text := nullif(btrim(coalesce(p_contact->>'phone', '')), '');
  v_team text := nullif(btrim(coalesce(p_team_name, '')), '');
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_players jsonb;
begin
  select * into v_c from public.tournament_competitions where id = p_competition_id;
  if not found then raise exception 'Wettbewerb nicht gefunden.'; end if;
  -- Die Sperre haelt auch die Mengenbegrenzung bei gleichzeitigen Anfragen ein.
  select * into v_t from public.tournaments where id = v_c.tournament_id for update;
  if not found then raise exception 'Wettbewerb nicht gefunden.'; end if;

  if v_t.status <> 'published' or v_c.status <> 'open'
     or (v_t.registration_opens_at is not null and now() < v_t.registration_opens_at)
     or (v_t.registration_deadline is not null and now() > v_t.registration_deadline) then
    raise exception 'Für diesen Wettbewerb sind aktuell keine Anfragen möglich.';
  end if;
  if v_t.requires_player_id then
    raise exception 'Dieses Turnier verlangt ein BadminOne-Spielerprofil.';
  end if;
  if p_consent is not true then
    raise exception 'Bitte der Verarbeitung der Angaben zustimmen.';
  end if;
  if char_length(v_name) < 3 or char_length(v_name) > 120 then
    raise exception 'Bitte einen Ansprechpartner angeben.';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
    raise exception 'Bitte eine gültige E-Mail-Adresse angeben.';
  end if;
  if v_phone is not null and v_phone !~ '^[0-9+()/ .-]{5,40}$' then
    raise exception 'Bitte eine gültige Telefonnummer angeben.';
  end if;
  if char_length(v_message) > 1000 then
    raise exception 'Die Nachricht darf höchstens 1000 Zeichen haben.';
  end if;
  if v_c.discipline = 'team' then
    if v_team is null or char_length(v_team) > 120 then
      raise exception 'Bitte einen Mannschaftsnamen mit maximal 120 Zeichen angeben.';
    end if;
  else
    v_team := null;
  end if;
  v_players := private.clean_guest_request_players(p_competition_id, p_players);

  -- Spamschutz: hoechstens 30 Anfragen je Turnier und Stunde, 5 je E-Mail und Tag.
  if (select count(*) from public.tournament_guest_requests g
      where g.tournament_id = v_t.id and g.created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.tournament_guest_requests g
      where lower(g.contact_email) = v_email and g.created_at > now() - interval '1 day') >= 5 then
    raise exception 'Gerade gehen sehr viele Anfragen ein. Bitte versuche es später erneut.';
  end if;

  begin
    insert into public.tournament_guest_requests
      (tournament_id, competition_id, contact_name, contact_email, contact_phone,
       team_name, players, message)
    values (v_t.id, v_c.id, v_name, v_email, v_phone, v_team, v_players, v_message);
  exception when unique_violation then
    raise exception 'Mit dieser E-Mail-Adresse liegt für den Wettbewerb bereits eine offene Anfrage vor.';
  end;
  return true;
end;
$$;
revoke all on function public.submit_tournament_guest_request(uuid, jsonb, jsonb, text, text, boolean) from public;
grant execute on function public.submit_tournament_guest_request(uuid, jsonb, jsonb, text, text, boolean) to anon, authenticated;

-- Annehmen legt Meldung und Teilnehmer fertig an, Ablehnen setzt nur den Status.
-- Rueckgabe: confirmed, waitlisted oder rejected.
create or replace function public.decide_tournament_guest_request(p_request_id uuid, p_accept boolean)
returns text
language plpgsql security definer set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.tournament_guest_requests%rowtype;
  v_t public.tournaments%rowtype;
  v_c public.tournament_competitions%rowtype;
  v_players jsonb; v_item jsonb; v_n integer; v_order integer := 0;
  v_taken_c integer; v_taken_t integer; v_status text; v_reg uuid; v_display text;
begin
  if v_uid is null then raise exception 'Anmeldung erforderlich.'; end if;
  select * into v_req from public.tournament_guest_requests where id = p_request_id;
  if not found or not public.can_manage_tournament(v_req.tournament_id, 'registrations') then
    raise exception 'Anfrage nicht gefunden oder keine Berechtigung.';
  end if;
  select * into v_t from public.tournaments where id = v_req.tournament_id for update;
  select * into v_req from public.tournament_guest_requests where id = p_request_id for update;
  if v_req.status <> 'pending' then raise exception 'Diese Anfrage wurde bereits bearbeitet.'; end if;

  if p_accept is not true then
    update public.tournament_guest_requests
       set status = 'rejected', decided_at = now(), decided_by = v_uid
     where id = p_request_id;
    return 'rejected';
  end if;

  select * into v_c from public.tournament_competitions where id = v_req.competition_id for update;
  if v_t.status not in ('published', 'registration_closed') or v_c.status not in ('open', 'closed') then
    raise exception 'Für diesen Wettbewerb können keine Meldungen mehr angenommen werden.';
  end if;
  v_players := private.clean_guest_request_players(v_req.competition_id, v_req.players);
  v_n := jsonb_array_length(v_players);

  if v_c.discipline <> 'team' then
    select value->>'name' into v_display
    from jsonb_array_elements(v_players)
    where exists (
      select 1 from public.tournament_registrations r
      join public.tournament_registration_members m on m.registration_id = r.id
      where r.competition_id = v_c.id
        and r.status in ('pending', 'confirmed', 'waitlisted')
        and m.member_status = 'active'
        and lower(btrim(m.player_name_snapshot)) = lower(value->>'name'))
    limit 1;
    if v_display is not null then
      raise exception '% ist in diesem Wettbewerb bereits gemeldet.', v_display;
    end if;
  end if;

  select count(*) filter (where r.competition_id = v_c.id), count(*)
    into v_taken_c, v_taken_t
  from public.tournament_registrations r
  join public.tournament_competitions c on c.id = r.competition_id
  where c.tournament_id = v_t.id and r.status in ('pending', 'confirmed');
  v_status := 'confirmed';
  if v_taken_c >= v_c.max_entries or v_taken_t >= v_t.max_entries then
    if not v_t.waitlist_enabled then
      raise exception 'Der Wettbewerb bzw. das Turnier ist ausgebucht.';
    end if;
    v_status := 'waitlisted';
  end if;

  select string_agg(value->>'name', ' / ' order by ordinality) into v_display
  from jsonb_array_elements(v_players) with ordinality;

  insert into public.tournament_registrations
    (competition_id, registration_type, registered_by, display_name, status,
     team_entry_type, team_name, team_search_visible)
  values
    (v_c.id,
     case v_c.discipline when 'team' then 'team' when 'singles' then 'single' else 'pair' end,
     v_uid, v_display, v_status,
     case when v_c.discipline <> 'team' then null
          when v_c.team_max_players is not null and v_n < v_c.team_max_players then 'partial_team'
          else 'full_team' end,
     v_req.team_name, false)
  returning id into v_reg;

  for v_item in select value from jsonb_array_elements(v_players) loop
    v_order := v_order + 1;
    insert into public.tournament_registration_members
      (registration_id, player_name_snapshot, member_order, participant_type,
       external_club_name, contact_email, contact_phone, league_snapshot, league_source,
       gender_snapshot, bax_status, member_confirmation_status,
       skill_review_status, skill_reviewed_at, skill_reviewed_by)
    values
      (v_reg, v_item->>'name', v_order, 'external', v_item->>'club',
       case when v_order = 1 then v_req.contact_email end,
       case when v_order = 1 then v_req.contact_phone end,
       v_item->>'league', case when v_item->>'league' is not null then 'manual' end,
       v_item->>'gender', 'not_applicable', 'not_required', 'verified', now(), v_uid);
  end loop;
  if v_c.discipline = 'team' then perform public.recalculate_tournament_team_league(v_reg); end if;

  update public.tournament_guest_requests
     set status = 'accepted', decided_at = now(), decided_by = v_uid, registration_id = v_reg
   where id = p_request_id;
  return v_status;
end;
$$;
revoke all on function public.decide_tournament_guest_request(uuid, boolean) from public, anon;
grant execute on function public.decide_tournament_guest_request(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Fehlerkorrekturen an der bestehenden Team-Anmeldung mit Konto
-- ---------------------------------------------------------------------------
-- a) Bei Spielern mit bekannter Liga wird die Quelle 'club_team' gespeichert,
--    die Pruefregel verbot sie aber.
alter table public.tournament_registration_members
  drop constraint tournament_registration_members_league_source_check,
  add constraint tournament_registration_members_league_source_check
    check (league_source is null or league_source in ('badminone', 'manual', 'club_team'));

-- b) Gespeichert wird der Liganame (z. B. Kreisliga), erlaubt waren nur B, C, D.
alter table public.tournament_registrations
  drop constraint tournament_registrations_team_league_snapshot_check,
  add constraint tournament_registrations_team_league_snapshot_check
    check (team_league_snapshot is null
           or upper(btrim(team_league_snapshot)) in ('B', 'C', 'D')
           or public.normalize_tournament_league(team_league_snapshot) is not null);

-- c) Ohne verknuepftes Spielerprofil wurde captain_added leer statt "nein".
--    Ersetzt nur diese eine Stelle, der Rest der Funktion bleibt unveraendert.
do $fix$
declare
  v_def text := pg_get_functiondef('public.register_tournament_team(uuid,text,jsonb)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, '(v_pid is not null and v_pid = v_captain_pid)', 'coalesce(v_pid = v_captain_pid, false)');
  if v_new = v_def then raise exception 'register_tournament_team: erwartete Stelle nicht gefunden.'; end if;
  execute v_new;
end
$fix$;

commit;
