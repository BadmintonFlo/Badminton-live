
const SUPABASE_URL='https://apsarswjmsrmffoyxsgr.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_yN9CDCZEHrCkCVMb87SkRg_hQjPjNmj';
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);window.badminoneSupabase=sb;
let user=null,profile=null,memberships=[],playerAccounts=[],linkedPlayers=[],matches=[],games=[],availability=[],adminTeams=[],comparePlayers=[],statsSelectedPlayer=null;
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isAdmin=()=>profile?.role==='admin', isManager=t=>isAdmin()||memberships.some(x=>x.team===t&&x.role==='team_manager'), isPlayer=()=>profile?.role==='player';
const teams=()=>isPlayer()?[...new Set(linkedPlayers.map(p=>p.team).filter(Boolean))]:(isAdmin()?[...new Set(adminTeams)]:[...new Set(memberships.map(x=>x.team).filter(Boolean))]);
const fmtDate=d=>d?new Date(d+'T12:00:00').toLocaleDateString('de-DE'):'–';
function normalize(s){return String(s||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('de-DE')}
function msg(t,kind=''){const e=$('msg');e.textContent=t;e.className='msg '+kind;e.classList.remove('hidden')}
function loginMsg(t){const e=$('loginMsg');e.textContent=t;e.className='msg bad';e.classList.remove('hidden')}
function badge(v){if(v==='accepted')return '<span class="pill">Zugesagt</span>';if(v==='declined')return '<span class="pill">Abgesagt</span>';if(v==='pending')return '<span class="pill">Offen</span>';return '<span class="pill">–</span>'}
function completedSetScore(x,y){if(x==null||y==null)return false;x=Number(x);y=Number(y);if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>30||y>30||x===y)return false;const hi=Math.max(x,y),lo=Math.min(x,y);return (hi===21&&lo<=19)||(hi>=22&&hi<=29&&hi-lo===2)||(hi===30&&lo>=28)}
function setTally(g){let h=0,a=0,ph=0,pa=0;for(let n=1;n<=3;n++){const x=g['set'+n+'_home'],y=g['set'+n+'_away'];if(x!=null&&y!=null){ph+=Number(x)||0;pa+=Number(y)||0;if(completedSetScore(x,y)){if(+x>+y)h++;else a++}}}return {h,a,ph,pa,winner:h>=2?'home':a>=2?'away':null}}
function gameSideFor(g,p,m){const home=p.team===m.home_team;const names=home?[g.player1,g.player2]:[g.opponent_player1,g.opponent_player2];return names.some(n=>normalize(n)===normalize(p.name))?(home?'home':'away'):null}
function playedFor(m,p){
 const home=p.team===m.home_team, fields=home?['player1','player2']:['opponent_player1','opponent_player2'];
 const gs=games.filter(g=>g.match_id===m.id);
 if(m.status!=='finished'||!gs.length)return null;
 const n=normalize(p.name); return gs.some(g=>fields.some(f=>normalize(g[f])===n));
}
function avFor(m,p){return availability.find(a=>a.match_id===m.id&&Number(a.player_id)===Number(p.id))||availability.find(a=>a.match_id===m.id&&p.user_id&&a.user_id===p.user_id)}
async function load(){
 const {data:{user:u}}=await sb.auth.getUser();user=u;if(!u)return showLoggedOut();
 const [pr,ms,pa]=await Promise.all([
  sb.from('profiles').select('id,display_name,role').eq('id',u.id).maybeSingle(),
  sb.from('team_memberships').select('team,role').eq('user_id',u.id),
  sb.from('player_accounts').select('player_id,is_primary,active').eq('user_id',u.id).eq('active',true)
 ]);
 profile=pr.data;memberships=ms.data||[];playerAccounts=pa.data||[];
 // Suchfelder erst nach erfolgreicher Authentifizierung initialisieren.
 // So wird der Spielerindex nicht anonym geladen und leer zwischengespeichert.
 setupPlayerComparison();
 if(isPlayer()&&playerAccounts.length){const ids=playerAccounts.map(x=>Number(x.player_id)).filter(Number.isFinite);const r=await sb.from('players').select('id,team,name,user_id,active').in('id',ids);linkedPlayers=r.data||[]}
 if(isAdmin()){const r=await sb.from('players').select('team').eq('active',true);adminTeams=[...new Set((r.data||[]).map(x=>x.team).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de',{numeric:true}))}
 if(!isPlayer() && !isAdmin() && !memberships.some(x=>x.role==='team_manager')){msg('Für die Statistik ist eine Mannschaftszuordnung erforderlich.','bad')}
 $('who').textContent='Angemeldet: '+(profile?.display_name||user.email)+' · '+(profile?.role||'Benutzer');
 $('loginCard').classList.add('hidden');$('app').classList.remove('hidden');setupStatsTabs();setupFilters();
 // Spielerindex unabhängig von Begegnungs-/Teilnahmedaten laden, damit die Suche immer funktioniert.
 await loadData();setupGlobalBaxRelease();
}
async function loadData(){
 let q=sb.from('matches').select('id,home_team,away_team,match_date,status,season').order('match_date',{ascending:true});
 const {data:m,error:me}=await q;if(me){msg('Begegnungen konnten nicht geladen werden: '+me.message,'bad');return}
 const allowed=teams(); matches=(m||[]).filter(x=>isAdmin()||allowed.includes(x.home_team)||allowed.includes(x.away_team));
 const ids=matches.map(x=>x.id);
 if(!ids.length){games=[];availability=[];populateSeasons();render();return}
 const [gr,ar]=await Promise.all([
  sb.from('match_games').select('*').in('match_id',ids),
  sb.from('match_availability').select('match_id,player_id,user_id,team,status,is_substitute').in('match_id',ids)
 ]);
 if(gr.error){msg('Aufstellungen konnten nicht geladen werden: '+gr.error.message,'bad');return}
 if(ar.error){msg('Zu-/Absagen konnten nicht geladen werden: '+ar.error.message,'bad');return}
 games=gr.data||[];availability=ar.data||[];populateSeasons();render();
}
function setupFilters(){
 $('teamFilter').onchange=renderTeamTab;$('seasonFilter').onchange=render;$('teamSeasonFilter').onchange=renderTeamTab;
 populateTeams();populateTeamSeasons();
}
function populateTeamSeasons(){const s=[...new Set(matches.map(m=>m.season).filter(Boolean))].sort((a,b)=>String(b).localeCompare(String(a),'de',{numeric:true}));$('teamSeasonFilter').innerHTML='<option value="">Alle Saisons</option>'+s.map(x=>`<option>${esc(x)}</option>`).join('')}
function renderTeamTab(){const season=$('teamSeasonFilter').value;const relevant=matches.filter(m=>(!season||m.season===season)&&m.status!=='live');const allowed=teams();const selectedTeam=$('teamFilter').value;const own=relevant.filter(m=>selectedTeam&&(m.home_team===selectedTeam||m.away_team===selectedTeam)&&(isAdmin()||allowed.includes(m.home_team)||allowed.includes(m.away_team)));renderTeamSummary(own,selectedTeam)}
function matchOutcome(m){const gs=games.filter(g=>g.match_id===m.id);let home=0,away=0;gs.forEach(g=>{const z=setTally(g);if(z.winner==='home')home++;else if(z.winner==='away')away++});return home>away?'home':away>home?'away':null}
function renderTeamSummary(own,team){
 const heading=document.querySelector('#teamView h2');if(heading)heading.textContent=team?`Gesamtübersicht ${team}`:'Gesamtübersicht Mannschaft';
 const finished=own.filter(m=>m.status==='finished'&&matchOutcome(m)!==null);let wins=0,losses=0,setsFor=0,setsAgainst=0,pointsFor=0,pointsAgainst=0;
 const disciplines={};
 finished.forEach(m=>{const gs=games.filter(g=>g.match_id===m.id);let mh=0,ma=0;gs.forEach(g=>{const z=setTally(g);if(!z.winner)return;if(z.winner==='home')mh++;if(z.winner==='away')ma++;setsFor+=z.h;setsAgainst+=z.a;pointsFor+=z.ph;pointsAgainst+=z.pa;const key=String(g.position||'Unbekannt');if(!disciplines[key])disciplines[key]={w:0,l:0,sf:0,sa:0,pf:0,pa:0};const d=disciplines[key];if(z.winner==='home')d.w++;if(z.winner==='away')d.l++;d.sf+=z.h;d.sa+=z.a;d.pf+=z.ph;d.pa+=z.pa});if(mh>ma)wins++;else if(ma>mh)losses++});
 const total=wins+losses, winPct=total?Math.round(wins/total*100):0, setPct=setsFor+setsAgainst?Math.round(setsFor/(setsFor+setsAgainst)*100):0, pointPct=pointsFor+pointsAgainst?Math.round(pointsFor/(pointsFor+pointsAgainst)*100):0;
 $('teamKpis').innerHTML=[['Begegnungen',finished.length],['Gewonnen',wins],['Verloren',losses],['Siegquote',winPct+' %'],['Sätze gewonnen / verloren',setsFor+' / '+setsAgainst],['Satzgewinnquote',setPct+' %'],['Punkte erzielt / abgegeben',pointsFor+' / '+pointsAgainst],['Punktgewinnquote',pointPct+' %']].map(x=>`<div class="kpi"><div class="label">${esc(x[0])}</div><div class="value">${esc(x[1])}</div></div>`).join('');
 const order=['HD1','HD2','DD','HE1','HE2','HE3','DE','GD'];$('disciplineRows').innerHTML=order.filter(k=>disciplines[k]).map(k=>{const d=disciplines[k],n=d.w+d.l,pct=n?Math.round(d.w/n*100):0,pp=d.pf+d.pa?Math.round(d.pf/(d.pf+d.pa)*100):0;return `<tr><td>${esc(k)}</td><td class="good">${d.w}</td><td class="bad">${d.l}</td><td>${pct}%</td><td>${d.sf} : ${d.sa}</td><td>${d.pf} : ${d.pa}</td><td>${pp}%</td></tr>`}).join('')||'<tr><td colspan="7">Für diese Auswahl liegen noch keine abgeschlossenen Spielergebnisse vor.</td></tr>';
 const av=availability.filter(a=>own.some(m=>m.id===a.match_id));const responses=av.filter(a=>a.status==='accepted'||a.status==='declined');const accepted=responses.filter(a=>a.status==='accepted').length,declined=responses.filter(a=>a.status==='declined').length;const avg=responses.length?Math.round(accepted/responses.length*100):0;const declinedPct=responses.length?Math.round(declined/responses.length*100):0;const open=av.filter(a=>!a.status||a.status==='pending').length;const playedNames=finished.flatMap(m=>games.filter(g=>g.match_id===m.id).flatMap(g=>[g.player1,g.player2,g.opponent_player1,g.opponent_player2]).filter(Boolean));const playerCount=new Set(playedNames.map(normalize)).size;
 $('teamParticipation').textContent=`Beteiligung über alle erfassten Rückmeldungen: Zusagen ${avg}% · Absagen ${declinedPct}% · noch offen ${open} Rückmeldungen. Erfasste unterschiedliche Namen in Aufstellungen: ${playerCount}.`;
}
function render(){
 const season=$('seasonFilter').value;
 const relevant=matches.filter(m=>(!season||m.season===season)&&m.status!=='live');
 const p=statsSelectedPlayer;if(!p){$('headline').textContent='Keine Spielerdaten';$('kpis').innerHTML='<div class="empty">Keine Spieler für diese Auswahl gefunden.</div>';$('availabilityStats').innerHTML='<div class="empty">Keine Daten verfügbar.</div>';$('participationStats').innerHTML='<div class="empty">Keine Daten verfügbar.</div>';$('detailRows').innerHTML='<tr><td colspan="5">Keine Spielerdaten vorhanden.</td></tr>';return}
 const ownAll=relevant.filter(m=>m.home_team===p.team||m.away_team===p.team);
 const own=ownAll.filter(m=>m.status==='finished'&&matchOutcome(m)!==null);
 const playerGames=games.filter(g=>own.some(m=>m.id===g.match_id)&&own.some(m=>m.id===g.match_id&&gameSideFor(g,p,m)));
 const playerTotals={wins:0,losses:0,setsFor:0,setsAgainst:0,pointsFor:0,pointsAgainst:0,playedGames:0};
 playerGames.forEach(g=>{const m=own.find(m=>m.id===g.match_id),side=gameSideFor(g,p,m),z=setTally(g);if(!side||!z.winner)return;playerTotals.playedGames++;const won=z.winner===side;if(won)playerTotals.wins++;else playerTotals.losses++;playerTotals.setsFor+=side==='home'?z.h:z.a;playerTotals.setsAgainst+=side==='home'?z.a:z.h;playerTotals.pointsFor+=side==='home'?z.ph:z.pa;playerTotals.pointsAgainst+=side==='home'?z.pa:z.ph});
 const av=own.map(m=>({m,a:avFor(m,p)}));
 const responded=av.filter(x=>x.a?.status==='accepted'||x.a?.status==='declined');
 const accepted=responded.filter(x=>x.a.status==='accepted').length,declined=responded.filter(x=>x.a.status==='declined').length,open=av.filter(x=>!x.a||x.a.status==='pending').length;
 const finished=own.filter(m=>m.status==='finished');const played=finished.filter(m=>playedFor(m,p)===true).length;const notPlayed=finished.filter(m=>playedFor(m,p)===false).length;const unknown=finished.length-played-notPlayed;
 const participationPct=finished.length?Math.round(played/finished.length*100):0;const responsePct=(accepted+declined)?Math.round(accepted/(accepted+declined)*100):0;
 const confirmedAccepted=av.filter(x=>x.a?.status==='accepted'&&x.m.status==='finished');const acceptedPlayed=confirmedAccepted.filter(x=>playedFor(x.m,p)===true).length;const acceptedNotPlayed=confirmedAccepted.filter(x=>playedFor(x.m,p)===false).length;const declinedPlayed=av.filter(x=>x.a?.status==='declined'&&x.m.status==='finished').filter(x=>playedFor(x.m,p)===true).length;
 $('headline').textContent=`${p.name} · ${p.team||'Mannschaft nicht hinterlegt'}`;
 const winPct=playerTotals.playedGames?Math.round(playerTotals.wins/playerTotals.playedGames*100):0;const setPct=(playerTotals.setsFor+playerTotals.setsAgainst)?Math.round(playerTotals.setsFor/(playerTotals.setsFor+playerTotals.setsAgainst)*100):0;const pointPct=(playerTotals.pointsFor+playerTotals.pointsAgainst)?Math.round(playerTotals.pointsFor/(playerTotals.pointsFor+playerTotals.pointsAgainst)*100):0;
 $('kpis').innerHTML=[['Entschiedene Begegnungen',own.length],['Siege',playerTotals.wins],['Niederlagen',playerTotals.losses],['Siegquote',winPct+' %'],['Sätze gewonnen / verloren',playerTotals.setsFor+' / '+playerTotals.setsAgainst],['Satzgewinnquote',setPct+' %'],['Punkte erzielt / abgegeben',playerTotals.pointsFor+' / '+playerTotals.pointsAgainst],['Punktgewinnquote',pointPct+' %'],['Punktedifferenz',playerTotals.pointsFor-playerTotals.pointsAgainst],['Zugesagt',accepted],['Abgesagt',declined],['Teilgenommen',played],['Teilnahmequote',participationPct+' %']].map(x=>`<div class="kpi"><div class="label">${esc(x[0])}</div><div class="value">${esc(x[1])}</div></div>`).join('');
 $('availabilityStats').innerHTML=`<div class="statline"><span>Zugesagt</span><strong>${accepted}</strong></div><div class="statline"><span>Abgesagt</span><strong>${declined}</strong></div><div class="statline"><span>Offen</span><strong>${open}</strong></div><div class="statline"><span>Antwortquote</span><strong>${responsePct} %</strong></div><progress class="stats-progress" max="100" value="${responsePct}" aria-label="Antwortquote"></progress>`;
 $('participationStats').innerHTML=`<div class="statline"><span>Abgeschlossene Begegnungen</span><strong>${finished.length}</strong></div><div class="statline"><span>Tatsächlich gespielt</span><strong>${played}</strong></div><div class="statline"><span>Nicht eingesetzt</span><strong>${notPlayed}</strong></div><div class="statline"><span>Noch nicht eindeutig</span><strong>${unknown}</strong></div><div class="statline"><span>Teilnahmequote</span><strong>${participationPct} %</strong></div><progress class="stats-progress" max="100" value="${participationPct}" aria-label="Teilnahmequote"></progress><div class="small stats-note">Zugesagt und gespielt: ${acceptedPlayed} · zugesagt und nicht eingesetzt: ${acceptedNotPlayed} · trotz Absage gespielt: ${declinedPlayed}</div>`;
 const rows=own.slice().sort((a,b)=>String(a.match_date).localeCompare(String(b.match_date))).map(m=>{const a=avFor(m,p);const pl=playedFor(m,p);let ps=pl===true?'Teilgenommen':pl===false?'Nicht eingesetzt':'–';return `<tr><td>${fmtDate(m.match_date)}</td><td>${esc(m.home_team)} – ${esc(m.away_team)}</td><td>${badge(a?.status)}</td><td>${ps}</td><td>${esc(m.season||'–')}</td></tr>`}).join('');$('detailRows').innerHTML=rows||'<tr><td colspan="5">Keine Begegnungen vorhanden.</td></tr>';
 loadBaxHistory(p.id);
}


let baxHistoryRequest=0;
function seasonStart(season){const m=String(season||'').match(/(\d{4})/);return m?Number(m[1]):0}
async function loadBaxHistory(playerId){
 const request=++baxHistoryRequest, target=$('baxHistory');
 target.innerHTML='<div class="compare-empty">BAX-Verlauf wird geladen …</div>';
 const identityResult=await sb.from('player_source_identities').select('id').eq('player_id',playerId).eq('source_system','dbv').eq('verification_status','verified');
 if(request!==baxHistoryRequest)return;
 let rows=[];
 if(!identityResult.error){
  const identityIds=(identityResult.data||[]).map(x=>x.id);
  if(identityIds.length){
   const historyResult=await sb.from('player_rating_observations').select('discipline,season,bax_value_raw,bax_value_numeric,observed_at').eq('player_id',playerId).in('source_identity_id',identityIds).order('observed_at',{ascending:true});
   if(request!==baxHistoryRequest)return;
   if(!historyResult.error)rows=historyResult.data||[];
  }
 }
 // Auch ohne bestätigte DBV-Identität müssen bereits gespeicherte aktuelle BAX-Werte sichtbar sein.
 if(!rows.length){
  const currentResult=await sb.from('player_current_bax_ratings').select('discipline,season,bax_value_raw,bax_value_numeric,observed_at').eq('player_id',playerId).order('observed_at',{ascending:true});
  if(request!==baxHistoryRequest)return;
  if(!currentResult.error)rows=currentResult.data||[];
  else{target.innerHTML='<div class="compare-empty">BAX-Werte konnten nicht geladen werden: '+esc(currentResult.error.message)+'</div>';return}
 }
 if(!rows.length){target.innerHTML='<div class="compare-empty">Für diesen Spieler sind noch keine BAX-Werte gespeichert.</div>';return}
 const disciplines=['Einzel','Doppel','Mixed'];
 target.innerHTML=disciplines.map(d=>{
  // Pro Saison den zuletzt gespeicherten verifizierten Stand verwenden.
  const bySeason=new Map();
  rows.filter(r=>r.discipline===d).forEach(r=>{
   const value=Number(r.bax_value_numeric??String(r.bax_value_raw||'').replace(',','.'));
   if(!Number.isFinite(value))return;
   const key=String(r.season||'Unbekannt');
   const old=bySeason.get(key);
   if(!old||new Date(r.observed_at||0)>=new Date(old.observed_at||0))bySeason.set(key,{...r,value});
  });
  const values=[...bySeason.values()].sort((a,b)=>seasonStart(a.season)-seasonStart(b.season)||String(a.season).localeCompare(String(b.season),'de'));
  if(!values.length)return `<div class="bax-history-discipline"><h3>${d}</h3><p class="bax-history-empty">Noch keine Werte vorhanden.</p></div>`;
  const max=Math.max(...values.map(x=>x.value)),min=Math.min(...values.map(x=>x.value)),range=Math.max(1,max-min);
  const chart=values.map((r,i)=>{const height=30+((r.value-min)/range)*70;return `<div class="bax-history-point"><strong>${esc(r.bax_value_raw??r.value)}</strong><div class="bax-history-bar-wrap"><span class="bax-history-bar ${i===values.length-1?'is-latest':''}" style="height:${height}%"></span></div><small>${esc(r.season||'–')}</small></div>`}).join('');
  const tableRows=values.slice().reverse().map((r,i,arr)=>{
   const newer=arr[i-1];const delta=newer?r.value-newer.value:null;
   const deltaLabel=delta===null?'–':`${delta>0?'+':''}${Number(delta.toFixed(1))}`;
   const cls=delta===null?'':delta>0?'up':delta<0?'down':'same';
   return `<tr><td>${esc(r.season||'–')}</td><td><strong>${esc(r.bax_value_raw??r.value)}</strong></td><td><span class="bax-history-delta ${cls}">${deltaLabel}</span></td></tr>`;
  }).join('');
  const latest=values[values.length-1], previous=values.length>1?values[values.length-2]:null;
  const latestDelta=previous?latest.value-previous.value:null;
  const trend=latestDelta===null?'Erster gespeicherter Saisonwert':`Zur Vorsaison: ${latestDelta>0?'+':''}${Number(latestDelta.toFixed(1))}`;
  return `<section class="bax-history-discipline"><div class="bax-history-title"><h3>${d}</h3><span>${values.length} ${values.length===1?'Saison':'Saisons'}</span></div><div class="bax-history-latest"><strong>${esc(latest.bax_value_raw??latest.value)}</strong><span>Aktuell · ${esc(latest.season||'–')}</span><em class="bax-history-delta ${latestDelta===null?'same':latestDelta>0?'up':latestDelta<0?'down':'same'}">${esc(trend)}</em></div><div class="bax-history-chart" role="img" aria-label="BAX-Entwicklung ${d}: ${values.map(v=>`${v.season} ${v.value}`).join(', ')}">${chart}</div><div class="bax-history-table-wrap"><table class="bax-history-table"><thead><tr><th>Saison</th><th>BAX-Wert</th><th>Veränderung</th></tr></thead><tbody>${tableRows}</tbody></table></div></section>`;
 }).join('');
}


// Mannschaftsvergleich innerhalb der Statistik: ausschließlich BadminOne-Daten.
let teamCompareLoaded=false,teamCompareLoading=false,teamCompareTeams=[],teamCompareRoster=[],teamCompareMatches=[],teamCompareGames=[],teamCompareRatings=[];
const teamCompareSelection={1:null,2:null,3:null,4:null};
async function loadTeamComparisonData(){
 if(teamCompareLoaded||teamCompareLoading)return;
 teamCompareLoading=true;
 const status=$('teamCompareMsg'),target=$('teamCompareResults');
 target.innerHTML='<div class="compare-empty">Mannschaften und Vergleichsdaten werden geladen …</div>';
 const [tr,cr,mr]=await Promise.all([
  sb.from('club_teams').select('id,club_id,name,season,league,league_level,is_active').eq('is_active',true).order('name'),
  sb.from('clubs').select('id,name'),
  sb.from('matches').select('id,home_team,away_team,home_team_id,away_team_id,match_date,status,season').eq('status','finished').order('match_date',{ascending:false})
 ]);
 if(tr.error){status.textContent='Mannschaften konnten nicht geladen werden: '+tr.error.message;status.className='stats-message bad';teamCompareLoading=false;return}
 const clubNames=new Map((cr.data||[]).map(c=>[c.id,c.name]));
 teamCompareTeams=(tr.data||[]).map(t=>({...t,club_name:clubNames.get(t.club_id)||'Verein unbekannt'}));
 teamCompareMatches=mr.error?[]:(mr.data||[]);
 const matchIds=teamCompareMatches.map(m=>m.id);
 const [rosterResult,gamesResult]=await Promise.all([
  teamCompareTeams.length?sb.from('club_team_players').select('team_id,player_id').in('team_id',teamCompareTeams.map(t=>t.id)):Promise.resolve({data:[],error:null}),
  matchIds.length?sb.from('match_games').select('match_id,position,winner,set1_home,set1_away,set2_home,set2_away,set3_home,set3_away').in('match_id',matchIds):Promise.resolve({data:[],error:null})
 ]);
 teamCompareRoster=rosterResult.data||[];teamCompareGames=gamesResult.data||[];
 const playerIds=[...new Set(teamCompareRoster.map(x=>Number(x.player_id)).filter(Number.isFinite))];
 if(playerIds.length){
  const [pr,br]=await Promise.all([
   sb.from('players').select('id,name,active').in('id',playerIds).eq('active',true),
   sb.from('player_current_bax_ratings').select('player_id,discipline,season,bax_value_numeric,bax_value_raw,observed_at').in('player_id',playerIds)
  ]);
  if(!pr.error)teamCompareRoster=teamCompareRoster.map(x=>({...x,player:(pr.data||[]).find(p=>Number(p.id)===Number(x.player_id))||null}));
  teamCompareRatings=br.error?[]:(br.data||[]);
 }
 populateTeamCompareControls();
 teamCompareLoaded=true;teamCompareLoading=false;
 if(mr.error){status.textContent='Hinweis: Begegnungsergebnisse konnten nicht geladen werden: '+mr.error.message;status.className='stats-message bad'}
 else status.classList.add('hidden');
}
function populateTeamCompareControls(){
 const seasons=[...new Set(teamCompareMatches.map(m=>m.season).filter(Boolean))].sort((a,b)=>String(b).localeCompare(String(a),'de',{numeric:true}));
 $('teamCompareSeason').innerHTML='<option value="">Alle Saisons</option>'+seasons.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('');
 [1,2,3,4].forEach(n=>{
  const input=$('teamCompareSearch'+n),list=$('teamCompareSuggestions'+n);
  input.addEventListener('input',()=>showTeamCompareSuggestions(n));
  input.addEventListener('focus',()=>{if(input.value.trim())showTeamCompareSuggestions(n)});
  input.addEventListener('keydown',e=>{if(e.key==='Escape'){list.classList.remove('is-open');input.setAttribute('aria-expanded','false')}});
  list.addEventListener('click',e=>{const option=e.target.closest('[data-team-id]');if(option)selectTeamForComparison(n,option.dataset.teamId)});
 });
 $('teamCompareSeason').onchange=renderTeamComparison;
 document.addEventListener('click',e=>{
  if(!e.target.closest('.team-compare-search-field'))[1,2,3,4].forEach(n=>{const l=$('teamCompareSuggestions'+n),i=$('teamCompareSearch'+n);l.classList.remove('is-open');i.setAttribute('aria-expanded','false')});
 });
 renderTeamComparison();
}
function teamMatchesSearch(team,term){
 const words=normalize(term).split(/\\s+/).filter(Boolean);
 const searchable=normalize([team.name,team.club_name,team.league,team.league_level,team.season].filter(Boolean).join(' '));
 return words.every(word=>searchable.includes(word));
}
function showTeamCompareSuggestions(slot){
 const input=$('teamCompareSearch'+slot),list=$('teamCompareSuggestions'+slot),term=input.value.trim();
 if(!term){list.innerHTML='';list.classList.remove('is-open');input.setAttribute('aria-expanded','false');return}
 const already=Object.entries(teamCompareSelection).filter(([n,t])=>Number(n)!==slot&&t).map(([,t])=>String(t.id));
 const matches=teamCompareTeams.filter(t=>!already.includes(String(t.id))&&teamMatchesSearch(t,term)).slice(0,20);
 list.innerHTML=matches.length?matches.map(t=>`<button type="button" class="compare-suggestion" data-team-id="${esc(t.id)}" role="option"><strong>${esc(t.name)}</strong><span>Verein: ${esc(t.club_name)}</span><span>${esc([t.league,t.league_level,t.season].filter(Boolean).join(' · ')||'Liga/Saison nicht hinterlegt')}</span></button>`).join():'<div class="compare-no-suggestion">Keine passende Mannschaft gefunden.</div>';
 list.classList.add('is-open');input.setAttribute('aria-expanded','true');
}
function selectTeamForComparison(slot,id){
 const team=teamCompareTeams.find(t=>String(t.id)===String(id));if(!team)return;
 teamCompareSelection[slot]=team;
 $('teamCompareSearch'+slot).value='';
 $('teamCompareSuggestions'+slot).innerHTML='';$('teamCompareSuggestions'+slot).classList.remove('is-open');$('teamCompareSearch'+slot).setAttribute('aria-expanded','false');
 $('teamCompareSelected'+slot).innerHTML=`<span class="compare-selected-chip"><span><strong>${esc(team.name)}</strong><small>${esc(team.club_name)}${team.league?' · '+esc(team.league):''}</small></span><button type="button" class="team-compare-remove" aria-label="Mannschaft entfernen" data-remove-team="${slot}">×</button></span>`;
 $('teamCompareSelected'+slot).querySelector('[data-remove-team]').addEventListener('click',()=>{teamCompareSelection[slot]=null;$('teamCompareSelected'+slot).innerHTML='';renderTeamComparison()});
 renderTeamComparison();
}
function teamCompareSetTally(g){
 let h=0,a=0,ph=0,pa=0;
 for(let n=1;n<=3;n++){const x=g['set'+n+'_home'],y=g['set'+n+'_away'];if(x==null||y==null)continue;ph+=Number(x)||0;pa+=Number(y)||0;if(completedSetScore(x,y)){if(Number(x)>Number(y))h++;else a++}}
 return {h,a,ph,pa,winner:h>=2?'home':a>=2?'away':null};
}
function teamCompareMetrics(team,season){
 const matches=teamCompareMatches.filter(m=>(!season||m.season===season)&&(
  (m.home_team_id&&m.home_team_id===team.id)||(m.away_team_id&&m.away_team_id===team.id)||
  (!m.home_team_id&&m.home_team===team.name)||(!m.away_team_id&&m.away_team===team.name)
 ));
 let wins=0,losses=0,homeWins=0,homeLosses=0,awayWins=0,awayLosses=0,setsFor=0,setsAgainst=0,pointsFor=0,pointsAgainst=0,played=0;
 matches.forEach(m=>{
  const side=(m.home_team_id===team.id||(!m.home_team_id&&m.home_team===team.name))?'home':'away';
  const gs=teamCompareGames.filter(g=>g.match_id===m.id);let mw=0,ml=0;
  gs.forEach(g=>{const z=teamCompareSetTally(g);if(!z.winner)return;if(z.winner===side)mw++;else ml++;setsFor+=side==='home'?z.h:z.a;setsAgainst+=side==='home'?z.a:z.h;pointsFor+=side==='home'?z.ph:z.pa;pointsAgainst+=side==='home'?z.pa:z.ph});
  if(mw>ml){wins++;if(side==='home')homeWins++;else awayWins++}else if(ml>mw){losses++;if(side==='home')homeLosses++;else awayLosses++}
  if(mw!==ml)played++;
 });
 const roster=teamCompareRoster.filter(x=>String(x.team_id)===String(team.id)&&x.player);
 const latest=roster.map(x=>{
  const values={};
  ['Einzel','Doppel','Mixed'].forEach(d=>{
   const rows=teamCompareRatings.filter(r=>Number(r.player_id)===Number(x.player_id)&&r.discipline===d).sort((a,b)=>new Date(b.observed_at||0)-new Date(a.observed_at||0));
   values[d]=rows[0]?Number(rows[0].bax_value_numeric??String(rows[0].bax_value_raw||'').replace(',','.')):null;
  });
  return {name:x.player.name,values};
 });
 const averages=Object.fromEntries(['Einzel','Doppel','Mixed'].map(d=>{const nums=latest.map(p=>p.values[d]).filter(Number.isFinite);return [d,nums.length?nums.reduce((a,b)=>a+b,0)/nums.length:null]}));
 const top=latest.map(p=>({name:p.name,score:Object.values(p.values).filter(Number.isFinite).length?Object.values(p.values).filter(Number.isFinite).reduce((a,b)=>a+b,0)/Object.values(p.values).filter(Number.isFinite).length:null})).filter(p=>p.score!==null).sort((a,b)=>b.score-a.score).slice(0,3);
 return {wins,losses,played,homeWins,homeLosses,awayWins,awayLosses,setsFor,setsAgainst,pointsFor,pointsAgainst,rosterCount:roster.length,averages,top};
}
function renderTeamComparison(){
 if(!teamCompareLoaded)return;
 const selectedIds=[1,2,3,4].map(n=>teamCompareSelection[n]?.id).filter(Boolean),unique=[...new Set(selectedIds.map(String))];
 const target=$('teamCompareResults');
 if(unique.length<2){target.innerHTML='<div class="compare-empty">Wähle mindestens zwei unterschiedliche Mannschaften aus. Die Auswahl kann vereins- und ligaübergreifend erfolgen.</div>';return}
 const season=$('teamCompareSeason').value;
 const selected=unique.map(id=>teamCompareTeams.find(t=>String(t.id)===id)).filter(Boolean);
 const metrics=selected.map(t=>({team:t,...teamCompareMetrics(t,season)}));
 const maxes=Object.fromEntries(['Einzel','Doppel','Mixed'].map(d=>[d,Math.max(...metrics.map(x=>x.averages[d]??-Infinity))]));
 target.innerHTML=`<div class="compare-winner-legend"><span class="compare-winner-dot">★</span> Höchster Mannschaftsdurchschnitt je Disziplin</div><div class="compare-player-grid">${metrics.map(x=>{
  const t=x.team;
  const cells=['Einzel','Doppel','Mixed'].map(d=>{const v=x.averages[d],best=Number.isFinite(v)&&v===maxes[d];return `<div class="compare-value ${best?'is-best':''}"><span>${d}</span><strong class="${Number.isFinite(v)?'':'no-value'}">${Number.isFinite(v)?v.toFixed(1).replace('.',','):'–'}</strong><small>${Number.isFinite(v)?'BAX-Durchschnitt':'Keine BAX-Daten'}</small></div>`}).join('');
  const total=x.wins+x.losses,pct=total?Math.round(x.wins/total*100):0;
  return `<article class="compare-player-card"><div class="compare-player-heading"><div><h3>${esc(t.name)}</h3><p>${esc(t.club_name)}${t.league?' · '+esc(t.league):''}</p><p>${esc(t.season||'Saison nicht hinterlegt')} · ${x.rosterCount} Kaderspieler</p></div><span class="compare-player-mark">TEAM</span></div><div class="compare-value-grid">${cells}</div><div class="team-compare-result-grid"><div><small>Begegnungen</small><strong>${x.played}</strong></div><div><small>Siege / Niederlagen</small><strong>${x.wins} / ${x.losses}</strong></div><div><small>Siegquote</small><strong>${pct}%</strong></div><div><small>Sätze</small><strong>${x.setsFor} : ${x.setsAgainst}</strong></div><div><small>Punkte</small><strong>${x.pointsFor} : ${x.pointsAgainst}</strong></div><div><small>Heim</small><strong>${x.homeWins} S · ${x.homeLosses} N</strong></div><div><small>Auswärts</small><strong>${x.awayWins} S · ${x.awayLosses} N</strong></div></div><div class="team-compare-top"><strong>Stärkste Spieler (BAX-Mittelwert)</strong>${x.top.length?x.top.map((p,i)=>`<span>${i+1}. ${esc(p.name)} · ${p.score.toFixed(1).replace('.',',')}</span>`).join(''):'<span>Noch keine BAX-Spielerdaten im Kader.</span>'}</div></article>`;
 }).join('')}</div>`;
}
function setupStatsTabs(){
 const tabs=[['showPlayerStatsTab','playerStatsPanel'],['showTeamStatsTab','teamStatsPanel'],['showCompareTab','comparePanel'],['showTeamCompareTab','teamComparePanel']];
 const activate=id=>tabs.forEach(([button,panel])=>{const active=button===id;$(button).classList.toggle('is-active',active);$(button).setAttribute('aria-selected',String(active));$(panel).classList.toggle('hidden',!active)});
 tabs.forEach(([button])=>$(button).addEventListener('click',()=>{activate(button);if(button==='showTeamStatsTab')renderTeamTab();if(button==='showTeamCompareTab')loadTeamComparisonData()}));activate('showPlayerStatsTab');
}
async function setupGlobalBaxRelease(){
 const canRelease=isAdmin()||memberships.some(x=>x.role==='team_manager')||profile?.role==='team_manager';
 if(!canRelease)return;
 const card=document.createElement('section');card.className='stats-card';card.id='globalBaxReleaseCard';
 card.innerHTML='<div class="stats-section-head"><div><p class="stats-eyebrow">ZENTRALE VERWALTUNG</p><h2>Vorzeitige BAX-Aktualisierung</h2><p class="stats-muted">Die Freigabe gilt vereinsübergreifend für alle Spieler. Die nächste Spielerprüfung kann dadurch vor Ablauf der 30 Tage erfolgen.</p></div></div><button type="button" class="stats-release-button" id="globalBaxReleaseButton">Globale BAX-Prüfung freigeben</button><div id="globalBaxReleaseStatus" class="stats-message hidden" role="status"></div>';
 $('app').prepend(card);
 $('globalBaxReleaseButton').addEventListener('click',async()=>{
  const button=$('globalBaxReleaseButton'),status=$('globalBaxReleaseStatus');button.disabled=true;button.textContent='Freigabe wird gespeichert …';
  const {data,error}=await sb.rpc('release_global_bax_refresh');
  status.textContent=error?'Freigabe fehlgeschlagen: '+error.message:'Globale Freigabe erteilt. Alle Spieler können vorzeitig erneut geprüft werden.';
  status.className='stats-message '+(error?'bad':'ok');button.disabled=false;button.textContent='Globale BAX-Prüfung freigeben';
 });
}
function showLoggedOut(){$('loginCard').classList.remove('hidden');$('app').classList.add('hidden')}
$('loginBtn').onclick=async()=>{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)loginMsg('Anmeldung fehlgeschlagen: '+error.message);else await load()};
$('logoutBtn').onclick=async()=>{await sb.auth.signOut();user=null;showLoggedOut()};
sb.auth.getSession().then(({data})=>{if(data.session)load();else showLoggedOut()});


// Vereinsübergreifender BAX-Spielervergleich mit manueller Suche und Vorschlägen.
const compareSelection={1:null,2:null,3:null,4:null};
let playerIndexPromise=null;
const compareSearchTimers={1:null,2:null,3:null,4:null},compareSearchSeq={1:0,2:0,3:0,4:0};
function setupPlayerComparison(){
 const statsInput=$('statsPlayerSearch'),statsList=$('statsPlayerSuggestions');
 const compareInputs=[1,2,3,4].map(n=>({input:$(`compareSearch${n}`),list:$(`compareSuggestions${n}`),slot:n}));

 // Listener nur einmal registrieren und vor dem Datenabruf aktivieren.
 if(statsInput&&!statsInput.dataset.searchBound){
  statsInput.dataset.searchBound='1';
  statsInput.addEventListener('input',showStatsPlayerSuggestions);
  statsInput.addEventListener('focus',()=>{if(statsInput.value.trim())showStatsPlayerSuggestions()});
  statsList?.addEventListener('mousedown',e=>e.preventDefault());
 }
 compareInputs.forEach(({input,list,slot})=>{
  if(!input||!list||input.dataset.searchBound) return;
  input.dataset.searchBound='1';
  input.addEventListener('input',()=>{
   clearTimeout(compareSearchTimers[slot]);
   const term=input.value.trim();
   if(term.length<2){compareSearchSeq[slot]++;showCompareSuggestions(slot,[],'Gib mindestens zwei Zeichen ein.');return;}
   showCompareSuggestions(slot,[],'Suche in BadminOne und DBV/BAX …');
   compareSearchTimers[slot]=setTimeout(()=>searchExternalComparePlayers(slot),450);
  });
  input.addEventListener('focus',()=>{if(input.value.trim().length>=2)showCompareSuggestions(slot)});
  list.addEventListener('mousedown',e=>e.preventDefault());
 });

 // Index unabhängig vom restlichen Statistik-Ladevorgang abrufen.
 if(!playerIndexPromise) playerIndexPromise=loadPlayerSearchIndex();
}
async function loadPlayerSearchIndex(){
 let playerRows=null,loadError=null;
 // Die vorhandene, für angemeldete Benutzer freigegebene RPC zuerst nutzen.
 try{
  const rpcResult=await sb.rpc('search_active_players');
  if(!rpcResult.error&&Array.isArray(rpcResult.data))playerRows=rpcResult.data;
  else loadError=rpcResult.error;
 }catch(e){loadError=e}
 if(!playerRows){
  try{
   const directResult=await sb.from('players').select('id,name,team,club_id,active').eq('active',true).order('name');
   if(!directResult.error&&Array.isArray(directResult.data))playerRows=directResult.data;
   else loadError=directResult.error||loadError;
  }catch(e){loadError=e}
 }
 comparePlayers=(playerRows||[]).map(p=>({...p,club:{name:p.club_name||''}}));
 // Namen der Vereine nur ergänzen, wenn der lesende Zugriff gestattet ist.
 if(comparePlayers.length){
  try{
   const clubs=await sb.from('clubs').select('id,name').in('id',[...new Set(comparePlayers.map(p=>p.club_id).filter(Boolean))]);
   if(!clubs.error){const names=new Map((clubs.data||[]).map(c=>[c.id,c.name]));comparePlayers.forEach(p=>{p.club_name=p.club_name||names.get(p.club_id)||'';p.club.name=p.club_name})}
  }catch(_){}
 }
 if(!comparePlayers.length){
  const detail='Spielerprofile konnten nicht geladen werden'+(loadError?': '+loadError.message:'.');
  ['msg','compareMsg'].forEach(id=>{const el=$(id);if(el){el.textContent=detail;el.classList.remove('hidden')}});
 }else{
  ['msg','compareMsg'].forEach(id=>{const el=$(id);if(el)el.classList.add('hidden')});
 }
 // Auch Suchanfragen berücksichtigen, die während des Ladens eingegeben wurden.
 if($('statsPlayerSearch')?.value.trim())showStatsPlayerSuggestions();
 for(let n=1;n<=4;n++)if($(`compareSearch${n}`)?.value.trim())showCompareSuggestions(n);
}
function playerMatchesSearch(player, term){
 const words=normalize(term).split(/\s+/).filter(Boolean);
 if(!words.length)return false;
 const rawName=String(player.name||'');
 const nameParts=rawName.split(',').map(x=>x.trim()).filter(Boolean);
 const searchable=normalize([rawName,nameParts.reverse().join(' '),player.club?.name,player.club_name,player.team].filter(Boolean).join(' '));
 return words.every(word=>searchable.includes(word));
}
function showStatsPlayerSuggestions(){
 const input=$('statsPlayerSearch'),term=normalize(input.value),list=$('statsPlayerSuggestions');
 if(term.length<1){list.innerHTML='';list.classList.remove('is-open');input.setAttribute('aria-expanded','false');return}
 const found=comparePlayers.filter(p=>playerMatchesSearch(p,term)).slice(0,20);
 list.innerHTML=found.length?`<div class="compare-suggestion-hint">${found.length} passende Spieler${found.length===20?' · max. 20 Vorschläge':''}</div>`+found.map(p=>`<button type="button" class="compare-suggestion" data-player-id="${p.id}" role="option"><strong>${esc(p.name)}</strong><span>Verein: ${esc(compareClubName(p))}</span><span>Mannschaft: ${esc(compareTeamName(p))}</span></button>`).join(''):'<div class="compare-no-suggestion">'+(playerIndexPromise&&!comparePlayers.length?'Spielerprofile werden geladen …':'Keine passenden Spieler gefunden.')+'</div>';
 list.classList.add('is-open');input.setAttribute('aria-expanded','true');list.querySelectorAll('[data-player-id]').forEach(b=>b.addEventListener('click',()=>selectStatsPlayer(b.dataset.playerId)));
}
function selectStatsPlayer(id){
 const p=comparePlayers.find(x=>String(x.id)===String(id));if(!p)return;statsSelectedPlayer=p;
 $('statsPlayerSearch').value='';$('statsPlayerSuggestions').innerHTML='';$('statsPlayerSuggestions').classList.remove('is-open');$('statsPlayerSearch').setAttribute('aria-expanded','false');
 $('statsPlayerSelected').innerHTML=`<span class="compare-selected-chip"><span><strong>${esc(p.name)}</strong><small>Verein: ${esc(compareClubName(p))}</small><small>Mannschaft: ${esc(compareTeamName(p))}</small></span><button type="button" aria-label="Auswahl entfernen">×</button></span>`;
 $('statsPlayerSelected').querySelector('button').addEventListener('click',()=>{statsSelectedPlayer=null;$('statsPlayerSelected').innerHTML='';$('headline').textContent='Spielerstatistik';$('kpis').innerHTML='';$('baxHistory').innerHTML='<div class="compare-empty">Bitte wähle oben ein Spielerprofil aus.</div>'});
 // Re-render the original player-statistics structure after selection changes.
 location.hash='spielerstatistik';render();refreshStatsBax(p);
}
async function refreshStatsBax(player){
 const box=$('baxHistory');box.innerHTML='<div class="compare-empty">Prüfe, ob die BAX-Daten aktuell sind …</div>';
 try{
  const {data,error}=await sb.functions.invoke('external-player-search-test',{body:{query:player.name,refresh_player_id:player.id}});
  if(error)throw error;
  if(!data?.success){const detail=data?.error||'BAX-Prüfung derzeit nicht möglich.';if(data?.next_allowed_at){const d=new Date(data.next_allowed_at);box.innerHTML=`<div class="compare-empty">${esc(detail)} Nächste Prüfung: ${esc(d.toLocaleString('de-DE'))}.</div>`;return;}if(data?.reason==='fresh'){box.innerHTML='<div class="compare-empty">Die BAX-Daten wurden innerhalb der letzten 30 Tage bereits geprüft. Gespeicherte Werte werden angezeigt.</div>';await loadBaxHistory(player.id);return;}throw new Error(detail);}
  const dev=(data.development||[]).find(x=>x.playerId),profileData=dev?.profile,disciplines=profileData?.disciplines||{};
  const observations=[];for(const discipline of ['Einzel','Doppel','Mixed'])for(const x of (disciplines[discipline]||[]))observations.push({discipline,season:x.season||'',club:x.club||'',level:x.level||'',success:x.success||'',bax:x.bax||''});
  const candidate=(data.matchedPlayers||[]).find(x=>String(x.playerId)===String(dev?.playerId));
  if(!profileData?.ok||!observations.length||!candidate)throw new Error('BAX-Daten konnten nicht vollständig ausgelesen werden.');
  const {error:saveError}=await sb.rpc('save_bax_player_observations',{p_player_id:player.id,p_dbv_player_id:candidate.playerId,p_dbv_source_url:candidate.profileUrl||null,p_bax_source_url:profileData.requestedUrl||null,p_match_method:'Automatische Aktualitätsprüfung in der Spielerstatistik',p_observations:observations});
  if(saveError)throw saveError;
  await loadBaxHistory(player.id);
 }catch(e){let detail=e?.message||'BAX-Prüfung fehlgeschlagen.',fresh=false;try{const b=await e.context.clone().json();if(b?.error)detail=b.error;fresh=b?.reason==='fresh';if(b?.next_allowed_at)detail+=` Erneut möglich ab ${new Date(b.next_allowed_at).toLocaleString('de-DE')}.`;}catch(_){}await loadBaxHistory(player.id);if(fresh){const note=document.createElement('p');note.className='stats-muted';note.textContent='Aktualitätsprüfung: '+detail;box.prepend(note);}else{const note=document.createElement('p');note.className='stats-muted';note.textContent=detail+' Die zuletzt gespeicherten BAX-Werte bleiben sichtbar.';box.prepend(note);}}
}
function compareClubName(player){return player?.club?.name||player?.club_name||'Ohne Verein'}
function compareTeamName(player){return player?.team||'Keine Mannschaft hinterlegt'}
function compareAffiliation(player){return `Verein: ${compareClubName(player)} · Mannschaft: ${compareTeamName(player)}`} 
function showCompareSuggestions(slot,external=[],hint=''){
  const input=$(`compareSearch${slot}`),list=$(`compareSuggestions${slot}`),term=normalize(input.value);
  if(term.length<2&&!hint){list.innerHTML='';list.classList.remove('is-open');input.setAttribute('aria-expanded','false');return}
  const already=Object.entries(compareSelection).filter(([n,p])=>Number(n)!==slot&&p).map(([,p])=>String(p.id));
  const matches=comparePlayers.filter(p=>!already.includes(String(p.id))&&playerMatchesSearch(p,term)).slice(0,20);
  const externalMatches=external.filter(p=>!already.includes(String(p.id))&&!matches.some(x=>String(x.id)===String(p.id)));
  const all=[...matches,...externalMatches];
  list.innerHTML=(hint?`<div class="compare-suggestion-hint">${esc(hint)}</div>`:'')+(all.length?all.map(p=>`<button type="button" class="compare-suggestion" data-player-id="${esc(p.id)}" role="option"><strong>${esc(p.name)}</strong><span>Verein: ${esc(compareClubName(p))}</span><span>Mannschaft: ${esc(compareTeamName(p))}</span></button>`).join(''):'<div class="compare-no-suggestion">Keine passenden Spieler gefunden.</div>');
  list.classList.add('is-open');input.setAttribute('aria-expanded','true');
  list.querySelectorAll('[data-player-id]').forEach(btn=>btn.addEventListener('click',()=>selectComparePlayer(slot,btn.dataset.playerId)));
}
async function searchExternalComparePlayers(slot){
  const input=$(`compareSearch${slot}`),term=input.value.trim(),seq=++compareSearchSeq[slot];
  if(term.length<2)return;
  showCompareSuggestions(slot,[],'Suche in BadminOne und DBV/BAX …');
  try{
    const imported=await window.BadminOneExternalPlayers.searchAndImport(term);
    if(seq!==compareSearchSeq[slot]||input.value.trim()!==term)return;
    for(const item of imported){
      if(comparePlayers.some(p=>String(p.id)===String(item.id)))continue;
      comparePlayers.push({id:item.id,name:item.name,active:true,club_id:null,club_name:'',team:'',club:{name:''},external:true});
    }
    showCompareSuggestions(slot,imported.map(item=>comparePlayers.find(p=>String(p.id)===String(item.id))).filter(Boolean),'');
  }catch(error){
    if(seq===compareSearchSeq[slot])showCompareSuggestions(slot,[],'Externe Suche derzeit nicht verfügbar.');
  }
}
function selectComparePlayer(slot,id){
 const player=comparePlayers.find(p=>String(p.id)===String(id));if(!player)return;
 compareSelection[slot]=player;$(`compareSearch${slot}`).value='';
 const list=$(`compareSuggestions${slot}`);list.innerHTML='';list.classList.remove('is-open');
 $(`compareSelected${slot}`).innerHTML=`<span class="compare-selected-chip"><span><strong>${esc(player.name)}</strong><small>Verein: ${esc(compareClubName(player))}</small><small>Mannschaft: ${esc(compareTeamName(player))}</small></span><button type="button" aria-label="${esc(player.name)} entfernen">×</button></span>`;
 $(`compareSelected${slot}`).querySelector('button').addEventListener('click',()=>clearComparePlayer(slot));
 renderPlayerComparison();
}
function clearComparePlayer(slot){compareSelection[slot]=null;$(`compareSelected${slot}`).innerHTML='';renderPlayerComparison()}
async function renderPlayerComparison(){
 const selected=[1,2,3,4].map(n=>compareSelection[n]).filter(Boolean);
 const unique=[...new Map(selected.map(p=>[String(p.id),p])).values()];
 const target=$('compareResults');
 if(unique.length<2){target.innerHTML='<div class="compare-empty">Wähle mindestens zwei unterschiedliche Spieler aus. Nutze die Suche mit Namen oder Verein; passende Vorschläge erscheinen während der Eingabe.</div>';return}
 const ids=unique.map(p=>String(p.id));
 const {data,error}=await sb.from('player_current_bax_ratings').select('player_id,discipline,season,club_name,bax_value_raw,bax_value_numeric,observed_at').in('player_id',ids);
 if(error){$('compareMsg').textContent='BAX-Werte konnten nicht geladen werden: '+error.message;$('compareMsg').classList.remove('hidden');return}
 $('compareMsg').classList.add('hidden');const ratings=data||[];
 const latestByPlayer=unique.map(p=>({player:p,values:Object.fromEntries(['Einzel','Doppel','Mixed'].map(d=>[d,ratings.filter(x=>String(x.player_id)===String(p.id)&&x.discipline===d).sort((a,b)=>String(b.season||'').localeCompare(String(a.season||'')))[0]||null]))}));
 const bestByDiscipline=Object.fromEntries(['Einzel','Doppel','Mixed'].map(d=>{const nums=latestByPlayer.map(x=>Number(x.values[d]?.bax_value_numeric)).filter(Number.isFinite);return [d,nums.length?Math.max(...nums):null]}));
 target.innerHTML=`<div class="compare-winner-legend"><span class="compare-winner-dot">★</span> Höchster BAX-Wert je Disziplin</div><div class="compare-player-grid">${latestByPlayer.map(({player:p,values})=>{
  const cells=['Einzel','Doppel','Mixed'].map(d=>{
   const r=values[d],num=r?Number(r.bax_value_numeric??String(r.bax_value_raw||'').replace(',','.')):NaN,isBest=Number.isFinite(num)&&bestByDiscipline[d]!==null&&num===bestByDiscipline[d];
   return `<div class="compare-value ${isBest?'is-best':''}"><span>${d}</span>${r?`<strong>${isBest?'<span class="compare-best-star" aria-label="Höchster Wert">★</span> ':''}${esc(r.bax_value_raw??r.bax_value_numeric??'–')}</strong><small>${esc(r.season||'Saison unbekannt')}</small>${isBest?'<em>Spitzenwert</em>':''}`:'<strong class="no-value">–</strong><small>Keine BAX-Daten</small>'}</div>`;
  }).join('');
  return `<article class="compare-player-card"><div class="compare-player-heading"><div><h3>${esc(p.name)}</h3><p>Verein: ${esc(compareClubName(p))}</p><p>Mannschaft: ${esc(compareTeamName(p))}</p></div><span class="compare-player-mark">BAX</span></div><div class="compare-value-grid">${cells}</div></article>`;
 }).join('')}</div>`;
}
