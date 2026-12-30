(() => {
'use strict';
const URL='https://apsarswjmsrmffoyxsgr.supabase.co';
const KEY='sb_publishable_yN9CDCZEHrCkCVMb87SkRg_hQjPjNmj';
const $=id=>document.getElementById(id);
const state={sb:null,user:null,isAdmin:false,clubs:[]};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function message(text,type=''){const el=$('accessMessage');el.hidden=false;el.textContent=text;el.className='tournament-message'+(type?' '+type:'');const feedback=$('formFeedback');if(feedback){feedback.hidden=false;feedback.textContent=text;feedback.className='form-feedback'+(type?' '+type:'');}}


function setVenuePoint(lat,lng){
 const latitude=Number(lat),longitude=Number(lng);
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude < -90||latitude > 90||longitude < -180||longitude > 180)return;
 $('venueLatitude').value=latitude.toFixed(7);$('venueLongitude').value=longitude.toFixed(7);
}
async function parseGoogleMapsLink(){
 const raw=$('googleMapsLink').value.trim(),button=$('parseGoogleMaps');
 if(!raw){message('Bitte füge zuerst einen Google-Maps-Link ein.','is-error');return;}
 if(!state.sb){message('Die Supabase-Verbindung ist noch nicht bereit. Bitte lade die Seite erneut.','is-error');return;}
 button.disabled=true;const original=button.textContent;button.textContent='Standort wird ermittelt …';
 try{
  const {data,error}=await state.sb.functions.invoke('resolve-google-maps-location',{body:{url:raw}});
  if(error)throw error;
  if(!data||data.error)throw new Error(data?.error||'Die Standortsuche hat keine gültige Antwort geliefert.');
  const lat=Number(data.latitude),lng=Number(data.longitude);
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw new Error('Die Antwort enthält keine gültigen GPS-Koordinaten.');
  if($('venueLatitude').value.trim()==='')$('venueLatitude').value=lat.toFixed(7);
  if($('venueLongitude').value.trim()==='')$('venueLongitude').value=lng.toFixed(7);
  if($('venueName').value.trim()===''&&data.name)$('venueName').value=String(data.name).slice(0,160);
  if($('street').value.trim()===''&&data.address)$('street').value=String(data.address).slice(0,180);
  if($('postalCode').value.trim()===''&&data.postal_code)$('postalCode').value=String(data.postal_code).slice(0,16);
  if($('city').value.trim()===''&&data.city)$('city').value=String(data.city).slice(0,120);
  message('Standort ermittelt. Leere Adressfelder und Koordinaten wurden ergänzt; vorhandene Eingaben blieben erhalten.','is-success');
 }catch(error){console.warn('[Google-Maps-Standortauflösung]',error);message('Der Google-Maps-Link konnte nicht aufgelöst werden: '+(error?.message||'Unbekannter Fehler'),'is-error');}
 finally{button.disabled=false;button.textContent=original;}
}

const LEAGUE_LEVELS=['Bundesliga','Regionalliga','Oberliga','Verbandsliga','Landesliga','Bezirksliga','Bezirksklasse','Kreisliga','Kreisklasse','Hobby'];
function leagueOptions(selected=''){return '<option value="">Liga auswählen …</option>'+LEAGUE_LEVELS.map((name,index)=>`<option value="${index}"${String(selected)===String(index)?' selected':''}>${esc(name)}</option>`).join('');}
function addSkillField(container,defaults={}){
 const row=document.createElement('div');row.className='skill-field-row';
 row.innerHTML=`<input class="skill-field-name" maxlength="40" aria-label="Feldname" placeholder="Feldname, z. B. A"><label class="skill-field-bound"><span>Von Liga</span><select class="skill-field-from">${leagueOptions(defaults.league_from_rank)}</select></label><label class="skill-field-bound"><span>Bis Liga</span><select class="skill-field-to">${leagueOptions(defaults.league_to_rank)}</select></label><input class="skill-field-max" type="number" min="1" max="10000" step="1" aria-label="Maximale Startplätze" placeholder="Limit"><button type="button" class="skill-field-remove" aria-label="Feld entfernen">×</button>`;
 row.querySelector('.skill-field-name').value=defaults.name||'';row.querySelector('.skill-field-max').value=defaults.max_entries??'';
 row.querySelector('.skill-field-remove').addEventListener('click',()=>row.remove());container.append(row);
}
function addCompetition(){
 const row=document.createElement('div');row.className='competition-row';
 row.innerHTML=`<div class="tournament-field competition-name"><label>Wettbewerbsname *</label><input class="comp-name" maxlength="120" required placeholder="z. B. Herren Einzel A"></div><div class="tournament-field"><label>Disziplin *</label><select class="comp-discipline"><option value="singles">Einzel</option><option value="doubles">Doppel</option><option value="mixed">Mixed</option><option value="team">Mannschaft</option></select></div><div class="tournament-field"><label>Altersklasse</label><input class="comp-age" maxlength="40" placeholder="z. B. O19"></div><div class="tournament-field comp-skill-fields-wrap"><label>Spielstärkefelder</label><div class="comp-skill-fields"></div><button class="skill-field-add" type="button">＋ Feld hinzufügen</button><small>Wähle einen zusammenhängenden Ligabereich. Die feste Reihenfolge reicht von Bundesliga (stärkste) bis Hobby (schwächste).</small></div><div class="tournament-field"><label>Max. Startplätze</label><input class="comp-max-entries" type="number" min="1" max="10000" step="1" placeholder="Wie Turnier"></div><div class="tournament-field"><label>Spielwertung</label><select class="comp-scoring"><option value="best_of_3_21">2 Gewinnsätze bis 21</option><option value="best_of_3_15">2 Gewinnsätze bis 15</option><option value="custom">Individuell</option></select></div><div class="tournament-field comp-rules"><label>Zusätzliche Regeln für diesen Wettbewerb</label><textarea class="comp-rules-text" rows="2" maxlength="6000" placeholder="Optional: abweichende Regeln, Spielmodus oder Hinweise …"></textarea></div><button class="competition-remove" type="button" aria-label="Wettbewerb entfernen">×</button>`;
 row.querySelector('.competition-remove').addEventListener('click',()=>{if($('competitionList').children.length>1)row.remove();else message('Mindestens ein Wettbewerb ist erforderlich.','is-error');});
 row.querySelector('.skill-field-add').addEventListener('click',()=>addSkillField(row.querySelector('.comp-skill-fields')));
 $('competitionList').append(row);
}
function toggleOfficial(){
 const type=$('eventType').value,official=['association','championship'].includes(type),clubEvent=type==='club';
 $('levelField').hidden=!official;$('clubField').hidden=!clubEvent;$('organizerClub').required=clubEvent;
 $('eventTypeHelp').textContent=official
  ?'Verbandsturnier / Meisterschaft: Offizielle Veranstaltung auf Verbandsebene; Erstellung ausschließlich durch die BadminOne-Administration.'
  :'Vereinsturnier: Nur ein durch BadminOne freigegebener Verein kann Veranstalter sein. Erstellung und Verwaltung erfolgen durch berechtigte Vereinsmanager.';
 if(official&&!state.isAdmin){$('eventType').value='club';toggleOfficial();message('Verbandsturniere und Meisterschaften können nur durch die BadminOne-Administration angelegt werden.','is-error');}
}
function validateSkillRanges(show=true){
 let valid=true,problem='';
 for(const row of $('competitionList').querySelectorAll('.competition-row')){
  const ranges=[],names=new Set();
  for(const field of row.querySelectorAll('.skill-field-row')){
   const name=field.querySelector('.skill-field-name').value.trim();
   const from=field.querySelector('.skill-field-from').value;
   const to=field.querySelector('.skill-field-to').value;
   field.classList.remove('skill-field-invalid');
   if(!name||from===''||to===''){valid=false;problem='UNVOLLSTÄNDIGES SPIELSTÄRKEFELD: Jedes angelegte Feld benötigt Feldname, Von-Liga und Bis-Liga. Bitte ergänze die Angaben oder entferne das Feld.';field.classList.add('skill-field-invalid');break;}
   if(Number(from)>Number(to)){valid=false;problem=`Feld ${name}: „Von Liga“ muss mindestens so stark wie „Bis Liga“ sein.`;field.classList.add('skill-field-invalid');break;}
   const key=name.toLocaleLowerCase('de');
   if(names.has(key)){valid=false;problem=`Der Feldname „${name}“ ist doppelt vergeben.`;field.classList.add('skill-field-invalid');break;}
   names.add(key);ranges.push({name,from:Number(from),to:Number(to),element:field});
  }
  if(!valid)break;
  ranges.sort((a,b)=>a.from-b.from||a.to-b.to);
  for(let i=1;i<ranges.length;i++){
   if(ranges[i].from<=ranges[i-1].to){
    valid=false;const overlapStart=Math.max(ranges[i-1].from,ranges[i].from),overlapEnd=Math.min(ranges[i-1].to,ranges[i].to);const overlapText=overlapStart===overlapEnd?LEAGUE_LEVELS[overlapStart]:`${LEAGUE_LEVELS[overlapStart]} bis ${LEAGUE_LEVELS[overlapEnd]}`;problem=`ÜBERSCHNEIDUNG: Feld ${ranges[i-1].name} und Feld ${ranges[i].name} enthalten beide ${overlapText}. Jede Liga darf nur einem Feld zugeordnet sein. Bitte ändere den Bis-/Von-Wert eines der beiden Felder.`;
    ranges[i-1].element.classList.add('skill-field-invalid');ranges[i].element.classList.add('skill-field-invalid');break;
   }
  }
  if(!valid)break;
 }
 if(show&&!valid)message(problem,'is-error');
 else if(show&&valid){const feedback=$('formFeedback');if(feedback){feedback.hidden=true;feedback.textContent='';}const top=$('accessMessage');top.hidden=true;}
 return valid;
}
async function init(){if(!window.supabase?.createClient){message('Die Verbindung zu Supabase ist nicht verfügbar.','is-error');return;}state.sb=window.supabase.createClient(URL,KEY);const {data,error}=await state.sb.auth.getSession();if(error||!data.session){message('Bitte melde dich an, um ein Turnier anzulegen.','is-error');return;}state.user=data.session.user;const [admin,managed]=await Promise.all([state.sb.rpc('is_admin'),state.sb.from('club_managers').select('club_id').eq('user_id',state.user.id)]);state.isAdmin=admin.data===true&&!admin.error;if(managed.error){message('Deine Vereinsberechtigungen konnten nicht geladen werden. Bitte versuche es erneut.','is-error');return;}const ids=[...new Set((managed.data||[]).map(x=>x.club_id).filter(Boolean))];if(ids.length){const clubs=await state.sb.from('clubs').select('id,name').in('id',ids).order('name');if(clubs.error){message('Die verwalteten Vereine konnten nicht geladen werden.','is-error');return;}state.clubs=clubs.data||[];}
 if(state.isAdmin){const all=await state.sb.from('clubs').select('id,name').order('name');if(!all.error)state.clubs=all.data||[];}
 if(!state.isAdmin&&!state.clubs.length){message('Du kannst erst Turniere anlegen, wenn dein Verein durch die BadminOne-Administration freigegeben wurde und du die erforderliche Vereinsberechtigung besitzt.','is-error');return;}
 const select=$('organizerClub');select.innerHTML='<option value="">Verein auswählen …</option>'+state.clubs.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');const requested=new URLSearchParams(location.search).get('club_id')||sessionStorage.getItem('badminone_active_club_id')||'';if(state.clubs.some(c=>c.id===requested))select.value=requested;
 if(!state.isAdmin){$('eventType').querySelectorAll('[data-official]').forEach(o=>o.remove());}
 $('tournamentForm').hidden=false;$('accessMessage').hidden=true;addCompetition();
 $('competitionList').addEventListener('input',event=>{if(event.target.matches('.skill-field-name'))validateSkillRanges(false);});
 $('competitionList').addEventListener('change',event=>{if(event.target.matches('.skill-field-from,.skill-field-to'))validateSkillRanges(true);});
 if(!$('rulesText').value)$('rulesText').value=RULE_TEMPLATES[$('rulesTemplate').value]||'';toggleOfficial();}
async function save(event){event.preventDefault();const form=$('tournamentForm');if(!validateSkillRanges(true))return;const invalidFields=[...form.querySelectorAll('input,select,textarea')].filter(el=>!el.disabled&&!el.checkValidity());
 form.querySelectorAll('.field-invalid').forEach(el=>el.classList.remove('field-invalid'));
 if(invalidFields.length){invalidFields.forEach(el=>el.classList.add('field-invalid'));const invalid=invalidFields[0];const wrap=invalid.closest('.form-group,.form-field,.field,.form-section')||invalid.parentElement;const label=invalid.labels?.[0]?.textContent?.trim()||wrap?.querySelector('label')?.textContent?.trim()||wrap?.querySelector('.field-label,.form-label')?.textContent?.trim()||invalid.getAttribute('aria-label')||invalid.name||'Pflichtfeld';message(`Pflichtangabe fehlt oder ist ungültig: „${label}“. Bitte ergänze dieses Feld. Weitere fehlerhafte Angaben: ${Math.max(0,invalidFields.length-1)}.`,'is-error');invalid.scrollIntoView?.({behavior:'smooth',block:'center'});try{invalid.focus({preventScroll:true});}catch(_){invalid.focus?.();}return;}const start=$('startsOn').value,end=$('endsOn').value;if(end<start){message('Das Enddatum darf nicht vor dem Beginn liegen.','is-error');return;}const official=['association','championship'].includes($('eventType').value);const eventType=state.isAdmin&&['association','championship'].includes($('eventType').value)?$('eventType').value:'club';const clubId=eventType==='club'?$('organizerClub').value:null;if(eventType==='club'&&!clubId){message('Bitte wähle BSC Wesel bzw. deinen freigegebenen Verein als Veranstalter aus.','is-error');return;}if(eventType==='club'&&!state.isAdmin&&!state.clubs.some(c=>c.id===clubId)){message('Du bist für diesen Verein nicht als Vereinsmanager berechtigt.','is-error');return;}const comps=[...$('competitionList').querySelectorAll('.competition-row')].map((row,index)=>({name:row.querySelector('.comp-name').value.trim(),discipline:row.querySelector('.comp-discipline').value,age_class:row.querySelector('.comp-age').value.trim()||null,skill_class:null,max_entries:row.querySelector('.comp-max-entries').value?Number(row.querySelector('.comp-max-entries').value):null,scoring_format:row.querySelector('.comp-scoring').value,skill_fields:[...row.querySelectorAll('.skill-field-row')].map(field=>{const from=field.querySelector('.skill-field-from').value,to=field.querySelector('.skill-field-to').value;return {name:field.querySelector('.skill-field-name').value.trim(),league_from_rank:from===''?null:Number(from),league_to_rank:to===''?null:Number(to),league_from:from===''?null:LEAGUE_LEVELS[Number(from)],league_to:to===''?null:LEAGUE_LEVELS[Number(to)],max_entries:field.querySelector('.skill-field-max').value?Number(field.querySelector('.skill-field-max').value):null};}).filter(field=>field.name),scoring_rules:{template:row.querySelector('.comp-scoring').value,additional_text:row.querySelector('.comp-rules-text').value.trim()||null},sort_order:index,status:'open'}));if(!comps.length||comps.some(c=>!c.name)){message('Bitte gib für jeden Wettbewerb einen Namen ein.','is-error');return;}
 if(($('venueLatitude').value==='')!==($('venueLongitude').value==='')){message('Bitte Breitengrad und Längengrad gemeinsam angeben.','is-error');return;}const button=$('saveTournament');button.disabled=true;button.textContent='Wird gespeichert …';message('Der Turnierentwurf wird gespeichert …');
 try{const deadline=$('deadline').value?new Date($('deadline').value).toISOString():null;const payload={name:$('name').value.trim(),description:$('description').value.trim()||null,event_type:$('eventType').value,association_level:official?$('associationLevel').value:null,organizer_club_id:clubId,organizer_user_id:state.user.id,status:'draft',starts_on:start,ends_on:end,registration_deadline:deadline,entry_fee:$('entryFee').value?Number($('entryFee').value):null,max_entries:$('maxEntries').value?Number($('maxEntries').value):null,waitlist_enabled:$('waitlistEnabled').checked,rules_template:$('rulesTemplate').value,rules_text:$('rulesText').value.trim()||null,public_results:$('publicResults').checked,public_participant_list:$('publicParticipants').checked};let tournamentId;if(eventType==='club'){const created=await state.sb.rpc('create_tournament_draft',{p_payload:payload});if(created.error)throw created.error;tournamentId=created.data;}else{const created=await state.sb.from('tournaments').insert(payload).select('id').single();if(created.error)throw created.error;tournamentId=created.data.id;}const venue=await state.sb.from('tournament_venues').insert({tournament_id:tournamentId,name:$('venueName').value.trim(),street:$('street').value.trim()||null,postal_code:$('postalCode').value.trim()||null,city:$('city').value.trim(),country_code:'DE',latitude:$('venueLatitude').value?Number($('venueLatitude').value):null,longitude:$('venueLongitude').value?Number($('venueLongitude').value):null});if(venue.error)throw venue.error;const competitions=await state.sb.from('tournament_competitions').insert(comps.map(c=>({...c,tournament_id:tournamentId})));if(competitions.error)throw competitions.error;message('Der Turnierentwurf wurde gespeichert. Du kannst ihn jetzt in der Turnierverwaltung weiter bearbeiten.','is-success');form.reset();$('competitionList').replaceChildren();addCompetition();setTimeout(()=>location.href='turniere.html',1200);
 }catch(error){console.error('[BadminOne Turnier anlegen]',error);const detail=error?.message||error?.details||error?.hint||'Unbekannter Datenbankfehler';message(`Speichern fehlgeschlagen: ${detail}`,'is-error');}finally{button.disabled=false;button.textContent='Entwurf speichern';}}
const RULE_TEMPLATES={standard_21:'Spielmodus: 2 Gewinnsätze bis 21 Punkte. Ein dritter Satz wird bei Bedarf ebenfalls bis 21 Punkte gespielt. Die allgemeinen Badminton-Spielregeln gelten, sofern in der Ausschreibung nichts Abweichendes festgelegt ist.',short_15:'Spielmodus: 2 Gewinnsätze bis 15 Punkte. Ein dritter Satz wird bei Bedarf ebenfalls bis 15 Punkte gespielt. Die allgemeinen Badminton-Spielregeln gelten, sofern in der Ausschreibung nichts Abweichendes festgelegt ist.'};
$('parseGoogleMaps').addEventListener('click',parseGoogleMapsLink);
$('venueLatitude').addEventListener('change',()=>{if($('venueLatitude').value!==''&&$('venueLongitude').value!=='')setVenuePoint($('venueLatitude').value,$('venueLongitude').value);});$('venueLongitude').addEventListener('change',()=>{if($('venueLatitude').value!==''&&$('venueLongitude').value!=='')setVenuePoint($('venueLatitude').value,$('venueLongitude').value);});
$('rulesTemplate').addEventListener('change',()=>{const value=$('rulesTemplate').value;$('rulesText').value=RULE_TEMPLATES[value]||'';});
$('eventType').addEventListener('change',toggleOfficial);$('addCompetition').addEventListener('click',addCompetition);$('tournamentForm').addEventListener('submit',save);init();
})();
