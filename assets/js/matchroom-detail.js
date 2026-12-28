(() => {
 const URL="https://apsarswjmsrmffoyxsgr.supabase.co";
 const KEY=window.BADMINONE_SUPABASE_KEY || window.SUPABASE_PUBLISHABLE_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFwc2Fyc3dqbXNybWZmb3l4c2dyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA1MjAwMzgsImV4cCI6MjEwNjA5NjAzOH0.YaT2RG0BiZbrWFj6RWIvmu88ttBmnV64FhwqNOKZn7o";
 const $=id=>document.getElementById(id);
 let sb=null, room=null, teams=[], members=[], roomPlayers=[], playerPool=[], activeTeam=null, activeMember=null, editMode="create", canManageRoom=false, canManagePlay=false;
 const fn=URL+"/functions/v1/matchroom";
 function message(t,bad=false){$("notice").textContent=t;$("notice").classList.toggle("is-error",bad);}
 async function copyJoinCode(){
  try{
   if(!room?.join_code)throw new Error("Für diesen Matchroom ist kein Matchcode verfügbar.");
   await navigator.clipboard.writeText(room.join_code);
   message("Matchcode kopiert. Du kannst ihn jetzt weitergeben.");
  }catch(e){message(e.message||"Der Matchcode konnte nicht kopiert werden.",true);}
 }
 async function init(){
  if(!window.supabase?.createClient || !KEY){message("Supabase-Konfiguration fehlt. Bitte den bestehenden Publishable Key aus der BadminOne-Konfiguration einbinden.",true);return;}
  sb=window.supabase.createClient(URL,KEY);
  const {data:{session}}=await sb.auth.getSession();
  if(!session){message("Bitte melde dich über dein BadminOne-Profil an.",true);return;}
  const params=new URLSearchParams(location.search);
  const rid=params.get("room")||params.get("room_id")||params.get("matchroom_id");
  if(rid){await loadRoom(rid);}
  const aid=params.get("acceptance_id"); if(aid){$("acceptanceId").value=aid;$("invitePanel").hidden=false;}
 }
 $("copyJoinCode").addEventListener("click",copyJoinCode);
 async function api(action,payload={},extra={}){
  const {data:{session}}=await sb.auth.getSession();
  const res=await fetch(fn,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token,"apikey":KEY},body:JSON.stringify({action,payload,...extra})});
  const data=await res.json();if(!res.ok||data.ok===false)throw new Error(data.error||"Aktion fehlgeschlagen.");return data;
 }
 async function loadRoom(explicitId){
  try{
   if(!sb)throw new Error("Bitte zuerst anmelden.");
   const id=(explicitId||new URLSearchParams(location.search).get("room")||new URLSearchParams(location.search).get("room_id")||"").trim();if(!id)throw new Error("Keine Begegnungs-ID in der Adresse gefunden.");
   const params=new URLSearchParams(location.search);
   const data=await api("get_room",{room_id:id},{guest_token:params.get("guest_token")||undefined});
   room=data.room;teams=data.teams||[];
   $("roomTitle").textContent=room.title||"Begegnung";
   $("joinCode").textContent=room.join_code||"–";
   $("roomMeta").textContent="Spielart: "+(room.match_type||"–")+" · Status: "+(room.status||"–");
   $("accessBadge").textContent=data.access||"Mitglied";
   $("roomPanel").hidden=false;
   canManageRoom=["admin","organizer","moderator"].includes(data.access);
   canManagePlay=canManageRoom||data.access==="scorer";
   $("organizerTools").hidden=!canManageRoom;
   $("memberPanel").hidden=false;
   $("playerManager").hidden=!canManageRoom;
   $("teamPanel").hidden=false;
   $("memberReadOnly").hidden=true;
   setRoomTab("overview");
   $("teamCount").textContent=teams.length+" Teams";
   try{
    const summary=await api("room_summary",{room_id:room.id});
    $("memberCount").textContent=(summary.active_member_count??0)+" Teilnehmer";
   }catch(_summaryError){$("memberCount").textContent="–";}
   renderTeams();
   await loadRoomPlayers();
   await loadMembers();
   await loadLineups();
   await loadTemporaryPool();
   await loadPlayGames();
   message("Matchroom erfolgreich geladen.");
  }catch(e){message(e.message,true);}
 }
 async function loadMembers(){
  try{
   const data=await api("list_members",{room_id:room.id});
   members=data.members||[];
   const activeCount=members.filter(m=>m.status==="active").length;
   $("memberCount").textContent=activeCount+" Teilnehmer";
   $("memberBadge").textContent=activeCount+" aktive Nutzer";
   renderMembers();
  }catch(e){message("Teilnehmerliste: "+e.message,true);}
 }
 function roleLabel(role){
  const labels={organizer:"Organisator",moderator:"Moderator",scorer:"Punktrichter",viewer:"Betrachter",team_captain:"Teamkapitän",player:"Spieler",guest:"Gast"};
  return labels[role]||role||"Teilnehmer";
 } function renderMembers(){
  const host=$("members");host.innerHTML="";
  if(!members.length){const empty=document.createElement("p");empty.className="member-empty";empty.textContent="Noch keine Teilnehmer im Raum.";host.append(empty);return;}
  members.forEach(m=>{
   const roles=Array.isArray(m.roles)?m.roles:[];
   const uniqueRoles=[...new Set(roles.map(r=>r.role).filter(Boolean))];
   const isOrganizer=uniqueRoles.includes("organizer");
   const roomRole=isOrganizer?"organizer":(uniqueRoles.find(r=>["moderator","scorer","viewer"].includes(r))||"viewer");
   const teamName=[...new Set(roles.map(r=>r.team_name).filter(Boolean))][0]||"Nicht zugeordnet";
   const button=document.createElement("button");button.type="button";button.className="member-row";
   const identity=document.createElement("span");
   const name=document.createElement("span");name.className="member-name";name.textContent=m.display_name||"BadminOne-Nutzer";
   const status=document.createElement("span");status.className="member-sub";status.textContent=m.status==="active"?"Aktives Mitglied":roleLabel(m.status||"Teilnehmer");
   identity.append(name,status);
   const details=document.createElement("span");
   const badge=document.createElement("span");badge.className="member-role"+(isOrganizer?" organizer":"");badge.textContent=roleLabel(roomRole);
   const team=document.createElement("span");team.className="member-team";team.textContent=teamName;
   details.append(badge,team);
   const arrow=document.createElement("span");arrow.className="member-chevron";arrow.textContent="›";arrow.setAttribute("aria-hidden","true");
   button.append(identity,details,arrow);button.addEventListener("click",()=>openParticipant(m));host.append(button);
  });
 }
 async function openParticipant(m){
  activeMember=m;
  const roles=Array.isArray(m.roles)?m.roles:[];
  const uniqueRoles=[...new Set(roles.map(r=>r.role).filter(Boolean))];
  const isOrganizer=uniqueRoles.includes("organizer");
  const roomRole=isOrganizer?"organizer":(uniqueRoles.find(r=>["moderator","scorer","viewer"].includes(r))||"viewer");
  const teamRole=roles.find(r=>r.team_id||r.room_team_id);
  const teamId=teamRole?.team_id||teamRole?.room_team_id||"";
  $("participantName").textContent=m.display_name||"BadminOne-Nutzer";
  $("participantStatus").textContent=m.status==="active"?"Aktives Mitglied":roleLabel(m.status||"Teilnehmer");
  $("participantPublicName").textContent=m.display_name||"BadminOne-Nutzer";
  $("participantClub").textContent="Unbekannt";
  $("participantLeague").textContent="Unbekannt";
  $("participantProfileState").textContent="Spielerprofil wird geprüft …";
  $("participantBio").textContent="Keine öffentlichen Profilinformationen freigegeben.";
  $("participantRoomRole").textContent=roleLabel(roomRole);
  $("participantTeam").textContent=teamRole?.team_name||"Nicht zugeordnet";
  $("participantEdit").hidden=!(canManageRoom&&!isOrganizer&&!!m.user_id);
  $("participantPermissionNote").hidden=canManageRoom&&!isOrganizer&&!!m.user_id;
  $("participantRoleSelect").value=["moderator","scorer","viewer"].includes(roomRole)?roomRole:"viewer";
  const teamSelect=$("participantTeamSelect");teamSelect.innerHTML="";
  const none=document.createElement("option");none.value="";none.textContent="Nicht zugeordnet";teamSelect.append(none);
  teams.forEach(t=>{const o=document.createElement("option");o.value=t.id;o.textContent=t.display_name||"Mannschaft";teamSelect.append(o);});
  teamSelect.value=teams.some(t=>t.id===teamId)?teamId:"";
  if(m.user_id){
   try{
    const context=await api("participant_profile_context",{room_id:room.id,user_id:m.user_id});
    $("participantName").textContent=context.display_name||m.display_name||"BadminOne-Nutzer";
    $("participantPublicName").textContent=context.has_player_profile?(context.display_name||"Nicht angegeben"):(m.display_name||"BadminOne-Nutzer");
    $("participantClub").textContent=context.club_name||"Unbekannt";
    $("participantLeague").textContent=context.league||"Unbekannt";
    $("participantProfileState").textContent=context.has_player_profile?"Verknüpftes Spielerprofil":"Kein verknüpftes Spielerprofil";
   }catch(e){
    console.warn("Spielerprofil-Kontext nicht geladen:",e.message);
    $("participantProfileState").textContent="Spielerprofil konnte nicht geladen werden.";
   }
   try{
    const {data,error}=await sb.from("player_public_profiles").select("bio,is_public").eq("user_id",m.user_id).maybeSingle();
    if(error)throw error;
    if(data?.is_public){
     $("participantBio").textContent=data.bio||"Keine Beschreibung hinterlegt.";
     if(data.bio) $("participantProfileState").textContent += " · Öffentliche Beschreibung freigegeben";
    }
   }catch(e){console.warn("Öffentliche Profilbeschreibung nicht geladen:",e.message);}
  }
  $("memberPanel").hidden=true;
  $("playerRosterPanel").hidden=true;
  $("participantProfileView").hidden=false;
 }
 async function saveParticipantChanges(){
  if(!activeMember?.user_id||!canManageRoom)return;
  try{
   const roles=Array.isArray(activeMember.roles)?activeMember.roles:[];
   const oldTeamRole=roles.find(r=>r.role==="team_captain");
   const oldTeamId=oldTeamRole?.team_id||oldTeamRole?.room_team_id||"";
   const newTeamId=$("participantTeamSelect").value;
   const newRoomRole=$("participantRoleSelect").value;
   const currentRoomRole=roles.some(r=>r.role==="moderator")?"moderator":(roles.some(r=>r.role==="scorer")?"scorer":"viewer");
   if(newRoomRole!==currentRoomRole)await api("set_room_role",{room_id:room.id,user_id:activeMember.user_id,role:newRoomRole,enabled:true});
   if(oldTeamId!==newTeamId){
    if(oldTeamId)await api("set_team_role",{room_team_id:oldTeamId,user_id:activeMember.user_id,role:"team_captain",enabled:false});
    if(newTeamId)await api("set_team_role",{room_team_id:newTeamId,user_id:activeMember.user_id,role:"team_captain",enabled:true});
   }
   await loadMembers();
   const updated=members.find(x=>x.user_id===activeMember.user_id)||activeMember;
   $("memberPanel").hidden=true;$("playerRosterPanel").hidden=true;$("participantProfileView").hidden=false;
   activeMember=updated;
   const rolesNow=Array.isArray(updated.roles)?updated.roles:[];
   const newIsOrganizer=rolesNow.some(r=>r.role==="organizer");
   const newShownRole=newIsOrganizer?"organizer":(rolesNow.find(r=>["moderator","scorer","viewer"].includes(r.role))?.role||"viewer");
   const newTeam=rolesNow.find(r=>r.role==="team_captain");
   $("participantRoomRole").textContent=roleLabel(newShownRole);
   $("participantTeam").textContent=newTeam?.team_name||"Nicht zugeordnet";
   message("Teilnehmerdaten wurden aktualisiert.");
  }catch(e){message("Änderungen konnten nicht vollständig gespeichert werden: "+e.message,true);}
 }
 $("saveParticipantChanges").addEventListener("click",saveParticipantChanges);
 $("backToMembers").addEventListener("click",()=>{$("participantProfileView").hidden=true;$ ("memberPanel").hidden=false;$ ("playerRosterPanel").hidden=false;});

 function openRoomRole(m){activeMember=m;$("roomRoleMember").textContent=m.display_name||m.user_id;$("roomRoleDialog").showModal();}
 async function changeRoomRole(enabled){
  try{await api("set_room_role",{room_id:room.id,user_id:activeMember.user_id,role:$("roomRoleName").value,enabled});$("roomRoleDialog").close();await loadMembers();message(enabled?"Raumrolle zugewiesen.":"Raumrolle entzogen.");}
  catch(e){message(e.message,true);}
 }
 $("grantRoomRole").onclick=()=>changeRoomRole(true);
 $("revokeRoomRole").onclick=()=>changeRoomRole(false);
 $("refreshMembers").onclick=loadMembers;
 async function loadRoomPlayers(){
  try{
   const [current,pool]=await Promise.all([
    api("list_players",{room_id:room.id}),
    api("list_player_pool",{room_id:room.id})
   ]);
   roomPlayers=current.players||[];playerPool=pool.players||[];
   renderRoomPlayers();renderPlayerInputs();
  }catch(e){message("Spielerliste: "+e.message,true);}
 }
 function renderPlayerInputs(){
  const teamSelect=$("playerTeam");teamSelect.innerHTML="";
  teams.forEach((team,index)=>{const option=document.createElement("option");option.value=team.id;option.textContent=team.display_name||("Mannschaft "+(index+1));teamSelect.append(option);});
  const poolSelect=$("playerPool");poolSelect.innerHTML="";
  const empty=document.createElement("option");empty.value="";empty.textContent="Gastspieler manuell eintragen";poolSelect.append(empty);
  playerPool.forEach(player=>{const option=document.createElement("option");option.value=String(player.id);option.textContent=player.name+(player.team?" · "+player.team:"");poolSelect.append(option);});
  if(!teams.length&&canManageRoom)$("playerManager").hidden=true;
 }
 function renderRoomPlayers(){
  const host=$("roomPlayers");host.innerHTML="";
  const countLabel=roomPlayers.length+" Spieler";
  $("playerCountBadge").textContent=countLabel;
  $("dialogPlayerCount").textContent=countLabel;
  if(!roomPlayers.length){const p=document.createElement("p");p.className="small";p.textContent="Noch keine Spieler oder Gäste zugeordnet.";host.append(p);return;}
  const byTeam=new Map();
  roomPlayers.forEach(player=>{if(!byTeam.has(player.room_team_id))byTeam.set(player.room_team_id,[]);byTeam.get(player.room_team_id).push(player);});
  teams.forEach(team=>{
   const entries=byTeam.get(team.id)||[];if(!entries.length)return;
   const section=document.createElement("section");section.className="function-tile";
   const heading=document.createElement("h3");heading.textContent=team.display_name||"Mannschaft";section.append(heading);
   entries.forEach(player=>{
    const row=document.createElement("div");row.className="toolbar";row.style.justifyContent="space-between";row.style.alignItems="center";
    const label=document.createElement("span");label.textContent=(player.participant_name||"Spieler")+(player.is_guest?" · Gast":"")+(player.participant_role&&player.participant_role!=="player"?" · "+player.participant_role:"");
    row.append(label);
    if(canManageRoom){const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="Entfernen";remove.addEventListener("click",()=>removeRoomPlayer(player));row.append(remove);}
    section.append(row);
   });
   host.append(section);
  });
 }
 async function addRoomPlayer(){
  try{
   const teamId=$("playerTeam").value;if(!teamId)throw new Error("Bitte zuerst eine Mannschaft anlegen oder auswählen.");
   const playerId=$("playerPool").value;const name=$("guestPlayerName").value.trim();
   if(!playerId&&!name)throw new Error("Bitte einen BadminOne-Spieler auswählen oder einen Gastnamen eingeben.");
   await api("add_player",{room_id:room.id,room_team_id:teamId,player_id:playerId||undefined,participant_name:playerId?undefined:name,participant_role:playerId?"player":"guest"});
   $("playerPool").value="";$("guestPlayerName").value="";$("guestPlayerName").disabled=false;
   await loadRoomPlayers();message("Spieler wurde der Mannschaft hinzugefügt.");
  }catch(e){message(e.message,true);}
 }
 async function removeRoomPlayer(player){
  if(!confirm("Diesen Spieler aus der Mannschaft entfernen?"))return;
  try{await api("remove_player",{room_id:room.id,participant_id:player.id});await loadRoomPlayers();message("Spieler wurde entfernt.");}
  catch(e){message(e.message,true);}
 }
 $("addRoomPlayer").addEventListener("click",addRoomPlayer);
 $("refreshRoomPlayers").addEventListener("click",loadRoomPlayers);
 const playerDialog=$("playerDialog");
 $("openPlayerDialog").addEventListener("click",()=>playerDialog.showModal());
 $("closePlayerDialog").addEventListener("click",()=>playerDialog.close());
 $("closePlayerDialogFooter").addEventListener("click",()=>playerDialog.close());
 playerDialog.addEventListener("click",event=>{if(event.target===playerDialog)playerDialog.close();});
 $("playerPool").addEventListener("change",()=>{$("guestPlayerName").disabled=!!$("playerPool").value;});
 function renderTeams(){
  const host=$("teams");host.innerHTML="";
  teams.forEach(t=>{
   const card=document.createElement("article");card.className="function-tile";
   const h=document.createElement("h3");h.textContent=t.display_name||"Mannschaft";
   const meta=document.createElement("p");meta.textContent=(t.side_key||"Team "+(teams.indexOf(t)+1))+" · Aufstellung: "+(t.lineup_visibility||"normal");
   card.append(h,meta);
   const actions=document.createElement("div");actions.className="toolbar";
   const rename=document.createElement("button");rename.className="secondary";rename.textContent="Name ändern";rename.onclick=()=>openTeam(t);
   const role=document.createElement("button");role.className="secondary";role.textContent="Rolle zuweisen";role.onclick=()=>openRole(t);
   const invite=document.createElement("button");invite.className="secondary";invite.textContent="Einladung erstellen";invite.onclick=()=>createInvite(t);
   actions.append(rename,role,invite);card.append(actions);host.append(card);
  });
 }
 function openTeam(t){activeTeam=t;editMode="rename";$("teamDialogTitle").textContent="Teamnamen ändern";$("teamName").value=t.display_name||"";$("teamDialog").showModal();}
 $("addTeam").onclick=()=>{activeTeam=null;editMode="create";$("teamDialogTitle").textContent="Mannschaft hinzufügen";$("teamName").value="";$("teamDialog").showModal();};
 $("cancelTeamDialog").onclick=()=>$("teamDialog").close();
 $("cancelRoleDialog").onclick=()=>$("roleDialog").close();
 $("cancelRoomRoleDialog").onclick=()=>$("roomRoleDialog").close();
 $("saveTeam").onclick=async()=>{
  try{const name=$("teamName").value.trim();if(!name)throw new Error("Bitte einen Namen eingeben.");
   if(editMode==="create")await api("create_team",{room_id:room.id,display_name:name,team_kind:"guest"});
   else await api("rename_team",{room_team_id:activeTeam.id,display_name:name});
   $("teamDialog").close();await loadRoom();
  }catch(e){message(e.message,true);}
 };
 function openRole(t){activeTeam=t;$("roleUserId").value="";$("roleDialog").showModal();}
 $("saveRole").onclick=async()=>{
  try{await api("set_team_role",{room_team_id:activeTeam.id,user_id:$("roleUserId").value.trim(),role:$("roleName").value,enabled:true});$("roleDialog").close();message("Rolle wurde zugewiesen.");}
  catch(e){message(e.message,true);}
 };
 async function createInvite(t){
  try{const data=await api("create_invite",{room_id:room.id,room_team_id:t.id});
   const link=new URL("gastaufstellung.html",location.href).href+"?room_id="+encodeURIComponent(room.id)+"&guest_token="+encodeURIComponent(data.guest_token);
   await navigator.clipboard.writeText(link);
   message("Einladungslink erstellt und kopiert. Teile ihn nur mit den vorgesehenen Personen.");
  }catch(e){message(e.message,true);}
 }
 async function decide(decision){
  try{await api("decide_invite",{acceptance_id:$("acceptanceId").value.trim(),decision});message(decision==="accepted"?"Einladung angenommen. Die Begegnung ist jetzt deinem Konto zugeordnet.":"Einladung abgelehnt.");}
  catch(e){message(e.message,true);}
 }
 $("acceptInvite").onclick=()=>decide("accepted");$("declineInvite").onclick=()=>decide("declined");

 const leagueTemplates=[
  {key:"kreisklasse",name:"Kreisklasse",min:5},{key:"kreisliga",name:"Kreisliga",min:5},
  {key:"bezirksklasse",name:"Bezirksklasse",min:5},{key:"bezirksliga",name:"Bezirksliga",min:5},
  {key:"landesliga",name:"Landesliga",min:5},{key:"verbandsliga",name:"Verbandsliga",min:8},
  {key:"oberliga",name:"Oberliga",min:8},{key:"regionalliga",name:"Regionalliga",min:8}
 ];
 const regularGames=[
  {discipline:"Herrendoppel 1",game_format:"Doppel"},{discipline:"Herrendoppel 2",game_format:"Doppel"},
  {discipline:"Damendoppel",game_format:"Doppel"},{discipline:"Herreneinzel 1",game_format:"Einzel"},
  {discipline:"Herreneinzel 2",game_format:"Einzel"},{discipline:"Herreneinzel 3",game_format:"Einzel"},
  {discipline:"Dameneinzel",game_format:"Einzel"},{discipline:"Gemischtes Doppel",game_format:"Doppel"}
 ];
 let lineupTemplates=[],lineupGames=[],selectedLineupTemplate=null,editingGame=null,editingRoster=[],temporaryPool=[],temporaryPoolTeams=[],playGames=[];
 async function loadLineups(){
  try{
   const data=await api("lineup_get",{room_id:room.id});
   canManageRoom=!!data.can_manage;
   lineupTemplates=data.templates||[];lineupGames=data.games||[];
   if(!lineupTemplates.length&&canManageRoom){
    for(const league of leagueTemplates){
     await api("lineup_save_template",{room_id:room.id,template_key:league.key,display_name:league.name,category:"league",rules:{games:regularGames,min_playable_games:8,max_games_per_player:2,different_disciplines:true}});
    }
    const refreshed=await api("lineup_get",{room_id:room.id});
    lineupTemplates=refreshed.templates||[];lineupGames=refreshed.games||[];
   }
   renderLineupTemplates();renderLineupGames();
   document.querySelectorAll(".lineup-special").forEach(btn=>{btn.disabled=true;btn.title="Diese Vorlage wird separat konfiguriert.";});
   $("addManualGame").hidden=!canManageRoom;
   $("organizerTools").hidden=!canManageRoom;
   $("playerManager").hidden=!canManageRoom;
  }catch(e){message("Aufstellungen: "+e.message,true);}
 }

 async function loadTemporaryPool(){
  if(room&&["completed","cancelled","archived"].includes(room.status)){
   $("temporaryPoolCard").hidden=true;return;
  }
  try{
   const data=await api("pool_get",{room_id:room.id});
   temporaryPool=data.entries||[];temporaryPoolTeams=data.teams||[];
   renderTemporaryPool();
   $("temporaryPoolCard").hidden=!canManageRoom;
   $("addTemporaryPoolName").disabled=!canManageRoom;
   $("randomizeRoomTeams").disabled=!canManageRoom;
   $("refreshTemporaryPool").disabled=!canManageRoom;
  }catch(e){
   $("temporaryPoolCard").hidden=!canManageRoom;
   $("temporaryPoolEntries").textContent="Teilnehmerpool konnte nicht geladen werden: "+e.message;
   if(canManageRoom)message("Teilnehmerpool: "+e.message,true);
  }
 }
 function renderTemporaryPool(){
  const host=$("temporaryPoolEntries");host.innerHTML="";
  $("temporaryPoolCount").textContent=temporaryPool.length+" Personen";
  if(!temporaryPool.length){const p=document.createElement("p");p.className="small";p.textContent="Noch keine Personen im Pool.";host.append(p);return;}
  temporaryPool.forEach(entry=>{
   const row=document.createElement("div");row.className="temporary-pool-entry";
   const info=document.createElement("div");const name=document.createElement("strong");name.textContent=entry.display_name||"Person";
   const team=temporaryPoolTeams.find(t=>t.id===entry.assigned_team_id);
   const meta=document.createElement("p");meta.className="small";
   meta.textContent=(entry.entry_kind==="manual"?"Manuell · nur dieser Matchroom":"Teilnehmerliste")+(team?" · "+team.display_name:" · Noch keinem Team zugeordnet");
   if(team)meta.classList.add("temporary-pool-team");info.append(name,meta);row.append(info);
   if(entry.entry_kind==="manual"&&canManageRoom){
    const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="Entfernen";
    remove.addEventListener("click",()=>removeTemporaryPoolEntry(entry));row.append(remove);
   }
   host.append(row);
  });
 }
 async function addTemporaryPoolEntry(){
  const field=$("temporaryPoolName"),name=field.value.trim();
  if(!name){message("Bitte einen Namen eingeben.",true);return;}
  try{await api("pool_add_manual",{room_id:room.id,display_name:name});field.value="";await loadTemporaryPool();message("Name wurde nur zum temporären Matchroom-Pool hinzugefügt.");}
  catch(e){message("Pool: "+e.message,true);}
 }
 async function removeTemporaryPoolEntry(entry){
  if(!confirm("„"+entry.display_name+"“ aus dem temporären Pool entfernen?"))return;
  try{await api("pool_remove_manual",{room_id:room.id,entry_id:entry.id});await loadTemporaryPool();message("Eintrag wurde aus dem Pool entfernt.");}
  catch(e){message("Pool: "+e.message,true);}
 }
 async function randomizeRoomTeams(){
  if(!confirm("Alle Personen im Pool zufällig auf die beiden Teams verteilen? Vorherige Teamzuordnungen werden ersetzt."))return;
  try{const data=await api("pool_randomize",{room_id:room.id});temporaryPool=data.entries||[];temporaryPoolTeams=data.teams||[];renderTemporaryPool();message("Die Personen wurden zufällig auf die beiden Teams verteilt.");}
  catch(e){message("Zufällige Teamzuordnung: "+e.message,true);}
 }
 $("addTemporaryPoolName").addEventListener("click",addTemporaryPoolEntry);
 $("temporaryPoolName").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();addTemporaryPoolEntry();}});
 $("randomizeRoomTeams").addEventListener("click",randomizeRoomTeams);
 $("refreshTemporaryPool").addEventListener("click",loadTemporaryPool);

 function renderLineupTemplates(){
  const regular=lineupTemplates.find(t=>t.template_key==="regionalliga")||lineupTemplates.find(t=>t.category==="league");
  selectedLineupTemplate=regular||null;
  $("openLineupTemplates").disabled=!canManageRoom||!regular;
 }
 function openLineupTemplateModal(){
  if(!canManageRoom)return;
  $("lineupTemplateModal").hidden=false;
 }
 function closeLineupTemplateModal(){ $("lineupTemplateModal").hidden=true; }
 $("openLineupTemplates").addEventListener("click",openLineupTemplateModal);
 $("closeLineupTemplates").addEventListener("click",closeLineupTemplateModal);
 $("lineupTemplateModal").addEventListener("click",e=>{if(e.target.id==="lineupTemplateModal")closeLineupTemplateModal();});
 $("chooseRegularTemplate").addEventListener("click",async()=>{
  if(!selectedLineupTemplate)return;
  closeLineupTemplateModal();
  await generateLineupGames();
 });
 function renderLineupGames(){
  const host=$("lineupGames");host.innerHTML="";
  $("lineupGameCount").textContent=lineupGames.length+" Spiele";
  if(!lineupGames.length){const p=document.createElement("p");p.className="small";p.textContent="Noch keine Spiele angelegt.";host.append(p);return;}
  lineupGames.forEach(game=>{
   const row=document.createElement("div");row.className="lineup-game-row";
   const info=document.createElement("div");const title=document.createElement("strong");title.textContent="Spiel "+game.game_order+" · "+(game.discipline||"Disziplin offen");
   const meta=document.createElement("p");meta.className="small";meta.textContent=(game.game_format||"Spielformat")+" · "+(game.status==="planned"?"Geplant":game.status);
   info.append(title,meta);row.append(info);
   if(canManageRoom&&game.status==="planned"){
    const actions=document.createElement("div");actions.className="lineup-game-actions";
    const edit=document.createElement("button");edit.type="button";edit.className="secondary";edit.textContent="Spieler zuordnen";
    edit.addEventListener("click",()=>openGameLineup(game));actions.append(edit);
    const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="Entfernen";
    remove.addEventListener("click",()=>removeLineupGame(game));actions.append(remove);row.append(actions);
   }
   host.append(row);
  });
 }

 async function openGameLineup(game){
  try{
   editingGame=game;
   const data=await api("lineup_assignment_get",{room_id:room.id,game_id:game.id});
   editingRoster=data.rosters||[];
   const existing=data.assignments||[];
   const host=$("gameLineupFields");host.innerHTML="";
   $("gameLineupTitle").textContent="Spiel "+game.game_order+" · "+game.discipline;
   const slots=(game.game_format||"").toLowerCase().includes("einzel")?1:2;
   editingRoster.forEach(team=>{
    const side=document.createElement("section");side.className="game-lineup-side";
    const heading=document.createElement("strong");heading.textContent=team.team_name||"Mannschaft";side.append(heading);
    for(let slot=1;slot<=slots;slot++){
     const line=document.createElement("div");line.className="game-lineup-slot";
     const select=document.createElement("select");select.dataset.team=team.room_team_id;select.dataset.slot=String(slot);select.className="game-roster-select";select.hidden=true;
     const empty=document.createElement("option");empty.value="";empty.textContent="Spieler auswählen";select.append(empty);
     (team.roster||[]).forEach(person=>{const opt=document.createElement("option");opt.value=person.member_id;opt.textContent=person.name;select.append(opt);});
     const old=existing.find(a=>a.room_team_id===team.room_team_id&&Number(a.slot_number)===slot);
     if(old?.member_id)select.value=old.member_id;
     const picker=document.createElement("div");picker.className="game-player-picker";
     const trigger=document.createElement("button");trigger.type="button";trigger.className="game-player-picker-trigger";
     trigger.setAttribute("aria-haspopup","listbox");trigger.setAttribute("aria-expanded","false");
     const selectedPerson=(team.roster||[]).find(person=>person.member_id===select.value);
     trigger.textContent=selectedPerson?selectedPerson.name:(slots===1?"Spieler auswählen":"Spieler "+slot+" auswählen");
     const menu=document.createElement("div");menu.className="game-player-picker-menu";menu.hidden=true;menu.setAttribute("role","listbox");
     const addOption=(value,label)=>{
       const option=document.createElement("button");option.type="button";option.className="game-player-picker-option";
       option.textContent=label;option.setAttribute("role","option");option.setAttribute("aria-selected",String(select.value===value));
       option.addEventListener("click",()=>{
         select.value=value;trigger.textContent=label;manual.value="";menu.hidden=true;trigger.setAttribute("aria-expanded","false");
         menu.querySelectorAll("button").forEach(b=>b.setAttribute("aria-selected",String(b===option)));
       });menu.append(option);
     };
     addOption("","Keine Auswahl");
     (team.roster||[]).forEach(person=>addOption(person.member_id,person.name));
     trigger.addEventListener("click",()=>{
       document.querySelectorAll(".game-player-picker-menu").forEach(other=>{if(other!==menu)other.hidden=true;});
       document.querySelectorAll(".game-player-picker-trigger").forEach(other=>{if(other!==trigger)other.setAttribute("aria-expanded","false");});
       menu.hidden=!menu.hidden;trigger.setAttribute("aria-expanded",String(!menu.hidden));
     });
     picker.append(trigger,menu);
     const manual=document.createElement("input");manual.type="text";manual.maxLength=100;manual.placeholder="Oder Name manuell eintragen";manual.dataset.team=team.room_team_id;manual.dataset.slot=String(slot);manual.className="game-manual-name";manual.value=old?.participant_name||"";
     manual.addEventListener("input",()=>{if(manual.value.trim()){select.value="";trigger.textContent=slots===1?"Spieler auswählen":"Spieler "+slot+" auswählen";menu.querySelectorAll("button").forEach(b=>b.setAttribute("aria-selected",String(b.textContent==="Keine Auswahl")));}});
     line.append(select,picker,manual);side.append(line);
    }
    host.append(side);
   });
   $("gameLineupModal").hidden=false;
  }catch(e){message("Spielerzuordnung: "+e.message,true);}
 }
 function closeGameLineup(){ $("gameLineupModal").hidden=true;editingGame=null; }
 $("closeGameLineup").addEventListener("click",closeGameLineup);
 $("gameLineupModal").addEventListener("click",e=>{if(e.target.id==="gameLineupModal")closeGameLineup();});
 $("saveGameLineup").addEventListener("click",async()=>{
  if(!editingGame)return;
  const assignments=[];
  document.querySelectorAll(".game-roster-select").forEach(el=>{
   const team=el.dataset.team,slot=Number(el.dataset.slot),manual=document.querySelector('.game-manual-name[data-team="'+team+'"][data-slot="'+slot+'"]');
   if(el.value)assignments.push({room_team_id:team,slot_number:slot,member_id:el.value});
   else if(manual?.value.trim())assignments.push({room_team_id:team,slot_number:slot,participant_name:manual.value.trim()});
  });
  try{await api("lineup_assignment_save",{room_id:room.id,game_id:editingGame.id,assignments});closeGameLineup();message("Spielerzuordnung gespeichert.");}
  catch(e){message("Spielerzuordnung: "+e.message,true);}
 });

 async function generateLineupGames(){
  if(!selectedLineupTemplate||!canManageRoom)return;
  try{
   if(lineupGames.length&&!confirm("Es sind bereits Spiele angelegt. Die Vorlage kann nur bei leerer Spielliste automatisch erstellt werden. Vorhandene Spiele bleiben erhalten."))return;
   await api("lineup_generate",{room_id:room.id,template_id:selectedLineupTemplate.id});
   const data=await api("lineup_get",{room_id:room.id});lineupGames=data.games||[];renderLineupGames();
   message("Die acht Spiele des regulären Ligabetriebs wurden angelegt.");
  }catch(e){message(e.message,true);}
 }
 async function addManualLineupGame(){
  try{await api("lineup_add_game",{room_id:room.id,discipline:$ ("manualGameDiscipline").value});
   const data=await api("lineup_get",{room_id:room.id});lineupGames=data.games||[];renderLineupGames();message("Spiel wurde hinzugefügt.");}
  catch(e){message(e.message,true);}
 }
 async function removeLineupGame(game){
  if(!confirm("Spiel "+game.game_order+" wirklich entfernen?"))return;
  try{await api("lineup_remove_game",{room_id:room.id,game_id:game.id});
   const data=await api("lineup_get",{room_id:room.id});lineupGames=data.games||[];renderLineupGames();message("Spiel wurde entfernt.");}
  catch(e){message(e.message,true);}
 }
 $("addManualGame").addEventListener("click",addManualLineupGame);


 async function loadPlayGames(){
  const host=$("playGames"); if(!host||!room)return;
  try{const data=await api("result_get",{room_id:room.id});playGames=data.games||[];renderPlayGames();fillStatsFilters();renderResultsOverview();renderStatistics();}
  catch(e){host.innerHTML="";const p=document.createElement("p");p.className="small is-error";p.textContent="Spielbetrieb konnte nicht geladen werden: "+e.message;host.append(p);}
 }
 function playStatusLabel(status){return status==="finished"?"Abgeschlossen":status==="live"?"Läuft":"Geplant";}
 function renderPlayGames(){
  const host=$("playGames");if(!host)return;host.innerHTML="";
  const finished=playGames.filter(g=>g.status==="finished").length;
  $("playSummary").textContent=playGames.length?`${finished} von ${playGames.length} Spielen abgeschlossen`:"Noch keine Spiele angelegt. Lege zuerst Disziplinen und Spielpaarungen im Tab „Aufstellungen“ an.";
  if(!playGames.length){const empty=document.createElement("p");empty.className="play-empty";empty.textContent="Noch keine Spiele vorhanden. Öffne „Aufstellungen“, um eine Vorlage zu übernehmen oder Spiele manuell anzulegen.";host.append(empty);return;}
  playGames.forEach(game=>{
   const card=document.createElement("article");card.className="play-game-card";
   const head=document.createElement("div");head.className="play-game-head";
   const title=document.createElement("h3");title.textContent=`Spiel ${game.game_order} · ${game.discipline||"Disziplin offen"}`;
   const badge=document.createElement("span");badge.className="badge";badge.textContent=playStatusLabel(game.status);head.append(title,badge);card.append(head);
   const teamsRow=document.createElement("div");teamsRow.className="play-game-teams";
   const home=document.createElement("div");home.className="play-team-name";const homeSmall=document.createElement("small");homeSmall.textContent="Heim";home.append(homeSmall,document.createTextNode(game.home_team||"Heimteam"));
   const away=document.createElement("div");away.className="play-team-name";const awaySmall=document.createElement("small");awaySmall.textContent="Gast";away.append(awaySmall,document.createTextNode(game.away_team||"Gastteam"));teamsRow.append(home,away);card.append(teamsRow);
   const result=game.result||{};const sets=Array.isArray(result.sets)?result.sets:[];
   if(sets.length){const summary=document.createElement("p");summary.className="play-result-summary";summary.textContent=`Satzstand ${result.home_sets??0}:${result.away_sets??0} · `+sets.map((set,i)=>`S${i+1} ${set.home}:${set.away}`).join(" · ");card.append(summary);}
   if(canManagePlay){
    const table=document.createElement("div");table.className="play-score-table";
    const label=document.createElement("span");label.className="score-label";label.textContent="Team / Satz";table.append(label);
    for(let i=1;i<=3;i++){const h=document.createElement("span");h.className="score-label";h.textContent="S"+i;table.append(h);}
    const homeLabel=document.createElement("span");homeLabel.className="score-label";homeLabel.textContent=game.home_team||"Heim";table.append(homeLabel);
    for(let i=0;i<3;i++){const input=document.createElement("input");input.type="number";input.min="0";input.max="30";input.step="1";input.inputMode="numeric";input.setAttribute("aria-label",`${game.home_team||"Heim"} Satz ${i+1}`);input.dataset.side="home";input.dataset.set=String(i);input.value=sets[i]?.home??"";table.append(input);}
    const awayLabel=document.createElement("span");awayLabel.className="score-label";awayLabel.textContent=game.away_team||"Gast";table.append(awayLabel);
    for(let i=0;i<3;i++){const input=document.createElement("input");input.type="number";input.min="0";input.max="30";input.step="1";input.inputMode="numeric";input.setAttribute("aria-label",`${game.away_team||"Gast"} Satz ${i+1}`);input.dataset.side="away";input.dataset.set=String(i);input.value=sets[i]?.away??"";table.append(input);}
    card.append(table);
    const actions=document.createElement("div");actions.className="play-score-actions";const save=document.createElement("button");save.type="button";save.className="primary";save.textContent=game.status==="finished"?"Ergebnis aktualisieren":"Ergebnis speichern";
    save.addEventListener("click",async()=>{
     const values=[];for(let i=0;i<3;i++){const h=table.querySelector(`input[data-side="home"][data-set="${i}"]`).value.trim();const a=table.querySelector(`input[data-side="away"][data-set="${i}"]`).value.trim();values.push({home:h===""?null:Number(h),away:a===""?null:Number(a)});}
     save.disabled=true;try{await api("result_save",{room_id:room.id,game_id:game.id,sets:values});await loadPlayGames();await loadLineups();message("Ergebnis gespeichert.");}
     catch(e){message("Ergebnis konnte nicht gespeichert werden: "+e.message,true);}finally{save.disabled=false;}
    });actions.append(save);card.append(actions);
   }
   host.append(card);
  });
 }
 $("refreshPlayGames")?.addEventListener("click",loadPlayGames);

 function safeText(value){return value==null||value===""?"–":String(value);}
 function getResultSets(game){const r=game.result||{};return Array.isArray(r.sets)?r.sets:[];}
 function resultLabel(game){
  const r=game.result||{};const sets=getResultSets(game);
  if(!sets.length)return game.status==="finished"?"Abgeschlossen · kein Satzstand hinterlegt":"Noch kein Ergebnis";
  return `Sätze ${r.home_sets??0}:${r.away_sets??0} · `+sets.map((set,i)=>`S${i+1} ${set.home}:${set.away}`).join(" · ");
 }
 function renderResultsOverview(){
  const summary=$("resultsOverviewSummary"),host=$("resultsOverviewList");if(!summary||!host)return;
  const finished=playGames.filter(g=>g.status==="finished");
  summary.innerHTML="";
  [["Spiele",playGames.length],["Abgeschlossen",finished.length],["Offen",playGames.length-finished.length]].forEach(([label,value])=>{const card=document.createElement("div");card.className="room-stat";const span=document.createElement("span");span.className="small";span.textContent=label;const strong=document.createElement("strong");strong.textContent=value;card.append(span,strong);summary.append(card);});
  host.innerHTML="";
  if(!playGames.length){const p=document.createElement("p");p.className="stats-empty";p.textContent="Noch keine Spiele angelegt. Lege zuerst Spielpaarungen im Tab „Aufstellungen“ an.";host.append(p);return;}
  [...playGames].sort((a,b)=>(a.game_order||0)-(b.game_order||0)).forEach(game=>{
   const row=document.createElement("article");row.className="result-row";
   const head=document.createElement("div");head.className="result-row-head";
   const title=document.createElement("strong");title.textContent=`Spiel ${game.game_order} · ${game.discipline||"Disziplin offen"}`;
   const badge=document.createElement("span");badge.className="badge";badge.textContent=playStatusLabel(game.status);head.append(title,badge);row.append(head);
   const teams=document.createElement("p");teams.className="result-score";teams.textContent=`${game.home_team||"Heimteam"} – ${game.away_team||"Gastteam"}`;row.append(teams);
   const score=document.createElement("p");score.className="result-score";score.textContent=resultLabel(game);row.append(score);
   if(game.winner_room_team_id){const win=document.createElement("p");win.className="play-result-summary";win.textContent="Sieger: "+(game.winner_room_team_id===game.home_room_team_id?(game.home_team||"Heimteam"):(game.away_team||"Gastteam"));row.append(win);}
   host.append(row);
  });
 }
 function fillStatsFilters(){
  const teamFilter=$("statsTeamFilter"),compare=$("statsCompareTeam"),discipline=$("statsDisciplineFilter");if(!teamFilter||!compare||!discipline)return;
  const previous=[teamFilter.value,compare.value,discipline.value];
  const teamMap=new Map();playGames.forEach(g=>{if(g.home_room_team_id)teamMap.set(g.home_room_team_id,g.home_team||"Team");if(g.away_room_team_id)teamMap.set(g.away_room_team_id,g.away_team||"Team");});
  const disciplineSet=new Set(playGames.map(g=>g.discipline).filter(Boolean));
  teamFilter.innerHTML='<option value="all">Alle Teams</option>';compare.innerHTML='<option value="none">Kein Vergleich</option>';
  [...teamMap].forEach(([id,name])=>{for(const select of [teamFilter,compare]){const option=document.createElement("option");option.value=id;option.textContent=name;select.append(option);}});
  discipline.innerHTML='<option value="all">Alle Disziplinen</option>';[...disciplineSet].sort().forEach(name=>{const option=document.createElement("option");option.value=name;option.textContent=name;discipline.append(option);});
  if([...teamFilter.options].some(o=>o.value===previous[0]))teamFilter.value=previous[0];
  if([...compare.options].some(o=>o.value===previous[1]))compare.value=previous[1];
  if([...discipline.options].some(o=>o.value===previous[2]))discipline.value=previous[2];
 }
 function renderStatistics(){
  const host=$("statisticsContent");if(!host)return;
  const selectedTeam=$("statsTeamFilter")?.value||"all",discipline=$("statsDisciplineFilter")?.value||"all",compareTeam=$("statsCompareTeam")?.value||"none";
  const filtered=playGames.filter(g=>(discipline==="all"||g.discipline===discipline)&&(selectedTeam==="all"||g.home_room_team_id===selectedTeam||g.away_room_team_id===selectedTeam));
  const rows=new Map();
  function ensure(id,name){if(!id)return null;if(!rows.has(id))rows.set(id,{id,name,played:0,wins:0,losses:0,setsFor:0,setsAgainst:0});return rows.get(id);}
  filtered.forEach(g=>{const home=ensure(g.home_room_team_id,g.home_team||"Heimteam"),away=ensure(g.away_room_team_id,g.away_team||"Gastteam");if(!home||!away)return;const result=g.result||{};if(g.status!=="finished"||!g.winner_room_team_id)return;home.played++;away.played++;const hs=Number(result.home_sets||0),as=Number(result.away_sets||0);home.setsFor+=hs;home.setsAgainst+=as;away.setsFor+=as;away.setsAgainst+=hs;if(g.winner_room_team_id===home.id) {home.wins++;away.losses++;} else {away.wins++;home.losses++;}});
  host.innerHTML="";
  const completed=filtered.filter(g=>g.status==="finished"&&g.winner_room_team_id).length;
  const summary=document.createElement("div");summary.className="stats-grid";
  [["Ausgewertete Spiele",completed],["Teams",rows.size],["Offene Spiele",filtered.filter(g=>g.status!=="finished").length]].forEach(([label,value])=>{const card=document.createElement("div");card.className="room-stat";const small=document.createElement("span");small.className="small";small.textContent=label;const strong=document.createElement("strong");strong.textContent=value;card.append(small,strong);summary.append(card);});host.append(summary);
  const title=document.createElement("h3");title.textContent="Teamübersicht";host.append(title);
  if(!rows.size){const p=document.createElement("p");p.className="stats-empty";p.textContent="Noch keine abgeschlossenen Spiele für diese Auswahl.";host.append(p);}else{
   const table=document.createElement("table");table.className="stats-table";table.innerHTML="<thead><tr><th>Team</th><th>Spiele</th><th>S</th><th>N</th><th>Satzdiff.</th></tr></thead>";const body=document.createElement("tbody");
   [...rows.values()].sort((a,b)=>b.wins-a.wins||(b.setsFor-b.setsAgainst)-(a.setsFor-a.setsAgainst)).forEach(r=>{const tr=document.createElement("tr");[r.name,r.played,r.wins,r.losses,`${r.setsFor-r.setsAgainst>0?"+":""}${r.setsFor-r.setsAgainst}`].forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.append(td);});body.append(tr);});table.append(body);host.append(table);
  }
  if(compareTeam!=="none"){
   const compareGames=filtered.filter(g=>((g.home_room_team_id===selectedTeam||selectedTeam==="all")&&(g.away_room_team_id===compareTeam))||((g.away_room_team_id===selectedTeam||selectedTeam==="all")&&(g.home_room_team_id===compareTeam)));
   const compareTitle=document.createElement("h3");compareTitle.textContent="Direktvergleich";host.append(compareTitle);
   const p=document.createElement("p");p.className="small";const count=compareGames.filter(g=>g.status==="finished"&&g.winner_room_team_id).length;p.textContent=`${count} abgeschlossene Begegnung(en) zwischen ${selectedTeam==="all"?"allen Teams":($("statsTeamFilter").selectedOptions[0]?.textContent||"dem ausgewählten Team")} und ${$("statsCompareTeam").selectedOptions[0]?.textContent||"dem Vergleichsteam"}.`;host.append(p);
  }
  const disciplineTitle=document.createElement("h3");disciplineTitle.textContent="Nach Disziplin";host.append(disciplineTitle);
  const dmap=new Map();filtered.forEach(g=>{const key=g.discipline||"Ohne Disziplin";if(!dmap.has(key))dmap.set(key,{name:key,total:0,finished:0});const d=dmap.get(key);d.total++;if(g.status==="finished"&&g.winner_room_team_id)d.finished++;});
  if(!dmap.size){const p=document.createElement("p");p.className="small";p.textContent="Keine Disziplinendaten vorhanden.";host.append(p);}else{const table=document.createElement("table");table.className="stats-table";table.innerHTML="<thead><tr><th>Disziplin</th><th>Spiele</th><th>Abgeschlossen</th></tr></thead>";const body=document.createElement("tbody");dmap.forEach(d=>{const tr=document.createElement("tr");[d.name,d.total,d.finished].forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.append(td);});body.append(tr);});table.append(body);host.append(table);}
 }
 async function refreshAnalytics(){await loadPlayGames();fillStatsFilters();renderResultsOverview();renderStatistics();}
 $("refreshResultsOverview")?.addEventListener("click",refreshAnalytics);
 $("refreshStatistics")?.addEventListener("click",refreshAnalytics);
 $("statsTeamFilter")?.addEventListener("change",renderStatistics);
 $("statsDisciplineFilter")?.addEventListener("change",renderStatistics);
 $("statsCompareTeam")?.addEventListener("change",renderStatistics);

 function setRoomTab(name){
  if($("participantProfileView"))$("participantProfileView").hidden=true;
  if($("memberPanel"))$("memberPanel").hidden=!canManageRoom;
  if($("playerRosterPanel"))$("playerRosterPanel").hidden=false;
  document.querySelectorAll("[data-room-tab]").forEach(b=>b.setAttribute("aria-selected",String(b.dataset.roomTab===name)));
  document.querySelectorAll("[data-room-view]").forEach(v=>v.hidden=v.dataset.roomView!==name);
  if(name==="results")loadPlayGames();
  if(name==="results-overview"||name==="statistics")refreshAnalytics();
 }
 document.querySelectorAll("[data-room-tab]").forEach(b=>b.addEventListener("click",()=>setRoomTab(b.dataset.roomTab)));
 init().catch(e=>message("Startfehler: "+(e?.message||"Unbekannter Fehler"),true));
})();
