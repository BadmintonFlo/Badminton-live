/* BadminOne – zentrale, seitenbezogene Wiederherstellung von UI-Zuständen.
   Speichert ausschließlich lokale Bedienzustände, niemals Zugangsdaten oder Spielstände. */
(function () {
  "use strict";

  const VERSION = 1;
  const TTL_MS = 14 * 24 * 60 * 60 * 1000;
  const page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const STORAGE_PREFIX = "badminone-memory:v" + VERSION + ":";
  const isLoginPage = page === "login.html";
  let userId = null;
  let storageKey = null;
  let state = { updatedAt: Date.now(), fields: {}, scroll: null, extra: {} };
  let restorePending = true;
  let observer = null;
  let restoreTimeout = null;
  let saveQueued = false;
  const restoredFields = new Set();

  function findUserId() {
    try {
      // Supabase v2 speichert die Session unter sb-<project-ref>-auth-token.
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !/^sb-.+-auth-token$/.test(key)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const id = parsed && (parsed.user && parsed.user.id ||
          parsed.currentSession && parsed.currentSession.user && parsed.currentSession.user.id);
        if (id) return String(id);
      }
    } catch (_) {}
    return "guest";
  }

  function initStorage() {
    userId = findUserId();
    storageKey = STORAGE_PREFIX + encodeURIComponent(userId) + ":" + encodeURIComponent(page);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && saved.updatedAt && Date.now() - saved.updatedAt < TTL_MS) {
          state = {
            updatedAt: saved.updatedAt,
            fields: saved.fields || {},
            scroll: saved.scroll || null,
            extra: saved.extra || {}
          };
        } else if (raw) {
          localStorage.removeItem(storageKey);
        }
      }
    } catch (error) {
      console.warn("[BadminOne Memory] Lokaler Speicher konnte nicht gelesen werden.", error);
    }
  }

  function persist() {
    if (!storageKey || isLoginPage) return;
    state.updatedAt = Date.now();
    try { localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch (error) { console.warn("[BadminOne Memory] Speichern nicht möglich.", error); }
  }

  function fieldKey(el) {
    if (el.id) return "id:" + el.id;
    if (el.name) {
      const siblings = Array.from(document.querySelectorAll("input[name],select[name],textarea[name]"))
        .filter(item => item.name === el.name);
      return "name:" + el.name + ":" + siblings.indexOf(el);
    }
    return null;
  }

  function eligible(el) {
    if (!(el instanceof HTMLElement) || el.matches("[data-memory='off'], [data-memory='ignore']")) return false;
    if (el.closest("#profileMenu, #authPopup, #authModal, .auth-popup, [data-auth-form], form[data-no-memory]")) return false;
    const ownerForm = el.closest("form");
    if (ownerForm && ownerForm.querySelector('input[type="password"],input[autocomplete*="password"]')) return false;
    if (el.matches("input,select,textarea")) {
      if (el.disabled || el.type === "password" || el.type === "file" || el.type === "hidden" ||
          ["submit", "button", "reset", "image"].includes((el.type || "").toLowerCase())) return false;
      if (el.autocomplete && /password|one-time-code|cc-|current-password|new-password/i.test(el.autocomplete)) return false;
      if (el.matches("[data-sensitive]")) return false;
      return !!fieldKey(el);
    }
    return false;
  }

  function readField(el) {
    const key = fieldKey(el);
    if (!key) return;
    let value;
    if (el instanceof HTMLSelectElement) value = el.multiple
      ? Array.from(el.selectedOptions).map(o => o.value) : el.value;
    else if (el.type === "checkbox") value = !!el.checked;
    else if (el.type === "radio") {
      if (!el.checked) return;
      value = el.value;
    } else value = el.value;
    state.fields[key] = { tag: el.tagName, type: el.type || "", value: value };
  }

  function saveAll() {
    if (isLoginPage) return;
    document.querySelectorAll("input,select,textarea").forEach(el => {
      if (eligible(el)) readField(el);
    });
    state.scroll = { x: window.scrollX || 0, y: window.scrollY || 0 };
    persist();
  }

  function scheduleSave() {
    if (saveQueued) return;
    saveQueued = true;
    requestAnimationFrame(() => {
      saveQueued = false;
      saveAll();
    });
  }

  function applySavedField(el) {
    if (!eligible(el)) return false;
    const key = fieldKey(el);
    if (key && restoredFields.has(key)) return true;
    const saved = key && state.fields[key];
    if (!saved || saved.tag !== el.tagName) return false;

    if (el instanceof HTMLSelectElement) {
      const values = Array.isArray(saved.value) ? saved.value : [saved.value];
      const available = Array.from(el.options).map(o => o.value);
      if (!values.every(v => available.includes(v))) return false;
      if (el.multiple) Array.from(el.options).forEach(o => { o.selected = values.includes(o.value); });
      else el.value = String(saved.value);
    } else if (el.type === "checkbox") {
      el.checked = !!saved.value;
    } else if (el.type === "radio") {
      el.checked = String(el.value) === String(saved.value);
      if (!el.checked) return true;
    } else {
      el.value = saved.value == null ? "" : String(saved.value);
    }
    restoredFields.add(key);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function restoreFields() {
    if (isLoginPage || !restorePending) return;
    let unresolved = false;
    const presentKeys = new Set();
    document.querySelectorAll("input,select,textarea").forEach(el => {
      if (!eligible(el)) return;
      const key = fieldKey(el);
      if (key && state.fields[key]) {
        presentKeys.add(key);
        if (!applySavedField(el)) unresolved = true;
      }
    });
    if (Object.keys(state.fields).some(key => !presentKeys.has(key))) unresolved = true;
    if (!unresolved) {
      restorePending = false;
      if (observer) observer.disconnect();
      if (restoreTimeout) clearTimeout(restoreTimeout);
      if (state.scroll && Number.isFinite(state.scroll.y)) {
        requestAnimationFrame(() => window.scrollTo(state.scroll.x || 0, state.scroll.y || 0));
      }
    }
  }

  initStorage();

  // Kleine API für Seiten mit dynamischer Auswahl (z.B. Moderator-Begegnungen).
  window.BadminMemory = {
    get(key, fallback) {
      return Object.prototype.hasOwnProperty.call(state.extra, key) ? state.extra[key] : fallback;
    },
    set(key, value) {
      state.extra[key] = value;
      persist();
    },
    remove(key) {
      delete state.extra[key];
      persist();
    },
    save() { saveAll(); },
    clearPage() {
      state = { updatedAt: Date.now(), fields: {}, scroll: null, extra: {} };
      persist();
    }
  };

  document.addEventListener("input", event => { if (eligible(event.target)) scheduleSave(); }, true);
  document.addEventListener("change", event => { if (eligible(event.target)) scheduleSave(); }, true);
  window.addEventListener("scroll", scheduleSave, { passive: true });
  window.addEventListener("pagehide", saveAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveAll();
    else restoreFields();
  });

  function startRestore() {
    restoreFields();
    if (restorePending && !isLoginPage && window.MutationObserver) {
      observer = new MutationObserver(() => restoreFields());
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
      // Nach fünf Sekunden werden vorhandene Felder übernommen; nicht mehr vorhandene Felder blockieren die Seite nicht.
      restoreTimeout = setTimeout(() => {
        restorePending = false;
        if (observer) observer.disconnect();
        if (state.scroll && Number.isFinite(state.scroll.y)) {
          requestAnimationFrame(() => window.scrollTo(state.scroll.x || 0, state.scroll.y || 0));
        }
      }, 5000);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startRestore, { once: true });
  else startRestore();

  window.addEventListener("pageshow", () => {
    // BFCache stellt DOM bereits wieder her; nur fehlende Werte ergänzen.
    restoreFields();
  });
})();
