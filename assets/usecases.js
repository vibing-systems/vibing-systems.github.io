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
  });
  apply(false);
})();
