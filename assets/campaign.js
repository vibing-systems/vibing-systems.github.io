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
      against: 'the goodput of ported and tuned SGLang',

      slug: 'moe-serving-mi300a',
      deployment: 'Qwen3.5 on MI300A',
      examples: [
        [
          150,
          'Which conversations should stay in memory?',
          'Resuming a chat requires the KV cache and a 47 MiB snapshot of Qwen’s recurrent state. The agents changed which snapshots to evict.',
          'State saved at a conversation boundary',
          'Attention layers · grows with context',
          ['KV₁', 'KV₂', 'KV₃', 'KV₄'],
          'Recurrent layers · fixed per snapshot',
          ['+DeltaNet state · ≈47 MiB'],
        ],
        [
          31,
          'Combining results across four GPUs',
          'Each GPU reads the other three partial results and computes the sum locally in one step.',
          'All-reduce · example values',
          'Each GPU starts with a partial sum',
          ['GPU 0 · 3', 'GPU 1 · 1', 'GPU 2 · 4', 'GPU 3 · 2'],
          'Each GPU gets 3 + 1 + 4 + 2',
          ['+10', '+10', '+10', '+10'],
        ],
        [
          76,
          'Can a follow-up fit in the next decode step?',
          'A follow-up often adds just five tokens. Processing them alongside other chats’ decode steps raised goodput by 9.6%.',
          'Chat scheduling · illustrative steps',
          'Separate step for the new prompt',
          ['Decode', '-5 new tokens', 'Decode'],
          'Other chats keep generating',
          ['+Decode + 5 tokens', 'Decode', ''],
        ],
      ],
    },
    {
      target: [
        ['Qwen3.8-27B', 'Hybrid attention · BF16'],
        ['1 × AWS Trainium2', 'Four logical NeuronCores'],
        ['64 concurrent requests', '1k input · 1k output tokens'],
      ],
      gain: '4.4×',
      against: 'the throughput of the first working engine',

      slug: 'qwen38-27b-trainium2',
      deployment: 'Qwen3.8 on Trainium2',
      examples: [
        [
          13,
          'Updating the recurrent state',
          'An early kernel changed one token and failed review. By round 13, the faster kernel matched the reference bit for bit.',
          'State traffic per layer group · GB, approximate',
          'About 1.1 GB moved',
          ['0.28', '0.28', '0.28', '0.28'],
          'Approximate minimum · one quarter',
          ['+≈0.28 GB', '', '', ''],
        ],
        [
          14,
          'The transpose took longer than attention',
          'A custom Trainium kernel skipped the KV cache transpose, raising throughput by 27%.',
          'Original attention step · each block is 0.25 ms',
          'Rearrange the cache · 1 ms',
          ['-0.25', '-0.25', '-0.25', '-0.25'],
          'Compute attention · 0.25 ms',
          ['+0.25', '', '', ''],
        ],
        [
          3,
          'Why check all 64 slots?',
          'On Trainium2, masking 64 slots took a third as long as copying one by index.',
          'State update time per prefill layer group',
          'Copy one indexed slot · 57 ms',
          ['-19 ms', '-19 ms', '-19 ms'],
          'Mask all 64 slots · 19 ms',
          ['+19 ms', '', ''],
        ],
      ],
    },
  ];
  const charts = all('.hc');
  const targets = all('#campaign button[aria-pressed]');
  const dimensions = all('#changes .switch button');
  const orch = one('#orch');
  const slider = one('#progress');
  const toggle = one('#toggle');
  let selected = 0,
    dimension = 2,
    time = 0,
    playing = false,
    last = 0,
    animation;
  one('.orch').append(one('.controls'));

  function seek(value) {
    time = value;
    slider.value = time;
    orch.dispatchEvent(new CustomEvent('campaignseek', { detail: time }));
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

  function track(items) {
    return (
      '<div class="track">' +
      items
        .map((item) => {
          const type = item.startsWith('+') ? 'new' : item.startsWith('-') ? 'slow' : '';
          return item
            ? `<span class="${type}">${item.slice(type ? 1 : 0)}</span>`
            : '<span style="visibility:hidden"></span>';
        })
        .join('') +
      '</div>'
    );
  }
  function explain(i) {
    dimension = i;
    dimensions.forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    const [run, title, copy, caption, before, first, after, second] = campaigns[selected].examples[i];
    one('#decision').innerHTML =
      `<div class="diagram"><small>${caption}</small><hr>${before}${track(first)}${after}${track(second)}</div>
    <div><h3>${title}</h3><p>${copy}</p><button>See ${selected ? 'round' : 'run'} ${run} on the chart ↑</button></div>`;
    one('#decision button').onclick = () => {
      const range = charts[selected].querySelector('input');
      range.value = run;
      range.dispatchEvent(new Event('input'));
      range.focus({ preventScroll: true });
      charts[selected].scrollIntoView({ block: 'center' });
    };
  }
  function select(i, initial = false) {
    selected = i;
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
    <a href="/use-cases/${c.slug}/">Benchmark details ↗</a>`;
    all('[data-deployment]').forEach((label) => (label.textContent = c.deployment));
    if (!initial) {
      orch.dispatchEvent(new CustomEvent('campaignselect', { detail: i }));
      charts[i].querySelector('[aria-label="Replay animation"]').click();
    }
    play(false);
    seek(reduced ? 100 : -7);
    if (!reduced) startOnView.observe(orch);
    explain(dimension);
  }
  dimensions.forEach((b, i) => (b.onclick = () => explain(i)));
  targets.forEach((b, i) => (b.onclick = () => select(i)));
  select(0, true);
})();
