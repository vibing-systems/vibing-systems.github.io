const systems = {
  trace: {
    name: 'A · Trace',
    type: 'Inter Tight / IBM Plex Sans',
    idea: 'A compact wordmark with a blue dot over the i. Tight headings leave room for the measurements and the code.',
    rule: 'Use blue for links and the best result, dashed mint for the baseline, and gray for individual runs. Animate the measured curve once, then let readers scrub.',
    mark: '',
  },
  journal: {
    name: 'B · Journal',
    type: 'Source Serif 4 / IBM Plex Sans',
    idea: 'The mark reads like a variable with a subscript. Italic emphasis, fine rules, and plum annotations borrow from a research paper.',
    rule: 'Use serif type for long articles and sans for controls. Keep the chart line fine. Reserve italic for a short phrase or variable.',
    mark: '<text x="0" y="48" fill="currentColor" font-family="Source Serif" font-style="italic" font-size="62" font-weight="600">V</text><text x="37" y="60" fill="currentColor" font-family="Source Serif" font-size="32" font-style="italic" font-weight="650">s</text>',
  },
  relay: {
    name: 'C · Relay',
    type: 'Space Grotesk / IBM Plex Sans',
    idea: 'Two request paths converge into a V. Rounded turns, circular endpoints, and orange highlights repeat in the diagrams and controls.',
    rule: 'Use orange for the active path, teal for the baseline. Show one moving request at a time. Keep text and inactive routes quiet.',
    mark: '<g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10v5q0 5 4 9l16 17q6 6 12 0l16-17q4-4 4-9v-5M21 9v4q0 3 3 6l8 8 8-8q3-3 3-6V9"/></g><circle cx="32" cy="56" r="5" fill="currentColor"/>',
  },
};
const logo = (s) =>
  !s.mark
    ? '<span class="signature">V<span class="letter-i">i</span>beSys</span>'
    : '<svg aria-hidden="true" viewBox="0 0 64 64">' + s.mark + '</svg>VibeSys';
function curve(id) {
  const values = window.VIBESYS_TRAJECTORIES.mi300a.values;
  let best = 0,
    path = 'M1 49';
  const points = [];
  values.forEach((value, i) => {
    const x = 1 + (147 * i) / (values.length - 1),
      y = 49 - value / 50;
    if (value > best) {
      path += 'H' + x + 'V' + y;
      best = value;
    }
    if (i % 4 === 0) points.push('<circle cx="' + x + '" cy="' + y + '" r=".82"/>');
  });
  return `<svg class="curve" viewBox="0 0 152 52" aria-label="Best goodput over 211 runs" role="img">
  <path d="M1 49H151M1 10H151" stroke="var(--line)" />
  <path d="M1 29.78H151" stroke="var(--baseline)" stroke-dasharray="3 3"/>
  <g fill="var(--muted)" opacity=".55">${points.join('')}</g>
  <path d="${path}" fill="none" stroke="var(--accent)" stroke-linejoin="${id === 'relay' ? 'round' : 'miter'}" stroke-width="var(--chart-weight)" vector-effect="non-scaling-stroke"/>
  ${id === 'trace' ? '<rect x="145" y="1" width="6" height="6" fill="var(--accent)"/>' : '<circle cx="148" cy="4" r="3" fill="var(--accent)"/>'}</svg>`;
}
function specimen(id, s, mode) {
  return `<div data-mode="${mode}" data-system="${id}" class="spec">
    <div class="wordmark">${logo(s)}<span class="mode">${mode}</span></div>
    <div class="spec-title">General-purpose systems <em>leave performance on the table.</em></div>
    <div class="sample-row"><span class="action">Try VibeSys →</span><div class="chips">${['ink', 'accent', 'good', 'warm'].map((c) => '<i style="background:var(--' + c + ')"></i>').join('')}</div></div>
    <div class="figure"><div><span>Qwen3.5 · MI300A</span><strong>2.33×</strong><span>vs. tuned SGLang</span></div>${curve(id)}</div>
  </div>`;
}
const $ = (s) => document.querySelector(s);
const boards = $('#boards');
for (const [id, s] of Object.entries(systems)) {
  boards.insertAdjacentHTML(
    'beforeend',
    `<section><div class="summary"><strong>${s.name}</strong><span>${s.type}</span><button data-open="${id}">Try on site →</button></div><p>${s.idea}</p>
  <div class="pair">${specimen(id, s, 'light')}${specimen(id, s, 'dark')}</div>
  <details><summary>Design rules and palette</summary><p>${s.rule} IBM Plex Mono sets labels and measurements. Respect reduced motion throughout.</p></details></section>`,
  );
}
function studio() {
  const frame = $('iframe'),
    design = $('#design'),
    palette = $('#palette'),
    mode = $('#mode'),
    page = $('#page'),
    phone = $('#phone');
  const media = matchMedia('(prefers-color-scheme:dark)');
  design.add(new Option('Preview design…', ''));
  for (const [id, s] of Object.entries(systems)) design.add(new Option(s.name, id));
  document.querySelectorAll('.spec').forEach((el) => {
    const styles = getComputedStyle(el);
    const line = document.createElement('div');
    line.className = 'codes';
    line.textContent =
      el.dataset.mode +
      '  ' +
      ['bg', 'ink', 'accent', 'good', 'warm']
        .map((key) => styles.getPropertyValue('--' + key).trim())
        .join('  ');
    el.closest('section').querySelector('details').append(line);
  });
  function apply() {
    const doc = frame.contentDocument;
    if (!doc || !systems[design.value] || !doc.querySelector('.brand')) return;
    // Trace is the main site. Only prototypes need the comparison stylesheet.
    if (design.value === 'trace') {
      doc.querySelector('#identity')?.remove();
    } else if (!doc.querySelector('#identity')) {
      const link = doc.createElement('link');
      link.id = 'identity';
      link.rel = 'stylesheet';
      link.href = new URL('systems.css', location.href).href;
      doc.head.append(link);
    }
    if (!doc.querySelector('#palettes')) {
      const link = doc.createElement('link');
      link.id = 'palettes';
      link.rel = 'stylesheet';
      link.href = new URL('palettes.css', location.href).href;
      doc.head.append(link);
    }
    doc.documentElement.dataset.palette = design.value === 'trace' ? palette.value : 'default';
    doc.documentElement.dataset.system = design.value;
    doc.documentElement.dataset.mode =
      mode.value === 'system' ? (media.matches ? 'dark' : 'light') : mode.value;
    doc.querySelector('.appearance')?.setAttribute('hidden', '');
    doc.querySelector('.brand').innerHTML = logo(systems[design.value]);
  }
  function view() {
    const live = !!design.value;
    palette.hidden = design.value !== 'trace';
    boards.hidden = live;
    frame.hidden = !live;
    document.body.classList.toggle('live', live);
    $('#compare').setAttribute('aria-pressed', String(!live));
    if (!live) {
      history.replaceState(null, '', location.pathname);
      frame.removeAttribute('src');
      phone.setAttribute('aria-pressed', 'false');
      frame.style.maxWidth = '100%';
      return;
    }
    const url = new URL(location.href);
    url.search = new URLSearchParams({ design: design.value, mode: mode.value, page: page.value });
    if (!palette.hidden) url.searchParams.set('palette', palette.value);
    history.replaceState(null, '', url);
    if (!frame.hasAttribute('src')) frame.src = page.value;
    else apply();
  }
  document.querySelectorAll('[data-open]').forEach(
    (b) =>
      (b.onclick = () => {
        design.value = b.dataset.open;
        view();
      }),
  );
  $('#compare').onclick = () => {
    design.value = '';
    view();
  };
  design.onchange = view;
  palette.onchange = view;
  mode.onchange = () => {
    if (!design.value) design.value = 'trace';
    view();
  };
  page.onchange = () => {
    if (!design.value) design.value = 'trace';
    frame.src = page.value;
    view();
  };
  phone.onclick = () => {
    const small = phone.getAttribute('aria-pressed') !== 'true';
    phone.setAttribute('aria-pressed', String(small));
    frame.style.maxWidth = small ? '390px' : '100%';
    if (!design.value) {
      design.value = 'trace';
      view();
    }
  };
  frame.onload = () => {
    const doc = frame.contentDocument;
    if (!doc) return;
    apply();
    const here = doc.location.pathname + doc.location.hash;
    if ([...page.options].some((o) => o.value === here)) page.value = here;
    doc.querySelectorAll('a[href^="https:"]').forEach((a) => {
      a.target = '_blank';
      a.rel = 'noopener';
    });
  };
  media.addEventListener('change', apply);
  const params = new URLSearchParams(location.search);
  for (const el of [design, mode, page, palette])
    if ([...el.options].some((o) => o.value === params.get(el.id))) el.value = params.get(el.id);
  view();
}
if ($('iframe')) studio();
