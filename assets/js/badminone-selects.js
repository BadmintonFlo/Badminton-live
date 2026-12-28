/* BadminOne: native select controls are mirrored by accessible, dark themed menus. */
(() => {
  const enhance = (select) => {
    if (select.dataset.boEnhanced === '1') return;
    select.dataset.boEnhanced = '1';
    const wrap = document.createElement('div');
    wrap.className = 'bo-select';
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add('bo-select-native');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'bo-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    const value = document.createElement('span');
    value.className = 'bo-select-value';
    const arrow = document.createElement('span');
    arrow.className = 'bo-select-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '⌄';
    trigger.append(value, arrow);

    const menu = document.createElement('div');
    menu.className = 'bo-select-menu';
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;
    wrap.append(trigger, menu);

    const selectedLabel = () => select.selectedOptions[0]?.textContent?.trim() || 'Bitte auswählen';
    const close = () => { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); wrap.classList.remove('is-open'); };
    const render = () => {
      value.textContent = selectedLabel();
      menu.replaceChildren();
      [...select.options].forEach((option) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'bo-select-option' + (option.selected ? ' is-selected' : '');
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(option.selected));
        item.disabled = option.disabled;
        const label = document.createElement('span');
        label.textContent = option.textContent.trim();
        const mark = document.createElement('span');
        mark.className = 'bo-select-check';
        mark.textContent = option.selected ? '✓' : '';
        item.append(label, mark);
        item.addEventListener('click', () => {
          select.value = option.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          render(); close(); trigger.focus();
        });
        menu.appendChild(item);
      });
    };
    trigger.addEventListener('click', () => {
      const opening = menu.hidden;
      document.querySelectorAll('.bo-select-menu:not([hidden])').forEach(el => {
        el.hidden = true;
        const t = el.parentElement?.querySelector('.bo-select-trigger');
        if (t) t.setAttribute('aria-expanded', 'false');
        el.parentElement?.classList.remove('is-open');
      });
      menu.hidden = !opening;
      trigger.setAttribute('aria-expanded', String(opening));
      wrap.classList.toggle('is-open', opening);
      if (opening) {
        const chosen = menu.querySelector('.is-selected');
        if (chosen) chosen.scrollIntoView({ block: 'nearest' });
      }
    });
    select.addEventListener('change', render);
    new MutationObserver(render).observe(select, { childList: true, subtree: true, characterData: true, attributes: true });
    document.addEventListener('click', event => { if (!wrap.contains(event.target)) close(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    render();
  };
  const init = () => {
    document.querySelectorAll('.stats-page select').forEach(enhance);
    const observer = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType !== 1) return;
      if (node.matches?.('.stats-page select')) enhance(node);
      node.querySelectorAll?.('.stats-page select').forEach(enhance);
    })));
    observer.observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
