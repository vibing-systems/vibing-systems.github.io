// VibeSys site interactions: hero campaign timeline, tabs, copy buttons.
(function () {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Hero: one optimization campaign per example target ----------
  // Illustrative: the timings and phase widths are made up and are not from real runs. The layout
  // follows Figure 2 of the megakernel post. The lead agent never edits code: it spawns subagents,
  // glues accepted parts, sends them to a judge, and promotes. Each promotion shortens the
  // system's phases.
  // tree: "+" marks files the agents added, "~" files they changed.
  // phases: [name, share of the first version's time]. r1: three parts, all accepted.
  // r2: [accepted, accepted, parked]. A part is [label, index of the phase it speeds up].
  const CASES = [
    {
      label: 'MI300A',
      task: 'qwen35-397b-chat',
      system: 'Qwen3.5-397B-A17B, from a PyTorch baseline',
      workload: 'Multi-turn chat under a latency SLO',
      hw: '4× AMD MI300A',
      tree: ['engine/', '├─ server.py', '├─ scheduler.py', '├─ prefix_cache.py +', '├─ moe_kernels/ +', '└─ mtp_spec_decode.py +'],
      metric: '2.33×',
      metricLabel: 'goodput vs. tuned SGLang',
      phases: [['prefill', 20], ['attention', 24], ['MoE', 30], ['all-reduce', 17], ['host', 9]],
      r1: [['fused MoE kernels', 2], ['paged attention', 1], ['prefix cache', 0]],
      r2: [['overlap comms', 3], ['trim host work', 4], ['bigger graphs', 1]],
    },
    {
      label: 'Trainium2',
      task: 'qwen38-27b-trn2',
      system: 'Qwen3.8-27B, from basic PyTorch',
      workload: 'Serving throughput',
      hw: '1× AWS Trainium2',
      tree: ['engine/', '├─ server.py', '├─ model.py', '├─ kv_cache.py', '├─ nki_kernels/ +', '└─ graphs.py +'],
      metric: '4.4×',
      metricLabel: '195 → 861 tok/s',
      phases: [['attention', 26], ['MLP', 34], ['KV cache', 14], ['host', 18], ['sample', 8]],
      r1: [['NKI matmuls', 1], ['NKI attention', 0], ['KV layout', 2]],
      r2: [['static graphs', 3], ['fused sampling', 4], ['fp8 weights', 1]],
    },
    {
      label: 'H100',
      task: 'qwen3-32b-code-edit',
      system: 'Qwen3-32B, from scratch',
      workload: 'Code edits with predicted outputs',
      hw: '1× NVIDIA H100',
      tree: ['serving_system/', '├─ api_server.py', '├─ scheduler.py', '├─ predicted_verifier.py +', '├─ cache.py', '└─ model.py'],
      metric: '5.95×',
      metricLabel: "vs. vLLM's standard decoding",
      phases: [['prefill', 14], ['decode', 52], ['verify', 12], ['schedule', 14], ['detok', 8]],
      r1: [['predicted drafts', 1], ['chunked prefill', 0], ['batched verify', 2]],
      r2: [['CUDA graphs', 3], ['stream detok', 4], ['tree drafts', 1]],
    },
    {
      label: 'MacBook',
      task: 'show-o2-macbook',
      system: 'Show-o2 1.5B, from scratch',
      workload: '432×432 text-to-image',
      hw: 'MacBook Pro (M3 Pro)',
      tree: ['serving_system/', '├─ api_server.py', '├─ body.py', '├─ diffusion_head.py', '├─ tokenizer.py', '└─ mlx_backend.py +'],
      metric: '6.27×',
      metricLabel: 'vs. PyTorch-MPS baseline',
      phases: [['text enc', 10], ['transformer', 46], ['diffusion', 22], ['VAE', 12], ['host', 10]],
      r1: [['MLX transformer', 1], ['fused diff. head', 2], ['fp16 VAE', 3]],
      r2: [['mx.compile', 4], ['cached prompts', 0], ['int4 weights', 1]],
    },
    {
      label: 'CPU queue',
      task: 'mpmc-queue',
      system: 'MPMC queue, naive Rust seed',
      workload: 'Throughput + FIFO correctness',
      hw: 'Multi-core CPU',
      tree: ['queue-rs/', '├─ src/lib.rs ~', '└─ queue-candidate.so', 'benches/', '└─ mpmc_bench.rs', ''],
      metric: '2.77×',
      metricLabel: "vs. oneTBB's concurrent_queue",
      phases: [['enqueue', 16], ['dequeue', 16], ['CAS retry', 28], ['cache miss', 30], ['alloc', 10]],
      r1: [['padded slots', 3], ['ticket counters', 2], ['batched alloc', 4]],
      r2: [['pad head/tail', 0], ['backoff tuning', 1], ['free list', 4]],
    },
  ];

  // The campaign. Time runs 0..100; negative time is the command being typed.
  // Lanes: 0 profiler, 1-3 workers, 4 combiner, 5 judge.
  // [lane, start, end, part, outcome]. part: 'v1', 'map', 'remap', 'glue', 'judge', or 'r1.i' / 'r2.i'.
  const SCHED = [
    [1, 2, 11, 'v1', 'ok'],
    [0, 13, 21, 'map'],
    [1, 23, 42, 'r1.0', 'ok'],
    [2, 23.9, 39, 'r1.1', 'ok'],
    [3, 24.8, 46, 'r1.2', 'ok'],
    [4, 48, 55, 'glue', 'ok'],
    [5, 57, 64, 'judge', 'ok'],
    [0, 65.5, 72.5, 'remap'],
    [1, 73, 87, 'r2.2', 'park'],
    [2, 73.9, 86, 'r2.0', 'ok'],
    [3, 74.8, 89, 'r2.1', 'ok'],
    [4, 90, 94, 'glue', 'ok'],
    [5, 94.8, 98, 'judge', 'ok'],
  ];
  const T_V1 = 11, T_MAP = 21, PROMOS = [64, 98], TWEEN = 2;
  const PILLS = [
    [2, 'build v1'], [13, 'map the time'], [23, 'assign parts'], [48, 'glue accepted parts'],
    [57, 'send to judge'], [64, 'promote', 'go'], [73, 'assign parts'], [87, 'park'], [98, 'promote', 'final'],
  ];
  const ROLE = ['prof', 'work', 'work', 'work', 'merge', 'judge'];
  const LANE_NAMES = ['profiler', 'worker', 'worker', 'worker', 'combiner', 'judge'];
  const EVENTS = [
    [-99, 'You run one command. From there, the lead agent plans the work and decides what to keep. It never edits code.'],
    [2, 'A worker builds the first working version from your starting point.'],
    [13, 'A profiler measures where the time goes, phase by phase.'],
    [23, 'The lead splits the work. Each worker speeds up one phase in its own git worktree.'],
    [48, 'A combiner glues the accepted parts onto the current best.'],
    [57, 'A judge that did not write the code reviews the diff and the measurements.'],
    [64, 'Promoted: the result branch gets faster. The profiler maps the new bottlenecks.'],
    [73, 'The next round starts from the new best.'],
    [87, 'One part misses its predicted gain, so the lead parks it for later.'],
    [90, 'The two accepted parts are glued and judged again.'],
    [98, 'Promoted again. Real runs keep going like this for hundreds of rounds.'],
  ];

  const field = (name) => document.querySelectorAll(`[data-field="${name}"]`);
  const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  function renderTree(lines) {
    return lines
      .map((line) => {
        const safe = escapeHtml(line);
        if (/[+~]$/.test(line)) return `<span class="new">${safe}</span>`;
        if (/\/$/.test(line) && !/^[├└│]/.test(line)) return `<span class="dir">${safe}</span>`;
        return safe;
      })
      .join('\n');
  }

  // Phase widths after each promotion, scaled so the end-to-end speedup reaches the case's metric.
  function phaseWidths(c) {
    const base = c.phases.map((p) => p[1]);
    const total0 = sum(base);
    const M = parseFloat(c.metric);
    const shrink = (w, parts, target) => {
      const idx = new Set(parts.map((p) => p[1]));
      const inside = sum(w.filter((_, i) => idx.has(i)));
      const f = (target - (sum(w) - inside)) / inside;
      let next = w.map((v, i) => (idx.has(i) ? v * Math.max(f, 0.15) : v));
      if (f < 0.15) { const k = target / sum(next); next = next.map((v) => v * k); }
      return next;
    };
    const w1 = shrink(base, c.r1, total0 / Math.pow(M, 0.6));
    const w2 = shrink(w1, c.r2.slice(0, 2), total0 / M);
    return [base, w1, w2];
  }

  const orch = document.getElementById('orch');
  const dotsHost = document.querySelector('.case-dots');
  const fades = document.querySelectorAll('.loop .fade');
  const caption = document.getElementById('orch-caption');
  const cmdTask = document.getElementById('orch-cmd-text');
  const cmdBox = document.querySelector('.orch-cmd');
  const outMetric = document.querySelector('.out-metric');

  if (orch && dotsHost) {
    const NS = 'http://www.w3.org/2000/svg';
    const W = 900, L = 124, R = 8, PW = W - L - R;
    const X = (t) => L + (Math.max(0, Math.min(100, t)) / 100) * PW;
    const SYS = { y: 8, h: 30, w: PW * 0.6 };
    const PILL_H = 17, PILL_ROWS = [86, 63];
    const LEAD_Y = 117;
    const LANE0 = 162, PITCH = 22, BAR_H = 16;
    const laneY = (i) => LANE0 + i * PITCH;
    const H = laneY(5) + BAR_H + 22;
    const CH = 6; // width of one 10px IBM Plex Mono character
    orch.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const el = (tag, attrs, parent) => {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      (parent || orch).appendChild(e);
      return e;
    };
    const text = (x, y, str, attrs, parent) => {
      const t = el('text', { x, y, ...attrs }, parent);
      t.textContent = str;
      return t;
    };

    // Draws the campaign for one case; returns render(t).
    function build(c) {
      orch.replaceChildren();
      const widths = phaseWidths(c);
      const scale = SYS.w / sum(widths[0]);
      const partOf = (key) => {
        const m = /^r([12])\.(\d)$/.exec(key || '');
        return m ? c[`r${m[1]}`][+m[2]] : null;
      };
      const labelOf = { v1: 'build v1', map: 'profile', remap: 'profile', glue: 'glue', judge: '' };

      // ----- Left labels
      text(L - 12, SYS.y + 13, 'the system', { 'text-anchor': 'end', class: 'row-lab strong' });
      text(L - 12, SYS.y + 27, 'time per step', { 'text-anchor': 'end', class: 'row-sub' });
      text(L - 12, LEAD_Y + 4, 'lead agent', { 'text-anchor': 'end', class: 'row-lab strong' });
      text(L - 12, LEAD_Y + 18, 'your session', { 'text-anchor': 'end', class: 'row-sub' });
      text(L - 12, LANE0 - 11, 'subagents', { 'text-anchor': 'end', class: 'row-lab strong' });
      LANE_NAMES.forEach((name, i) => {
        const y = laneY(i) + BAR_H / 2;
        text(L - 12, y + 3.5, name, { 'text-anchor': 'end', class: 'row-lab' });
        el('circle', { cx: L - 12 - name.length * 6.3 - 8, cy: y, r: 3.5, class: `dot r-${ROLE[i]}` });
        el('rect', { x: L, y: laneY(i), width: PW, height: BAR_H, rx: 3, class: 'lane' });
      });
      text(L + PW, H - 6, 'time →', { class: 'axis-lab', 'text-anchor': 'end' });

      // ----- The system: one step's time, split by phase
      const sysG = el('g', { class: 'sys' });
      const ghost = el('rect', { x: L, y: SYS.y, width: SYS.w, height: SYS.h, rx: 3, class: 'sys-ghost' }, sysG);
      const ghostText = text(L + 10, SYS.y + 19, 'not built yet', { class: 'sys-ghost-text' }, sysG);
      const whole = el('g', {}, sysG);
      const wholeRect = el('rect', { x: L, y: SYS.y, width: SYS.w, height: SYS.h, rx: 2, class: 'seg seg-v1' }, whole);
      text(L + 10, SYS.y + 19, 'first working version', { class: 'seg-lab' }, whole);
      const segs = c.phases.map(([name], i) => {
        const g = el('g', { class: `seg-g p${i}` }, sysG);
        const r = el('rect', { y: SYS.y, height: SYS.h, class: 'seg' }, g);
        const t = text(0, SYS.y + 19, name, { class: 'seg-lab' }, g);
        return { g, r, t, name };
      });
      const speedT = text(0, SYS.y + 20, '', { class: 'sys-speed' }, sysG);
      const speedSub = text(0, SYS.y + 20, '', { class: 'sys-speed-sub' }, sysG);
      const sysCap = text(L, SYS.y + SYS.h + 15, 'time for one step →', { class: 'axis-lab' });

      // ----- Revealed progressively behind the playhead
      const clip = el('clipPath', { id: 'orch-clip' }, el('defs', {}));
      const clipRect = el('rect', { x: 0, y: 0, width: L, height: H }, clip);
      const live = el('g', { 'clip-path': 'url(#orch-clip)' });

      el('line', { x1: X(0), x2: X(100), y1: LEAD_Y, y2: LEAD_Y, class: 'lead-line' }, live);

      const ticks = new Set();
      const bars = SCHED.map(([lane, s, e, key, outcome]) => {
        const y = laneY(lane);
        const part = partOf(key);
        const label = part ? part[0] : labelOf[key];
        el('line', { x1: X(s), x2: X(s), y1: LEAD_Y, y2: y, class: 'link' }, live);
        if (!PROMOS.includes(e)) el('line', { x1: X(e), x2: X(e), y1: LEAD_Y, y2: y, class: 'link' }, live);
        ticks.add(s);
        if (!PROMOS.includes(e)) ticks.add(e);
        const g = el('g', { class: `bar r-${ROLE[lane]}` }, live);
        const w = X(e) - X(s);
        el('rect', { x: X(s) + 0.75, y: y + 0.75, width: w - 1.5, height: BAR_H - 1.5, rx: 3 }, g);
        // Fit the label inside the bar, before its badge; shorten it with an ellipsis if needed.
        const fit = Math.floor((w - (outcome ? 9 : 4) - 5) / CH);
        if (label && fit >= 4) text(X(s) + 5, y + 11.5, label.length <= fit ? label : `${label.slice(0, fit - 1)}…`, {}, g);
        return { s, e, g, phase: part ? part[1] : null, key };
      });
      ticks.forEach((t) => el('circle', { cx: X(t), cy: LEAD_Y, r: 3.2, class: 'lead-tick' }, live));

      // Promotions: the judge's pass goes straight up to the lead.
      PROMOS.forEach((t) => {
        const jy = laneY(5) + BAR_H / 2;
        el('line', { x1: X(t), x2: X(t), y1: jy - 8, y2: LEAD_Y + 12, class: 'promo-line' }, live);
        el('path', { d: `M${X(t) - 4},${LEAD_Y + 15} L${X(t)},${LEAD_Y + 9} L${X(t) + 4},${LEAD_Y + 15} Z`, class: 'promo-head' }, live);
      });

      // ----- Popped in when their moment arrives
      const badges = SCHED.filter((b) => b[4]).map(([lane, , e, , outcome]) => {
        const g = el('g', { class: `badge ${outcome}` });
        const cx = X(e), cy = laneY(lane) + BAR_H / 2;
        g.style.transformOrigin = `${cx}px ${cy}px`;
        el('circle', { cx, cy, r: 6.5 }, g);
        if (outcome === 'ok') el('path', { d: `M${cx - 3},${cy + 0.2} l2,2 l4,-4.2`, class: 'mark' }, g);
        else el('path', { d: `M${cx - 1.6},${cy - 3} v6 M${cx + 1.6},${cy - 3} v6`, class: 'mark' }, g);
        return { t: e, g };
      });
      const promos = PROMOS.map((t) => {
        const g = el('g', { class: 'promo' });
        g.style.transformOrigin = `${X(t)}px ${LEAD_Y}px`;
        el('circle', { cx: X(t), cy: LEAD_Y, r: 7.5 }, g);
        el('path', { d: `M${X(t)},${LEAD_Y + 4} V${LEAD_Y - 3.5} M${X(t) - 3},${LEAD_Y - 0.8} L${X(t)},${LEAD_Y - 3.8} L${X(t) + 3},${LEAD_Y - 0.8}`, class: 'mark' }, g);
        return { t, g };
      });

      // Pills on the lead line, packed into two rows.
      const rowEnd = [-Infinity, -Infinity];
      const pills = PILLS.map(([t, label, kind]) => {
        const w = label.length * CH + 16;
        const x = Math.max(L, Math.min(L + PW - w, X(t) - w / 2));
        const row = x > rowEnd[0] + 6 ? 0 : 1;
        rowEnd[row] = x + w;
        const y = PILL_ROWS[row];
        const g = el('g', { class: `pill${kind ? ` ${kind}` : ''}` });
        el('line', { x1: X(t), x2: X(t), y1: y + PILL_H, y2: LEAD_Y - 4, class: 'pill-stem' }, g);
        el('rect', { x, y, width: w, height: PILL_H, rx: PILL_H / 2 }, g);
        text(x + w / 2, y + 12, label, { 'text-anchor': 'middle' }, g);
        return { t, g };
      });

      const head = el('g', { class: 'head' });
      el('line', { x1: 0, x2: 0, y1: PILL_ROWS[1] - 4, y2: laneY(5) + BAR_H + 4, class: 'playhead' }, head);

      const hit = el('rect', { x: L, y: PILL_ROWS[1] - 6, width: PW, height: H - PILL_ROWS[1] + 6, class: 'hit' });

      function sysWidths(t) {
        const ease = (p) => 1 - Math.pow(1 - p, 3);
        if (t < PROMOS[0]) return widths[0];
        const [from, to, tp] = t < PROMOS[1] ? [widths[0], widths[1], PROMOS[0]] : [widths[1], widths[2], PROMOS[1]];
        const p = ease(clamp01((t - tp) / TWEEN));
        return from.map((v, i) => v + (to[i] - v) * p);
      }

      function render(t) {
        clipRect.setAttribute('width', t <= 0 ? 0 : X(t) + 4);
        head.setAttribute('transform', `translate(${X(t)},0)`);
        head.style.visibility = t > 0 && t < 100 ? 'visible' : 'hidden';

        const active = new Set();
        let v1Active = false;
        bars.forEach((b) => {
          const on = b.s <= t && t < b.e;
          b.g.classList.toggle('on', on);
          if (on && b.phase !== null) active.add(b.phase);
          if (on && b.key === 'v1') v1Active = true;
        });
        badges.forEach((b) => b.g.classList.toggle('on', t >= b.t));
        promos.forEach((p) => p.g.classList.toggle('on', t >= p.t));
        pills.forEach((p) => p.g.classList.toggle('on', t >= p.t));

        // The system bar.
        const built = t >= T_V1, mapped = t >= T_MAP;
        ghost.style.display = ghostText.style.display = built ? 'none' : '';
        ghost.classList.toggle('on', v1Active);
        whole.style.display = built && !mapped ? '' : 'none';
        const w = sysWidths(t);
        let x = L;
        segs.forEach((s, i) => {
          const px = w[i] * scale;
          s.g.style.display = mapped ? '' : 'none';
          s.r.setAttribute('x', x);
          s.r.setAttribute('width', Math.max(0, px));
          s.t.setAttribute('x', x + 5);
          s.t.style.display = s.name.length * CH + 8 <= px ? '' : 'none';
          s.g.classList.toggle('on', active.has(i));
          x += px;
        });
        const end = built ? (mapped ? x : L + SYS.w) : L + SYS.w;
        speedT.style.display = speedSub.style.display = built ? '' : 'none';
        const speed = sum(widths[0]) / sum(w);
        speedT.setAttribute('x', end + 12);
        speedT.textContent = `${speed.toFixed(2)}×`;
        speedSub.setAttribute('x', end + 12 + speedT.textContent.length * 8.4 + 6);
        speedSub.textContent = t >= PROMOS[0] ? 'vs. first version' : 'first version';
        sysCap.style.display = built ? '' : 'none';

        // The command being typed.
        if (cmdTask) {
          const full = c.task;
          const n = t >= 0 ? full.length : Math.round(full.length * clamp01((t + 6) / 4));
          cmdTask.textContent = full.slice(0, n);
          cmdBox?.classList.toggle('typing', t < 0);
        }
        outMetric?.classList.toggle('pending', t < PROMOS[1]);

        let cap = EVENTS[0][1];
        for (const [et, str] of EVENTS) if (et <= t) cap = str;
        setCaption(cap);
      }

      return { render, hit };
    }

    let shown = null;
    function setCaption(str) {
      if (str === shown || !caption) return;
      shown = str;
      if (reduceMotion) { caption.textContent = str; return; }
      caption.classList.add('out');
      setTimeout(() => { caption.textContent = str; caption.classList.remove('out'); }, 180);
    }

    // ----- Playback: each case plays once, holds, then hands over to the next.
    const T0 = -7, PLAY = 17000, HOLD = 4000;
    const msPerUnit = PLAY / (100 - T0);
    let current = 0, view = null, startAt = 0, scrub = null, swapping = false;

    function show(i, animate) {
      current = i;
      const c = CASES[i];
      dotsHost.querySelectorAll('button').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
      const apply = () => {
        field('system').forEach((e) => (e.textContent = c.system));
        field('workload').forEach((e) => (e.textContent = c.workload));
        field('hw').forEach((e) => (e.textContent = c.hw));
        field('tree').forEach((e) => (e.innerHTML = renderTree(c.tree)));
        field('metric').forEach((e) => (e.textContent = c.metric));
        field('metricLabel').forEach((e) => (e.textContent = c.metricLabel));
        view = build(c);
        attachScrub(view.hit);
        startAt = performance.now();
        scrub = null;
        view.render(reduceMotion ? 100 : T0);
        fades.forEach((e) => e.classList.remove('out'));
        orch.classList.remove('out');
        swapping = false;
      };
      if (animate && !reduceMotion) {
        swapping = true;
        fades.forEach((e) => e.classList.add('out'));
        orch.classList.add('out');
        setTimeout(apply, 250);
      } else {
        apply();
      }
    }

    function attachScrub(hit) {
      if (reduceMotion) return;
      const toT = (ev) => {
        const r = orch.getBoundingClientRect();
        const px = ((ev.clientX - r.left) / r.width) * W;
        return Math.max(0, Math.min(100, ((px - L) / PW) * 100));
      };
      hit.addEventListener('pointermove', (ev) => {
        scrub = toT(ev);
        view.render(scrub);
        if (orch.hasAttribute('data-controlled')) orch.dispatchEvent(new CustomEvent('campaignhover', { detail: scrub }));
      });
      hit.addEventListener('pointerleave', () => {
        // resume from where the pointer left
        if (scrub !== null) startAt = performance.now() - (scrub - T0) * msPerUnit;
        scrub = null;
      });
    }

    CASES.forEach((c, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', `Show ${c.label} example`);
      b.title = c.label;
      b.addEventListener('click', () => show(i, true));
      dotsHost.appendChild(b);
    });
    show(0, false);

    if (orch.hasAttribute('data-controlled')) {
      // Let a campaign page keep the example in sync with its selected chart.
      orch.addEventListener('campaignselect', (event) => show(event.detail, false));
      orch.addEventListener('campaignseek', (event) => {
        if (scrub === null) view.render(event.detail);
      });
    } else if (!reduceMotion) {
      const tick = (now) => {
        if (view && scrub === null && !swapping) {
          const elapsed = now - startAt;
          if (elapsed > PLAY + HOLD) show((current + 1) % CASES.length, true);
          else view.render(Math.min(100, T0 + elapsed / msPerUnit));
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }

  // ---------- Tabs ----------
  const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
  function selectTab(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') selectTab(tabs[(i + 1) % tabs.length], true);
      if (e.key === 'ArrowLeft') selectTab(tabs[(i - 1 + tabs.length) % tabs.length], true);
    });
  });

  // Hero links also reopen the agent panel after visiting Desktop or CLI.
  const choices = document.querySelectorAll('.agent-choice button');
  document.querySelectorAll('[data-agent]').forEach((control) => {
    control.addEventListener('click', () => {
      const agent = control.dataset.agent;
      if (control.matches('a')) selectTab(document.getElementById('tab-plugin'));
      choices.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.agent === agent)));
      document.querySelectorAll('[data-install]').forEach((step) => {
        step.hidden = step.dataset.install !== agent;
      });
      document.getElementById('plugin-task').hidden = agent === 'other';
    });
  });

  // ---------- Copy buttons (strip prompts and comments) ----------
  document.querySelectorAll('.copy').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pre = btn.parentElement.querySelector('pre');
      const clone = pre.cloneNode(true);
      clone.querySelectorAll('.p, .c').forEach((el) => el.remove());
      const text = clone.textContent.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim()).join('\n');
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = 'Copied';
      } catch {
        btn.textContent = 'Press ⌘C';
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
      setTimeout(() => (btn.textContent = 'Copy'), 1600);
    });
  });

  // ---------- Desktop mock: best-value step chart (approximate MI300A trajectory) ----------
  const spark = document.getElementById('spark');
  if (spark) {
    const pts = [[0, 13], [3, 55], [6, 110], [8, 140], [14, 200], [18, 330], [22, 440], [30, 510], [35, 600], [41, 650],
      [46, 690], [49, 750], [56, 790], [61, 830], [73, 1040], [76, 1150], [113, 1160], [125, 1200], [128, 1265],
      [150, 1610], [168, 1720], [175, 1740], [195, 1800], [198, 1880], [206, 2240], [210, 2240]];
    const X = (r) => (r / 210) * 220;
    const Y = (v) => 62 - (v / 2400) * 58;
    let d = `M${X(0)},${Y(pts[0][1])}`;
    for (let i = 1; i < pts.length; i++) d += ` H${X(pts[i][0]).toFixed(1)} V${Y(pts[i][1]).toFixed(1)}`;
    const ns = 'http://www.w3.org/2000/svg';
    const area = document.createElementNS(ns, 'path');
    area.setAttribute('d', `${d} V64 H0 Z`);
    area.setAttribute('class', 'area');
    const base = document.createElementNS(ns, 'line');
    base.setAttribute('x1', '0'); base.setAttribute('x2', '220');
    base.setAttribute('y1', Y(961)); base.setAttribute('y2', Y(961));
    base.setAttribute('class', 'base');
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', d);
    line.setAttribute('class', 'step-line');
    line.setAttribute('vector-effect', 'non-scaling-stroke');
    base.setAttribute('vector-effect', 'non-scaling-stroke');
    spark.append(area, base, line);
  }

  const y = document.getElementById('year');
  if (y) y.textContent = String(new Date().getFullYear());
})();
