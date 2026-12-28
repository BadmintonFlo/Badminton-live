(()=>{"use strict";
const API="https://apsarswjmsrmffoyxsgr.supabase.co/functions/v1/matchroom";
const FALLBACK_KEY="sb_publishable_yN9CDCZEHrCkCVMb87SkRg_hQjPjNmj";
const $=id=>document.getElementById(id);
let client,session,room,teams=[],pool=[],roster=[],sides={home:null,away:null};
const norm=s=>String(s||"").trim().toLocaleLowerCase("de-DE").replace(/[–—]/g,"-").replace(/\s+/g," ");
function notice(text,bad=false){$("notice").textContent=text;$("notice").classList.toggle("is-error",bad);}
function isGuest(team){return team?.team_kind==="guest"||!team?.club_team_id;}
async function api(action,payload={},extra={}) {
 const res=await fetch(API,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+session.access_token,"apikey":client.supabaseKey||FALLBACK_KEY},body:JSON.stringify({action,payload,...extra})});
 const data=await res.json();if(!res.ok||data?.ok===false)throw new Error(data?.error||"Die Matchroom-Anfrage ist fehlgeschlagen.");return data;
}
async function init(){
 const params=new URLSearchParams(location.search),matchId=params.get("match_id"),roomId=params.get("room")||params.get("room_id");
 if(!matchId&&!roomId){notice("Bitte den Liga-Matchroom aus einer Begegnung im Spielplan öffnen.",true);return;}
 client=window.__badminoneSharedNavClient;
 if(!client?.auth){notice("Anmeldedienst nicht bereit. Bitte Seite neu laden.",true);return;}
 const {data:{session:s}}=await client.auth.getSession();session=s;
 if(!session){notice("Bitte zuerst über das BadminOne-Profil anmelden.",true);return;}
 try{
  let rid=roomId;
  if(!rid){
   const ensured=await api("ensure_room",{match_id:matchId});
   rid=ensured.room_id;
   if(!rid)throw new Error("Der Matchroom-Dienst hat keine Raum-ID zurückgegeben.");
   const url=new URL(location.href);url.searchParams.set("room",rid);history.replaceState(null,"",url);
  }
  await loadRoom(rid);
 }catch(e){notice(e.message||"Liga-Matchroom konnte nicht geladen werden.",true);}
}
async function loadRoom(id){
 const data=await api("get_room",{room_id:id});
 room=data.room;teams=data.teams||[];
 sides.home=teams.find(t=>t.side_key==="home")||null;sides.away=teams.find(t=>t.side_key==="away")||null;
 if(!sides.home||!sides.away)throw new Error("Für diese Begegnung sind die beiden Mannschaftsseiten noch nicht angelegt. Bitte Matchroom aktualisieren oder Support kontaktieren.");
 $("roomTitle").textContent=room.title||"Liga-Begegnung";
 $("roomSub").textContent=[room.match_type||"Liga",room.status||"offen"].join(" · ");
 $("homeTitle").textContent=sides.home.display_name||"Heim";
 $("awayTitle").textContent=sides.away.display_name||"Gast";
 $("homeKind").textContent=isGuest(sides.home)?"Gastmannschaft · manuelle Spielereingabe":"BadminOne-Mannschaft";
 $("awayKind").textContent=isGuest(sides.away)?"Gastmannschaft · manuelle Spielereingabe":"BadminOne-Mannschaft";
 $("homeStatus").textContent=isGuest(sides.home)?"Heim · Gastteam":"Heim · BadminOne";
 $("awayStatus").textContent=isGuest(sides.away)?"Gast · Gastteam":"Gast · BadminOne";
 $("homeManual").hidden=!isGuest(sides.home);$("awayManual").hidden=!isGuest(sides.away);
 $("homePlayer").hidden=isGuest(sides.home);$("awayPlayer").hidden=isGuest(sides.away);
 $("homeHelp").textContent=isGuest(sides.home)?"Spielernamen direkt eintragen; kein BadminOne-Spielerkonto nötig.":"Es werden nur Spieler angezeigt, deren Teamangabe zur Mannschaft passt. Wenn keine eindeutigen Pooltreffer vorliegen, bitte die Teamdaten prüfen.";
 $("awayHelp").textContent=isGuest(sides.away)?"Spielernamen direkt eintragen; kein BadminOne-Spielerkonto nötig.":"Es werden nur Spieler angezeigt, deren Teamangabe zur Mannschaft passt. Wenn keine eindeutigen Pooltreffer vorliegen, bitte die Teamdaten prüfen.";
 $("leagueRoom").hidden=false;
 await loadPools();
}
async function loadPools(){
 const [members,poolData]=await Promise.all([api("list_players",{room_id:room.id}),api("list_player_pool",{room_id:room.id})]);
 roster=members.players||[];pool=poolData.players||[];
 renderSide("home");renderSide("away");
}
function getSidePlayers(key){return roster.filter(p=>p.room_team_id===sides[key]?.id);}
function poolFor(key){
 const side=sides[key];if(!side||isGuest(side))return [];
 const teamName=norm(side.display_name);
 return pool.filter(p=>norm(p.team)===teamName);
}
function renderSide(key){
 const side=sides[key],players=getSidePlayers(key),list=$(key+"Roster"),select=$(key+"Player");
 $(key+"Count").textContent=players.length+" Spieler";
 list.replaceChildren();
 if(!players.length){const empty=document.createElement("div");empty.className="liga-empty";empty.textContent="Noch keine Spieler eingetragen.";list.append(empty);}
 players.forEach(p=>{
  const row=document.createElement("div");row.className="liga-player";
  const name=document.createElement("span");name.textContent=p.participant_name||"Spieler";
  const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="Entfernen";
  remove.addEventListener("click",()=>removePlayer(p));row.append(name,remove);list.append(row);
 });
 if(side&&!isGuest(side)){
  const available=poolFor(key).filter(p=>!players.some(x=>String(x.player_id)===String(p.id)));
  select.replaceChildren(new Option("Spieler auswählen …",""));
  available.forEach(p=>select.add(new Option(p.name,String(p.id))));
  if(!available.length){select.add(new Option("Kein passender Spieler im Pool",""));select.disabled=true;}else select.disabled=false;
 }else select.replaceChildren(new Option("Manuelle Eingabe verwenden",""));
}
async function addPlayer(key,event){
 event.preventDefault();const side=sides[key];if(!side)return;
 try{
  if(isGuest(side)){
   const name=$(key+"Manual").value.trim();if(!name)throw new Error("Bitte einen Spielernamen eingeben.");
   await api("add_player",{room_id:room.id,room_team_id:side.id,participant_name:name,participant_role:"player"});
   $(key+"Manual").value="";
  }else{
   const playerId=$(key+"Player").value;if(!playerId)throw new Error("Bitte einen Spieler aus dem Mannschaftspool auswählen.");
   await api("add_player",{room_id:room.id,room_team_id:side.id,player_id:playerId,participant_role:"player"});
  }
  await loadPools();notice("Spieler wurde zur Mannschaft hinzugefügt.");
 }catch(e){notice(e.message||"Spieler konnte nicht hinzugefügt werden.",true);}
}
async function removePlayer(player){
 try{await api("remove_player",{room_id:room.id,participant_id:player.id});await loadPools();notice("Spieler wurde entfernt.");}
 catch(e){notice(e.message||"Spieler konnte nicht entfernt werden.",true);}
}
async function createGuestLink(key){
 try{
  const side=sides[key];if(!side)throw new Error("Mannschaftsseite fehlt.");
  const result=await api("create_invite",{room_id:room.id,room_team_id:side.id});
  if(!result.guest_token)throw new Error("Der Dienst hat keinen Gastlink-Token zurückgegeben.");
  const url=new URL("gastaufstellung.html",location.href);url.search="";url.searchParams.set("room_id",room.id);url.searchParams.set("guest_token",result.guest_token);
  $("linkTitle").textContent="Gastlink · "+(side.display_name||key);
  $("guestUrl").value=url.href;$("linkPanel").hidden=false;
  try{await navigator.clipboard.writeText(url.href);notice("Gastlink erstellt und kopiert. Falls das Kopieren nicht möglich war, kannst du ihn im Feld manuell kopieren.");}
  catch{notice("Gastlink erstellt. Bitte im Feld markieren und kopieren.");}
 }catch(e){notice(e.message||"Gastlink konnte nicht erstellt werden.",true);}
}
$("homeForm").addEventListener("submit",e=>addPlayer("home",e));
$("awayForm").addEventListener("submit",e=>addPlayer("away",e));
$("refreshRoom").addEventListener("click",async()=>{try{await loadRoom(room.id);notice("Liga-Matchroom aktualisiert.");}catch(e){notice(e.message,true);}});
$("copyHomeLink").addEventListener("click",()=>createGuestLink("home"));
$("copyAwayLink").addEventListener("click",()=>createGuestLink("away"));
$("copyGuestUrl").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("guestUrl").value);notice("Gastlink kopiert.");}catch{ $("guestUrl").focus();$("guestUrl").select();notice("Bitte den markierten Link manuell kopieren.");}});
$("closeLink").addEventListener("click",()=>$("linkPanel").hidden=true);
init();
})();