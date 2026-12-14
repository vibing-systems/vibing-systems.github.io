// Bind the annotated charts and agent schedule to the same deployment.
(() => {
  const one = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const campaigns = [
    {
      target: [
        ['Qwen3.5-397B-A17B', 'Hybrid MoE · MXFP4'],
        ['4 × AMD MI300A', 'One node · ROCm'],
        ['Multi-turn chat', '1–192 sessions'],
      ],
      gain: '2.33×',
      against: 'goodput vs. tuned SGLang',

      slug: 'moe-serving-mi300a',
    },
    {
      target: [
        ['Qwen3.8-27B', 'Hybrid attention · BF16'],
        ['1 × AWS Trainium2', 'Four logical NeuronCores'],
        ['64 concurrent requests', '1k input · 1k output tokens'],
      ],
      gain: '4.4×',
      against: 'throughput vs. the first engine',

      slug: 'qwen38-27b-trainium2',
    },
  ];
  const charts = all('.hc');
  const targets = all('#campaign button[aria-pressed]');
  const dimensions = all('#changes .engine-paths button');
  const orch = one('#orch');
  const slider = one('#progress');
  const toggle = one('#toggle');
  let time = 0,
    playing = false,
    last = 0,
    animation;
  one('.orch').append(one('.controls'));

  function seek(value, follow = true) {
    time = value;
    slider.value = time;
    orch.dispatchEvent(new CustomEvent('campaignseek', { detail: { time, follow } }));
  }
  function tick(now) {
    seek(Math.min(100, time + Math.min(now - last, 80) / 190));
    last = now;
    if (time < 100) animation = requestAnimationFrame(tick);
    else play(false);
  }
  function play(run) {
    cancelAnimationFrame(animation);
    playing = run;
    toggle.textContent = playing ? 'Pause' : 'Play';
    if (!run) return;
    if (time >= 100) seek(-7);
    last = performance.now();
    animation = requestAnimationFrame(tick);
  }
  // Let readers pan the timeline manually without fighting playback.
  one('.orch-scroll').addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && playing) play(false);
  });
  toggle.onclick = () => play(!playing);
  slider.oninput = () => {
    play(false);
    seek(Number(slider.value));
  };
  one('#restart').onclick = () => {
    seek(-7);
    play(true);
  };
  orch.addEventListener('campaignhover', (e) => {
    time = e.detail;
    slider.value = time;
  });
  const startOnView = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        startOnView.disconnect();
        if (time < 0) play(true);
      }
    },
    { threshold: 0.3 },
  );

  // The examples come from independent runs. The masks and code edit illustrate the techniques.
  const repeat = (n, draw) => Array.from({length: n}, (_, i) => draw(i)).join('');
  const cell = (x, y, w, h, cls = '') =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" class="${cls}"/>`;
  const label = (x, y, value, cls = '') => `<text x="${x}" y="${y}" class="${cls}">${value}</text>`;
  const arrow = '<path d="M150 84h28m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.5"/>';
  function attention(x, dense) {
    return repeat(10, row => repeat(12, col => {
      const used = col === 0 || col === row+2 || col === row || col === Math.floor(row/2);
      return used || dense ? cell(x+col*10, 36+row*10, 8, 8, used ? 'keep' : 'masked') : '';
    }));
  }
  const diagrams = {
    mask: () =>
      label(12,21,'Sparse pattern') + label(198,21,'Dense + mask') +
      attention(12, false) + arrow + attention(198, true) +
      cell(12,149,9,9,'keep') + label(28,158,'Selected') +
      cell(198,149,9,9,'masked') + label(214,158,'Masked out'),
    slots: () =>
      repeat(2,i => {
        const x = 10 + i*182;
        return label(x,21,i ? 'Masked write' : 'Indexed copy') +
          repeat(64,j=>cell(x+(j%8)*16,34+Math.floor(j/8)*12,13,9,
            j===26 ? 'write' : i ? 'masked' : '')) +
          label(x,156,i ? '19 ms' : '57 ms',i ? 'fast' : '');
      }) + arrow,
    edit: () => {
      const tokens = ['return', 'x', '*', '3', '+', 'bias', ';'];
      const edges = [9, 81, 116, 151, 186, 221, 286, 325];
      const row = (y, edited) => tokens.map((token, i) => {
        const x = edges[i], width = edges[i+1] - x - 4;
        const replacement = i === 3 && edited;
        const style = replacement ? 'change' : edited ? 'masked' : '';
        return cell(x, y, width, 28, style) +
          `<text x="${x+width/2}" y="${y+19}" class="code" text-anchor="middle">${replacement ? '2' : token}</text>`;
      }).join('');
      return label(9, 19, 'Draft from the original file') + row(29, false) +
        '<path d="M9 63v5h134v-5 M186 63v5h135v-5 M166 62v30m-5-5 5 5 5-5" stroke="currentColor" fill="none"/>' +
        label(10, 86, 'Accept prefix') + label(204, 86, 'Resume draft') +
        row(100, true) + cell(10, 146, 11, 11, 'masked') + label(28, 157, 'Verified') +
        cell(151, 146, 11, 11, 'change') + label(169, 157, 'Generated token');
    },
  };
  const panels = all('#decision article');
  for (const art of all('.experiment-art')) {
    art.innerHTML = `<svg viewBox="0 0 330 170">${diagrams[art.dataset.example]()}</svg>`;
  }
  function explain(i) {
    dimensions.forEach((button, j) => {
      button.setAttribute('aria-pressed', i === j);
      panels[j].setAttribute('aria-hidden', i !== j);
    });
  }

  function select(i, initial = false) {
    const c = campaigns[i];
    targets.forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    charts.forEach((chart, j) => (chart.hidden = j !== i));
    one('#target').innerHTML = c.target
      .map(
        ([name, detail], j) =>
          `<div><dt>${['Model', 'Hardware', 'Workload'][j]}</dt><dd>${name}<span>${detail}</span></dd></div>`,
      )
      .join('');
    one('#finding').innerHTML = `<div><strong>${c.gain}</strong>${c.against}</div>
    <a href="/use-cases/${c.slug}/">Benchmark details ↗</a>
    ${i === 1 ? '<a href="https://github.com/uw-syfi/merlin">Engine code in Merlin ↗</a>' : ''}`;
    all('[data-run]').forEach(panel => {
      panel.hidden = Number(panel.dataset.run) !== i;
    });
    if (!initial) {
      orch.dispatchEvent(new CustomEvent('campaignselect', { detail: i }));
      charts[i].querySelector('[aria-label="Replay animation"]').click();
    }
    play(false);
    orch.parentElement.scrollLeft = 0;
    seek(reduced ? 100 : -7, false);
    if (!reduced) startOnView.observe(one('.orch-scroll'));
  }
  dimensions.forEach((b, i) => (b.onclick = () => explain(i)));
  targets.forEach((b, i) => (b.onclick = () => select(i)));
  select(0, true);
})();
