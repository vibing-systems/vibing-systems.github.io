// Illustrative serving and systems diagrams. Each tour pauses outside the viewport.
(() => {
  const servingArt = document.querySelector('.print');
  if (!servingArt) return;
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');

  // The three illustrations explain individual design changes. Benchmark values
  // come from the linked experiments, not the schematic geometry or timings.
  const deployments = [
    {
      workload: 'Multi-turn chat',
      model: 'Qwen3.5-397B',
      machine: '4 × AMD MI300A',
      slug: 'moe-serving-mi300a',
      result: '9.6% higher goodput',
      initial: 'Separate prefill',
      optimized: 'Shared decode step',
      captions: [
        'A short follow-up arrives while three other chats are generating.',
        'A separate prefill step interrupts all three chats.',
        'The scheduler fits the five new tokens into the next decode step.',
      ],
    },
    {
      workload: 'Code editing',
      model: 'Qwen3-32B',
      machine: '1 × NVIDIA H100',
      slug: 'code-editing-predicted-outputs',
      result: '5.95× as fast as standard vLLM decoding',
      initial: 'Token-by-token decode',
      optimized: 'Predicted-output verifier',
      captions: [
        'A coding agent asks for a small change to an existing file.',
        'The engine regenerates even the lines that stay the same.',
        'The engine checks unchanged text in blocks and generates the edit.',
      ],
    },
    {
      workload: '64 concurrent requests',
      model: 'Qwen3.8-27B',
      machine: '1 × AWS Trainium2',
      slug: 'qwen38-27b-trainium2',
      result: '27% higher throughput',
      initial: 'Transpose KV cache',
      optimized: 'Custom attention kernel',
      captions: [
        'Each decode step reads the keys and values for 64 requests.',
        'Rearranging the cache takes four times as long as computing attention.',
        'A Trainium kernel reads the cache directly, skipping the transpose.',
      ],
    },
  ];
  let scene = 0,
    beat = 0,
    auto = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let servingClock,
    visible = false;
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
  }).observe(servingArt);

  // Geometry represents data dependencies. Sizes and animation timings aren't measurements.
  const blue = 'var(--diagram-signal)',
    amber = 'var(--diagram-prompt)',
    mint = 'var(--diagram-cache)';
  function tiles(x, y, n, columns, dx, dy, color) {
    return repeat(
      n,
      (k) =>
        `<rect x="${x + (k % columns) * dx}" y="${y + Math.floor(k / columns) * dy}" width="${dx - 3}" height="${dy - 3}" rx=".4" fill="${typeof color === 'function' ? color(k) : color}"/>`,
    );
  }
  function link(d, color = blue, delay = 0) {
    return `<path d="${d}" class="pipe" stroke="${color}" fill="none"/>
      <circle r="2.6" fill="${color}" class="flow-dot"><animateMotion dur="1.8s" begin="${delay}s" path="${d}" repeatCount="indefinite"/></circle>`;
  }
  function part(x, y, w, h, inside, stroke = 'var(--edge)') {
    // Inset module faces by 7 px horizontally and 8 px vertically.
    return `<g transform="translate(${x} ${y})" class="engine-part">
      <path d="M7 8H${w - 7}V${h - 8}H7Z" stroke="var(--edge)" fill="var(--surface)"/>
      <path d="M7 16V8H15M${w - 15} ${h - 8}h8v-8" fill="none" stroke="${stroke}"/>
      ${inside}</g>`;
  }
  function stageLabel(x, y, str) {
    return `<text class="stage-label" x="${x}" y="${y}">${str}</text>`;
  }
  function chatEngine(fast) {
    // Three active decodes and a five-token follow-up share a batch after specialization.
    const active = part(
      247,
      78,
      208,
      87,
      text(104, 29, 'Decode queue') +
        repeat(3, (r) => tiles(37, 39 + r * 10, 8 - r, 8, 14, 9, (k) => (k === 7 - r ? blue : 'var(--edge)'))) +
        text(168, 58, '×3', 'lane'),
    );
    const prompt = part(
      499,
      78,
      224,
      87,
      text(112, 29, 'Follow-up · 5 tokens') + tiles(62, 46, 5, 5, 21, 16, amber),
      'var(--warm-edge)',
    );
    const cache = part(
      499,
      192,
      224,
      72,
      text(112, 29, 'Prefix cache') +
        '<g class="cache-read">' +
        tiles(34, 42, 16, 16, 10, 13, (k) => (k < 13 ? mint : 'var(--rail)')) +
        '</g>',
    );
    const batch = part(
      247,
      192,
      208,
      72,
      text(104, 29, 'Batch scheduler') +
        tiles(42, 42, 3, 3, 16, 13, blue) +
        tiles(90, 42, 5, 5, 16, 13, fast ? amber : 'var(--rail)'),
      fast ? blue : 'var(--edge)',
    );
    return (
      active +
      prompt +
      cache +
      batch +
      link('M351 157V200', blue) +
      link('M611 157V200', amber, -0.6) +
      link('M506 227H448', mint, -0.9) +
      (fast ? link('M506 245H448', amber, -0.4) : link('M611 256V303', amber, -0.5)) +
      link(fast ? 'M351 256V279H484V303' : 'M351 256V303', blue, -0.2) +
      (fast
        ? part(
            247,
            295,
            476,
            54,
            text(335, 32, '1 step', 'lane') +
              tiles(117, 20, 3, 3, 21, 17, blue) +
              '<g class="prompt-pack">' +
              tiles(180, 20, 5, 5, 21, 17, amber) +
              '</g>',
            mint,
          )
        : part(247, 295, 208, 54, text(104, 34, 'Decode × 3'), blue) +
          part(499, 295, 224, 54, text(112, 34, 'Prefill × 5'), amber)) +
      (fast ? link('M485 341V398', mint) : line('M351 341V361H611V341M485 361V390', 'wire'))
    );
  }
  function codeEngine(fast) {
    const code = (original) =>
      `<text x="113" y="56" class="code-line" text-anchor="middle">return n + <tspan fill="${original ? amber : mint}">${original ? '1' : '2'}</tspan></text>`;
    return (
      part(247, 78, 226, 85, text(113, 26, 'Original file') + code(true)) +
      part(497, 78, 226, 85, text(113, 26, 'Requested edit') + code(false)) +
      link('M360 155V178H485V199') +
      link('M610 155V178H485V199', amber, -0.8) +
      part(
        247,
        191,
        476,
        81,
        text(238, 25, fast ? 'Verify 16 proposed tokens' : 'Generate one token per step') +
          repeat(
            16,
            (k) =>
              `<g class="verify-token" style="--order:${k}">${tiles(72 + k * 21, 44, 1, 1, 21, 16, k === 9 ? amber : fast ? (k < 9 ? mint : 'var(--edge)') : blue)}</g>`,
          ) +
          (fast ? line('M260 40V61', 'mismatch') : ''),
      ) +
      link(fast ? 'M485 264V284' : 'M485 264V303', fast ? mint : blue) +
      (fast
        ? part(247, 295, 227, 54, text(113, 34, 'Accept prefix'), mint) +
          part(496, 295, 227, 54, text(113, 34, 'Replace mismatch'), amber) +
          line('M361 303V284H609V303M361 341V362H609V341', 'wire')
        : part(247, 295, 476, 54, text(238, 34, 'Autoregressive decode'))) +
      link(fast ? 'M485 362V398' : 'M485 341V398', blue, -0.5)
    );
  }
  function trainiumEngine(fast) {
    const matrix = (transposed) =>
      tiles(38, 38, 24, 8, 16, 10, (k) => ['var(--edge)', blue, mint][transposed ? k % 3 : Math.floor(k / 8)]);
    return (
      part(247, 78, 200, 85, text(100, 24, 'KV cache') + matrix(false)) +
      part(
        523,
        78,
        200,
        85,
        text(100, 24, fast ? 'Native layout' : 'Transpose') + matrix(!fast),
        fast ? mint : amber,
      ) +
      link('M440 120H530', fast ? mint : amber) +
      link('M623 155V183H485V208', blue, -0.4) +
      part(
        247,
        200,
        476,
        69,
        text(238, 27, fast ? 'NKI attention · direct read' : 'Compiled attention') +
          tiles(48, 40, 64, 64, 6, 13, (k) => (k % 8 === 0 ? mint : blue)),
      ) +
      link('M485 261V303', blue, -0.5) +
      part(
        247,
        295,
        476,
        54,
        fast
          ? text(238, 34, 'No separate cache transpose', 'component')
          : text(238, 34, '1 ms transpose + 0.25 ms attention', 'component'),
        fast ? mint : amber,
      ) +
      link('M485 341V398', blue, -0.9)
    );
  }
  function gpuBoard(i) {
    const count = i === 0 ? 4 : 1;
    const die = (x, y, w, h) => `<g transform="translate(${x} ${y})">
      <rect width="${w}" height="${h}" fill="var(--board)" stroke="var(--metal)"/>
      ${tiles(5, 5, 16, 4, (w - 7) / 4, (h - 7) / 4, (k) => (k % 3 ? 'var(--wire)' : 'var(--metal)'))}
      <rect class="die-pulse" width="${w}" height="${h}" fill="${mint}"/>
    </g>`;
    return `<g transform="translate(309 380) matrix(.87 .087 -.42 .60 0 0)">
      <path d="M0 0H422V91H0Z" fill="var(--board)" stroke="var(--metal)" stroke-width="1.5"/>
      <path d="M0 91H422l6 10H6Z" fill="var(--rail)" stroke="var(--metal)"/>
      ${repeat(58, (j) => line(`M${8 + j * 7} 92l4 8`, 'pin'))}
      ${repeat(8, (j) => line(`M6 ${5 + j * 11}h410`, 'pin'))}
      ${
        count === 4
          ? repeat(
              4,
              (j) => `<g transform="translate(${10 + 101 * j} 8)">
         <rect width="96" height="68" fill="var(--surface)" stroke="var(--wire)"/>
         ${die(21, 6, 54, 55)}
         ${repeat(2, (k) => tiles(5 + k * 75, 7, 4, 1, 14, 14, 'var(--wire)'))}
        </g>`,
            )
          : i === 1
            ? die(154, 8, 114, 70) + repeat(2, (j) => tiles(18 + 263 * j, 12, 12, 4, 31, 21, 'var(--wire)'))
            : `<rect x="42" y="6" width="338" height="72" fill="var(--surface)" stroke="var(--metal)"/>` +
              repeat(4, (j) => die(52 + 82 * j, 11, 73, 62))
      }
      ${link('M58 77V84H361V77', mint, -0.6)}
    </g>`;
  }
  function servingScene(i) {
    const s = deployments[i];
    return `<svg viewBox="0 0 740 527" role="img" aria-label="Illustrative request path from load balancer to serving engine. ${s.captions.join(' ')}">
      <defs><pattern id="rack-grid" width="32" height="16" patternUnits="userSpaceOnUse"><path d="M0 0L32 16M0 16L32 0" stroke="var(--rail)" stroke-width=".7" fill="none"/></pattern></defs>
      ${stageLabel(6, 26, 'CLUSTER')}${stageLabel(247, 26, s.model + '  /  ENGINE')}
      ${line('M223 8V509', 'divider')}
      ${text(102, 78, 'Load balancer', 'component')}
      <path d="M14 95H173l16 12v19H30L14 114Z" fill="var(--board)" stroke="var(--metal)"/>
      ${line('M14 95L30 107H189M30 107V126', 'wire')}
      ${repeat(13, (j) => `<rect x="${37 + 11 * j}" y="113" width="6" height="5" fill="${j % 3 ? 'var(--edge)' : blue}"/>`)}
      ${line('M102 126V160H40V226M102 160H164V226', 'wire')}
      ${link('M102 126V226')}
      <path d="M0 243L102 188 209 237V364L102 418 0 360Z" fill="url(#rack-grid)"/>
      ${repeat(3, (j) => `<g transform="translate(${40 + j * 62} 221) scale(1.07)">${rack(-25, 0, false)}${rack(-25, 28, false)}${rack(-25, 56, j === 1)}</g>`)}
      ${text(102, 418, 'Replicas', 'component')}
      ${link(i === 0 ? 'M106 324H218V40H611V86' : 'M106 324H218V52H350V86', i === 0 ? amber : blue, -0.6)}
      <circle r="4" cx="106" cy="324" fill="${blue}"/>
      ${[false, true]
        .map(
          (fast) => `<g class="${fast ? 'specialized' : 'baseline'}">
        ${text(i === 0 ? 445 : 539, 63, fast ? s.optimized : s.initial, 'operation')}
        ${[chatEngine, codeEngine, trainiumEngine][i](fast)}
      </g>`,
        )
        .join('')}
      ${i === 0 ? line('M485 367H346V389M437 367V397M523 367V406M485 367H610V412', 'wire') : ''}
      ${gpuBoard(i)}
      ${text(485, 497, s.machine, 'component')}
    </svg>`;
  }
  function renderBeat() {
    const s = deployments[scene];
    servingArt.dataset.beat = beat;
    servingArt.classList.toggle('paused', !auto);
    servingArt.querySelector('.tour-label').textContent = ['Request', 'Original engine', 'Specialized engine'][
      beat
    ];
    servingArt.querySelector('.tour-workload').textContent = s.workload;
    servingArt.querySelector('.tour-copy').textContent = s.captions[beat];
    const evidence = servingArt.querySelector('.tour-evidence');
    evidence.textContent = s.result + ' ↗';
    evidence.href = '/use-cases/' + s.slug + '/';
    const svg = servingArt.querySelector('svg');
    fitEngine();
    if (auto) svg.unpauseAnimations();
    else svg.pauseAnimations();
  }
  function fitEngine() {
    const svg = servingArt.querySelector('.schematic svg');
    if (!svg) return;
    svg.setAttribute('viewBox', servingArt.clientWidth < 470 ? '229 0 511 527' : '0 0 740 527');
  }
  new ResizeObserver(fitEngine).observe(servingArt);
  function advance() {
    beat = (beat + 1) % 3;
    if (beat === 0) {
      scene = (scene + 1) % deployments.length;
      servingArt.querySelector('.schematic').innerHTML = servingScene(scene);
    }
    renderBeat();
  }
  function animateServing() {
    clearInterval(servingClock);
    const toggle = servingArt.querySelector('.motion');
    toggle.textContent = auto ? 'Ⅱ' : '▶';
    toggle.setAttribute('aria-label', auto ? 'Pause serving animation' : 'Play serving animation');
    renderBeat();
    if (auto)
      servingClock = setInterval(() => {
        if (visible && !document.hidden) advance();
      }, 3500);
  }
  function drawServing() {
    servingArt.removeAttribute('aria-hidden');
    servingArt.innerHTML = `<div class="tour-title"><span class="tour-workload"></span><span class="tour-label">Serving schematic</span><button class="motion"></button><button class="next" aria-label="Next serving step">→</button></div>
      <div class="schematic">${servingScene(scene)}</div>
      <div class="tour-copy"></div><a class="tour-evidence"></a>`;
    servingArt.querySelector('.motion').onclick = () => {
      auto = !auto;
      animateServing();
    };
    servingArt.querySelector('.next').onclick = () => {
      auto = false;
      advance();
      animateServing();
    };
    animateServing();
  }
  const line = (d, cls = 'wire') => `<path d="${d}" class="${cls}" fill="none"/>`;
  const text = (x, y, s, cls = 'component') =>
    `<text x="${x}" y="${y}" class="${cls}" text-anchor="middle">${s}</text>`;
  function rack(x, y, focus) {
    return `<g transform="translate(${x} ${y})" class="cabinet${focus ? ' chosen' : ''}">
      <path d="M0 0l20-10 30 13-20 10Z" fill="var(--rail)"/>
      <path d="M30 13l20-10v78L30 91Z" fill="var(--board)"/>
      <path d="M0 0l30 13v78L0 78Z" fill="var(--surface)"/>
      ${repeat(
        9,
        (j) => `<g transform="translate(0 ${j * 8 + 3})">
        <path d="M3 1l24 10v6L3 7Z" fill="${focus && j === 4 ? 'var(--signal)' : 'var(--surface-2)'}"/>
        <path d="M5 4l14 6" stroke="var(--code-bg)" stroke-width="2"/>
        <circle cx="24" cy="12" r="1.1" stroke="none" fill="${focus ? 'var(--signal)' : 'var(--metal)'}"/>
        <path d="M34 13l12-6" opacity=".5"/></g>`,
      )}
    </g>`;
  }

  drawServing();
})();

(() => {

  const map = document.querySelector('.stack-map svg');
  // Each six-second request visits a different replica and its local session map.
  const routes = map.querySelector('.routes');
  const replicas = map.querySelectorAll('[data-layer="service"] rect');
  routes.innerHTML = Array.from(replicas, (rect, i) => {
    const y = rect.y.baseVal.value + rect.height.baseVal.value / 2;
    const slot = 156 + [2, 6, 4][i] * 13;
    const ingress = `M195 46V62H9V${y}H35`;
    const egress = `M286 ${y}H316V167H348`;
    const visibility = [0, 1, 2, 0].map(active => Number(i === active)).join(';');
    return `<g opacity="${Number(!i)}">
      <animate attributeName="opacity" values="${visibility}" keyTimes="0;0.333333;0.666667;1"
        calcMode="discrete" dur="18s" repeatCount="indefinite"/>
      <path class="replica-route" d="${ingress} M35 ${y-17}h251v34H35Z"/>
      <rect class="focus-slot" x="${slot}" y="${y-7}" width="10" height="14"/>
      <circle r="4.5" class="stack-packet">
        <animateMotion dur="6s" repeatCount="indefinite"
          path="M24 27H116 ${ingress} M${slot+5} ${y}H271 ${egress} M410 189V204V189 M348 167H316V233H147V262 M257 321H315 M147 352V397"/>
      </circle>
    </g>`;
  }).join('');
  const toggle = document.querySelector('.stack-map button');
  let running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let inView = false;
  function syncMap() {
    if (running && inView) map.unpauseAnimations();
    else map.pauseAnimations();
    toggle.textContent = running ? 'Pause' : 'Play';
    toggle.setAttribute('aria-label', toggle.textContent + ' request animation');
  }
  toggle.onclick = () => {
    running = !running;
    syncMap();
  };
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncMap();
  }).observe(map);
  syncMap();
  for (const link of document.querySelectorAll('.stack-studies a')) {
    const layer = map.querySelector('[data-layer="' + link.dataset.layer + '"]');
    for (const event of ['pointerenter', 'pointerleave', 'focus', 'blur']) {
      link.addEventListener(event, () => layer.classList.toggle('highlight', link.matches(':hover, :focus')));
    }
  }
})();
