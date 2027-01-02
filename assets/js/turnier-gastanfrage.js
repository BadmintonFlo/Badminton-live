/* Turnieranfrage ohne BadminOne-Konto: Formular für Besucher (turniere.html). */
(() => {
'use strict';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const disciplineNames = {singles:'Einzel', doubles:'Doppel', mixed:'Mixed', team:'Mannschaft'};
let ctx = null, dialog = null, returnFocus = null;
const q = selector => dialog.querySelector(selector);

const openCompetitions = t => (t?.tournament_competitions || []).filter(c => c.status === 'open');
function isAvailable(t) {
  return t.status === 'published' && !t.requires_player_id && openCompetitions(t).length > 0
    && (!t.registration_deadline || new Date(t.registration_deadline) >= new Date());
}
const competition = () => openCompetitions(ctx?.tournament).find(c => c.id === q('#guestRequestCompetition').value);
function limits(c) {
  if (c.discipline === 'singles') return [1, 1];
  if (c.discipline !== 'team') return [2, 2];
  const max = Math.min(Number(c.team_max_players || 20), 20);
  return [c.team_allow_partial === false ? max : Math.max(Number(c.team_min_players || 1), 1), max];
}

function build() {
  dialog = document.createElement('section');
  dialog.className = 'team-registration-dialog';
  dialog.id = 'guestRequestDialog';
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'guestRequestTitle');
  dialog.innerHTML = `<div class="team-registration-backdrop" data-guest-close></div>
  <div class="team-registration-panel">
   <div class="team-registration-head"><div><p class="eyebrow">OHNE KONTO</p><h2 id="guestRequestTitle">Teilnahme anfragen</h2><p id="guestRequestTournament" class="tournament-muted"></p></div><button type="button" class="team-registration-close" data-guest-close aria-label="Schließen">×</button></div>
   <p class="guest-request-note"><strong>Das ist noch keine verbindliche Anmeldung.</strong> Die Turnierleitung prüft deine Anfrage und entscheidet über die Teilnahme.</p>
   <form id="guestRequestForm" novalidate>
    <label>Wettbewerb<select id="guestRequestCompetition"></select></label>
    <label id="guestRequestTeamField">Mannschaftsname<input id="guestRequestTeam" maxlength="120"></label>
    <h3>Ansprechpartner</h3>
    <label>Vor- und Nachname<input id="guestRequestName" maxlength="120" autocomplete="name"></label>
    <label>E-Mail<input id="guestRequestEmail" type="email" maxlength="254" autocomplete="email"></label>
    <label>Telefon (optional)<input id="guestRequestPhone" type="tel" maxlength="40" autocomplete="tel"></label>
    <h3>Spieler</h3>
    <p id="guestRequestHint" class="tournament-muted"></p>
    <div id="guestRequestPlayers" class="team-registration-players"></div>
    <button type="button" id="guestRequestAdd" class="tournament-reset">＋ Spieler hinzufügen</button>
    <label>Nachricht (optional)<textarea id="guestRequestText" maxlength="1000" rows="3"></textarea></label>
    <div class="guest-request-trap" aria-hidden="true"><label>Webseite<input id="guestRequestWebsite" tabindex="-1" autocomplete="off"></label></div>
    <label class="guest-request-consent"><input id="guestRequestConsent" type="checkbox"><span>Ich stimme zu, dass die Turnierleitung diese Angaben zur Bearbeitung der Anfrage speichert. Die genannten Spieler sind damit einverstanden. Es gilt die <a href="datenschutz.html" target="_blank" rel="noopener">Datenschutzerklärung</a>.</span></label>
    <p id="guestRequestMessage" class="tournament-message" role="alert" hidden></p>
    <div class="team-registration-actions"><button type="button" class="tournament-reset" data-guest-close>Abbrechen</button><button type="submit" id="guestRequestSubmit" class="tournament-create-link">Anfrage senden</button></div>
   </form>
   <div id="guestRequestDone" role="status" tabindex="-1" hidden><h3>Anfrage gesendet</h3><p>Die Turnierleitung hat deine Angaben erhalten und meldet sich bei dir. Bis zur Zusage bist du noch nicht angemeldet.</p><div class="team-registration-actions"><button type="button" class="tournament-create-link" data-guest-close>Schließen</button></div></div>
  </div>`;
  document.body.append(dialog);
  dialog.querySelectorAll('[data-guest-close]').forEach(b => b.addEventListener('click', close));
  q('#guestRequestCompetition').addEventListener('change', syncCompetition);
  q('#guestRequestAdd').addEventListener('click', () => { addPlayer(); syncButtons(); });
  q('#guestRequestPlayers').addEventListener('click', e => {
    const b = e.target.closest('.team-player-remove');
    if (b) { b.closest('.team-player-row').remove(); syncButtons(); }
  });
  q('#guestRequestForm').addEventListener('submit', submit);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dialog.hidden) close(); });
}
function show(text) {
  const el = q('#guestRequestMessage');
  el.hidden = !text; el.textContent = text; el.className = 'tournament-message is-error';
  if (text) el.scrollIntoView({block:'nearest'});
}
function leagueOptions(c) {
  const leagues = c.discipline === 'team' ? ctx.allowedLeagues(c) : ctx.leagues;
  return `<option value="">${c.discipline === 'team' ? 'Liga auswählen' : 'Keine Angabe'}</option>` + leagues.map(l => `<option>${esc(l)}</option>`).join('');
}
function addPlayer() {
  const c = competition(), row = document.createElement('div');
  row.className = 'team-player-row';
  row.innerHTML = `<div class="team-player-fields"><label>Vor- und Nachname<input class="guest-player-name" maxlength="120" autocomplete="off"></label><label>Geschlecht<select class="guest-player-gender"><option value="">Auswählen</option><option value="women">Damen</option><option value="men">Herren</option></select></label><label>${c.discipline === 'team' ? 'Liga' : 'Liga (optional)'}<select class="guest-player-league">${leagueOptions(c)}</select></label><label>Verein (optional)<input class="guest-player-club" maxlength="120" autocomplete="off"></label></div><button type="button" class="management-remove-action team-player-remove" aria-label="Spieler entfernen">×</button>`;
  q('#guestRequestPlayers').append(row);
}
function syncButtons() {
  const [min, max] = limits(competition()), rows = q('#guestRequestPlayers').children;
  q('#guestRequestAdd').hidden = rows.length >= max;
  [...rows].forEach(r => { r.querySelector('.team-player-remove').hidden = rows.length <= min; });
}
function syncCompetition() {
  const c = competition(), [min, max] = limits(c), host = q('#guestRequestPlayers');
  q('#guestRequestTeamField').hidden = c.discipline !== 'team';
  q('#guestRequestHint').textContent = min === max ? `${min} ${min === 1 ? 'Person' : 'Personen'} für diesen Wettbewerb.` : `${min} bis ${max} Personen für diesen Wettbewerb.`;
  while (host.children.length > max) host.lastElementChild.remove();
  [...host.children].forEach(r => {
    const select = r.querySelector('.guest-player-league'), old = select.value;
    select.innerHTML = leagueOptions(c); select.value = old; if (select.selectedIndex < 0) select.value = '';
    select.parentElement.firstChild.textContent = c.discipline === 'team' ? 'Liga' : 'Liga (optional)';
  });
  while (host.children.length < min) addPlayer();
  syncButtons(); show('');
}
function open(context) {
  ctx = context;
  if (!dialog) build();
  returnFocus = document.activeElement;
  q('#guestRequestForm').reset();
  q('#guestRequestForm').hidden = false; q('.guest-request-note').hidden = false; q('#guestRequestDone').hidden = true;
  q('#guestRequestTournament').textContent = ctx.tournament.name;
  q('#guestRequestCompetition').innerHTML = openCompetitions(ctx.tournament).map(c => `<option value="${esc(c.id)}">${esc(c.name)} · ${esc(disciplineNames[c.discipline] || c.discipline)}</option>`).join('');
  q('#guestRequestPlayers').replaceChildren();
  syncCompetition();
  dialog.hidden = false;
  document.body.classList.add('team-registration-open');
  q('#guestRequestCompetition').focus();
}
function close() {
  dialog.hidden = true;
  document.body.classList.remove('team-registration-open');
  returnFocus?.focus?.();
}
async function submit(event) {
  event.preventDefault(); show('');
  const c = competition(), value = id => q(id).value.trim();
  const players = [...q('#guestRequestPlayers').children].map(r => ({
    name: r.querySelector('.guest-player-name').value.trim(), gender: r.querySelector('.guest-player-gender').value,
    league: r.querySelector('.guest-player-league').value || null, club: r.querySelector('.guest-player-club').value.trim() || null}));
  if (c.discipline === 'team' && !value('#guestRequestTeam')) return show('Bitte gib einen Mannschaftsnamen ein.');
  if (!value('#guestRequestName')) return show('Bitte gib einen Ansprechpartner an.');
  if (!value('#guestRequestEmail') || !q('#guestRequestEmail').checkValidity()) return show('Bitte gib eine gültige E-Mail-Adresse an.');
  for (const [i, p] of players.entries()) {
    if (!/\S+\s+\S+/.test(p.name)) return show(`Bitte gib für Spieler ${i + 1} Vor- und Nachnamen an.`);
    if (!p.gender) return show(`Bitte wähle für ${p.name} Damen oder Herren.`);
    if (c.discipline === 'team' && !p.league) return show(`Bitte wähle für ${p.name} eine Liga.`);
  }
  if (!q('#guestRequestConsent').checked) return show('Bitte stimme der Speicherung der Angaben zu.');
  const button = q('#guestRequestSubmit');
  button.disabled = true; button.textContent = 'Wird gesendet …';
  // Ausgefülltes Köderfeld: Bot. Keine Übertragung, aber auch kein Hinweis.
  let error = null;
  if (!q('#guestRequestWebsite').value) {
    try {
      ({error} = await ctx.client.rpc('submit_tournament_guest_request', {
        p_competition_id: c.id,
        p_contact: {name: value('#guestRequestName'), email: value('#guestRequestEmail'), phone: value('#guestRequestPhone')},
        p_players: players, p_team_name: c.discipline === 'team' ? value('#guestRequestTeam') : null,
        p_message: value('#guestRequestText') || null, p_consent: true}));
    } catch (e) { error = e; }
  }
  button.disabled = false; button.textContent = 'Anfrage senden';
  if (error) {
    console.error('[Gastanfrage]', error);
    // P0001 = bewusst formulierte Meldung aus der Datenbank
    return show(error.code === 'P0001' ? error.message : 'Die Anfrage konnte nicht gesendet werden. Bitte versuche es später erneut.');
  }
  q('#guestRequestForm').hidden = true; q('.guest-request-note').hidden = true;
  q('#guestRequestDone').hidden = false; q('#guestRequestDone').focus();
}
window.BadminOneGuestRequest = {open, isAvailable};
})();
