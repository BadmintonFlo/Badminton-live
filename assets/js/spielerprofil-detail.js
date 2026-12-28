(() => {
  "use strict";
  const SUPABASE_URL = "https://apsarswjmsrmffoyxsgr.supabase.co";
  const SUPABASE_KEY = "sb_publishable_yN9CDCZEHrCkCVMb87SkRg_hQjPjNmj";
  const sb = window.supabase?.createClient?.(SUPABASE_URL, SUPABASE_KEY);
  const $ = id => document.getElementById(id);
  let currentUser = null;
  let profileOwnerId = null;
  let editable = false;

  function showMessage(text, ok = false) {
    const el = $("profileMessage");
    el.textContent = text;
    el.hidden = false;
    el.classList.toggle("ok", ok);
  }
  function profileUrl() {
    return `${location.origin}${location.pathname}?id=${encodeURIComponent(profileOwnerId)}`;
  }
  function updateBioCount() {
    $("bioCount").textContent = `${$("bio").value.length} / 500`;
  }
  function showEditor(profile) {
    editable = true;
    $("pageTitle").textContent = "Mein Spielerprofil";
    $("pageIntro").textContent = "Dein persönliches Profil – du kannst es auch ohne Vereinszuordnung pflegen.";
    $("profileHeading").textContent = "Deine Angaben";
    $("profileState").textContent = profile.is_public
      ? "Dein Profil ist für alle Besucher sichtbar."
      : "Dein Profil ist aktuell nur für dich sichtbar.";
    $("displayName").value = profile.display_name || currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || "";
    $("bio").value = profile.bio || "";
    $("isPublic").checked = !!profile.is_public;
    $("profileForm").hidden = false;
    $("readOnlyProfile").hidden = true;
    updateBioCount();
  }
  function showPublicProfile(profile) {
    editable = false;
    $("pageTitle").textContent = "Spielerprofil";
    $("pageIntro").textContent = "Ein persönliches Spielerprofil bei BadminOne.";
    $("profileHeading").textContent = "Spielerprofil";
    $("profileState").textContent = "";
    $("publicDisplayName").textContent = profile.display_name || "BadminOne-Spieler";
    $("publicBio").textContent = profile.bio || "Für dieses Profil wurde noch keine Beschreibung hinterlegt.";
    $("readOnlyProfile").hidden = false;
    $("profileForm").hidden = true;
  }
  async function loadProfile() {
    if (!sb) throw new Error("Der Anmeldedienst konnte nicht geladen werden.");
    const { data: { session }, error: sessionError } = await sb.auth.getSession();
    if (sessionError) throw sessionError;
    currentUser = session?.user || null;
    const requestedId = new URLSearchParams(location.search).get("id");
    if (!currentUser) {
      location.replace("login.html?return=" + encodeURIComponent("spielerprofil-detail.html" + location.search));
      return;
    }
    profileOwnerId = requestedId || currentUser.id;
    const ownProfile = !!currentUser && profileOwnerId === currentUser.id;
    if (ownProfile) {
      const { data, error } = await sb.from("player_public_profiles")
        .select("user_id,display_name,bio,is_public")
        .eq("user_id", currentUser.id).maybeSingle();
      if (error) throw error;
      if (data) {
        showEditor(data);
        await loadPublicBax(profileOwnerId);
      } else {
        showEditor({ display_name: currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || "", bio: "", is_public: false });
      }
      return;
    }
    let profileQuery = sb.from("player_public_profiles")
      .select("user_id,display_name,bio,is_public")
      .eq("user_id", profileOwnerId);
    const { data, error } = await profileQuery.maybeSingle();
    if (error) throw error;
    if (!data) {
      $("profileHeading").textContent = "Profil nicht verfügbar";
      $("profileState").textContent = "Dieses Profil ist nicht verfügbar oder existiert nicht.";
      $("pageIntro").textContent = "Das gewünschte Spielerprofil kann derzeit nicht angezeigt werden.";
      $("profileForm").hidden = true;
      $("readOnlyProfile").hidden = true;
      return;
    }
    showPublicProfile(data);
    await loadPublicBax(profileOwnerId);
  }
  async function loadPublicBax(userId) {
    const section = $("publicBaxSection");
    const content = $("publicBaxContent");
    if (!section || !content) return;
    section.hidden = false;
    content.innerHTML = '<p class="profile-state">BAX-Werte werden geladen …</p>';

    const [currentResult, historyResult] = await Promise.all([
      sb.rpc("get_public_player_bax", { p_user_id: userId }),
      sb.rpc("get_public_player_bax_history", { p_user_id: userId })
    ]);
    if (currentResult.error && historyResult.error) {
      content.innerHTML = '<p class="profile-state">BAX-Daten sind derzeit nicht verfügbar.</p>';
      return;
    }

    const currentRows = Array.isArray(currentResult.data) ? currentResult.data : [];
    const historyRows = Array.isArray(historyResult.data) ? historyResult.data : [];
    const order = ["Einzel", "Doppel", "Mixed"];
    const currentMarkup = order.map(discipline => {
      const row = currentRows.find(item => item.discipline === discipline);
      if (!row) return `<article class="public-bax-value"><strong>${discipline}</strong><b>–</b><span>Kein aktueller Wert</span></article>`;
      const value = row.bax_value_raw || (row.bax_value_numeric != null ? String(row.bax_value_numeric) : '–');
      const season = row.season ? `Saison ${row.season}` : 'Aktueller Wert';
      return `<article class="public-bax-value"><strong>${discipline}</strong><b>${escapeHtml(value)}</b><span>${escapeHtml(season)}</span></article>`;
    }).join('');

    const historyMarkup = order.map(discipline => {
      const rows = historyRows.filter(item => item.discipline === discipline);
      if (!rows.length) return '';
      const entries = rows.map(row => {
        const value = row.bax_value_raw || (row.bax_value_numeric != null ? String(row.bax_value_numeric) : '–');
        const meta = [row.club_name, row.level_raw, row.success_raw].filter(Boolean).map(escapeHtml).join(' · ');
        return `<article class="public-bax-history-row"><div><strong>${escapeHtml(row.season || 'Saison unbekannt')}</strong>${meta ? `<span>${meta}</span>` : ''}</div><b>${escapeHtml(value)}</b></article>`;
      }).join('');
      return `<section class="public-bax-history-discipline"><h4>${discipline}</h4><div class="public-bax-history-list">${entries}</div></section>`;
    }).join('');

    content.innerHTML = `<div class="public-bax-current-grid">${currentMarkup}</div><div class="public-bax-history"><div class="public-bax-history-heading"><h4>Saisonhistorie</h4><span>Je Disziplin der zuletzt gespeicherte Wert pro Saison</span></div>${historyMarkup || '<p class="profile-state">Noch keine Saisonhistorie vorhanden.</p>'}</div>`;
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  }
  $("profileForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!editable || !currentUser) return;
    const displayName = $("displayName").value.trim();
    if (!displayName) {
      showMessage("Bitte gib einen Anzeigenamen ein.");
      return;
    }
    const button = $("saveProfileBtn");
    button.disabled = true;
    const payload = {
      user_id: currentUser.id,
      display_name: displayName,
      bio: $("bio").value.trim(),
      is_public: $("isPublic").checked
    };
    const { error } = await sb.from("player_public_profiles").upsert(payload, { onConflict: "user_id" });
    button.disabled = false;
    if (error) {
      showMessage("Dein Profil konnte nicht gespeichert werden: " + error.message);
      return;
    }
    $("profileState").textContent = payload.is_public
      ? "Dein Profil ist für alle Besucher sichtbar."
      : "Dein Profil ist aktuell nur für dich sichtbar.";
    showMessage("Deine Profilangaben wurden gespeichert.", true);
  });
  $("bio").addEventListener("input", updateBioCount);
  $("copyProfileLinkBtn").addEventListener("click", async () => {
    if (!profileOwnerId) return;
    try {
      await navigator.clipboard.writeText(profileUrl());
      showMessage("Dein Profil-Link wurde kopiert.", true);
    } catch (_) {
      showMessage("Der Link konnte nicht automatisch kopiert werden.");
    }
  });
  async function logout() {
    const { error } = await sb.auth.signOut();
    if (error) showMessage("Abmelden war nicht möglich: " + error.message);
    else location.replace("index.html");
  }
  $("logoutBtn").addEventListener("click", logout);
  const profileBtn = $("profileBtn");
  const profileMenu = $("profileMenu");
  profileBtn.addEventListener("click", () => {
    const opening = profileMenu.hidden;
    profileMenu.hidden = !opening;
    profileBtn.setAttribute("aria-expanded", String(opening));
  });
  document.addEventListener("click", event => {
    if (!event.target.closest(".pn-profile-wrap")) {
      profileMenu.hidden = true;
      profileBtn.setAttribute("aria-expanded", "false");
    }
  });
  loadProfile().catch(error => showMessage("Spielerprofil konnte nicht geladen werden: " + (error.message || "Unbekannter Fehler")));
})();
