// Native HTML versions of the conceptual figures (originals: idea.png, architecture.png, loop.png).
// Usage: <div class="cfig" data-fig="architecture" data-name="VibeSys"><img fallback></div>
// Elements with class "fx" and style="--i:N" light up in turn (CSS: .cf .fx); see style.css.
(function () {
  const I = {
    model: '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="7" r="2"/><circle cx="8" cy="18" r="2"/><circle cx="17" cy="17" r="2"/><path d="M8 6.3l8 .6M6.5 8l1.2 8M10 18h5M17.8 9l-.6 6M7.5 7.5l8 8"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
    chart: '<path d="M4 20h16M7 17v-3M11 17v-6M15 17v-4M19 17V9"/><path d="M5 11l5-4 4 2 6-5"/>',
    code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
    judge: '<circle cx="10.5" cy="10.5" r="6"/><path d="M8 10.5l2 2 3.5-3.5M15 15l5 5"/>',
    gauge: '<path d="M4 17a8 8 0 0116 0"/><path d="M12 17l4-5"/><path d="M7.5 13.5l-1-1M12 10V8.5M16.5 13.5l1-1"/>',
    skills: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    env: '<rect x="3" y="5" width="18" height="12" rx="2"/><circle cx="12" cy="11" r="2.5"/><path d="M8 20h8M7 11h1M16 11h1"/>',
    policy: '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="10" cy="17" r="2"/><circle cx="19" cy="18" r="2"/><path d="M8 6.5l8 1M7 8l2.5 7M12 17h5M17.6 9.8l-6 5.5"/>',
    state: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
    sim: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5l9 5 9-5" opacity=".5"/>',
  };
  const icon = (name, tone) =>
    `<i class="cf-ic t-${tone}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[name]}</svg></i>`;
  const fx = (i) => `fx" style="--i:${i}`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function inputs(items) {
    return `<div class="cf-col cf-input"><div class="cf-label">User input</div>${items
      .map(([ic, tone, title, sub]) => `<div class="cf-card cf-in">${icon(ic, tone)}<div><b>${title}</b><span>${sub}</span></div></div>`)
      .join('')}</div>`;
  }

  function tree(title, lines, i) {
    const body = lines
      .map((l) => (/\/$/.test(l) && !/^[│├└ ]/.test(l) ? `<b>${esc(l)}</b>` : esc(l)))
      .join('\n');
    return `<div class="cf-col cf-output ${fx(i)}"><div class="cf-label">${title}</div><pre class="cf-tree">${body}</pre></div>`;
  }

  function agent(ic, tone, label, i) {
    return `<div class="cf-agent ${fx(i)}">${icon(ic, tone)}<b>${label}</b></div>`;
  }

  // ---------- VibeServe / VibeSys architecture ----------
  function architecture(name) {
    return `
<div class="cf cf-arch" role="group" aria-label="${esc(name)} architecture">
  ${inputs([
    ['model', 'blue', 'Model', 'weights, reference code'],
    ['chip', 'orange', 'Hardware', 'H100, M4 Pro, …'],
    ['chart', 'green', 'Workload', 'benchmark metrics'],
  ])}
  <div class="cf-link" aria-hidden="true"></div>
  <div class="cf-col cf-sys">
    <div class="cf-title">${esc(name)}</div>
    <div class="cf-loop cf-outer"><span class="cf-legend">Outer loop</span>
      <div class="cf-pair">
        <div class="cf-card cf-node ${fx(1)}">${icon('policy', 'blue')}<div><b>Search policy</b><span>design decisions, branch / backtrack</span></div></div>
        <div class="ar ar-l ${fx(0)}" aria-hidden="true"></div>
        <div class="cf-card cf-node ${fx(0)}">${icon('state', 'blue')}<div><b>Search state</b><span>git state, feedback history</span></div></div>
      </div>
    </div>
    <div class="cf-handoff">
      <div class="cf-v ${fx(2)}"><span class="ar ar-d" aria-hidden="true"></span><em>Base commit + task</em></div>
      <div class="cf-v ${fx(6)}"><em>Commit + feedback</em><span class="ar ar-u" aria-hidden="true"></span></div>
    </div>
    <div class="cf-loop cf-inner"><span class="cf-legend">Inner loop</span>
      <div class="cf-agents">
        <div class="cf-err" aria-hidden="true"><span>Error</span></div>
        ${agent('code', 'orange', 'Implementer', 3)}
        <div class="ar ar-r" aria-hidden="true"></div>
        ${agent('judge', 'green', 'Accuracy judge', 4)}
        <div class="ar ar-r" aria-hidden="true"></div>
        ${agent('gauge', 'red', 'Perf. evaluator', 5)}
      </div>
    </div>
    <div class="cf-support">
      <div><span class="ar ar-u sm" aria-hidden="true"></span><div class="cf-card cf-node">${icon('skills', 'orange')}<div><b>Skills library</b><span>serving techniques as Agent Skills</span></div></div></div>
      <div><span class="ar ar-ud sm" aria-hidden="true"></span><div class="cf-card cf-node">${icon('env', 'blue')}<div><b>Execution env.</b><span>target hardware, profilers</span></div></div></div>
    </div>
  </div>
  <div class="cf-link" aria-hidden="true"></div>
  ${tree('Bespoke serving system', ['serving_system/', '├─ api_server.py', '├─ scheduler.py', '├─ router.py', '├─ cache.py', '├─ model.py', '└─ backend.py', 'tests/', '├─ test_accuracy.py', '└─ test_router.py', 'bench/', '├─ microbench.py', '├─ latency.csv', '└─ tpt.csv'], 7)}
</div>`;
  }

  // ---------- ServingStudio + VibeSys loop (Trainium post) ----------
  function loop() {
    return `
<div class="cf cf-ss" role="group" aria-label="ServingStudio agent and VibeSys loop">
  ${inputs([
    ['model', 'blue', 'Model', 'Flash-Next, seed engine'],
    ['chip', 'orange', 'Hardware', 'trn2.48xlarge'],
    ['chart', 'green', 'Workload', '8k/1k burst, throughput'],
  ])}
  <div class="cf-link" aria-hidden="true"></div>
  <div class="cf-col cf-studio">
    <div class="cf-title">${icon('sim', 'violet')}ServingStudio agent</div>
    <div class="cf-loop cf-tick ${fx(0)}"><span class="cf-legend">Tick</span>
      <div class="cf-step"><b>ServingStudio sim</b><span>what-if counterfactuals, cost analyzer</span></div>
      <div class="cf-step"><b>Attribution &amp; probes</b><span>timelines, profiles on trn2</span></div>
    </div>
    <div class="cf-loop cf-probe"><span class="cf-legend">Probe</span>
      <div class="cf-step ${fx(7)}"><b>Protected evaluator</b><span>numeric seam, live guard, measurement vs. baseline</span></div>
      <div class="cf-step ${fx(7)}"><b>Decision</b><span>frozen rule: retain / reject</span></div>
    </div>
  </div>
  <div class="cf-bridge">
    <div class="cf-b ${fx(1)}"><b>Frozen handoff</b><span class="ar ar-r" aria-hidden="true"></span><span>one hypothesis, allowed files, gates, decision rule</span></div>
    <div class="cf-b ${fx(6)}"><b>Candidate commit</b><span class="ar ar-l" aria-hidden="true"></span><span>+ evidence: timings, profiles, bit-compares</span></div>
  </div>
  <div class="cf-col cf-sys">
    <div class="cf-title">VibeSys</div>
    <div class="cf-loop cf-outer"><span class="cf-legend">Outer loop</span>
      <div class="cf-pair">
        <div class="cf-card cf-node ${fx(2)}">${icon('policy', 'blue')}<div><b>Search policy</b><span>plan, branch, backtrack</span></div></div>
        <div class="ar ar-l" aria-hidden="true"></div>
        <div class="cf-card cf-node">${icon('state', 'blue')}<div><b>Search state</b><span>git state, feedback</span></div></div>
      </div>
    </div>
    <div class="cf-handoff">
      <div class="cf-v ${fx(2)}"><span class="ar ar-d" aria-hidden="true"></span><em>Base commit + task</em></div>
      <div class="cf-v ${fx(6)}"><em>Commit + feedback</em><span class="ar ar-u" aria-hidden="true"></span></div>
    </div>
    <div class="cf-loop cf-inner"><span class="cf-legend">Inner loop</span>
      <div class="cf-agents">
        ${agent('code', 'orange', 'Implementer', 3)}
        <div class="ar ar-r" aria-hidden="true"></div>
        ${agent('judge', 'green', 'Judge', 4)}
        <div class="ar ar-r" aria-hidden="true"></div>
        ${agent('gauge', 'red', 'Profiler', 5)}
      </div>
    </div>
    <div class="cf-support">
      <div><span class="ar ar-u sm" aria-hidden="true"></span><div class="cf-card cf-node">${icon('skills', 'orange')}<div><b>Skills</b><span>NKI skills, Trainium refs</span></div></div></div>
      <div><span class="ar ar-ud sm" aria-hidden="true"></span><div class="cf-card cf-node">${icon('env', 'blue')}<div><b>Exec. env.</b><span>trn2, TorchNeuron, compile caches</span></div></div></div>
    </div>
  </div>
  <div class="cf-link" aria-hidden="true"></div>
  ${tree('Bespoke serving engine', ['flashnext/neuron/', '├─ engine/', '│  ├─ engine.py', '│  └─ serve.py', '└─ ops/', '   ├─ gdn.py', '   ├─ moe.py', '   ├─ moe_active_nki.py', '   └─ qsa.py', 'flashnext/service/', '├─ scheduler.py', '└─ frontend.py'], 7)}
  <div class="cf-ret ${fx(7)}" aria-hidden="true"><i class="r-a"></i><i class="r-b"><span>retained engine → next round's baseline</span></i><i class="r-c"></i></div>
</div>`;
  }

  // ---------- Generic serving vs. bespoke systems (VibeServe Fig. 1) ----------
  function idea(name) {
    const W = { A: ['α', 'w1'], B: ['β', 'w2'], C: ['γ', 'w3'], D: ['δ', 'w4'], E: ['ε', 'w5'] };
    const groups = [['X', 'ABCE'], ['Y', 'ACE'], ['Z', 'BDE']];
    let k = 0;
    const cols = [];
    groups.forEach(([hw, ws], g) => {
      if (g) cols.push('<div class="gap"></div>');
      cols.push(`<div class="grp" style="--n:${ws.length}">${[...ws].map((w) => `<div class="wk ${W[w][1]}"><b>${w}</b><span>${W[w][0]}</span></div>`).join('')}</div>`);
    });
    const sys = [];
    groups.forEach(([hw, ws], g) => {
      if (g) sys.push('<div class="gap"></div>');
      sys.push(`<div class="grp" style="--n:${ws.length}">${[...ws].map((w) => `<div class="bs ${W[w][1]} gen" style="--i:${k++}">(${w},${W[w][0]},${hw})</div>`).join('')}</div>`);
    });
    const hws = groups.map(([hw], g) => (g ? '<div class="gap"></div>' : '') + `<div class="hw">HW ${hw}</div>`).join('');
    return `
<div class="cf cf-idea" role="group" aria-label="Generic serving versus one bespoke system per target">
  <div class="ip ip-generic">
    <div class="ip-head"><div><h4>Generic serving today</h4><p>Generic runtimes cover common cases.</p></div></div>
    <div class="ip-lab">Workload + model</div>
    <div class="ip-wk5">${Object.entries(W).map(([w, [m, c]]) => `<div class="wk ${c}"><b>Workload ${w}</b><span>Model ${m}</span></div>`).join('')}</div>
    <div class="ip-lab">Serving system</div>
    <div class="ip-generic-box">Generic framework</div>
    <div class="ip-lab">Hardware</div>
    <div class="ip-hw3"><div class="hw">HW X</div><div class="hw">HW Y</div><div class="hw">HW Z</div></div>
  </div>
  <div class="ip ip-bespoke">
    <div class="ip-head"><div><h4>${esc(name)}'s approach</h4><p>One bespoke serving system per (workload, model, hardware) target.</p></div>
      <div class="ip-badge"><b>${esc(name)}</b><i class="o fx" style="--i:0"></i><i class="n fx" style="--i:4"></i><em>generates ↓</em></div></div>
    <div class="ip-lab">Workload + model</div>
    <div class="ip-row">${cols.join('')}</div>
    <div class="ip-lab ip-accent">Bespoke serving systems</div>
    <div class="ip-row ip-sys">${sys.join('')}</div>
    <div class="ip-lab">Hardware</div>
    <div class="ip-row ip-hwrow">${hws}</div>
  </div>
</div>`;
  }

  const FIGS = { architecture, loop, idea };
  document.querySelectorAll('.cfig[data-fig]').forEach((host) => {
    const f = FIGS[host.dataset.fig];
    if (!f) return;
    host.innerHTML = f(host.dataset.name || (host.dataset.fig === 'loop' ? 'VibeSys' : 'VibeServe'));
    host.classList.add('cfig-ready');
    if (/[?&]hc=/.test(location.search)) host.classList.add('cf-static');
  });
})();
