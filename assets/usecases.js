// Use-case index: tag filters. Tags in one group are OR'ed, groups are AND'ed.
// The selection lives in the URL (?tag=group:value&tag=...), so tag links on case pages land pre-filtered.
(function () {
  const chips = Array.from(document.querySelectorAll('.uc-chip'));
  const cards = Array.from(document.querySelectorAll('.uc-card'));
  const count = document.getElementById('uc-count');
  const empty = document.getElementById('uc-empty');
  const clear = document.getElementById('uc-clear');
  if (!chips.length) return;

  const known = new Set(chips.map((c) => c.dataset.tag));
  let selected = new Set(new URLSearchParams(location.search).getAll('tag').flatMap((t) => t.split(',')).filter((t) => known.has(t)));

  // Move the same filter controls into a modal on narrow screens.
  const filters = document.getElementById('uc-filters');
  const rows = Array.from(filters.querySelectorAll('.uc-frow'));
  const status = filters.querySelector('.uc-fstatus');
  const compact = matchMedia('(max-width: 960px)');
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'uc-open';
  open.setAttribute('aria-haspopup', 'dialog');
  open.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M1 5h4m4 0h8M1 13h8m4 0h4"/><circle cx="7" cy="5" r="2"/><circle cx="11" cy="13" r="2"/></svg>Filters';
  const active = document.createElement('div');
  active.className = 'uc-active';
  const dialog = document.createElement('dialog');
  dialog.className = 'uc-picker';
  dialog.setAttribute('aria-labelledby', 'filter-title');
  dialog.innerHTML = `
    <div class="uc-picker-head">
      <h2 id="filter-title">Filter use cases</h2>
      <button type="button" aria-label="Close filters" autofocus>×</button>
    </div>
    <div class="uc-options"></div>
    <div class="uc-picker-foot">
      <button type="button" class="uc-clear">Clear all</button>
      <button type="button" class="uc-show" aria-live="polite"></button>
    </div>`;
  const options = dialog.querySelector('.uc-options');
  const done = dialog.querySelector('.uc-show');
  const reset = dialog.querySelector('.uc-clear');
  document.body.append(dialog);
  open.onclick = () => dialog.showModal();
  dialog.querySelector('.uc-picker-head button').onclick = done.onclick = () => dialog.close();
  reset.onclick = () => clear.click();

  function layout() {
    if (compact.matches) {
      status.prepend(open);
      filters.append(active);
      options.append(...rows);
    } else {
      dialog.close();
      open.remove();
      active.remove();
      filters.prepend(...rows);
    }
  }
  compact.addEventListener('change', layout);
  layout();

  function apply(push) {
    const byGroup = {};
    selected.forEach((t) => (byGroup[t.split(':')[0]] ||= []).push(t));
    let shown = 0;
    cards.forEach((card) => {
      const tags = new Set(card.dataset.tags.split(' '));
      const ok = Object.values(byGroup).every((any) => any.some((t) => tags.has(t)));
      card.hidden = !ok;
      if (ok) shown++;
    });
    chips.forEach((c) => c.setAttribute('aria-pressed', String(selected.has(c.dataset.tag))));
    count.textContent = selected.size ? `${shown} of ${cards.length} use cases` : `${cards.length} use cases`;
    done.textContent = shown ? `Show ${shown} ${shown === 1 ? 'result' : 'results'}` : 'No matches';
    done.disabled = !shown;
    reset.disabled = !selected.size;
    active.replaceChildren();
    for (const chip of chips.filter(c => selected.has(c.dataset.tag))) {
      const remove = document.createElement('button');
      const label = chip.firstChild.textContent;
      remove.type = 'button';
      remove.textContent = label + ' ×';
      remove.setAttribute('aria-label', 'Remove ' + label);
      remove.onclick = () => {
        chip.click();
        open.focus();
      };
      active.append(remove);
    }
    empty.hidden = shown > 0;
    clear.hidden = selected.size === 0;
    if (push) {
      const q = new URLSearchParams();
      selected.forEach((t) => q.append('tag', t));
      const qs = q.toString();
      history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
    }
  }

  chips.forEach((c) =>
    c.addEventListener('click', () => {
      const t = c.dataset.tag;
      selected.has(t) ? selected.delete(t) : selected.add(t);
      apply(true);
    })
  );
  clear.addEventListener('click', () => {
    selected = new Set();
    apply(true);
    if (compact.matches && !dialog.open) open.focus();
  });
  apply(false);
})();
