/* Anfragen ohne Konto prüfen, annehmen oder ablehnen (turnierverwaltung.html). */
(() => {
'use strict';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const genders = {women:'Damen', men:'Herren'};
const when = v => new Intl.DateTimeFormat('de-DE', {dateStyle:'medium', timeStyle:'short'}).format(new Date(v));
const $ = id => document.getElementById(id);
let ctx = null, rows = [], bound = false;

function note(text, type = '') {
  const el = $('guestInboxMessage');
  el.hidden = !text; el.textContent = text; el.className = `tournament-message ${type}`;
}
function card(r) {
  const comp = ctx.competitions.find(c => c.id === r.competition_id);
  const players = (r.players || []).map(p => `<li><strong>${esc(p.name)}</strong><span>${[genders[p.gender], p.league, p.club].filter(Boolean).map(esc).join(' · ')}</span></li>`).join('');
  return `<details class="management-registration-card" data-guest-request="${esc(r.id)}"><summary><span class="management-registration-title"><strong>${esc(r.team_name || (r.players || []).map(p => p.name).join(' / '))}</strong><small>${(r.players || []).length} Spieler · ${esc(comp?.name || 'Wettbewerb')} · ${esc(when(r.created_at))}</small></span><span class="management-registration-status"><span class="management-status is-warn">Anfrage</span></span></summary>
   <div class="management-registration-body"><ul class="guest-inbox-players">${players}</ul>
   <p class="guest-inbox-contact"><strong>Kontakt:</strong> ${esc(r.contact_name)} · <a href="mailto:${encodeURIComponent(r.contact_email)}">${esc(r.contact_email)}</a>${r.contact_phone ? ` · <a href="tel:${esc(r.contact_phone.replace(/[^+\d]/g, ''))}">${esc(r.contact_phone)}</a>` : ''}</p>
   ${r.message ? `<p class="guest-inbox-text">${esc(r.message)}</p>` : ''}
   <div class="management-registration-actions"><button type="button" class="management-action" data-guest-decision="accept">Annehmen</button><button type="button" class="management-action is-danger" data-guest-decision="reject">Ablehnen</button></div></div></details>`;
}
function render() {
  $('guestInbox').hidden = !rows.length && $('guestInboxMessage').hidden;
  $('guestInboxCount').textContent = String(rows.length);
  $('guestInboxRows').innerHTML = rows.length ? rows.map(card).join('') : '<p class="management-empty">Keine offenen Anfragen.</p>';
}
async function load(context) {
  ctx = context; rows = []; note('');
  if (!bound) { bound = true; $('guestInboxRows').addEventListener('click', e => { const b = e.target.closest('[data-guest-decision]'); if (b) decide(b); }); }
  render();
  const current = ctx;
  const {data, error} = await ctx.db.from('tournament_guest_requests')
    .select('id,competition_id,contact_name,contact_email,contact_phone,team_name,players,message,created_at')
    .eq('tournament_id', ctx.tournamentId).eq('status', 'pending').order('created_at');
  if (ctx !== current) return;
  if (error) { console.warn('[Gastanfragen]', error); note('Anfragen ohne Konto konnten nicht geladen werden.', 'is-error'); }
  rows = data || [];
  render();
}
async function decide(button) {
  const el = button.closest('[data-guest-request]'), id = el.dataset.guestRequest, accept = button.dataset.guestDecision === 'accept';
  if (!accept && !confirm('Diese Anfrage wirklich ablehnen?')) return;
  const buttons = el.querySelectorAll('[data-guest-decision]');
  buttons.forEach(b => { b.disabled = true; });
  const {data, error} = await ctx.db.rpc('decide_tournament_guest_request', {p_request_id: id, p_accept: accept});
  if (error) {
    console.error('[Gastanfrage entscheiden]', error);
    buttons.forEach(b => { b.disabled = false; });
    note(error.code === 'P0001' ? error.message : 'Die Entscheidung konnte nicht gespeichert werden.', 'is-error');
    return;
  }
  const text = data === 'confirmed' ? 'Anfrage angenommen. Die Meldung ist bestätigt.'
    : data === 'waitlisted' ? 'Anfrage angenommen. Weil alle Plätze belegt sind, steht die Meldung auf der Warteliste.' : 'Anfrage abgelehnt.';
  if (accept) await ctx.onAccepted(); else { rows = rows.filter(r => r.id !== id); }
  note(text + ' Bitte informiere den Ansprechpartner selbst, es wird keine E-Mail verschickt.', 'is-success');
  render();
}
window.BadminOneGuestInbox = {load};
})();
