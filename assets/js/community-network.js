(() => {
'use strict';
const SUPABASE_URL='https://apsarswjmsrmffoyxsgr.supabase.co';
const SUPABASE_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFwc2Fyc3dqbXNybWZmb3l4c2dyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA1MjAwMzgsImV4cCI6MjEwNjA5NjAzOH0.YaT2RG0BiZbrWFj6RWIvmu88ttBmnV64FhwqNOKZn7o';
const $=id=>document.getElementById(id),sb=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY);
let user=null,canInteract=false,isGuest=true,peopleMode='discover',people=[],groups=[],myMemberships=new Map();
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const btn=(text,cls,fn)=>{const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;};
const message=(text,error=false)=>{const n=$('networkNotice');n.textContent=text;n.hidden=!text;n.classList.toggle('is-error',error);};
const fmt=v=>new Intl.DateTimeFormat('de-DE',{dateStyle:'medium'}).format(new Date(v));
async function init(){
 window.addEventListener('message',async event=>{
  const frame=$('communityContextFrame');
  if(!frame||event.source!==frame.contentWindow)return;
  // Das sandboxed iframe hat eine opaque Origin ("null"). Die Quelle wird deshalb
  // zusätzlich strikt auf das aktuell eingebettete iframe begrenzt.
  if(event.origin!==location.origin&&event.origin!=='null')return;
  const payload=event.data;
  if(payload&&payload.type==='community-close-context'){closeContextPopup();return;}
  if(!payload||payload.type!=='community-open-player'||!payload.player_id||!payload.player_name)return;
  closeContextPopup();
  peopleMode='discover';
  document.querySelectorAll('[data-people-mode]').forEach(b=>{
   const active=b.dataset.peopleMode==='discover';
   b.classList.toggle('is-active',active);
   b.setAttribute('aria-pressed',String(active));
  });
  $('peopleSearchArea').hidden=false;
  $('peopleSearch').value=payload.player_name;
  await loadPeople();
  const index=people.findIndex(p=>String(p.player_id)===String(payload.player_id));
  if(index>=0){
   const cards=$('peopleList').querySelectorAll('.community-player-accordion');
   const card=cards[index];
   if(card){card.open=true;card.scrollIntoView({behavior:'smooth',block:'center'});}
  }
 });
 if(!sb){message('Die Verbindung zu BadminOne ist nicht verfügbar.',true);return;}const {data,error}=await sb.auth.getSession();if(error){message('Der Anmeldestatus konnte nicht geprüft werden.',true);return;}user=data?.session?.user||null;isGuest=!user;
 if(user){const [{data:pa},{data:admin},{data:role}] = await Promise.all([sb.from('player_accounts').select('id').eq('user_id',user.id).eq('active',true).limit(1),sb.rpc('is_admin'),sb.from('community_global_roles').select('id').eq('user_id',user.id).eq('role','community_manager').eq('status','active').limit(1)]);canInteract=!!(pa?.length||admin===true||role?.length);}
 if(isGuest){const followingTab=document.querySelector('[data-people-mode=following]');if(followingTab)followingTab.hidden=true;const sections=document.querySelectorAll('.community-network-page > .community-network-section');if(sections[1])sections[1].hidden=true;if(sections[2])sections[2].hidden=true;const popupTest=$('communityPopupTestOpen')?.closest('.community-popup-test');if(popupTest)popupTest.hidden=true;message('Du kannst öffentliche Spielerprofile ohne Anmeldung suchen. Zum Folgen und für Gruppen melde dich bitte an.');}
 document.querySelectorAll('[data-people-mode]').forEach(b=>b.addEventListener('click',()=>{peopleMode=b.dataset.peopleMode;document.querySelectorAll('[data-people-mode]').forEach(x=>{x.classList.toggle('is-active',x===b);x.setAttribute('aria-pressed',String(x===b));});$('peopleSearchArea').hidden=peopleMode!=='discover';if(peopleMode==='discover')$('peopleSearch').value='';loadPeople();}));
 $('peopleSearchButton').addEventListener('click',loadPeople);$('peopleSearch').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();loadPeople();}});if(user){$('groupSearchButton').addEventListener('click',loadGroups);$('groupSearch').addEventListener('keydown',e=>{if(e.key==='Enter')loadGroups();});}
 $('createGroupOpen').addEventListener('click',openGroupModal);$('groupComposerClose').addEventListener('click',closeGroupModal);$('groupComposerCancel').addEventListener('click',closeGroupModal);$('groupComposerModal').addEventListener('click',e=>{if(e.target===$('groupComposerModal'))closeGroupModal();});$('groupComposerForm').addEventListener('submit',createGroup);$('playerSportingClose').addEventListener('click',closePlayerSportingProfile);$('playerSportingModal').addEventListener('click',e=>{if(e.target===$('playerSportingModal'))closePlayerSportingProfile();});$('communityContextClose').addEventListener('click',closeContextPopup);$('communityPopupTestOpen').addEventListener('click',()=>{const modal=$('communityContextModal'),frame=$('communityContextFrame');$('communityContextTitle').textContent='Popup-Test (leer)';frame.src='about:blank';modal.hidden=false;document.body.classList.add('community-modal-open');});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('communityContextModal').hidden)closeContextPopup();});
 await Promise.all([showPeopleSearchHint(),...(user?[loadGroups(),loadProfileSettings()]:[])]);
 if(isGuest) await loadPeople();const params=new URLSearchParams(location.search),requestedPlayerId=params.get('player_id'),requestedPlayerName=params.get('player_name');if(requestedPlayerId&&requestedPlayerName){peopleMode='discover';document.querySelectorAll('[data-people-mode]').forEach(b=>{const active=b.dataset.peopleMode==='discover';b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));});$('peopleSearchArea').hidden=false;$('peopleSearch').value=requestedPlayerName;await loadPeople();const match=people.find(p=>String(p.player_id)===String(requestedPlayerId));if(match){const card=[...$('peopleList').querySelectorAll('.community-player-accordion')].find((node,i)=>String(people[i]?.player_id)===String(requestedPlayerId));if(card){card.open=true;card.scrollIntoView({behavior:'smooth',block:'center'});}}}
}
function showPeopleSearchHint(){
 const list=$('peopleList');list.replaceChildren();
 if(isGuest){list.append(el('div','community-empty','Suche nach Spielernamen, Verein oder Mannschaft. Es werden nur öffentlich freigegebene Spielerprofile angezeigt.'));return;}
 if(!canInteract){list.append(el('div','community-empty','Du kannst Spielerprofile suchen. Zum Folgen benötigst du ein verknüpftes BadminOne-Spielerprofil.'));return;}
 list.append(el('div','community-empty','Gib einen Spielernamen, Verein oder eine Mannschaft ein und tippe auf „Suchen“.')); 
}
async function loadPeople(){
 const list=$('peopleList');list.replaceChildren();
 if(!isGuest&&!canInteract&&peopleMode==='following'){list.append(el('div','community-empty','Zum Folgen benötigst du ein verknüpftes BadminOne-Spielerprofil.'));return;}
 const term=peopleMode==='discover'?$('peopleSearch').value.trim():'';
 if(peopleMode==='discover'&&term.length<2){showPeopleSearchHint();if(term.length===1)list.append(el('p','community-form-hint','Bitte gib mindestens zwei Zeichen ein.'));return;}
 list.append(el('div','community-empty','Spielerprofile werden geladen …'));
 const {data,error}=await sb.rpc('community_search_players_v2',{p_search:term,p_mode:peopleMode});
 list.replaceChildren();
 if(error){console.warn('[Community Spieler-Suche]',error);list.append(el('div','community-empty','Spielerprofile konnten nicht geladen werden: '+error.message));return;}
 people=data||[];
 if(!people.length){list.append(el('div','community-empty',peopleMode==='following'?'Du folgst noch keinen Spielerprofilen.':'Keine passenden Spielerprofile gefunden.'));return;}
 // Offizielle Mannschaftszuordnungen aus dem öffentlichen Kaderverzeichnis ergänzen.
 const playerIds=people.map(p=>p.player_id).filter(id=>id!==null&&id!==undefined);
 if(playerIds.length){
  const {data:rosters,error:rosterError}=await sb.from('public_club_team_rosters')
   .select('player_id,team_id,team_name,season,club_id,club_name')
   .in('player_id',playerIds).order('season',{ascending:false});
  if(rosterError)console.warn('[Community Mannschaftszuordnung]',rosterError);
  const byPlayer=new Map();
  (rosters||[]).forEach(r=>{
   if(!r.player_id||!r.team_id||!r.team_name)return;
   const key=String(r.player_id),arr=byPlayer.get(key)||[];
   if(!arr.some(x=>String(x.team_id)===String(r.team_id)))arr.push(r);
   byPlayer.set(key,arr);
  });
  people.forEach(p=>{p.team_links=byPlayer.get(String(p.player_id))||[];});
 }
 if(!people.length){list.append(el('div','community-empty',peopleMode==='following'?'Du folgst noch keinen Spielerprofilen.':'Keine passenden Spielerprofile gefunden.'));return;}
 const count=el('p','community-player-count',people.length+' '+(people.length===1?'Spielerprofil':'Spielerprofile')+' gefunden');list.append(count);
 people.forEach(p=>{
  const card=el('details','community-player-accordion'),summary=el('summary','community-player-summary');
  const avatar=el('span','community-avatar',(p.player_name||'B').trim().charAt(0).toUpperCase());
  const copy=el('span','community-network-copy');copy.append(el('strong','',p.player_name||'BadminOne-Spieler'));
  if(p.club_name)copy.append(el('small','',p.club_name));
  const teamLinks=p.team_links||[];
  const rank=el('span','community-player-rank',p.rank_position?'Rang '+p.rank_position+(p.rank_season?' · '+p.rank_season:''):'Kein Ranglisteneintrag');
  const chevron=el('span','community-player-chevron','⌄');summary.append(avatar,copy,rank,chevron);card.append(summary);
  const expanded=el('div','community-player-expanded');
  expanded.append(el('span','community-network-status',p.is_linked?'BadminOne-Konto verknüpft':'Spielerprofil ohne Nutzerkonto'));
  const context=el('div','community-player-context');
  if(p.club_id&&p.club_name){
   const clubLink=el('button','community-player-context-link');
   clubLink.type='button';
   clubLink.addEventListener('click',e=>{
    e.preventDefault();
    e.stopPropagation();
    openContextPopup('Vereinsprofil', 'vereine.html?club_id='+encodeURIComponent(p.club_id)+'&community_embed=1');
   });
   clubLink.setAttribute('aria-label','Vereinsprofil '+p.club_name+' öffnen');
   clubLink.append(el('span','community-player-context-icon','▦'));
   const clubCopy=el('span','community-player-context-copy');
   clubCopy.append(el('strong','',p.club_name),el('small','','Vereinsprofil'));
   clubLink.append(clubCopy,el('span','community-player-context-arrow','›'));
   context.append(clubLink);
  }
  if(teamLinks.length){
   teamLinks.forEach(t=>{
    const link=el('button','community-player-context-link');
    link.type='button';
    link.addEventListener('click',e=>{
     e.preventDefault();
     e.stopPropagation();
     openContextPopup('Mannschaftsrangliste', 'rangliste.html?team_id='+encodeURIComponent(t.team_id)+'&community_embed=1');
    });
    link.setAttribute('aria-label','Mannschaftsrangliste '+t.team_name+' öffnen');
    link.append(el('span','community-player-context-icon','🏸'));
    const teamCopy=el('span','community-player-context-copy');
    teamCopy.append(el('strong','',t.team_name),el('small','',t.season?'Mannschaftsrangliste · '+t.season:'Mannschaftsrangliste'));
    link.append(teamCopy,el('span','community-player-context-arrow','›'));
    context.append(link);
   });
  }else if(p.team_name){
   const fallback=el('div','community-player-context-static');
   fallback.append(el('span','community-player-context-icon','🏸'),el('span','community-player-context-copy',p.team_name));
   context.append(fallback);
  }
  if(context.childElementCount)expanded.append(context);
  const actions=el('div','community-player-actions');
  if(p.profile_user_id){const profileLink=el('a','community-post-action','Spielerprofil öffnen');profileLink.href='spielerprofil-detail.html?id='+encodeURIComponent(p.profile_user_id);actions.append(profileLink);}
  actions.append(btn('Sportliches Profil','community-post-action',()=>showPlayerSportingProfile(p)));
  if(user&&canInteract)actions.append(btn(p.is_following?'Nicht mehr folgen':'Folgen','community-post-action'+(p.is_following?' is-active':''),()=>togglePlayerFollow(p)));
  if(isGuest)actions.append(el('small','community-form-hint','Anmeldung erforderlich für Community-Funktionen.'));
  expanded.append(actions);card.append(expanded);list.append(card);
 });
}
async function togglePlayerFollow(p){const q=p.is_following?await sb.from('community_player_follows').delete().eq('follower_user_id',user.id).eq('player_id',p.player_id):await sb.from('community_player_follows').insert({follower_user_id:user.id,player_id:p.player_id});if(q.error){message('Spieler-Follow konnte nicht aktualisiert werden: '+q.error.message,true);return;}await loadPeople();}
function openContextPopup(title,url){
 const modal=$('communityContextModal'),frame=$('communityContextFrame');
 if(!modal||!frame)return;
 $('communityContextTitle').textContent=title;
 // Nur lokale BadminOne-Seiten dürfen eine authentifizierte Sitzung erhalten.
 const target=new URL(url,location.href);
 if(target.origin!==location.origin){message('Das Popup-Ziel ist nicht freigegeben.',true);return;}
 frame.setAttribute('sandbox','allow-scripts allow-forms allow-popups');
 frame.onload=async()=>{
  try{
   const {data,error}=await sb.auth.getSession();
   if(error){
    frame.contentWindow?.postMessage({type:'community-auth-diagnostic',stage:'parent-session-error',detail:error.message},'*');
    return;
   }
   if(!data?.session){
    frame.contentWindow?.postMessage({type:'community-auth-diagnostic',stage:'parent-no-session'},'*');
    return;
   }
   frame.contentWindow?.postMessage({
    type:'community-auth-session',
    access_token:data.session.access_token,
    refresh_token:data.session.refresh_token
   },'*');
  }catch(err){
   frame.contentWindow?.postMessage({type:'community-auth-diagnostic',stage:'parent-exception',detail:String(err?.message||err)},'*');
  }
 };
 frame.src=target.href;
 modal.hidden=false;
 document.body.classList.add('community-modal-open');
}
function closeContextPopup(){const modal=$('communityContextModal');modal.hidden=true;$('communityContextFrame').src='about:blank';document.body.classList.remove('community-modal-open');}
async function showPlayerSportingProfile(p){const {data,error}=await sb.rpc('community_get_player_sporting_summary',{p_player_id:p.player_id});if(error){message('Sportliches Profil konnte nicht geladen werden: '+error.message,true);return;}const payload=data||{},player=payload.player||{};const modal=$('playerSportingModal'),body=$('playerSportingBody');body.replaceChildren();const head=el('div','community-player-detail-head');head.append(el('h2','',player.player_name||p.player_name),el('p','', [player.club_name,player.team_name].filter(Boolean).join(' · ')||'Vereinsangaben nicht verfügbar'));head.append(el('span','community-network-status',player.is_linked?'BadminOne-Konto verknüpft':'Sportliches Profil ohne Nutzerkonto'));body.append(head);
 const rankTitle=el('h3','','Ranglisten');body.append(rankTitle);const ranks=Array.isArray(payload.rankings)?payload.rankings:[];if(ranks.length){const list=el('div','community-player-result-list');ranks.forEach(r=>list.append(el('div','community-player-result-row','Rang '+(r.rank_position??'—')+' · '+(r.season||'Saison')+(r.gender?' · '+r.gender:''))));body.append(list);}else body.append(el('p','community-form-hint','Für dieses Spielerprofil liegen derzeit keine öffentlichen Ranglisteneinträge vor.'));
 const matchTitle=el('h3','','Öffentliche Spielergebnisse');body.append(matchTitle);const matches=Array.isArray(payload.matches)?payload.matches:[];if(matches.length){const list=el('div','community-player-result-list');matches.forEach(m=>{const row=el('div','community-player-result-row'),teams=el('strong','',(m.home_team||'Heimteam')+' – '+(m.away_team||'Auswärtsteam')),date=el('small','',m.match_date?fmt(m.match_date):'Datum unbekannt'),score=el('p','',[[m.set1_home,m.set1_away],[m.set2_home,m.set2_away],[m.set3_home,m.set3_away]].filter(a=>a[0]!==null&&a[0]!==undefined&&a[1]!==null&&a[1]!==undefined).map(a=>a[0]+':'+a[1]).join(' · ')||'Ergebnis nicht hinterlegt');row.append(teams,date,score);list.append(row);});body.append(list);}else body.append(el('p','community-form-hint','Noch keine öffentlich freigegebenen Spielergebnisse vorhanden.'));
 if(player.turnierde_games_played!==null&&player.turnierde_games_played!==undefined)body.append(el('p','community-form-hint','Turnier.de-Spiele laut importiertem Spielerprofil: '+player.turnierde_games_played));if(player.turnierde_source_url){const a=el('a','community-back-link','Turnier.de-Spielerprofil öffnen');a.href=player.turnierde_source_url;a.target='_blank';a.rel='noopener noreferrer';body.append(a);}modal.hidden=false;document.body.classList.add('community-modal-open');}
function closePlayerSportingProfile(){$('playerSportingModal').hidden=true;document.body.classList.remove('community-modal-open');}
async function loadGroups(){const list=$('groupList');list.replaceChildren();if(!canInteract){list.append(el('div','community-empty','Für den Beitritt zu Gruppen benötigst du ein verknüpftes Spielerprofil.'));return;}const {data,error}=await sb.from('community_groups').select('id,name,description,visibility,owner_user_id,created_at').order('created_at',{ascending:false}).limit(100);if(error){console.warn('[Community Gruppen]',error);list.append(el('div','community-empty','Gruppen konnten nicht geladen werden.'));return;}const term=$('groupSearch').value.trim().toLocaleLowerCase('de');groups=(data||[]).filter(g=>!term||(g.name+' '+g.description).toLocaleLowerCase('de').includes(term));const ids=groups.map(g=>g.id);myMemberships.clear();if(ids.length){const m=await sb.from('community_group_members').select('group_id,status,role').eq('user_id',user.id).in('group_id',ids);(m.data||[]).forEach(x=>myMemberships.set(x.group_id,x));}if(!groups.length){list.append(el('div','community-empty','Noch keine passenden Gruppen vorhanden. Du kannst eine neue Interessengruppe gründen.'));return;}groups.forEach(g=>{const card=el('article','community-network-card community-group-card'),copy=el('div','community-network-copy');copy.append(el('strong','',g.name),el('small','',(g.visibility==='public'?'Öffentliche Gruppe':'Private Gruppe')+' · erstellt '+fmt(g.created_at)));if(g.description)copy.append(el('p','',g.description));card.append(el('span','community-group-icon','♧'),copy);const member=myMemberships.get(g.id);if(member?.status==='active'){if(member.role==='owner'){card.append(el('span','community-network-status','Deine Gruppe'));}else card.append(btn('Gruppe verlassen','community-post-action',()=>leaveGroup(g.id)));}else if(member?.status==='pending'){card.append(el('span','community-network-status','Anfrage ausstehend'));}else card.append(btn(g.visibility==='public'?'Beitreten':'Beitritt anfragen','community-post-action',()=>joinGroup(g)));if(member?.role==='owner'||member?.role==='admin')card.append(btn('Anfragen verwalten','community-post-action',()=>showRequests(g)));list.append(card);});}
async function joinGroup(g){const {data,error}=await sb.rpc('community_request_group_join',{p_group_id:g.id});if(error){message('Beitritt konnte nicht angefragt werden: '+error.message,true);return;}message(data==='active'?'Du bist der Gruppe beigetreten.':'Deine Beitrittsanfrage wurde gesendet.');await loadGroups();}
async function leaveGroup(id){if(!confirm('Möchtest du diese Gruppe wirklich verlassen?'))return;const {error}=await sb.from('community_group_members').delete().eq('group_id',id).eq('user_id',user.id);if(error)message('Gruppe konnte nicht verlassen werden: '+error.message,true);else{message('Du hast die Gruppe verlassen.');await loadGroups();}}
async function showRequests(g){const {data,error}=await sb.rpc('community_list_group_requests',{p_group_id:g.id});if(error){message('Beitrittsanfragen konnten nicht geladen werden: '+error.message,true);return;}if(!data?.length){alert('Für diese Gruppe liegen keine offenen Beitrittsanfragen vor.');return;}for(const r of data){const approve=confirm((r.display_name||'Ein Mitglied')+' möchte der Gruppe „'+g.name+'“ beitreten.\n\nOK = annehmen, Abbrechen = ablehnen.');const {error:reviewError}=await sb.rpc('community_review_group_request',{p_group_id:g.id,p_user_id:r.user_id,p_approve:approve});if(reviewError){message('Anfrage konnte nicht bearbeitet werden: '+reviewError.message,true);break;}}await loadGroups();}
function openGroupModal(){if(!canInteract){message('Bitte verknüpfe zuerst dein Spielerprofil.',true);return;}$('groupComposerModal').hidden=false;document.body.classList.add('community-modal-open');$('groupName').focus();}
function closeGroupModal(){$('groupComposerModal').hidden=true;document.body.classList.remove('community-modal-open');$('groupComposerForm').reset();}
async function createGroup(e){e.preventDefault();const name=$('groupName').value.trim(),description=$('groupDescription').value.trim(),visibility=$('groupVisibility').value;if(name.length<2)return message('Der Gruppenname muss mindestens 2 Zeichen lang sein.',true);const submit=$('groupCreateSubmit');submit.disabled=true;const {error}=await sb.from('community_groups').insert({name,description,visibility,group_type:'general',owner_user_id:user.id});submit.disabled=false;if(error){message('Gruppe konnte nicht erstellt werden: '+error.message,true);return;}closeGroupModal();message('Deine Gruppe wurde erstellt.');await loadGroups();}
async function loadProfileSettings(){const box=$('profileSettings');const {data,error}=await sb.from('community_profiles').select('profile_visibility,discoverable,allow_follows,show_club,show_team').eq('user_id',user.id).maybeSingle();box.replaceChildren();if(error){box.append(el('p','community-form-hint','Profileinstellungen konnten nicht geladen werden.'));return;}const p=data||{profile_visibility:'public',discoverable:true,allow_follows:true,show_club:true,show_team:true};const row=(label,id,checked,desc)=>{const wrap=el('label','community-setting-row'),copy=el('span','community-setting-copy');copy.append(el('strong','',label),el('small','',desc));const input=el('input','');input.type='checkbox';input.id=id;input.checked=checked;wrap.append(copy,input);return wrap;};box.append(row('Profil öffentlich auffindbar','profileDiscoverable',p.profile_visibility==='public'&&p.discoverable,'Wenn deaktiviert, erscheinst du nicht in der Mitgliedersuche.'),row('Andere dürfen mir folgen','profileAllowFollows',p.allow_follows,'Du kannst weiterhin selbst anderen Mitgliedern folgen.'),row('Verein im Community-Profil anzeigen','profileShowClub',p.show_club,'Diese Angabe wird nur angezeigt, wenn sie in deinem BadminOne-Profil verfügbar ist.'),row('Mannschaft im Community-Profil anzeigen','profileShowTeam',p.show_team,'Diese Angabe wird nur angezeigt, wenn sie in deinem BadminOne-Profil verfügbar ist.'));const save=btn('Einstellungen speichern','community-primary-btn',async()=>{save.disabled=true;const visible=$('profileDiscoverable').checked;const payload={user_id:user.id,profile_visibility:visible?'public':'private',discoverable:visible,allow_follows:$('profileAllowFollows').checked,show_club:$('profileShowClub').checked,show_team:$('profileShowTeam').checked};const {error}=await sb.from('community_profiles').upsert(payload,{onConflict:'user_id'});save.disabled=false;if(error)message('Einstellungen konnten nicht gespeichert werden: '+error.message,true);else{message('Deine Community-Profileinstellungen wurden gespeichert.');await loadPeople();}});box.append(save);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();