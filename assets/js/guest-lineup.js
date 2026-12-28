(() => {
 "use strict";
 const URL="https://apsarswjmsrmffoyxsgr.supabase.co";
 const KEY=window.BADMINONE_SUPABASE_KEY||window.SUPABASE_PUBLISHABLE_KEY||"sb_publishable_yN9CDCZEHrCkCVMb87SkRg_hQjPjNmj";
 const endpoint=URL+"/functions/v1/matchroom-guest-lineup";
 const params=new URLSearchParams(location.search);
 const roomId=params.get("room_id")||params.get("room")||"";
 const token=params.get("guest_token")||"";
 const $=id=>document.getElementById(id);
 let context=null;
 function status(text,error=false){$("guestStatus").textContent=text;$("guestStatus").classList.toggle("error",error);}
 async function request(action,payload={}){
  const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","apikey":KEY},body:JSON.stringify({action,room_id:roomId,guest_token:token,payload})});
  const data=await res.json();if(!res.ok||data.ok===false)throw new Error(data.error||"Die Anfrage ist fehlgeschlagen.");return data;
 }
 function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
 function render(){
  $("guestTitle").textContent=context.room_title||"Begegnung";
  $("guestDescription").textContent="Aufstellung für: "+context.team_name+" · Die eingereichten Namen werden nur dieser Mannschaft zugeordnet.";
  const games=context.games||[];
  if(!games.length){status("Für diese Mannschaft sind aktuell keine geplanten Partien vorhanden.",true);return;}
  $("guestGames").innerHTML=games.map((g,i)=>{
   const slots=String(g.game_format||"").toLowerCase().includes("einzel")?1:2;
   return `<section class="guest-game"><h3>Spiel ${esc(g.game_order)} · ${esc(g.discipline||"Partie")}</h3><p>${esc(g.home_team||"Heim")} – ${esc(g.away_team||"Gast")}</p><div class="guest-fields">${Array.from({length:slots},(_,n)=>`<label>Spieler ${n+1}<input required maxlength="100" autocomplete="name" data-game="${esc(g.id)}" data-slot="${n+1}" aria-label="Spiel ${esc(g.game_order)}, Spieler ${n+1}"></label>`).join("")}</div></section>`;
  }).join("");
  $("guestPanel").hidden=false;status("Gastlink gültig. Bitte prüfe die Angaben vor dem Einreichen.");
 }
 $("guestForm").addEventListener("submit",async event=>{
  event.preventDefault();if(!context)return;
  const submit=$("guestForm").querySelector('[type="submit"]');submit.disabled=true;
  try{
   const byGame=new Map();
   $("guestGames").querySelectorAll("input").forEach(input=>{
    const id=input.dataset.game;if(!byGame.has(id))byGame.set(id,[]);
    byGame.get(id).push({slot_number:Number(input.dataset.slot),name:input.value.trim()});
   });
   const assignments=[...byGame].map(([game_id,players])=>({game_id,players}));
   const result=await request("submit",{assignments});
   $("guestForm").hidden=true;
   status(result.released
    ?"Danke! Beide Mannschaftsaufstellungen liegen vor und wurden freigegeben."
    :"Danke! Die Aufstellung wurde sicher übermittelt. Sie wird erst freigegeben, wenn auch die Gegenseite ihre Aufstellung eingereicht hat.");
  }catch(error){status(error.message,true);submit.disabled=false;}
 });
 async function init(){
  if(!KEY||!roomId||!/^[0-9a-f]{64}$/i.test(token)){status("Der Gastlink ist unvollständig oder ungültig.",true);return;}
  try{context=await request("context");render();}catch(error){status(error.message,true);}
 }
 init();
})();