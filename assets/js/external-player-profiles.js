/* Gemeinsame, transparente Übernahme externer DBV-/BAX-Spielerprofile. */
(() => {
  'use strict';
  const cache = new Map();
  const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const sameName = (a, b) => norm(a).split(' ').filter(Boolean).sort().join(' ') === norm(b).split(' ').filter(Boolean).sort().join(' ');
  function displayName(candidate, query, existingPlayer, developmentItem) {
    const raw = String(candidate?.name || candidate?.bax?.label || developmentItem?.name || '').trim();
    const cleanedQuery = String(query || '').trim().replace(/\s+/g, ' ');
    // DBV-Suchergebnisse liefern gelegentlich nur Initialen (z. B. „JD“).
    // Wenn der Nutzer einen vollständigen Vor- und Nachnamen eingegeben hat,
    // verwenden wir diese vollständige Suchangabe statt einer Initialen-Kurzform.
    const queryParts = cleanedQuery.split(/[\s,]+/).filter(Boolean);
    const rawParts = raw.split(/[\s,]+/).filter(Boolean);
    if (queryParts.length >= 2 && (rawParts.length < 2 || rawParts.some(part => part.length <= 2))) {
      const comma = cleanedQuery.indexOf(',');
      return comma >= 0
        ? `${cleanedQuery.slice(comma + 1).trim()} ${cleanedQuery.slice(0, comma).trim()}`
        : cleanedQuery;
    }
    return raw || cleanedQuery;
  }
  function observations(profile) {
    const result = [];
    const disciplines = profile?.disciplines || {};
    for (const discipline of ['Einzel', 'Doppel', 'Mixed']) {
      for (const row of disciplines[discipline] || []) result.push({
        discipline, season: row.season || '', club: row.club || '', level: row.level || '',
        success: row.success || '', bax: row.bax || ''
      });
    }
    return result;
  }
  async function searchAndImport(query, options = {}) {
    const term = String(query || '').trim().replace(/\s+/g, ' ');
    if (term.length < 2) return [];
    const key = norm(term);
    if (cache.has(key)) return cache.get(key);
    const task = (async () => {
      const { data, error } = await window.badminoneSupabase.functions.invoke('external-player-search-test', { body: { query: term } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Externe Spielersuche fehlgeschlagen.');
      const development = data.development || [];
      const candidates = data.matchedPlayers || [];
      const imported = [];
      const seen = new Set();
      for (const candidate of candidates) {
        const dbvId = String(candidate.playerId || '').trim();
        if (!dbvId || seen.has(dbvId)) continue;
        seen.add(dbvId);
        const dev = development.find(item => String(item.playerId) === dbvId);
        const profile = dev?.profile;
        const rows = observations(profile);
        if (!profile?.ok || !rows.length) continue;
        const candidateName = displayName(candidate, term, options.existingPlayer, dev);
        if (!candidateName) continue;
        const existing = options.existingPlayer && sameName(options.existingPlayer.name, candidateName)
          ? options.existingPlayer.id : null;
        const { data: saved, error: saveError } = await window.badminoneSupabase.rpc('upsert_external_bax_player', {
          p_name: candidateName,
          p_dbv_player_id: dbvId,
          p_dbv_source_url: candidate.profileUrl || profile.finalUrl || null,
          p_bax_source_url: profile.requestedUrl || null,
          p_observations: rows,
          p_existing_player_id: existing
        });
        if (saveError) throw saveError;
        if (saved?.player_id) imported.push({ id: String(saved.player_id), name: saved.name || candidateName, club_id: null, club_name: '', team: '', external: !!saved.is_new, bax: saved.bax || null });
      }
      return imported;
    })();
    cache.set(key, task);
    try { return await task; } catch (error) { cache.delete(key); throw error; }
  }
  window.BadminOneExternalPlayers = { searchAndImport };
})();
