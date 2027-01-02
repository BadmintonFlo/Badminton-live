(() => {
'use strict';
const SUPABASE_URL='https://apsarswjmsrmffoyxsgr.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_yN9CDCZEHrCkCVMb87SkRg_hQjPjNmj';
const $=id=>document.getElementById(id);
const state={db:null,tournaments:[],selected:null,competitions:[],activeCompetition:null,registrations:[],members:[],venue:null};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusText={pending:'Noch offen',verified:'Geprüft',needs_correction:'Korrektur nötig',not_required:'Nicht erforderlich'};
const tournamentLeagues=['Hobby','Kreisklasse','Kreisliga','Bezirksklasse','Bezirksliga','Landesliga','Verbandsliga','Oberliga','Regionalliga','2. Bundesliga','1. Bundesliga'];
function fieldOptions(comp,selected){
 const fields=Array.isArray(comp?.skill_fields)?comp.skill_fields:[];
 return `<option value="">Automatisch${selected?' (manuell zurücksetzen)':' (ermittelt)'}</option>`+fields.map(f=>{const name=String(f?.name||'').trim();return name?`<option value="${esc(name)}"${name===selected?' selected':''}>${esc(name)}</option>`:'';}).join('');
}
const baxText={pending:'Prüfung ausstehend',fresh:'Aktuell',refreshed:'Aktualisiert',missing_identity:'DBV-Zuordnung fehlt',failed:'Abruf fehlgeschlagen',not_applicable:'Nicht anwendbar'};
function message(text,type=''){const el=$('managementMessage');el.hidden=false;el.textContent=text;el.className='tournament-message'+(type?' '+type:'');}
async function resolveEditMapsLink(){
 const raw=$('editMapsLink').value.trim(),button=$('resolveEditMapsLink');
 if(!raw){message('Bitte füge zuerst einen Google-Maps-Link ein.','is-error');return;}
 if(!state.db){message('Die Supabase-Verbindung ist noch nicht bereit. Bitte lade die Seite erneut.','is-error');return;}
 button.disabled=true;const original=button.textContent;button.textContent='Standort wird ermittelt …';
 try{
  const {data,error}=await state.db.functions.invoke('resolve-google-maps-location',{body:{url:raw}});
  if(error)throw error;
  if(!data||data.error)throw new Error(data?.error||'Die Standortsuche hat keine gültige Antwort geliefert.');
  const lat=Number(data.latitude),lng=Number(data.longitude);
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw new Error('Die Antwort enthält keine gültigen GPS-Koordinaten.');
  if($('editLatitude').value.trim()==='')$('editLatitude').value=lat.toFixed(7);
  if($('editLongitude').value.trim()==='')$('editLongitude').value=lng.toFixed(7);
  if($('editVenueName').value.trim()===''&&data.name)$('editVenueName').value=String(data.name).slice(0,160);
  if($('editStreet').value.trim()===''&&data.address)$('editStreet').value=String(data.address).slice(0,180);
  if($('editPostalCode').value.trim()===''&&data.postal_code)$('editPostalCode').value=String(data.postal_code).slice(0,16);
  if($('editCity').value.trim()===''&&data.city)$('editCity').value=String(data.city).slice(0,120);
  message('Standort ermittelt. Leere Adressfelder und Koordinaten wurden ergänzt; vorhandene Eingaben blieben erhalten.','is-success');
 }catch(error){console.warn('[Google-Maps-Standortauflösung]',error);message('Der Google-Maps-Link konnte nicht aufgelöst werden: '+(error?.message||'Unbekannter Fehler'),'is-error');}
 finally{button.disabled=false;button.textContent=original;}
}
function statusBadge(status,kind){const text=(kind==='bax'?baxText:statusText)[status]||status||'Unbekannt';const cls=kind==='bax'?(status==='fresh'||status==='refreshed'?'is-ok':status==='failed'?'is-error':'is-warn'):(status==='verified'||status==='not_required'?'is-ok':status==='needs_correction'?'is-error':'is-warn');return `<span class="management-status ${cls}">${esc(text)}</span>`;}
async function init(){if(!window.supabase?.createClient){message('Supabase ist nicht verfügbar.','is-error');return;}state.db=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);const {data,error}=await state.db.auth.getSession();if(error||!data.session){message('Bitte melde dich an.','is-error');return;}const {data:rows,error:loadError}=await state.db.from('tournaments').select('id,name,description,event_type,association_level,starts_on,ends_on,registration_deadline,status,organizer_user_id,organizer_club_id,max_entries,waitlist_enabled,entry_fee,rules_template,rules_text,public_results,public_participant_list').order('starts_on',{ascending:false});if(loadError){console.error(loadError);message('Deine verwaltbaren Turniere konnten nicht geladen werden. Bitte prüfe deine Turnierberechtigung.','is-error');return;}state.tournaments=rows||[];if(!state.tournaments.length){message('Du hast aktuell keine Turniere, für die du Verwaltungsrechte besitzt.','');return;}const select=$('managedTournament');select.innerHTML='<option value="">Turnier auswählen …</option>'+state.tournaments.map(t=>`<option value="${esc(t.id)}">${esc(t.name)} · ${esc(t.starts_on)}</option>`).join('');$('managementWorkspace').hidden=false;$('managementMessage').hidden=true;const wanted=new URLSearchParams(location.search).get('id');if(wanted&&state.tournaments.some(t=>t.id===wanted))select.value=wanted;else if(state.tournaments.length===1)select.value=state.tournaments[0].id;if(select.value)await loadTournament(select.value);}
async function loadTournament(id){closeOperation();state.selected=state.tournaments.find(t=>t.id===id)||null;const drawLink=$('managementDrawLink');if(drawLink)drawLink.href=`turnier-auslosung.html?id=${encodeURIComponent(id)}`;const resultsLink=$('managementResultsLink');if(resultsLink)resultsLink.href=`turnier-ergebniserfassung.html?id=${encodeURIComponent(id)}`;const liveLink=$('managementLiveLink');if(liveLink)liveLink.href=`turnier-live.html?id=${encodeURIComponent(id)}`;state.activeCompetition=null;state.venue=null;$('registrationPanel').hidden=true;$('staffPanel').hidden=true;$('mergePanel').hidden=true;$('preparationPanel').hidden=true;$('completionPanel').hidden=true;$('managementPhases').hidden=true;$('managementSummary').hidden=true;if(!state.selected)return;message('Turnierdaten werden geladen …');const {data:comps,error}=await state.db.from('tournament_competitions').select('id,name,discipline,skill_class,max_entries,skill_fields,team_min_players,team_max_players,team_min_women,team_max_women,team_min_men,team_max_men,team_disciplines,team_player_confirmation_required,team_match_config,team_rules,status').eq('tournament_id',id).order('sort_order');if(error){message('Wettbewerbe konnten nicht geladen werden.','is-error');return;}state.competitions=comps||[];renderGuestCompetitionOptions();const {data:venueRows,error:venueError}=await state.db.from('tournament_venues').select('id,tournament_id,name,street,postal_code,city,country_code,latitude,longitude,maps_url').eq('tournament_id',id).limit(1);if(venueError){message('Veranstaltungsort konnte nicht geladen werden.','is-error');return;}state.venue=venueRows?.[0]||null;const {data:regs,error:regError}=await state.db.from('tournament_registrations').select('id,competition_id,registration_type,status,display_name,team_name,created_at,team_skill_field_snapshot,team_skill_field_override,team_skill_field_note').in('competition_id',state.competitions.map(c=>c.id));if(regError){message('Anmeldungen konnten nicht geladen werden. Bitte prüfe die Berechtigungen.','is-error');return;}state.registrations=regs||[];const regIds=state.registrations.map(r=>r.id);let members=[];if(regIds.length){const result=await state.db.from('tournament_registration_members').select('id,registration_id,player_id,player_name_snapshot,member_order,participant_type,external_club_name,contact_email,league_snapshot,league_level_snapshot,tournament_field_snapshot,tournament_field_override,tournament_field_note,league_override_snapshot,league_override_note,member_status,season_snapshot,bax_status,bax_checked_at,bax_error,skill_review_status,skill_reviewed_at,skill_review_note').in('registration_id',regIds).order('member_order');if(result.error){message('Teilnehmerdaten konnten nicht geladen werden.','is-error');return;}members=result.data||[];}state.members=members;await enrichMembers();renderTournament();loadGuestInbox();renderGuestCompetitionOptions();fillPublicationFields();$('managementPhases').hidden=false;showPhase(String(state.selected.status||'draft').toLowerCase()==='completed'?'completion':String(state.selected.status||'draft').toLowerCase()==='draft'?'preparation':'operations');$('managementMessage').hidden=true;}
function loadGuestInbox(){const id=state.selected?.id;if(!id)return;return window.BadminOneGuestInbox?.load({db:state.db,tournamentId:id,competitions:state.competitions,onAccepted:async()=>{await loadTournament(id);openOperation('participants');await loadGuestInbox();}});}
async function enrichMembers(){const ids=[...new Set(state.members.map(m=>m.player_id).filter(v=>v!==null))];if(!ids.length)return;const [teams,bax,players]=await Promise.all([state.db.from('club_team_players').select('player_id,team_id,club_id,club_teams(name,league,league_level,season)').in('player_id',ids),state.db.from('player_current_bax_ratings').select('player_id,discipline,bax_value_raw,bax_value_numeric,observed_at').in('player_id',ids),state.db.from('players').select('id,skill_check_status,skill_checked_team_id,skill_checked_league,skill_checked_league_level,skill_checked_season').in('id',ids)]);const playerMap=new Map((players.data||[]).map(x=>[String(x.id),x]));const teamMap=new Map();(teams.data||[]).forEach(x=>{if(!teamMap.has(String(x.player_id)))teamMap.set(String(x.player_id),x);});const baxMap=new Map();(bax.data||[]).forEach(x=>{const key=String(x.player_id);if(!baxMap.has(key))baxMap.set(key,[]);baxMap.get(key).push(x);});state.members=state.members.map(m=>{const teamInfo=m.player_id?teamMap.get(String(m.player_id))||null:null,player=m.player_id?playerMap.get(String(m.player_id))||null:null,team=teamInfo?.club_teams;const stale=!!(player?.skill_check_status==='verified'&&((player.skill_checked_team_id&&player.skill_checked_team_id!==teamInfo?.team_id)||(player.skill_checked_league||'')!==(team?.league||m.league_snapshot||'')||(player.skill_checked_league_level||'')!==(team?.league_level||m.league_level_snapshot||'')||(player.skill_checked_season||'')!==(team?.season||m.season_snapshot||'')));return {...m,teamInfo,baxRows:m.player_id?baxMap.get(String(m.player_id))||[]:[],skillStale:stale};});}

function showPhase(phase){
 const panels={preparation:'preparationPanel',operations:'registrationPanel',completion:'completionPanel'};
 Object.entries(panels).forEach(([key,id])=>$(id).hidden=key!==phase);$('operationsHub').hidden=phase!=='operations';$('registrationPanel').hidden=true;$('staffPanel').hidden=true;$('mergePanel').hidden=true;if(phase==='operations')loadTournamentTools();

document.querySelectorAll('.management-phase').forEach(btn=>{const active=btn.dataset.phase===phase;btn.classList.toggle('is-active',active);btn.setAttribute('aria-pressed',String(active));});
}
function toLocalDateTime(value){if(!value)return '';const d=new Date(value);if(Number.isNaN(d.getTime()))return '';return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function fillPublicationFields(){
 const v=state.venue||{},t=state.selected;
 $('editName').value=t.name||'';$('editStartsOn').value=t.starts_on||'';$('editEndsOn').value=t.ends_on||'';$('editDeadline').value=toLocalDateTime(t.registration_deadline);
 $('editEntryFee').value=t.entry_fee==null?'':String(t.entry_fee);$('editDescription').value=t.description||'';
 $('editVenueName').value=v.name||'';$('editStreet').value=v.street||'';$('editPostalCode').value=v.postal_code||'';$('editCity').value=v.city||'';
 $('editLatitude').value=v.latitude??'';$('editLongitude').value=v.longitude??'';$('editMapsLink').value=v.maps_url||'';
 $('editMaxEntries').value=t.max_entries??'';$('editWaitlistEnabled').checked=!!t.waitlist_enabled;
 $('editRulesTemplate').value=t.rules_template||'custom';$('editRulesText').value=t.rules_text||'';
 $('editPublicResults').checked=t.public_results!==false;$('editPublicParticipants').checked=!!t.public_participant_list;
 renderEditableCompetitions();
 const published=t.status!=='draft';$('publicationStatus').textContent=published?`Status: ${t.status==='published'?'Veröffentlicht':t.status}`:'Status: Entwurf';
 $('publishTournament').textContent=published?'Veröffentlichung aktualisieren':'Turnier veröffentlichen';
 $('preparationState').textContent=published?'Veröffentlicht':'Vorbereitung';$('operationsState').textContent=published?'Bereit':'Noch nicht gestartet';$('completionState').textContent=t.status==='completed'?'Abgeschlossen':'Nach dem Turnier';
}
function renderEditableCompetitions(){
 const host=$('editCompetitionList');host.innerHTML='';
 state.competitions.forEach((c,index)=>{
  const row=document.createElement('div');row.className='management-edit-competition';row.dataset.id=c.id||'';
  const fields=Array.isArray(c.skill_fields)?c.skill_fields:[];
  row.innerHTML=`<div class="management-edit-grid">
   <div class="tournament-field span-2"><label>Wettbewerbsname *</label><input class="ec-name" maxlength="120" value="${esc(c.name||'')}" required></div>
   <div class="tournament-field"><label>Disziplin *</label><select class="ec-discipline"><option value="singles">Einzel</option><option value="doubles">Doppel</option><option value="mixed">Mixed</option><option value="team">Mannschaft</option></select></div>
   <div class="tournament-field"><label>Altersklasse</label><input class="ec-age" maxlength="40" value="${esc(c.age_class||'')}"></div>
   <div class="tournament-field"><label>Leistungsklasse</label><input class="ec-skill" maxlength="40" value="${esc(c.skill_class||'')}"></div>
   <div class="tournament-field"><label>Max. Startplätze</label><input class="ec-cap" type="number" min="1" max="10000" value="${c.max_entries??''}" placeholder="Wie Turnier"></div>
   <div class="tournament-field"><label>Spielwertung</label><select class="ec-scoring"><option value="best_of_3_21">2 Gewinnsätze bis 21</option><option value="best_of_3_15">2 Gewinnsätze bis 15</option><option value="custom">Individuell</option></select></div>
   <div class="tournament-field span-2"><label>Individuelle Satzwertung</label><p class="management-muted">Diese Werte gelten für jede Begegnung dieses Wettbewerbs. Bei den Vorlagen werden passende Startwerte gesetzt; du kannst sie bei Bedarf anpassen.</p><div class="ec-scoring-rule-grid"><label>Sätze zum Gewinn<input class="ec-sets-to-win" type="number" min="1" max="3" value="${c.scoring_rules?.match_rules?.sets_to_win??2}"></label><label>Punkte je Satz<input class="ec-points-to-win" type="number" min="1" max="29" value="${c.scoring_rules?.match_rules?.points_to_win??(c.scoring_format==='best_of_3_15'?15:21)}"></label><label>Vorsprung erforderlich<input class="ec-win-by" type="number" min="1" max="10" value="${c.scoring_rules?.match_rules?.win_by??2}"></label><label>Maximale Punktzahl<input class="ec-max-points" type="number" min="1" max="40" value="${c.scoring_rules?.match_rules?.max_points??(c.scoring_format==='best_of_3_15'?21:30)}"></label></div></div>
   <div class="tournament-field span-2"><label>Zusätzliche Regeln für diesen Wettbewerb</label><textarea class="ec-rules" rows="3" maxlength="6000">${esc(c.scoring_rules?.additional_text||'')}</textarea></div>
   <div class="ec-team-settings span-2" hidden><strong>Team-Anmeldung</strong><p class="management-muted">Lege fest, wie viele Personen ein Team mindestens und höchstens umfassen darf und welche Disziplinen im Mannschaftswettbewerb gespielt werden.</p><div class="management-edit-grid"><div class="tournament-field"><label>Mindestgröße Team</label><input class="ec-team-min" type="number" min="1" max="50" value="${c.team_min_players??4}"></div><div class="tournament-field"><label>Maximale Teamgröße</label><input class="ec-team-max" type="number" min="1" max="50" value="${c.team_max_players??8}"></div><div class="tournament-field"><label>Mindestens Damen</label><input class="ec-team-min-women" type="number" min="0" max="50" value="${c.team_min_women??2}"></div><div class="tournament-field"><label>Höchstens Damen</label><input class="ec-team-max-women" type="number" min="0" max="50" value="${c.team_max_women??4}"></div><div class="tournament-field"><label>Mindestens Herren</label><input class="ec-team-min-men" type="number" min="0" max="50" value="${c.team_min_men??2}"></div><div class="tournament-field"><label>Höchstens Herren</label><input class="ec-team-max-men" type="number" min="0" max="50" value="${c.team_max_men??4}"></div><div class="tournament-field span-2"><label>Disziplinen und Anzahl der Spiele</label><p class="management-muted">Wähle die Disziplinen frei aus und lege fest, wie viele Begegnungen je Disziplin gespielt werden.</p><div class="ec-team-disciplines"><label><input type="checkbox" value="mens_singles"> Herreneinzel</label><label><input type="checkbox" value="womens_singles"> Dameneinzel</label><label><input type="checkbox" value="mens_doubles"> Herrendoppel</label><label><input type="checkbox" value="womens_doubles"> Damendoppel</label><label><input type="checkbox" value="mixed_doubles"> Gemischtes Doppel</label></div><div class="ec-team-match-config"></div></div><div class="tournament-field span-2"><label>Spielereinsatz und Aufstellung</label><div class="ec-team-rule-grid"><label class="create-check"><input class="ec-rule-multi-discipline" type="checkbox"><span><strong>Einsatz in mehreren Disziplinen erlauben</strong><small>Ein Spieler darf z. B. Einzel und Doppel spielen.</small></span></label><label class="create-check"><input class="ec-rule-repeat-doubles" type="checkbox"><span><strong>Mehrere Doppel-Einsätze erlauben</strong></span></label><label class="create-check"><input class="ec-rule-repeat-singles" type="checkbox"><span><strong>Mehrere Einzel-Einsätze erlauben</strong></span></label><label class="create-check"><input class="ec-rule-play-all" type="checkbox"><span><strong>Alle Spiele auch nach feststehendem Mannschaftssieg durchführen</strong></span></label><div class="tournament-field"><label>Max. Einsätze je Spieler und Begegnung</label><input class="ec-rule-max-appearances" type="number" min="1" max="20" placeholder="Unbegrenzt"></div><div class="tournament-field"><label>Aufstellung spätestens</label><select class="ec-rule-lineup-deadline"><option value="before_tie">Vor Beginn der Begegnung</option><option value="before_first_match">Vor dem ersten Spiel</option><option value="before_each_match">Vor jedem einzelnen Spiel</option></select></div><div class="tournament-field"><label>Aufstellung nach Abgabe</label><select class="ec-rule-lineup-change"><option value="locked">Nicht mehr änderbar</option><option value="captain">Durch Mannschaftsführer änderbar</option><option value="organizer">Nur durch Turnierleitung änderbar</option></select></div><label class="create-check"><input class="ec-rule-substitutions" type="checkbox"><span><strong>Ersatzspieler während der Begegnung zulassen</strong></span></label><label class="create-check"><input class="ec-team-confirm" type="checkbox"><span><strong>Spieler müssen ihre Teamteilnahme bestätigen</strong><small>Die Anmeldung bleibt bis zur Bestätigung der einzelnen Teammitglieder entsprechend gekennzeichnet.</small></span></label></div></div><div class="tournament-field span-2"><label>Entscheidung der Mannschaftsbegegnung</label><div class="ec-team-rule-grid"><div class="tournament-field"><label>Sieger bei Anzahl gewonnener Spiele</label><input class="ec-rule-wins-needed" type="number" min="1" max="30" placeholder="Automatisch / offen"></div><div class="tournament-field"><label>Wertung bei Gleichstand der gewonnenen Disziplinen</label><select class="ec-rule-draw"><option value="sets_then_points">Zuerst Satzdifferenz, danach Punktedifferenz</option><option value="points_then_sets">Zuerst Punktedifferenz, danach Satzdifferenz</option></select><small>Ein Unentschieden der Mannschaftsbegegnung bleibt möglich, wenn auch nach beiden Kriterien Gleichstand besteht.</small></div></div></div></div></div>
   <div class="tournament-field span-2"><label>Spielstärkefelder (Liga-Bereiche)</label><div class="ec-skill-fields"></div><button class="management-secondary-action ec-add-field" type="button">＋ Spielstärkefeld</button></div>
   <div class="management-edit-row-actions"><span class="management-muted">${c.id?'Gespeicherter Wettbewerb':'Neuer Wettbewerb'}</span><button class="management-remove-action ec-remove" type="button">Wettbewerb entfernen</button></div>
  </div>`;
  row.querySelector('.ec-discipline').value=c.discipline||'singles';row.querySelector('.ec-scoring').value=c.scoring_format||'best_of_3_21';
  const savedMatchRules=c.scoring_rules?.match_rules||{};row.querySelector('.ec-sets-to-win').value=savedMatchRules.sets_to_win??2;row.querySelector('.ec-points-to-win').value=savedMatchRules.points_to_win??(c.scoring_format==='best_of_3_15'?15:21);row.querySelector('.ec-win-by').value=savedMatchRules.win_by??2;row.querySelector('.ec-max-points').value=savedMatchRules.max_points??(c.scoring_format==='best_of_3_15'?21:30);
  row.querySelector('.ec-scoring').addEventListener('change',()=>{const v=row.querySelector('.ec-scoring').value;if(v==='best_of_3_21'){row.querySelector('.ec-sets-to-win').value=2;row.querySelector('.ec-points-to-win').value=21;row.querySelector('.ec-win-by').value=2;row.querySelector('.ec-max-points').value=30;}else if(v==='best_of_3_15'){row.querySelector('.ec-sets-to-win').value=2;row.querySelector('.ec-points-to-win').value=15;row.querySelector('.ec-win-by').value=2;row.querySelector('.ec-max-points').value=21;}});
  const teamSettings=row.querySelector('.ec-team-settings');const syncTeamSettings=()=>{teamSettings.hidden=row.querySelector('.ec-discipline').value!=='team';};syncTeamSettings();row.querySelector('.ec-discipline').addEventListener('change',syncTeamSettings);const savedTeamDisciplines=Array.isArray(c.team_disciplines)?c.team_disciplines:[];const teamDisciplines=savedTeamDisciplines.length?savedTeamDisciplines.flatMap(value=>value==='singles'?['mens_singles','womens_singles']:value==='doubles'?['mens_doubles','womens_doubles']:value==='mixed'?['mixed_doubles']:[value]):['mens_singles','womens_singles','mens_doubles','womens_doubles','mixed_doubles'];row.querySelectorAll('.ec-team-disciplines input').forEach(input=>input.checked=teamDisciplines.includes(input.value));row.querySelector('.ec-team-confirm').checked=!!c.team_player_confirmation_required;
  const teamRules=c.team_rules||{};row.querySelector('.ec-rule-multi-discipline').checked=teamRules.allow_multiple_disciplines!==false;row.querySelector('.ec-rule-repeat-doubles').checked=!!teamRules.allow_multiple_doubles;row.querySelector('.ec-rule-repeat-singles').checked=!!teamRules.allow_multiple_singles;row.querySelector('.ec-rule-play-all').checked=teamRules.play_all_matches!==false;row.querySelector('.ec-rule-max-appearances').value=teamRules.max_appearances_per_player??'';row.querySelector('.ec-rule-lineup-deadline').value=teamRules.lineup_deadline||'before_tie';row.querySelector('.ec-rule-lineup-change').value=teamRules.lineup_change||'locked';row.querySelector('.ec-rule-substitutions').checked=!!teamRules.substitutions_allowed;row.querySelector('.ec-rule-wins-needed').value=teamRules.wins_needed??'';row.querySelector('.ec-rule-draw').value=teamRules.draw_rule==='points_then_sets'?'points_then_sets':'sets_then_points';
  const matchHost=row.querySelector('.ec-team-match-config');const matchLabels={mens_singles:'Herreneinzel',womens_singles:'Dameneinzel',mens_doubles:'Herrendoppel',womens_doubles:'Damendoppel',mixed_doubles:'Gemischtes Doppel'};const savedMatches=Array.isArray(c.team_match_config)?c.team_match_config:[];const renderMatchConfig=()=>{const selected=[...row.querySelectorAll('.ec-team-disciplines input:checked')].map(x=>x.value);matchHost.innerHTML=selected.map(key=>{const found=savedMatches.find(x=>x.discipline===key)||{};return `<div class="ec-team-match-row" data-match-discipline="${key}"><strong>${matchLabels[key]}</strong><label>Anzahl Spiele<input class="ec-match-count" type="number" min="1" max="30" value="${found.count??1}"></label><label>Spielwertung<select class="ec-match-scoring"><option value="best_of_3_21">2 Gewinnsätze bis 21</option><option value="best_of_3_15">2 Gewinnsätze bis 15</option><option value="custom">Individuell</option></select></label></div>`;}).join('')||'<p class="management-muted">Bitte mindestens eine Disziplin auswählen.</p>';selected.forEach(key=>{const found=savedMatches.find(x=>x.discipline===key);const el=matchHost.querySelector(`[data-match-discipline="${key}"] .ec-match-scoring`);if(el)el.value=found?.scoring_format||'best_of_3_21';});};row.querySelectorAll('.ec-team-disciplines input').forEach(input=>input.addEventListener('change',renderMatchConfig));renderMatchConfig();
  const skillHost=row.querySelector('.ec-skill-fields');
  const renderFields=()=>{skillHost.innerHTML='';(row._fields||[]).forEach((f,fi)=>{const box=document.createElement('div');box.className='ec-skill-field';box.innerHTML=`<input class="ec-field-name" aria-label="Feldname" value="${esc(f.name||'')}" placeholder="Feld A"><select class="ec-field-from" aria-label="Von Liga">${leagueOptions(f.from)}</select><select class="ec-field-to" aria-label="Bis Liga">${leagueOptions(f.to)}</select><input class="ec-field-limit" type="number" min="1" placeholder="Limit" value="${f.max_entries??''}"><button type="button" class="management-remove-action ec-field-remove">×</button>`;box.querySelector('.ec-field-remove').addEventListener('click',()=>{row._fields.splice(fi,1);renderFields();});skillHost.append(box);});};
  row._fields=fields.map(f=>({...f}));renderFields();row.querySelector('.ec-add-field').addEventListener('click',()=>{row._fields.push({name:String.fromCharCode(65+row._fields.length),from:'',to:'',max_entries:null});renderFields();});
  row.querySelector('.ec-remove').addEventListener('click',()=>{if(row.dataset.id&&state.registrations.some(r=>r.competition_id===row.dataset.id)){message('Dieser Wettbewerb hat bereits Anmeldungen und kann deshalb nicht entfernt werden.','is-error');return;}row.remove();});
  host.append(row);
 });
}
const LEAGUES=['Oberliga','Verbandsliga','Landesliga','Bezirksliga','Bezirksklasse','Kreisliga','Kreisklasse','Hobby'];
function leagueOptions(selected){return '<option value="">Liga wählen …</option>'+LEAGUES.map(x=>`<option value="${esc(x)}" ${x===selected?'selected':''}>${esc(x)}</option>`).join('');}
function collectEditableCompetitions(){
 const rows=[...$('editCompetitionList').querySelectorAll('.management-edit-competition')];
 return rows.map((row,index)=>({id:row.dataset.id||null,name:row.querySelector('.ec-name').value.trim(),discipline:row.querySelector('.ec-discipline').value,age_class:row.querySelector('.ec-age').value.trim()||null,skill_class:row.querySelector('.ec-skill').value.trim()||null,max_entries:row.querySelector('.ec-cap').value?Number(row.querySelector('.ec-cap').value):null,scoring_format:row.querySelector('.ec-scoring').value,scoring_rules:{template:row.querySelector('.ec-scoring').value,match_rules:{sets_to_win:Number(row.querySelector('.ec-sets-to-win').value),points_to_win:Number(row.querySelector('.ec-points-to-win').value),win_by:Number(row.querySelector('.ec-win-by').value),max_points:Number(row.querySelector('.ec-max-points').value)},additional_text:row.querySelector('.ec-rules').value.trim()||null},skill_fields:[...(row._fields||[])].map((f,i)=>{const box=row.querySelectorAll('.ec-skill-field')[i];return {name:box.querySelector('.ec-field-name').value.trim(),from:box.querySelector('.ec-field-from').value,to:box.querySelector('.ec-field-to').value,max_entries:box.querySelector('.ec-field-limit').value?Number(box.querySelector('.ec-field-limit').value):null};}),team_min_players:row.querySelector('.ec-team-min').value?Number(row.querySelector('.ec-team-min').value):null,team_max_players:row.querySelector('.ec-team-max').value?Number(row.querySelector('.ec-team-max').value):null,team_min_women:row.querySelector('.ec-team-min-women').value!==''?Number(row.querySelector('.ec-team-min-women').value):null,team_max_women:row.querySelector('.ec-team-max-women').value!==''?Number(row.querySelector('.ec-team-max-women').value):null,team_min_men:row.querySelector('.ec-team-min-men').value!==''?Number(row.querySelector('.ec-team-min-men').value):null,team_max_men:row.querySelector('.ec-team-max-men').value!==''?Number(row.querySelector('.ec-team-max-men').value):null,team_disciplines:[...row.querySelectorAll('.ec-team-disciplines input:checked')].map(x=>x.value),team_player_confirmation_required:row.querySelector('.ec-team-confirm').checked,team_match_config:[...row.querySelectorAll('.ec-team-match-row')].map(box=>({discipline:box.dataset.matchDiscipline,count:Number(box.querySelector('.ec-match-count').value||1),scoring_format:box.querySelector('.ec-match-scoring').value})),team_rules:{allow_multiple_disciplines:row.querySelector('.ec-rule-multi-discipline').checked,allow_multiple_doubles:row.querySelector('.ec-rule-repeat-doubles').checked,allow_multiple_singles:row.querySelector('.ec-rule-repeat-singles').checked,play_all_matches:row.querySelector('.ec-rule-play-all').checked,max_appearances_per_player:row.querySelector('.ec-rule-max-appearances').value?Number(row.querySelector('.ec-rule-max-appearances').value):null,lineup_deadline:row.querySelector('.ec-rule-lineup-deadline').value,lineup_change:row.querySelector('.ec-rule-lineup-change').value,substitutions_allowed:row.querySelector('.ec-rule-substitutions').checked,wins_needed:row.querySelector('.ec-rule-wins-needed').value?Number(row.querySelector('.ec-rule-wins-needed').value):null,draw_rule:row.querySelector('.ec-rule-draw').value||'sets_then_points'},sort_order:index,status:'open'}));
}
function publicationValues(publish){
 const missing=[];
 const required=[['editName','Turniername'],['editStartsOn','Beginn'],['editEndsOn','Ende'],['editVenueName','Halle / Spielstätte'],['editCity','Ort']];
 required.forEach(([id,label])=>{if(!$(id).value.trim())missing.push([id,label]);});
 const comps=collectEditableCompetitions();if(!comps.length||comps.some(c=>!c.name))missing.push(['editCompetitionList','Mindestens ein benannter Wettbewerb']);const invalidSkillField=comps.find(c=>c.skill_fields.some(f=>!f.name||!String(f.from||'').trim()||!String(f.to||'').trim()));if(invalidSkillField)missing.push(['editCompetitionList','Jedes Spielstärkefeld benötigt Feldname, Von-Liga und Bis-Liga. Bitte ergänze die fehlenden Angaben oder entferne das Feld.']);const invalidScoring=comps.find(c=>!Number.isInteger(c.scoring_rules.match_rules.sets_to_win)||c.scoring_rules.match_rules.sets_to_win<1||c.scoring_rules.match_rules.sets_to_win>3||!Number.isInteger(c.scoring_rules.match_rules.points_to_win)||c.scoring_rules.match_rules.points_to_win<1||c.scoring_rules.match_rules.points_to_win>29||!Number.isInteger(c.scoring_rules.match_rules.win_by)||c.scoring_rules.match_rules.win_by<1||c.scoring_rules.match_rules.win_by>10||!Number.isInteger(c.scoring_rules.match_rules.max_points)||c.scoring_rules.match_rules.max_points<c.scoring_rules.match_rules.points_to_win+c.scoring_rules.match_rules.win_by-1||c.scoring_rules.match_rules.max_points>40);if(invalidScoring)missing.push(['editCompetitionList','Satzwertung prüfen: Gewinnsätze, Zielpunkte, Vorsprung und Höchstpunktzahl müssen gültig sein.']);const invalidTeam=comps.find(c=>c.discipline==='team'&&((c.team_min_players!==null&&c.team_min_players<1)||(c.team_max_players!==null&&c.team_max_players<1)||(c.team_min_players!==null&&c.team_max_players!==null&&c.team_max_players<c.team_min_players)||!c.team_disciplines.length||c.team_match_config.some(m=>!Number.isInteger(m.count)||m.count<1)||((c.team_rules.max_appearances_per_player!==null)&&c.team_rules.max_appearances_per_player<1)));if(invalidTeam)missing.push(['editCompetitionList','Teamgröße, Damen-/Herren-Grenzen und mindestens eine Teamdisziplin prüfen']);
 if(publish){for(const [id,label] of [['editStreet','Straße und Hausnummer'],['editPostalCode','Postleitzahl']])if(!$(id).value.trim())missing.push([id,label]);if($('editEntryFee').value===''||!Number.isFinite(Number($('editEntryFee').value))||Number($('editEntryFee').value)<0)missing.push(['editEntryFee','Startgebühr']);}
 const start=$('editStartsOn').value,end=$('editEndsOn').value;if(start&&end&&end<start)missing.push(['editEndsOn','Ende (darf nicht vor dem Beginn liegen)']);
 const lat=$('editLatitude').value,lon=$('editLongitude').value;if((lat==='')!==(lon===''))missing.push(['editLatitude','Breiten- und Längengrad gemeinsam']);
 if(missing.length){const [id,label]=missing[0];message(`Bitte prüfe „${label}“. ${missing.length} Pflichtangabe(n) fehlen oder sind ungültig.`,'is-error');const el=$(id);el?.scrollIntoView({behavior:'smooth',block:'center'});el?.focus?.({preventScroll:true});return null;}
 return {comps};
}
async function savePublicationDetails(publish){
 const values=publicationValues(publish);if(!values)return;
 const save=$('savePreparation'),pub=$('publishTournament');save.disabled=true;pub.disabled=true;
 try{
  const deadline=$('editDeadline').value?new Date($('editDeadline').value).toISOString():null;
  const update={name:$('editName').value.trim(),description:$('editDescription').value.trim()||null,starts_on:$('editStartsOn').value,ends_on:$('editEndsOn').value,registration_deadline:deadline,entry_fee:$('editEntryFee').value===''?null:Number($('editEntryFee').value),max_entries:$('editMaxEntries').value?Number($('editMaxEntries').value):null,waitlist_enabled:$('editWaitlistEnabled').checked,rules_template:$('editRulesTemplate').value,rules_text:$('editRulesText').value.trim()||null,public_results:$('editPublicResults').checked,public_participant_list:$('editPublicParticipants').checked};
  if(publish&&state.selected.status==='draft'){update.status='published';update.published_at=new Date().toISOString();}
  const venuePayload={name:$('editVenueName').value.trim(),street:$('editStreet').value.trim()||null,postal_code:$('editPostalCode').value.trim()||null,city:$('editCity').value.trim(),country_code:'DE',latitude:$('editLatitude').value===''?null:Number($('editLatitude').value),longitude:$('editLongitude').value===''?null:Number($('editLongitude').value),maps_url:$('editMapsLink').value.trim()||null};
  let vr;if(state.venue?.id)vr=await state.db.from('tournament_venues').update(venuePayload).eq('id',state.venue.id);else vr=await state.db.from('tournament_venues').insert({...venuePayload,tournament_id:state.selected.id}).select('id,tournament_id,name,street,postal_code,city,country_code,latitude,longitude,maps_url').single();if(vr.error)throw vr.error;
  if(vr.data)state.venue=vr.data;else state.venue={...state.venue,...venuePayload};
  const existing=new Set(state.competitions.map(c=>c.id));const incoming=new Set(values.comps.filter(c=>c.id).map(c=>c.id));
  for(const old of state.competitions.filter(c=>!incoming.has(c.id))){if(state.registrations.some(r=>r.competition_id===old.id))throw new Error(`Wettbewerb „${old.name}“ hat bereits Anmeldungen und kann nicht entfernt werden.`);const del=await state.db.from('tournament_competitions').delete().eq('id',old.id);if(del.error)throw del.error;}
  const refreshed=[];
  for(const c of values.comps){const payload={tournament_id:state.selected.id,name:c.name,discipline:c.discipline,age_class:c.age_class,skill_class:c.skill_class,max_entries:c.max_entries,scoring_format:c.scoring_format,scoring_rules:c.scoring_rules,skill_fields:c.skill_fields,team_min_players:c.discipline==='team'?c.team_min_players:null,team_max_players:c.discipline==='team'?c.team_max_players:null,team_min_women:c.discipline==='team'?c.team_min_women:null,team_max_women:c.discipline==='team'?c.team_max_women:null,team_min_men:c.discipline==='team'?c.team_min_men:null,team_max_men:c.discipline==='team'?c.team_max_men:null,team_disciplines:c.discipline==='team'?c.team_disciplines:['singles','doubles','mixed'],team_player_confirmation_required:c.discipline==='team'?c.team_player_confirmation_required:false,team_match_config:c.discipline==='team'?c.team_match_config:[],team_rules:c.discipline==='team'?c.team_rules:{},sort_order:c.sort_order,status:'open'};let res;if(c.id)res=await state.db.from('tournament_competitions').update(payload).eq('id',c.id).select('id,name,discipline,age_class,skill_class,max_entries,scoring_format,scoring_rules,skill_fields,team_min_players,team_max_players,team_min_women,team_max_women,team_min_men,team_max_men,team_disciplines,team_player_confirmation_required,team_match_config,team_rules,status,sort_order').single();else res=await state.db.from('tournament_competitions').insert(payload).select('id,name,discipline,age_class,skill_class,max_entries,scoring_format,scoring_rules,skill_fields,team_min_players,team_max_players,team_min_women,team_max_women,team_min_men,team_max_men,team_disciplines,team_player_confirmation_required,team_match_config,team_rules,status,sort_order').single();if(res.error)throw res.error;refreshed.push(res.data);}
  const result=await state.db.from('tournaments').update(update).eq('id',state.selected.id).select('*').single();if(result.error)throw result.error;
  Object.assign(state.selected,result.data);const local=state.tournaments.find(t=>t.id===state.selected.id);if(local)Object.assign(local,result.data);
  const promotion=await state.db.rpc('promote_tournament_team_waitlist',{p_tournament_id:state.selected.id});if(promotion.error)console.warn('[Team-Warteliste] Automatische Nachrückung konnte nicht ausgeführt werden:',promotion.error);
  state.competitions=refreshed;fillPublicationFields();renderTournament();
  message(publish?'Das Turnier wurde veröffentlicht. Es ist öffentlich sichtbar; die Anmeldung bleibt separat steuerbar.':'Alle Turnierangaben wurden gespeichert.','is-success');
 }catch(error){console.error('[Turniervorbereitung speichern]',error);message(`Speichern fehlgeschlagen: ${error.message||'Unbekannter Fehler'}`,'is-error');}
 finally{save.disabled=false;pub.disabled=false;}
}
function renderTournament(){const t=state.selected,confirmed=state.registrations.filter(r=>r.status==='confirmed').length,wait=state.registrations.filter(r=>r.status==='waitlisted').length,cap=t.max_entries;const free=cap==null?null:Math.max(0,Number(cap)-confirmed);$('managementSummary').innerHTML=[['Bestätigte Startplätze',confirmed],['Maximale Startplätze',cap==null?'Unbegrenzt':cap],['Freie Plätze',t.status==='registration_closed'?'–':cap==null?'Unbegrenzt':free],['Warteliste',wait]].map(([label,value])=>`<div class="management-stat"><strong>${esc(value)}</strong><span>${esc(label)}</span></div>`).join('');$('managementSummary').hidden=false;const tabs=$('competitionTabs');const activeCompetitions=state.competitions.filter(c=>c.status!=='merged');if(!activeCompetitions.some(c=>c.id===state.activeCompetition))state.activeCompetition=activeCompetitions[0]?.id||null;tabs.innerHTML=activeCompetitions.map(c=>`<button class="management-tab" type="button" data-competition="${esc(c.id)}" aria-pressed="${state.activeCompetition===c.id}">${esc(c.name)} · ${state.registrations.filter(r=>r.competition_id===c.id&&r.status==='confirmed').length}</button>`).join('');if(!state.activeCompetition&&state.competitions.length)state.activeCompetition=state.competitions[0].id;tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.competition===state.activeCompetition)));renderRows();}
function renderGuestCompetitionOptions(){
 const select=$('guestCompetition');if(!select)return;
 const available=state.competitions.filter(c=>c.discipline!=='team');
 const current=select.value;
 select.innerHTML='<option value="">Wettbewerb auswählen …</option>'+available.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} · ${esc(c.discipline)}</option>`).join('');
 if(available.some(c=>c.id===current))select.value=current;
 else if(available.some(c=>c.id===state.activeCompetition))select.value=state.activeCompetition;
 const selected=available.find(c=>c.id===select.value),requiresPair=['doubles','mixed'].includes(selected?.discipline);
 $('guestHasPartner').checked=requiresPair;$('guestHasPartner').disabled=!!selected;$('guestPartnerFields').hidden=!requiresPair;
}
function guestMessage(text,type=''){const el=$('guestEntryMessage');el.textContent=text;el.className=`tournament-message ${type}`;el.hidden=false;}
async function saveGuestEntry(event){
 event.preventDefault();
 const competitionId=$('guestCompetition').value;
 const first=$('guestFirstName').value.trim(),last=$('guestLastName').value.trim();
 const hasPartner=$('guestHasPartner').checked;
 const players=[{first_name:first,last_name:last,club:$('guestClub').value.trim()||null,email:$('guestEmail').value.trim()||null}];
 if(hasPartner)players.push({first_name:$('guestPartnerFirstName').value.trim(),last_name:$('guestPartnerLastName').value.trim(),club:$('guestPartnerClub').value.trim()||null,email:$('guestPartnerEmail').value.trim()||null});
 if(!competitionId||!first||!last||(hasPartner&&(!players[1].first_name||!players[1].last_name))){guestMessage('Bitte Wettbewerb sowie Vor- und Nachnamen aller Teilnehmer angeben.','is-error');return;}
 const button=$('saveGuestEntry');button.disabled=true;button.textContent='Wird gespeichert …';
 const {data,error}=await state.db.rpc('add_tournament_guest_registration',{p_competition_id:competitionId,p_players:players});
 button.disabled=false;button.textContent='Gastteilnehmer hinzufügen';
 if(error){console.error(error);guestMessage(error.message?.includes('permission')?'Du hast keine Berechtigung, Gastteilnehmer für diesen Wettbewerb anzulegen.':'Gastteilnehmer konnten nicht gespeichert werden. Bitte Eingaben und Berechtigungen prüfen.','is-error');return;}
 $('guestEntryForm').reset();$('guestHasPartner').disabled=false;$('guestPartnerFields').hidden=true;
 await loadTournament(state.selected.id);
 $('guestCompetition').value=competitionId;
 guestMessage('Gastteilnehmer wurde als bestätigter Startplatz hinzugefügt.','is-success');
}
function registrationStatusBadge(status){const labels={pending:'Noch offen',confirmed:'Angenommen',waitlisted:'Warteliste',rejected:'Abgelehnt',withdrawn:'Zurückgezogen',cancelled:'Abgebrochen'};const cls=status==='confirmed'?'is-ok':status==='rejected'||status==='withdrawn'||status==='cancelled'?'is-error':'is-warn';return `<span class="management-status ${cls}">${esc(labels[status]||status||'Unbekannt')}</span>`;}
function fieldRangeLabel(comp,fieldName){
 const f=(Array.isArray(comp?.skill_fields)?comp.skill_fields:[]).find(x=>String(x?.name||'')===fieldName);
 if(!f)return 'Bereich nicht hinterlegt';
 const from=String(f.from||'').trim(),to=String(f.to||'').trim();
 if(from&&to)return `${from} bis ${to}`;
 if(from)return `ab ${from}`;
 if(to)return `bis ${to}`;
 return 'Keine Range definiert';
}
function renderRows(){
 const comp=state.competitions.find(c=>c.id===state.activeCompetition);
 const host=$('registrationRows');
 const openRegistrationIds=new Set([...host.querySelectorAll('details.management-registration-card[open]')].map(card=>card.dataset.registrationId).filter(Boolean));
 const distributionWasOpen=Boolean(host.querySelector('details.management-field-distribution[open]'));
 const restoreOpenState=()=>{
  host.querySelectorAll('details.management-registration-card').forEach(card=>{card.open=openRegistrationIds.has(card.dataset.registrationId);});
  const distribution=host.querySelector('details.management-field-distribution');
  if(distribution)distribution.open=distributionWasOpen;
 };
 if(!comp){host.innerHTML='<p class="management-empty">Noch keine Wettbewerbe vorhanden.</p>';return;}
 const regs=state.registrations.filter(r=>r.competition_id===comp.id);
 const regIds=new Set(regs.map(r=>r.id));
 const members=state.members.filter(m=>regIds.has(m.registration_id));
 const confirmed=regs.filter(r=>r.status==='confirmed').length;
 const pending=regs.filter(r=>r.status==='pending').length;
 const waiting=regs.filter(r=>r.status==='waitlisted').length;
 const total=regs.filter(r=>!['withdrawn','rejected','cancelled'].includes(r.status)).length;
 $('registrationStats').innerHTML=`<span class="management-chip">${confirmed} bestätigte Meldungen</span><span class="management-chip">${pending} offene Meldungen</span><span class="management-chip">${waiting} Wartelistenmeldungen</span><span class="management-chip">${total} Meldungen gesamt</span><span class="management-chip">${comp.max_entries==null?'Unbegrenzte Kapazität':`${confirmed+pending} / ${comp.max_entries} Plätze belegt`}</span>`;
 const activeRegs=regs.filter(r=>!['withdrawn','rejected','cancelled'].includes(r.status));
 const statusGroups=[['Bestätigte Meldungen',activeRegs.filter(r=>r.status==='confirmed')],['Offene Meldungen',activeRegs.filter(r=>r.status==='pending')],['Warteliste',activeRegs.filter(r=>r.status==='waitlisted')]];
 const configuredFields=(Array.isArray(comp.skill_fields)?comp.skill_fields:[]).map(f=>String(f?.name||'').trim()).filter(Boolean);const fieldDistribution=group=>configuredFields.map(field=>({field,count:group.filter(r=>(r.team_skill_field_override||r.team_skill_field_snapshot)===field).length}));
 const distribution=`<details class="management-field-distribution"><summary>Feldverteilung anzeigen</summary>${statusGroups.map(([label,group])=>`<section class="management-distribution-group"><h4>${esc(label)} · ${group.length}</h4><div class="management-distribution-grid">${fieldDistribution(group).map(item=>`<div><strong>${item.count} × ${item.field}-Feld</strong><span>${esc(fieldRangeLabel(comp,item.field))}</span></div>`).join('')}</div></section>`).join('')}</details>`;
 if(!activeRegs.length){host.innerHTML='<p class="management-empty">Für diesen Wettbewerb liegen noch keine aktiven Meldungen vor.</p>'+distribution;restoreOpenState();return;}
 const cards=activeRegs.map(reg=>{
  const teamMembers=members.filter(m=>m.registration_id===reg.id&&m.member_status!=='replaced');
  const isTeam=reg.registration_type==='team';
  const field=reg.team_skill_field_override||reg.team_skill_field_snapshot||'Nicht ermittelt';
  const memberCards=teamMembers.map(m=>{
   const originalLeague=m.league_snapshot||m.external_club_name||m.teamInfo?.club_teams?.league||m.teamInfo?.club_teams?.league_level||'Keine Liga';
   const effectiveLeague=m.league_override_snapshot||m.league_snapshot||originalLeague;
   const bax=m.baxRows||[];
   const baxSummary=bax.length?bax.map(x=>`${esc(x.discipline)} ${esc(x.bax_value_raw||x.bax_value_numeric||'–')}`).join(' · '):'Keine BAX-Werte';
   const baxBadge=bax.length&&m.bax_status==='not_applicable'?'<span class="management-status is-warn">Werte vorhanden · Prüfung offen</span>':statusBadge(m.bax_status,'bax');
   const review=m.skillStale?'pending':m.skill_review_status;
   return `<article class="management-member-card"><div class="management-member-main"><strong>${esc(m.player_name_snapshot)}</strong><span data-member-league="${esc(m.id)}" data-original-league="${esc(originalLeague)}">${esc(effectiveLeague)}${m.league_override_snapshot?` <em>(manuell angepasst)</em>`:''}</span><small>${bax.length?baxSummary:'Keine BAX-Werte'}</small></div><div class="management-member-state">${baxBadge}${statusBadge(review)}</div><div class="management-member-edit"><label>Spielstärke / Liga anpassen<select data-league-override="${esc(m.id)}"><option value="">Automatisch · ${esc(originalLeague)}</option>${tournamentLeagues.map(l=>`<option value="${esc(l)}"${m.league_override_snapshot===l?' selected':''}>${esc(l)}</option>`).join('')}</select></label><input data-league-note="${esc(m.id)}" maxlength="1000" placeholder="Begründung zur Korrektur (optional)" value="${esc(m.league_override_note||'')}"><button class="management-action" data-save-league="${esc(m.id)}">Spielstärke speichern</button></div><div class="management-member-actions"><button class="management-action" data-review="verified" data-member="${esc(m.id)}">Geprüft</button><button class="management-action" data-review="needs_correction" data-member="${esc(m.id)}">Korrektur nötig</button><button class="management-action" data-review="pending" data-member="${esc(m.id)}">Zurücksetzen</button></div></article>`;
  }).join('');
  const leagues=teamMembers.map(m=>m.league_override_snapshot||m.league_snapshot).filter(Boolean);
  const strongest=leagues.sort((a,b)=>tournamentLeagues.indexOf(b)-tournamentLeagues.indexOf(a))[0]||'Nicht ermittelt';
  const teamFieldEditor=isTeam?`<div class="management-team-field"><div><strong>Höchste Spielstärke: ${esc(strongest)}</strong><span>Turnierfeld: ${esc(field)} · ${esc(fieldRangeLabel(comp,field))}</span></div><select class="management-note" data-field-select="${esc(reg.id)}">${fieldOptions(comp,reg.team_skill_field_override||'')}</select><input class="management-note" data-field-note="${esc(reg.id)}" maxlength="2000" placeholder="Interne Mannschaftsnotiz für Admins" value="${esc(reg.team_skill_field_note||'')}"><button class="management-action" data-save-field="${esc(reg.id)}">Feld und Notiz speichern</button></div>`:'';
  const allPlayersVerified=teamMembers.length>0&&teamMembers.every(m=>m.skill_review_status==='verified'&&!m.skillStale);
  const reviewActions=reg.status==='confirmed'?'<span class="management-chip">Meldung angenommen</span>':`<div class="management-registration-actions"><button class="management-action" data-registration-decision="confirmed" data-registration-id="${esc(reg.id)}"${allPlayersVerified?'':' disabled title="Erst alle Spieler als Geprüft markieren."'}>Meldung bestätigen</button><button class="management-action is-danger" data-registration-decision="rejected" data-registration-id="${esc(reg.id)}">Meldung ablehnen</button></div>${allPlayersVerified?'':'<small class="management-review-hint">Bestätigung erst möglich, wenn alle Spieler als „Geprüft“ markiert sind.</small>'}`;
  return `<details class="management-registration-card" data-registration-id="${esc(reg.id)}"><summary><span class="management-registration-title"><strong>${esc(reg.team_name||reg.display_name||'Meldung ohne Namen')}</strong><small>${teamMembers.length} ${isTeam?'Spieler':'Teilnehmer'} · ${esc(comp.name)}</small></span><span class="management-registration-status">${registrationStatusBadge(reg.status)}</span><span class="management-registration-meta">${isTeam?`Höchste Spielstärke: ${esc(strongest)}`:''}</span></summary><div class="management-registration-body">${memberCards}${teamFieldEditor}${reviewActions}</div></details>`;
 }).join('');
 host.innerHTML=cards+distribution;
 restoreOpenState();
}
async function saveMemberLeagueOverride(memberId,button){
 const select=document.querySelector(`[data-league-override="${CSS.escape(memberId)}"]`);
 const note=document.querySelector(`[data-league-note="${CSS.escape(memberId)}"]`)?.value||'';
 button.disabled=true;
 const {data,error}=await state.db.rpc('set_tournament_member_league_override',{p_member_id:memberId,p_league:select?.value||null,p_note:note});
 button.disabled=false;
 if(error){console.error(error);message(error.message||'Die Spielstärke konnte nicht gespeichert werden.','is-error');return;}
 const member=state.members.find(m=>m.id===memberId);
 if(member){member.league_override_snapshot=select?.value||null;member.league_override_note=note;}
 await loadTournament(state.selected.id);
 message('Die manuelle Spielstärke wurde gespeichert und die Mannschaftseinstufung neu berechnet.','is-success');
}

async function saveRegistrationField(registrationId,button){
 const select=document.querySelector(`[data-field-select="${CSS.escape(registrationId)}"]`),field=select?.value||null;
 const note=document.querySelector(`[data-field-note="${CSS.escape(registrationId)}"]`)?.value||'';
 button.disabled=true;
 const {data,error}=await state.db.rpc('set_tournament_registration_field',{p_registration_id:registrationId,p_field:field,p_note:note});
 button.disabled=false;
 if(error){console.error(error);message(error.message||'Das Turnierfeld konnte nicht gespeichert werden.','is-error');return;}
 const reg=state.registrations.find(r=>r.id===registrationId);
 if(reg){
  if(reg.registration_type==='team'){reg.team_skill_field_override=field;reg.team_skill_field_snapshot=data||null;reg.team_skill_field_note=note;}
  else {const member=state.members.find(m=>m.registration_id===registrationId&&m.member_status!=='replaced');if(member){member.tournament_field_override=field;member.tournament_field_snapshot=data||null;member.tournament_field_note=note;}}
 }
 renderRows();
 message(field?'Das Turnierfeld wurde manuell festgelegt.':'Die automatische Turnierfeldeinstufung wurde wieder aktiviert.','is-success');
}
async function saveReview(memberId,status,button){const note=document.querySelector(`[data-note="${CSS.escape(memberId)}"]`)?.value||'';button.disabled=true;const {error}=await state.db.rpc('set_tournament_member_skill_review',{p_member_id:memberId,p_status:status,p_note:note});button.disabled=false;if(error){console.error(error);message('Die Prüfentscheidung konnte nicht gespeichert werden.','is-error');return;}const member=state.members.find(m=>m.id===memberId);if(member){member.skill_review_status=status;member.skill_review_note=note;member.skill_reviewed_at=status==='pending'?null:new Date().toISOString();}renderRows();message('Die Spielstärkeprüfung wurde gespeichert.','is-success');}
async function decideRegistration(registrationId,status,button){
 if(status==='confirmed'){
  const members=state.members.filter(m=>m.registration_id===registrationId&&m.member_status!=='replaced');
  if(!members.length||members.some(m=>m.skill_review_status!=='verified'||m.skillStale)){
   message('Die Meldung kann erst bestätigt werden, wenn alle Spieler als Geprüft markiert sind.','is-error');return;
  }
 }
 button.disabled=true;
 const {error}=await state.db.rpc('set_tournament_registration_review_status',{p_registration_id:registrationId,p_status:status});
 button.disabled=false;
 if(error){console.error(error);message(error.message||'Der Meldungsstatus konnte nicht gespeichert werden.','is-error');return;}
 const registration=state.registrations.find(r=>r.id===registrationId);
 if(registration)registration.status=status;
 renderRows();
 message(status==='confirmed'?'Die Meldung wurde angenommen.':'Die Meldung wurde abgelehnt.','is-success');
}

const tournamentRoleLabels={manage:'Turnierverwaltung · Vollzugriff',draw:'Auslosungsleitung',results:'Schiedsrichter / Ergebniserfassung'};
async function loadTournamentTools(){
 const id=state.selected?.id;if(!id)return;
 const userSelect=$('staffUserId');
 if(userSelect.options.length===0)userSelect.innerHTML='<option value="">Mitglied auswählen …</option>';
 const [{data:permissions,error:permissionError},{data:preferences,error:preferenceError},{data:profiles}]=await Promise.all([
  state.db.from('tournament_permissions').select('id,user_id,permission,created_at').eq('tournament_id',id).order('created_at'),
  state.db.from('tournament_staff_notification_preferences').select('user_id,guest_contact,team_changed,team_recheck,new_team_registration,team_withdrawal,registration_status').eq('tournament_id',id),
  state.db.from('profiles').select('id,display_name').limit(1000)
 ]);
 const host=$('staffPermissions');
 const grouped=new Map();(permissions||[]).forEach(p=>{if(!grouped.has(p.user_id))grouped.set(p.user_id,[]);grouped.get(p.user_id).push(p);});
 const profileNames=new Map((profiles||[]).map(p=>[p.id,p.display_name||'BadminOne-Mitglied']));
 const currentUser=(await state.db.auth.getUser()).data.user?.id;
 // Ältere Turniere können organizer_user_id leer haben. Wenn der angemeldete
 // Benutzer das Turnier selbst verwaltet und die Spalte leer ist, wird er als
 // Ersteller angezeigt, statt die Erstellerkarte vollständig auszublenden.
 const ownerId=state.selected.organizer_user_id||currentUser||null;
 if(!state.selected.organizer_user_id&&currentUser){
  console.warn('[Turnierteam] organizer_user_id ist leer; angemeldeter Benutzer wird für diese Ansicht als Ersteller verwendet.');
 }
 // Das Erstellerprofil separat laden: Die allgemeine Profilliste kann durch RLS
 // oder ihr Limit unvollständig sein. Die Erstellerkarte darf davon nicht abhängen.
 if(ownerId){
  grouped.set(ownerId,grouped.get(ownerId)||[]);
  const {data:ownerProfile,error:ownerProfileError}=await state.db.from('profiles').select('id,display_name').eq('id',ownerId).maybeSingle();
  if(ownerProfile?.display_name)profileNames.set(ownerId,ownerProfile.display_name);
  else if(ownerProfileError)console.warn('[Turnierteam] Erstellerprofil konnte nicht separat geladen werden:',ownerProfileError);
 }
 const isOwner=currentUser===ownerId;
 const prefs=new Map((preferences||[]).map(p=>[p.user_id,p]));
 const prefFields=[['guest_contact','Neue Anfrage über das Kontaktformular'],['team_changed','Änderung an einem angemeldeten Team'],['team_recheck','Erneute Prüfung eines geänderten Teams'],['new_team_registration','Neue Teamanmeldung'],['team_withdrawal','Abmeldung eines Teams'],['registration_status','Statusänderung einer Anmeldung']];
 const cards=[...grouped.entries()].map(([uid,rows])=>{
  const owner=uid===ownerId,roleNames=owner?['Alle Rechte']:rows.map(r=>tournamentRoleLabels[r.permission]||r.permission),pref=prefs.get(uid)||{};
  const canEdit=isOwner||uid===currentUser;
  const displayName=profileNames.get(uid)||(owner?'Turnierersteller':'BadminOne-Mitglied');
  const toggles=prefFields.map(([key,label])=>`<label class="create-check"><input type="checkbox" data-staff-pref="${key}" data-staff-user="${esc(uid)}" ${pref[key]===true?'checked':''} ${canEdit?'':'disabled'}><span><strong>${label}</strong></span></label>`).join('');
  return `<article class="management-staff-card" data-staff-member="${esc(uid)}"><div class="management-staff-card-head"><span><strong>${esc(displayName)}</strong><small>${owner?'Turnierersteller':esc(uid)}</small></span><span class="management-chip">${esc(roleNames.join(' · ')||'Keine Rolle')}</span></div><details class="management-edit-section management-staff-notifications"><summary>E-Mail-Benachrichtigungen konfigurieren</summary><div class="management-staff-pref-list">${toggles}<button type="button" class="management-secondary-action" data-save-staff-prefs="${esc(uid)}" ${canEdit?'':'disabled'}>Einstellungen speichern</button></div></details>${isOwner&&!owner?`<div class="management-staff-actions">${rows.map(r=>`<button type="button" class="management-action" data-revoke-permission="${esc(r.id)}">${esc(tournamentRoleLabels[r.permission]||r.permission)} entziehen</button>`).join('')}</div>`:''}</article>`;
 }).join('');
 const warning=permissionError?'<span class="management-chip">Weitere Berechtigungen konnten nicht geladen werden. Die Erstellerrechte werden trotzdem angezeigt.</span>':'';
 host.innerHTML=warning+(cards||'<span class="management-chip">Noch keine Verwaltungsmitglieder vorhanden.</span>');
 if(preferenceError)console.warn('[Turnierteam] E-Mail-Einstellungen konnten nicht geladen werden. Ist die SQL-Migration bereits eingespielt?',preferenceError);
 const active=state.competitions.filter(c=>c.status!=='merged');
 const target=$('mergeTarget'),sources=$('mergeSources');
 const countByCompetition=new Map();state.registrations.forEach(r=>countByCompetition.set(r.competition_id,(countByCompetition.get(r.competition_id)||0)+1));
 const optionLabel=c=>`${c.name} · ${countByCompetition.get(c.id)||0} Meldungen`;
 target.innerHTML=active.map(c=>`<option value="${esc(c.id)}">${esc(optionLabel(c))}</option>`).join('');
 sources.innerHTML=active.map(c=>`<option value="${esc(c.id)}">${esc(optionLabel(c))}</option>`).join('');
 if(active.length<2){sources.disabled=true;$('mergeCompetitions').disabled=true;}else{sources.disabled=false;$('mergeCompetitions').disabled=false;}
}
async function saveStaffPreferences(userId,button){
 const currentUser=(await state.db.auth.getUser()).data.user?.id;
 if(userId!==currentUser&&currentUser!==state.selected?.organizer_user_id){message('Du kannst nur deine eigenen E-Mail-Einstellungen ändern.','is-error');return;}
 const fields=['guest_contact','team_changed','team_recheck','new_team_registration','team_withdrawal','registration_status'];
 const payload={tournament_id:state.selected.id,user_id:userId};
 fields.forEach(key=>{const input=$(`[data-staff-pref="${key}"][data-staff-user="${userId}"]`);payload[key]=!!input?.checked;});
 button.disabled=true;const {error}=await state.db.from('tournament_staff_notification_preferences').upsert(payload,{onConflict:'tournament_id,user_id'});button.disabled=false;
 if(error){message('E-Mail-Einstellungen konnten nicht gespeichert werden. Bitte SQL-Migration einspielen und Berechtigungen prüfen.','is-error');console.error(error);return;}
 message('Persönliche E-Mail-Einstellungen gespeichert.','is-success');
}
let staffSearchTimer=null,staffSearchSequence=0;
function scheduleTournamentUserSearch(){
 clearTimeout(staffSearchTimer);
 staffSearchTimer=setTimeout(()=>{searchTournamentUsers();},250);
}
async function searchTournamentUsers(){
 const input=$('staffUserSearch'),results=$('staffUserResults'),hint=$('staffUserSearchHint');
 const term=input.value.trim(),sequence=++staffSearchSequence;
 $('staffUserId').value='';
 results.innerHTML='';
 if(term.length<2){hint.textContent='Mindestens 2 Zeichen eingeben. Passende Konten erscheinen direkt unter dem Suchfeld.';return;}
 hint.textContent='Suche läuft …';
 const {data,error}=await state.db.from('profiles').select('id,display_name').ilike('display_name',`%${term.replace(/[%,()]/g,' ').trim()}%`).order('display_name').limit(25);
 if(sequence!==staffSearchSequence)return;
 if(error){console.warn('[Turnierteam] Nutzersuche fehlgeschlagen:',error);hint.textContent='Nutzersuche derzeit nicht möglich. Bitte Berechtigungen prüfen.';return;}
 const alreadyAdded=new Set([...document.querySelectorAll('[data-staff-member]')].map(el=>el.dataset.staffMember));
 const currentUser=(await state.db.auth.getUser()).data.user?.id;
 const ownerId=state.selected?.organizer_user_id||currentUser;
 const rows=(data||[]).filter(p=>p.id&&p.id!==ownerId&&!alreadyAdded.has(p.id));
 if(!rows.length){hint.textContent='Keine passenden oder noch nicht eingetragenen BadminOne-Konten gefunden.';return;}
 results.innerHTML=rows.map(profile=>`<button type="button" class="management-staff-search-result" role="option" data-select-staff-user="${esc(profile.id)}" data-staff-name="${esc(profile.display_name||'BadminOne-Mitglied')}"><span class="management-staff-search-avatar" aria-hidden="true">♙</span><span>${esc(profile.display_name||'BadminOne-Mitglied')}</span><span class="management-staff-search-add">Auswählen</span></button>`).join('');
 hint.textContent=`${rows.length} passende Konten${rows.length===25?' (maximal 25 angezeigt)':''}. Bitte ein Mitglied auswählen.`;
}
function selectTournamentStaffUser(button){
 const id=button.dataset.selectStaffUser,name=button.dataset.staffName||'BadminOne-Mitglied';
 $('staffUserId').value=id;
 $('staffUserSearch').value=name;
 $('staffUserResults').innerHTML=`<div class="management-staff-search-selected"><span class="management-staff-search-avatar" aria-hidden="true">✓</span><span><strong>${esc(name)}</strong><small>Mitglied ausgewählt</small></span><button type="button" class="management-staff-search-clear" data-clear-staff-user aria-label="Auswahl entfernen">×</button></div>`;
 $('staffUserSearchHint').textContent='Mitglied ausgewählt. Jetzt die Berechtigung festlegen und hinzufügen.';
}
async function grantTournamentRole(){
 const userId=$('staffUserId').value.trim(),permission=$('staffRole').value,btn=$('grantStaffRole');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)){message('Bitte eine gültige Benutzer-UUID eingeben.','is-error');return;}
 btn.disabled=true;
 try{
  const {error:delError}=await state.db.from('tournament_permissions').delete().eq('tournament_id',state.selected.id).eq('user_id',userId).eq('permission',permission);
  if(delError)throw delError;
  const {error}=await state.db.from('tournament_permissions').insert({tournament_id:state.selected.id,user_id:userId,permission,granted_by:(await state.db.auth.getUser()).data.user.id});
  if(error)throw error;
  $('staffUserId').value='';$('staffUserSearch').value='';$('staffUserResults').innerHTML='';$('staffUserSearchHint').textContent='Mindestens 2 Zeichen eingeben. Passende Konten erscheinen direkt unter dem Suchfeld.';await loadTournamentTools();message('Turnierberechtigung wurde vergeben.','is-success');
 }catch(error){console.error(error);message(`Berechtigung konnte nicht vergeben werden: ${error.message||'Fehler'}`,'is-error');}
 finally{btn.disabled=false;}
}
async function revokeTournamentRole(id,button){
 if(!confirm('Diese Berechtigung für das ausgewählte Turnier wirklich entziehen?'))return;
 button.disabled=true;const {error}=await state.db.from('tournament_permissions').delete().eq('id',id);
 if(error){message(`Berechtigung konnte nicht entzogen werden: ${error.message}`,'is-error');button.disabled=false;return;}
 await loadTournamentTools();message('Berechtigung wurde entzogen.','is-success');
}
async function mergeCompetitions(){
 const target=$('mergeTarget').value,sourceIds=[...$('mergeSources').selectedOptions].map(o=>o.value).filter(id=>id!==target),newName=$('mergeName').value.trim(),valuationMode=document.querySelector('input[name=mergeValuationMode]:checked')?.value||'combined',btn=$('mergeCompetitions');
 if(!target||!sourceIds.length){message('Bitte ein Zielfeld und mindestens ein weiteres Feld auswählen.','is-error');return;}
 const names=sourceIds.map(id=>state.competitions.find(c=>c.id===id)?.name).filter(Boolean);
 if(!confirm(`Folgende Felder werden in „${state.competitions.find(c=>c.id===target)?.name}“ übernommen:\n${names.join('\n')}\n\nDie Anmeldungen werden verschoben. Fortfahren?`))return;
 btn.disabled=true;
 try{
  const {data,error}=await state.db.rpc('merge_tournament_competitions',{p_target_competition_id:target,p_source_competition_ids:sourceIds,p_new_name:newName||null,p_valuation_mode:valuationMode});
  if(error)throw error;
  message(`${data.moved_registrations||0} Meldungen wurden übernommen. ${data.merged_fields||sourceIds.length} Felder zusammengelegt. Wertung: ${valuationMode==='separate'?'getrennt nach ursprünglichen Feldern':'gemeinsam'}.`,'is-success');
  await loadTournament(state.selected.id);
 }catch(error){console.error(error);message(`Zusammenlegung nicht möglich: ${error.message||'Unbekannter Fehler'}`,'is-error');}
 finally{btn.disabled=false;}
}

document.querySelectorAll('.management-phase').forEach(btn=>btn.addEventListener('click',()=>showPhase(btn.dataset.phase)));
$('addEditCompetition').addEventListener('click',()=>{state.competitions=[...state.competitions,{id:null,name:'',discipline:'singles',skill_fields:[]}];renderEditableCompetitions();});
$('resolveEditMapsLink').addEventListener('click',resolveEditMapsLink);
$('savePreparation').addEventListener('click',()=>savePublicationDetails(false));
$('publishTournament').addEventListener('click',()=>savePublicationDetails(true));
function openOperation(key){
 const dialog=$('operationDialog'),body=$('operationDialogBody'),frame=$('operationFrame');
 const panels={staff:'staffPanel',merge:'mergePanel',participants:'registrationPanel'};
 const titles={staff:'Turnierteam & Berechtigungen',merge:'Wettbewerbe zusammenlegen',participants:'Gemeldete Teilnehmer',draw:'Auslosung & Gruppen',results:'Ergebnisse & Spielbetrieb',live:'Öffentlicher Spielplan'};
 $('operationDialogTitle').textContent=titles[key]||'Verwaltungsbereich';
 Object.values(panels).forEach(id=>$(id).hidden=true);frame.hidden=true;frame.removeAttribute('src');
 if(panels[key]){$(panels[key]).hidden=false;body.classList.remove('has-frame');if(key==='staff'||key==='merge')loadTournamentTools();}
 else {const pages={draw:'turnier-auslosung.html',results:'turnier-ergebniserfassung.html',live:'turnier-live.html'};frame.src=`${pages[key]}?id=${encodeURIComponent(state.selected.id)}`;frame.title=titles[key];frame.hidden=false;body.classList.add('has-frame');}
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
function closeOperation(){const dialog=$('operationDialog');if(typeof dialog.close==='function'&&dialog.open)dialog.close();else dialog.removeAttribute('open');$('operationFrame').removeAttribute('src');$('operationFrame').hidden=true;['staffPanel','mergePanel','registrationPanel'].forEach(id=>$(id).hidden=true);}
$('operationsHub').addEventListener('click',e=>{const b=e.target.closest('[data-operation]');if(!b)return;openOperation(b.dataset.operation);});
$('closeOperationDialog').addEventListener('click',closeOperation);
$('operationDialog').addEventListener('click',e=>{if(e.target===$('operationDialog'))closeOperation();});
$('operationDialog').addEventListener('close',()=>{ $('operationFrame').removeAttribute('src');$('operationFrame').hidden=true;['staffPanel','mergePanel','registrationPanel'].forEach(id=>$(id).hidden=true); });$('grantStaffRole').addEventListener('click',grantTournamentRole);$('staffUserSearch').addEventListener('input',scheduleTournamentUserSearch);$('staffUserResults').addEventListener('click',e=>{const pick=e.target.closest('[data-select-staff-user]');if(pick){selectTournamentStaffUser(pick);return;}if(e.target.closest('[data-clear-staff-user]')){$('staffUserId').value='';$('staffUserSearch').value='';$('staffUserResults').innerHTML='';$('staffUserSearch').focus();$('staffUserSearchHint').textContent='Mindestens 2 Zeichen eingeben. Passende Konten erscheinen direkt unter dem Suchfeld.';}});$('mergeCompetitions').addEventListener('click',mergeCompetitions);$('staffPermissions').addEventListener('click',e=>{const b=e.target.closest('[data-revoke-permission]');if(b)revokeTournamentRole(b.dataset.revokePermission,b);});$('staffPermissions').addEventListener('click',e=>{const b=e.target.closest('[data-save-staff-prefs]');if(b)saveStaffPreferences(b.dataset.saveStaffPrefs,b);});$('managedTournament').addEventListener('change',e=>loadTournament(e.target.value));$('competitionTabs').addEventListener('click',e=>{const b=e.target.closest('[data-competition]');if(!b)return;state.activeCompetition=b.dataset.competition;renderGuestCompetitionOptions();renderTournament();});$('registrationRows').addEventListener('change',e=>{const select=e.target.closest('[data-league-override]');if(!select)return;const card=select.closest('.management-member-card');const label=card?.querySelector('[data-member-league]');if(!label)return;const league=select.value||label.dataset.originalLeague||'Keine Liga';label.textContent=league;if(select.value){const marker=document.createElement('em');marker.textContent=' (manuell angepasst)';label.appendChild(marker);}});$('registrationRows').addEventListener('click',e=>{const saveLeague=e.target.closest('[data-save-league]');if(saveLeague){saveMemberLeagueOverride(saveLeague.dataset.saveLeague,saveLeague);return;}const saveField=e.target.closest('[data-save-field]');if(saveField){saveRegistrationField(saveField.dataset.saveField,saveField);return;}const decision=e.target.closest('[data-registration-decision]');if(decision){decideRegistration(decision.dataset.registrationId,decision.dataset.registrationDecision,decision);return;}const b=e.target.closest('[data-review]');if(b)saveReview(b.dataset.member,b.dataset.review,b);});$('guestEntryForm').addEventListener('submit',saveGuestEntry);$('guestHasPartner').addEventListener('change',e=>{$('guestPartnerFields').hidden=!e.target.checked;});$('guestCompetition').addEventListener('change',()=>renderGuestCompetitionOptions());
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
