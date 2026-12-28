(() => {
  'use strict';
  const SUPABASE_URL = 'https://apsarswjmsrmffoyxsgr.supabase.co';
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFwc2Fyc3dqbXNybWZmb3l4c2dyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA1MjAwMzgsImV4cCI6MjEwNjA5NjAzOH0.YaT2RG0BiZbrWFj6RWIvmu88ttBmnV64FhwqNOKZn7o';
  const $ = id => document.getElementById(id);
  const sb = window.supabase?.createClient(SUPABASE_URL, SUPABASE_KEY);
  let user = null, linked = false, isAdmin = false, isCommunityManager = false, canInteract = false, canModerateAny = false;
  let clubs = [], teams = [], posts = [], activeScope = 'public', selectedClubId = '', selectedTeamId = '';
  let composeScope = 'public', composeClubId = '', composeTeamId = '', editingPostId = null;
  const authorNames = new Map(), clubNames = new Map(), teamNames = new Map(), expandedComments = new Set();
  const fmtDate = value => { const d = new Date(value); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short'}).format(d); };
  const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
  const btn = (text, cls, fn) => { const b=el('button',cls,text); b.type='button'; b.addEventListener('click',fn); return b; };
  const setMessage = (message,error=false) => { const n=$('communityFeedMessage'); n.textContent=message; n.hidden=!message; n.classList.toggle('is-error',error); };
  const notice = message => { $('communityAuthNotice').textContent=message; $('communityAuthNotice').hidden=!message; };

  async function rpcBool(name,args={}) { const r=await sb.rpc(name,args); return !r.error && r.data===true; }
  async function loadIdentityAndScopes() {
    isAdmin = await rpcBool('is_admin');
    const [accountRes, directRes] = await Promise.all([
      sb.from('player_accounts').select('player_id').eq('user_id',user.id).eq('active',true),
      sb.from('club_memberships').select('club_id').eq('user_id',user.id).eq('status','active').is('ended_at',null)
    ]);
    const playerIds=(accountRes.data||[]).map(x=>x.player_id).filter(Boolean); linked=playerIds.length>0;
    const clubIds=new Set((directRes.data||[]).map(x=>x.club_id));
    if(playerIds.length){const byPlayer=await sb.from('club_memberships').select('club_id').in('player_id',playerIds).eq('status','active').is('ended_at',null);(byPlayer.data||[]).forEach(x=>clubIds.add(x.club_id));}
    const cRes=isAdmin ? await sb.from('clubs').select('id,name').is('archived_at',null).order('name') : clubIds.size ? await sb.from('clubs').select('id,name').in('id',[...clubIds]).is('archived_at',null).order('name') : {data:[]};
    clubs=cRes.data||[]; clubs.forEach(c=>clubNames.set(c.id,c.name));
    const roleRes=await sb.from('community_global_roles').select('id,role,status').eq('user_id',user.id).eq('role','community_manager').eq('status','active');
    isCommunityManager=(roleRes.data||[]).length>0;
    const teamRes=clubs.length ? await sb.from('club_teams').select('id,name,club_id').in('club_id',clubs.map(c=>c.id)).eq('is_active',true).order('name') : {data:[]};
    const possibleTeams=teamRes.data||[];
    for(const t of possibleTeams){
      const manager= isAdmin || await rpcBool('has_club_team_role',{p_team_id:t.id,p_roles:['team_manager']});
      const access= isAdmin || manager || await rpcBool('has_club_team_access',{p_team_id:t.id});
      if(access){teams.push(t);teamNames.set(t.id,t.name);t.canPublish=manager;}
    }
    for(const c of clubs){
      c.canPublish=isAdmin || await rpcBool('manages_club',{target_club_id:c.id}) || await rpcBool('has_club_role_permission',{p_club_id:c.id,p_permission:'moderate_content'});
    }
    canInteract=linked||isAdmin||isCommunityManager;
    canModerateAny=isAdmin||isCommunityManager||clubs.some(c=>c.canPublish)||teams.some(t=>t.canPublish);
    $('communityModerationTools').hidden=!canModerateAny;
    $('communityManagementTools').hidden=!(isAdmin||canModerateAny);
    if(!isAdmin&&!isCommunityManager&&!clubs.some(c=>c.canPublish)&&!teams.some(t=>t.canPublish)) {
      notice(linked ? 'Du kannst Beiträge lesen. Zum Veröffentlichen benötigst du eine passende Rolle: Community-Verwalter, Vereinsverwaltung oder Mannschaftsführer.' : 'Du kannst Beiträge lesen. Zum Veröffentlichen und Interagieren benötigst du ein mit deinem BadminOne-Konto verknüpftes Spielerprofil und eine passende Veröffentlichungsrolle.');
    } else {
      notice('Du kannst Beiträge in den Bereichen veröffentlichen, für die du eine entsprechende Verwaltungsrolle besitzt.');
    }
    $('communityComposeLauncher').hidden=!(isAdmin||isCommunityManager||clubs.some(c=>c.canPublish)||teams.some(t=>t.canPublish));
    $('communityAdminTools').hidden=!isAdmin;
    if(isAdmin) await loadCommunityManagers();
    renderFeedContext();
  }

  function renderFeedContext(){
    const wrap=$('communityFeedContext');wrap.replaceChildren();wrap.hidden=true;
    if(activeScope==='club'){
      if(!clubs.length){wrap.hidden=false;wrap.append(el('p','community-form-hint','Du hast aktuell keinen zugänglichen Verein.'));return;}
      wrap.hidden=false;
      if(isAdmin) addAdminScopeSearch(wrap,'Verein suchen …',c=>c.name);
      const choices=el('div','community-context-choices');
      clubs.forEach(c=>{const b=btn(c.name,'community-context-choice'+(selectedClubId===c.id?' is-active':''),()=>{selectedClubId=c.id;renderFeedContext();loadFeed();});b.dataset.searchText=c.name.toLocaleLowerCase('de');choices.append(b);});
      wrap.append(choices);$('communityFeedTitle').textContent='Beiträge aus deinem Verein';
    } else if(activeScope==='team'){
      if(!teams.length){wrap.hidden=false;wrap.append(el('p','community-form-hint','Du hast aktuell keinen zugänglichen Mannschaftsbereich.'));return;}
      wrap.hidden=false;
      if(isAdmin) addAdminScopeSearch(wrap,'Mannschaft oder Verein suchen …',t=>(clubNames.get(t.club_id)||'')+' '+t.name);
      const choices=el('div','community-context-choices');
      teams.forEach(t=>{const label=(isAdmin?(clubNames.get(t.club_id)||'Verein')+' · ':'')+t.name;const b=btn(label,'community-context-choice'+(selectedTeamId===t.id?' is-active':''),()=>{selectedTeamId=t.id;renderFeedContext();loadFeed();});b.dataset.searchText=((clubNames.get(t.club_id)||'')+' '+t.name).toLocaleLowerCase('de');choices.append(b);});
      wrap.append(choices);$('communityFeedTitle').textContent='Beiträge aus deiner Mannschaft';
    } else $('communityFeedTitle').textContent='Community-Beiträge';
  }
  function addAdminScopeSearch(wrap,placeholder){
    const field=el('div','community-context-search'),label=el('label','community-field-label','Gezielt suchen');
    const input=el('input','community-scope-search');input.type='search';input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);label.htmlFor='communityScopeSearch';input.id='communityScopeSearch';
    input.addEventListener('input',()=>{const term=input.value.trim().toLocaleLowerCase('de');wrap.querySelectorAll('.community-context-choice').forEach(choice=>{choice.hidden=!!term&&!choice.dataset.searchText.includes(term);});});
    field.append(label,input);wrap.append(field);
  }
  document.querySelectorAll('[data-feed-scope]').forEach(b=>b.addEventListener('click',()=>{
    activeScope=b.dataset.feedScope;document.querySelectorAll('[data-feed-scope]').forEach(x=>x.classList.toggle('is-active',x===b));renderFeedContext();loadFeed();
  }));

  function allowedComposeScopes(){const a=[];if(isAdmin||isCommunityManager)a.push('public');if(clubs.some(c=>c.canPublish))a.push('club');if(teams.some(t=>t.canPublish))a.push('team');return a;}
  function openComposer(){composeScope=allowedComposeScopes()[0]||'public';composeClubId=clubs.find(c=>c.canPublish)?.id||'';composeTeamId=teams.find(t=>t.canPublish)?.id||'';renderComposerChoices();$('communityComposerModal').hidden=false;document.body.classList.add('community-modal-open');$('communityPostBody').focus();}
  function closeComposer(){ $('communityComposerModal').hidden=true;document.body.classList.remove('community-modal-open');$('communityPostForm').reset(); }
  function renderComposerChoices(){
    const options=$('communityScopeOptions');options.replaceChildren();
    const labels={public:['🌐','Community-weit','Für alle angemeldeten BadminOne-Mitglieder'],club:['♟','Verein','Nur für Mitglieder des ausgewählten Vereins'],team:['🏸','Mannschaft','Nur für Mitglieder der ausgewählten Mannschaft']};
    allowedComposeScopes().forEach(scope=>{const [icon,title,desc]=labels[scope];const b=btn('', 'community-scope-option'+(composeScope===scope?' is-active':''),()=>{composeScope=scope;renderComposerChoices();});b.append(el('span','community-scope-icon',icon),el('span','community-scope-copy',title),el('small','',desc));options.append(b);});
    const target=$('communityScopeTarget');target.replaceChildren();target.hidden=composeScope==='public';
    if(composeScope==='club'){
      const choices=clubs.filter(c=>c.canPublish);choices.forEach(c=>target.append(btn(c.name,'community-target-choice'+(composeClubId===c.id?' is-active':''),()=>{composeClubId=c.id;renderComposerChoices();})));
      $('communityComposerHint').textContent='Veröffentlichen dürfen Vereinsvorstand, Vereinsverwaltung und berechtigte Moderatoren.';
    } else if(composeScope==='team'){
      const choices=teams.filter(t=>t.canPublish);choices.forEach(t=>target.append(btn((clubNames.get(t.club_id)||'Verein')+' · '+t.name,'community-target-choice'+(composeTeamId===t.id?' is-active':''),()=>{composeTeamId=t.id;renderComposerChoices();})));
      $('communityComposerHint').textContent='Veröffentlichen dürfen die Mannschaftsführer der ausgewählten Mannschaft.';
    } else $('communityComposerHint').textContent='Community-weite Beiträge dürfen nur Administratoren und Community-Verwalter veröffentlichen.';
  }

  async function loadProfiles(ids){const unique=[...new Set(ids.filter(Boolean))];if(!unique.length)return;const {data}=await sb.from('player_public_profiles').select('user_id,display_name').in('user_id',unique);(data||[]).forEach(p=>{if(p.display_name?.trim())authorNames.set(p.user_id,p.display_name.trim());});}
  async function loadFeed(){
    setMessage('Beiträge werden geladen …');$('communityFeedList').replaceChildren();
    let q=sb.from('community_posts').select('id,author_user_id,visibility,club_id,team_id,body,moderation_status,created_at,updated_at').is('group_id',null).order('created_at',{ascending:false}).limit(50);
    if(activeScope==='public')q=q.eq('visibility','public');
    else if(activeScope==='club'){if(!selectedClubId){setMessage('Bitte wähle einen Verein aus.');return;}q=q.eq('visibility','club').eq('club_id',selectedClubId);}
    else if(activeScope==='team'){if(!selectedTeamId){setMessage('Bitte wähle eine Mannschaft aus.');return;}q=q.eq('visibility','team').eq('team_id',selectedTeamId);}
    const {data,error}=await q;if(error){setMessage('Der Feed konnte nicht geladen werden. ('+error.message+')',true);return;}posts=data||[];
    if(!posts.length){setMessage(activeScope==='public'?'Noch gibt es keine Community-weiten Beiträge.':'Für diesen Bereich gibt es noch keine Beiträge.');return;}
    setMessage('');await loadProfiles(posts.map(p=>p.author_user_id));
    const ids=posts.map(p=>p.id);const [cr,rr]=await Promise.all([sb.from('community_comments').select('id,post_id,author_user_id,body,created_at').in('post_id',ids).order('created_at'),sb.from('community_reactions').select('id,post_id,user_id,reaction').in('post_id',ids)]);
    const comments=cr.data||[],reactions=rr.data||[];await loadProfiles(comments.map(c=>c.author_user_id));
    const cb=new Map(),rb=new Map();comments.forEach(c=>{if(!cb.has(c.post_id))cb.set(c.post_id,[]);cb.get(c.post_id).push(c);});reactions.forEach(r=>{if(!rb.has(r.post_id))rb.set(r.post_id,[]);rb.get(r.post_id).push(r);});
    posts.forEach(p=>$('communityFeedList').append(renderPost(p,cb.get(p.id)||[],rb.get(p.id)||[])));
    if(canModerateAny) await loadModerationReports();
  }
  function renderPost(post,comments,reactions){
    const card=el('article','community-post-card'),head=el('div','community-post-head');const name=authorNames.get(post.author_user_id)||(post.author_user_id===user.id?(isAdmin?'BadminOne · Admin':(user.email||'Du')):'BadminOne-Mitglied');
    head.append(el('div','community-avatar',name.trim().charAt(0).toUpperCase()||'B'));const meta=el('div','community-post-meta');meta.append(el('div','community-post-author',name));
    const scope=post.visibility==='club'?'Verein · '+(clubNames.get(post.club_id)||'') : post.visibility==='team'?'Mannschaft · '+(teamNames.get(post.team_id)||''):'Community-weit';meta.append(el('div','community-post-subline',fmtDate(post.created_at)+' · '+scope));head.append(meta);
    if(post.moderation_status==='hidden')head.append(el('span','community-moderation-badge','Ausgeblendet'));
    if(post.author_user_id===user.id){const menu=el('div','community-post-menu');menu.append(btn('Bearbeiten','community-post-action',()=>startEdit(post,card)));menu.append(btn('Löschen','community-post-action',()=>deletePost(post.id)));head.append(menu);}card.append(head,el('p','community-post-body',post.body));
    const footer=el('div','community-post-footer'),liked=reactions.some(r=>r.user_id===user.id&&r.reaction==='like'),likes=reactions.filter(r=>r.reaction==='like').length;
    if(canInteract)footer.append(btn((liked?'♥':'♡')+' Gefällt mir · '+likes,'community-post-action'+(liked?' is-active':''),()=>toggleLike(post.id,liked)));else footer.append(el('span','community-form-hint','Zum Liken bitte Spielerprofil verknüpfen.'));
    footer.append(btn('Kommentare · '+comments.length,'community-post-action',()=>{expandedComments.has(post.id)?expandedComments.delete(post.id):expandedComments.add(post.id);card.querySelector('.community-comments')?.remove();if(expandedComments.has(post.id))card.append(renderComments(post.id,comments));}));
    if(canInteract)footer.append(btn('Melden','community-post-action',()=>openReport('post',post.id)));card.append(footer);if(expandedComments.has(post.id))card.append(renderComments(post.id,comments));return card;
  }
  function renderComments(postId,comments){const section=el('div','community-comments');comments.forEach(c=>{const line=el('div','community-comment'),name=authorNames.get(c.author_user_id)||(c.author_user_id===user.id?'Du':'BadminOne-Mitglied');line.append(el('strong','',name+':'),document.createTextNode(' '+c.body),el('time','',fmtDate(c.created_at)));if(c.author_user_id===user.id){line.append(btn('Bearbeiten','community-post-action',()=>editComment(c,line)));line.append(btn('Entfernen','community-post-action',()=>deleteComment(c.id)));}if(canInteract)line.append(btn('Melden','community-post-action',()=>openReport('comment',c.id)));section.append(line);});if(!comments.length)section.append(el('p','community-form-hint','Noch keine Kommentare.'));if(canInteract){const f=el('form','community-comment-form'),i=el('input','community-comment-input');i.type='text';i.maxLength=2000;i.required=true;i.placeholder='Kommentar schreiben …';const s=el('button','community-post-action','Senden');s.type='submit';f.append(i,s);f.addEventListener('submit',async e=>{e.preventDefault();if(!i.value.trim())return;s.disabled=true;const {error}=await sb.from('community_comments').insert({post_id:postId,author_user_id:user.id,body:i.value.trim()});if(error){alert('Kommentar konnte nicht gespeichert werden: '+error.message);s.disabled=false;}else await loadFeed();});section.append(f);}return section;}
  async function toggleLike(id,liked){const q=sb.from('community_reactions');const r=liked?await q.delete().eq('post_id',id).eq('user_id',user.id).eq('reaction','like'):await q.insert({post_id:id,user_id:user.id,reaction:'like'});if(r.error)alert('Reaktion konnte nicht gespeichert werden: '+r.error.message);else await loadFeed();}
  function editComment(comment,line){const ta=el('textarea','community-inline-edit');ta.maxLength=2000;ta.value=comment.body;const actions=el('div','community-compose-row');const save=btn('Speichern','community-post-action',async()=>{if(!ta.value.trim())return;save.disabled=true;const {error}=await sb.from('community_comments').update({body:ta.value.trim(),updated_at:new Date().toISOString()}).eq('id',comment.id);if(error){alert('Kommentar konnte nicht gespeichert werden: '+error.message);save.disabled=false;}else await loadFeed();});actions.append(save,btn('Abbrechen','community-post-action',()=>loadFeed()));line.replaceChildren(ta,actions);}
  async function deleteComment(id){if(!confirm('Möchtest du diesen Kommentar wirklich entfernen?'))return;const {error}=await sb.from('community_comments').delete().eq('id',id);if(error)alert('Kommentar konnte nicht entfernt werden: '+error.message);else await loadFeed();}
  function openReport(type,id){$('communityReportTargetType').value=type;$('communityReportTargetId').value=id;$('communityReportReason').value='';$('communityReportModal').hidden=false;document.body.classList.add('community-modal-open');$('communityReportReason').focus();}
  function closeReport(){$('communityReportModal').hidden=true;document.body.classList.remove('community-modal-open');$('communityReportForm').reset();}
  async function submitReport(e){e.preventDefault();const type=$('communityReportTargetType').value,id=$('communityReportTargetId').value,reason=$('communityReportReason').value.trim();if(!reason)return;const b=$('communityReportSubmit');b.disabled=true;const {error}=await sb.from('community_reports').insert({reporter_user_id:user.id,target_type:type,target_id:id,reason});b.disabled=false;if(error){alert(error.code==='23505'?'Du hast diesen Inhalt bereits gemeldet.':'Die Meldung konnte nicht gesendet werden: '+error.message);return;}closeReport();alert('Danke. Deine Meldung wurde an die zuständige Moderation weitergeleitet.');}
  async function loadModerationReports(){const {data,error}=await sb.rpc('community_list_moderation_reports');const list=$('communityModerationList');list.replaceChildren();if(error){list.append(el('p','community-form-hint','Meldungen konnten nicht geladen werden.'));console.warn('[Community Moderation]',error);return;}if(!data?.length){list.append(el('p','community-form-hint','Aktuell liegen keine offenen Meldungen vor.'));return;}data.forEach(r=>{const card=el('article','community-report-card'),head=el('div','community-report-head');head.append(el('strong','',r.scope_label+' · '+(r.target_type==='post'?'Beitrag':'Kommentar')),el('small','',fmtDate(r.report_created_at)));card.append(head,el('p','community-report-body',r.target_body||'[Inhalt nicht verfügbar]'),el('p','community-report-reason','Meldungsgrund: '+r.reason));const actions=el('div','community-report-actions');actions.append(btn('Als unproblematisch schließen','community-post-action',()=>reviewReport(r.report_id,'dismiss')),btn('Inhalt ausblenden','community-post-action is-danger',()=>reviewReport(r.report_id,'hide')));card.append(actions);list.append(card);});}
  async function reviewReport(id,action){const question=action==='hide'?'Den gemeldeten Inhalt für andere Nutzer ausblenden?':'Diese Meldung als unproblematisch schließen?';if(!confirm(question))return;const {error}=await sb.rpc('community_review_report',{p_report_id:id,p_action:action});if(error){alert('Meldung konnte nicht bearbeitet werden: '+error.message);return;}await loadModerationReports();await loadFeed();}
  function startEdit(post,card){if(editingPostId)return;editingPostId=post.id;const body=card.querySelector('.community-post-body'),ta=el('textarea','community-inline-edit');ta.maxLength=5000;ta.value=post.body;const controls=el('div','community-compose-row');const save=btn('Speichern','community-primary-btn',async()=>{if(!ta.value.trim())return alert('Der Beitrag darf nicht leer sein.');save.disabled=true;const {error}=await sb.from('community_posts').update({body:ta.value.trim()}).eq('id',post.id);if(error){alert('Beitrag konnte nicht gespeichert werden: '+error.message);save.disabled=false;}else{editingPostId=null;await loadFeed();}});const cancel=btn('Abbrechen','community-secondary-btn',()=>{editingPostId=null;loadFeed();});controls.append(save,cancel);body.replaceWith(ta);card.insertBefore(controls,card.querySelector('.community-post-footer'));}
  async function deletePost(id){if(!confirm('Möchtest du diesen Beitrag wirklich löschen?'))return;const {error}=await sb.from('community_posts').delete().eq('id',id);if(error)alert('Beitrag konnte nicht gelöscht werden: '+error.message);else await loadFeed();}
  async function publishPost(e){e.preventDefault();const body=$('communityPostBody').value.trim();if(!body)return;const payload={author_user_id:user.id,body,visibility:composeScope,club_id:composeScope==='club'?composeClubId:null,team_id:composeScope==='team'?composeTeamId:null};if(composeScope==='club'&&!payload.club_id)return notice('Bitte wähle einen Verein aus.');if(composeScope==='team'&&!payload.team_id)return notice('Bitte wähle eine Mannschaft aus.');const submit=$('communityPostSubmit');submit.disabled=true;submit.textContent='Wird veröffentlicht …';const {error}=await sb.from('community_posts').insert(payload);submit.disabled=false;submit.textContent='Beitrag veröffentlichen';if(error){notice('Beitrag konnte nicht veröffentlicht werden: '+error.message);return;}closeComposer();notice('Dein Beitrag wurde veröffentlicht.');activeScope=composeScope;document.querySelectorAll('[data-feed-scope]').forEach(b=>b.classList.toggle('is-active',b.dataset.feedScope===activeScope));if(activeScope==='club')selectedClubId=payload.club_id;if(activeScope==='team')selectedTeamId=payload.team_id;renderFeedContext();await loadFeed();}

  async function loadCommunityManagers(){
    const {data,error}=await sb.rpc('admin_list_community_managers');
    if(error){console.warn('[Community-Verwalter]',error);notice('Die Community-Verwalter konnten nicht geladen werden.');return;}
    const list=$('communityManagerList');list.replaceChildren();const active=data||[];
    if(!active.length)list.append(el('p','community-form-hint','Noch sind keine Community-Verwalter eingetragen.'));
    active.forEach(r=>{const row=el('div','community-manager-row'),copy=el('div','community-manager-person');copy.append(el('strong','',r.display_name||'BadminOne-Konto'));copy.append(el('small','',r.badminone_id||r.user_id));row.append(copy);row.append(btn('Rolle entziehen','community-post-action',async()=>{if(!confirm('Community-Verwalterrolle wirklich entziehen?'))return;const {error}=await sb.from('community_global_roles').update({status:'inactive'}).eq('id',r.role_id);if(error)alert('Rolle konnte nicht entzogen werden: '+error.message);else await loadCommunityManagers();}));list.append(row);});
  }
  async function searchCommunityManagers(){
    const raw=$('communityManagerSearch').value.trim().toUpperCase(),results=$('communityManagerResults');results.replaceChildren();if(!raw)return;
    const {data,error}=await sb.rpc('admin_find_community_user_by_code',{p_code:raw});
    if(error){console.warn('[Community-Verwalter Suche]',error);results.append(el('p','community-form-hint','Die Suche ist fehlgeschlagen. Bitte prüfe die BadminOne-ID.'));return;}
    const found=data?.[0];if(!found){results.append(el('p','community-form-hint','Kein BadminOne-Konto mit dieser ID gefunden. Bitte die vollständige ID prüfen.'));return;}
    const row=el('div','community-manager-result'),copy=el('div','community-manager-person');copy.append(el('strong','',found.display_name||'BadminOne-Konto ohne Spielerprofil'));copy.append(el('small','',found.badminone_id));row.append(copy);row.append(btn('Als Verwalter einsetzen','community-post-action',async()=>{const {error}=await sb.from('community_global_roles').upsert({user_id:found.user_id,role:'community_manager',status:'active',granted_by:user.id},{onConflict:'user_id,role'});if(error)alert('Rolle konnte nicht vergeben werden: '+error.message);else{$('communityManagerSearch').value='';results.replaceChildren();await loadCommunityManagers();}}));results.append(row);
  }

  async function start(){if(!sb){setMessage('Die Verbindung zu BadminOne ist nicht verfügbar.',true);return;}const {data,error}=await sb.auth.getSession();if(error||!data?.session?.user){notice('Bitte melde dich an, um den Community-Feed zu sehen.');const login=btn('Jetzt anmelden','community-post-action',()=>document.querySelector('[data-auth-open="login"]')?.click());$('communityAuthNotice').append(document.createTextNode(' '),login);setMessage('Für den Community-Feed ist eine Anmeldung erforderlich.');$('communityRefresh').disabled=true;return;}user=data.session.user;
    try{await loadIdentityAndScopes();}catch(err){console.warn('[Community Feed]',err);notice('Deine Berechtigungen konnten nicht vollständig geladen werden.');}
    $('communityOpenComposer').addEventListener('click',openComposer);$('communityCloseComposer').addEventListener('click',closeComposer);$('communityCancelComposer').addEventListener('click',closeComposer);$('communityComposerModal').addEventListener('click',e=>{if(e.target===$('communityComposerModal'))closeComposer();});$('communityPostForm').addEventListener('submit',publishPost);$('communityRefresh').addEventListener('click',loadFeed);
    $('communityReportClose').addEventListener('click',closeReport);$('communityReportCancel').addEventListener('click',closeReport);$('communityReportModal').addEventListener('click',e=>{if(e.target===$('communityReportModal'))closeReport();});$('communityReportForm').addEventListener('submit',submitReport);
    $('communityManagementToggle').addEventListener('click',()=>{const p=$('communityManagementPanel'),open=p.hidden;p.hidden=!open;$('communityManagementToggle').setAttribute('aria-expanded',String(open));});
    $('communityModerationToggle').addEventListener('click',()=>{const p=$('communityModerationPanel'),open=p.hidden;p.hidden=!open;$('communityModerationToggle').setAttribute('aria-expanded',String(open));if(open)loadModerationReports();});
    $('communityAdminToggle').addEventListener('click',()=>{const p=$('communityAdminPanel'),open=p.hidden;p.hidden=!open;$('communityAdminToggle').setAttribute('aria-expanded',String(open));});$('communityManagerLookup').addEventListener('click',searchCommunityManagers);$('communityManagerSearch').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchCommunityManagers();}});
    await loadFeed();
    if(new URLSearchParams(location.search).get('moderation')==='1'&&canModerateAny){
      const toggle=$('communityModerationToggle'),panel=$('communityModerationPanel');
      if(toggle&&panel){panel.hidden=false;toggle.setAttribute('aria-expanded','true');await loadModerationReports();toggle.scrollIntoView({behavior:'smooth',block:'start'});}
    }
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
