'use strict';
const TEAM_DB_URL='https://apsarswjmsrmffoyxsgr.supabase.co';
const TEAM_DB_KEY='sb_publishable_yN9CDCZEHrCkCVMb87SkRg_hQjPjNmj';
const teamState={db:null,rows:[],tournaments:[]};
const teamEl=id=>document.getElementById(id);
const teamEsc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function teamMessage(text,error=false){const el=teamEl('teamBoardMessage');el.hidden=false;el.textContent=text;el.className='tournament-message'+(error?' is-error':'');}
async function initTeamBoard(){
 if(!window.supabase?.createClient){teamMessage('Supabase ist nicht verfügbar.',true);return;}
 teamState.db=window.supabase.createClient(TEAM_DB_URL,TEAM_DB_KEY);
 const {data:sessionData,error:sessionError}=await teamState.db.auth.getSession();
 if(sessionError||!sessionData.session){teamMessage('Bitte melde dich an, um die Teamübersicht zu öffnen.',true);return;}
 const {data,error}=await teamState.db.from('tournaments').select('id,name,starts_on,status').eq('status','published').order('starts_on',{ascending:true});
 if(error){console.error(error);teamMessage('Veröffentlichte Turniere konnten nicht geladen werden.',true);return;}
 teamState.tournaments=data||[];
 const select=teamEl('teamTournament');select.innerHTML='<option value="">Turnier auswählen …</option>'+teamState.tournaments.map(t=>`<option value="${teamEsc(t.id)}">${teamEsc(t.name)} · ${teamEsc(t.starts_on)}</option>`).join('');
 teamEl('teamBoardPanel').hidden=false;teamMessage(teamState.tournaments.length?'Bitte wähle ein Turnier.':'Aktuell sind keine veröffentlichten Turniere vorhanden.');
 const requested=new URLSearchParams(location.search).get('id');if(requested&&teamState.tournaments.some(t=>t.id===requested)){select.value=requested;await loadTeamBoard(requested);}
}
async function loadTeamBoard(id){
 teamState.rows=[];teamEl('teamDiscoveryResults').innerHTML='<p class="tournament-muted">Teamübersicht wird geladen …</p>';teamEl('teamField').innerHTML='<option value="">Alle Felder</option>';
 if(!id){renderTeamBoard();return;}
 const {data,error}=await teamState.db.rpc('get_tournament_team_discovery_board',{p_tournament_id:id});
 if(error){console.error(error);teamEl('teamDiscoveryResults').innerHTML='<p class="team-discovery-empty">Die Teamübersicht konnte nicht geladen werden. Bitte versuche es später erneut.</p>';return;}
 teamState.rows=data||[];
 const fields=[...new Set(teamState.rows.map(r=>r.skill_class).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de',{numeric:true}));
 teamEl('teamField').innerHTML='<option value="">Alle Felder</option>'+fields.map(f=>`<option value="${teamEsc(f)}">${teamEsc(f)}</option>`).join('');
 renderTeamBoard();
}
function renderTeamBoard(){
 const search=teamEl('teamSearch').value.trim().toLocaleLowerCase('de'),field=teamEl('teamField').value,type=teamEl('teamEntryType').value;
 const rows=teamState.rows.filter(r=>(!field||r.skill_class===field)&&(!type||r.entry_type===type)&&(!search||`${r.display_label} ${r.competition_name} ${r.skill_class||''}`.toLocaleLowerCase('de').includes(search)));
 const host=teamEl('teamDiscoveryResults');
 if(!rows.length){host.innerHTML='<p class="team-discovery-empty">Keine passenden Team- oder Spielermeldungen gefunden.</p>';return;}
 host.innerHTML=rows.map(r=>{const typeLabel=r.entry_type==='full_team'?'Vollständiges Team':r.entry_type==='partial_team'?'Team sucht Ergänzung':'Einzelspieler sucht Team';const min=r.min_players?`Mindestens ${r.min_players}`:'Mindestgröße offen';const max=r.max_players?` · maximal ${r.max_players}`:'';return `<article class="team-discovery-card"><div class="team-discovery-card-head"><div><span class="team-discovery-kind">${teamEsc(typeLabel)}</span><h3>${teamEsc(r.display_label)}</h3><p>${teamEsc(r.competition_name)}${r.skill_class?` · ${teamEsc(r.skill_class)}`:''}</p></div><span class="team-discovery-count">${Number(r.roster_count)||0} <small>Personen</small></span></div><div class="team-discovery-meta"><span>${teamEsc(min+max)}</span><span>${teamEsc(r.tournament_name)}</span></div></article>`;}).join('');
}
teamEl('teamTournament')?.addEventListener('change',e=>loadTeamBoard(e.target.value));
['teamSearch','teamField','teamEntryType'].forEach(id=>teamEl(id)?.addEventListener(id==='teamSearch'?'input':'change',renderTeamBoard));
document.addEventListener('DOMContentLoaded',initTeamBoard);
