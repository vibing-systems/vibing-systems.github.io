// Animated hill-climbing charts. Usage: <div class="hc" data-chart="mi300a"><img fallback></div>
// Data comes from assets/trajectories.js (window.VIBESYS_TRAJECTORIES).
(function () {
  const DATA = window.VIBESYS_TRAJECTORIES || {};
  const NS = 'http://www.w3.org/2000/svg';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // ?hc=<0..1> freezes every chart at that fraction of its animation (for screenshots and reviews).
  const frozen = (location.search.match(/[?&]hc=([0-9.]+)/) || [])[1];
  const fmt = (v) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1));
  let uid = 0;

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function niceStep(range, target) {
    const raw = range / target;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }

  // ---------- data ----------
  function normalize(d) {
    const pts = [];
    const best = [];
    if (d.kind === 'runs') {
      let m = -Infinity;
      d.values.forEach((v, i) => {
        pts.push({ x: i, y: v });
        m = Math.max(m, v);
        best.push({ x: i, y: m });
      });
      return { pts, best, x0: -2, x1: d.values.length + 1 };
    }
    let m = null;
    d.rounds.forEach(([r, ms, b]) => {
      ms.forEach((v) => pts.push({ x: r, y: v }));
      if (b != null) m = b;
      else if (ms.length) m = Math.max(m == null ? -Infinity : m, ...ms);
      if (m != null) best.push({ x: r, y: m });
    });
    const rs = d.rounds.map((r) => r[0]);
    return { pts, best, x0: Math.min(...rs) - 1, x1: Math.max(...rs) + 1 };
  }

  function bestAt(series, x) {
    let v = null;
    for (const b of series.best) {
      if (b.x <= x) v = b;
      else break;
    }
    return v;
  }

  function wrap(label, max) {
    if (label.length <= max) return [label];
    const mid = label.length / 2;
    let cut = -1;
    for (let i = 0; i < label.length; i++) {
      if (label[i] === ' ' && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
    }
    return cut < 0 ? [label] : [label.slice(0, cut), label.slice(cut + 1)];
  }

  const measureCtx = document.createElement('canvas').getContext('2d');
  function textWidth(s, font) {
    measureCtx.font = font;
    return measureCtx.measureText(s).width;
  }

  // ---------- chart ----------
  function Chart(host, d) {
    this.host = host;
    this.d = d;
    this.s = normalize(d);
    this.id = 'hc' + uid++;
    this.cx = this.s.x0; // reveal cursor in data units
    this.done = false;
    this.raf = 0;

    host.innerHTML = '';
    host.classList.add('hc-ready');

    // readout + replay
    const head = document.createElement('div');
    head.className = 'hc-head';
    head.innerHTML =
      '<div class="hc-readout" aria-live="off">' +
      `<span class="hc-k">Best ${d.metric.toLowerCase()}</span>` +
      '<span class="hc-num"><b class="hc-val">–</b> <span class="hc-u"></span></span>' +
      '<span class="hc-x"></span><span class="hc-pill"></span></div>' +
      '<button type="button" class="hc-replay" aria-label="Replay animation">' +
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2.5v3h3"/></svg>Replay</button>';
    host.appendChild(head);
    this.$val = head.querySelector('.hc-val');
    this.$unit = head.querySelector('.hc-u');
    this.$x = head.querySelector('.hc-x');
    this.$pill = head.querySelector('.hc-pill');
    this.$unit.textContent = d.unit;
    head.querySelector('.hc-replay').addEventListener('click', () => this.play());

    this.plot = document.createElement('div');
    this.plot.className = 'hc-plot';
    host.appendChild(this.plot);

    this.list = document.createElement('ol');
    this.list.className = 'hc-list';
    host.appendChild(this.list);

    const foot = document.createElement('div');
    foot.className = 'hc-foot';
    const runsLabel = d.kind === 'runs' ? 'Individual runs' : 'Measured';
    foot.innerHTML =
      `<span class="hc-key"><i class="k-dot"></i>${runsLabel}</span>` +
      '<span class="hc-key"><i class="k-line"></i>Best so far</span>' +
      (d.baseline ? `<span class="hc-key"><i class="k-dash"></i>${d.baseline.label} (${fmt(d.baseline.value)})</span>` : '') +
      (d.footnote ? `<span class="hc-note">${d.footnote}</span>` : '') +
      (host.hasAttribute('data-controls') ? '' : `<a class="hc-src" href="${d.source}">Data ↗</a>`);
    host.appendChild(foot);

    if (host.hasAttribute('data-controls')) {
      this.compactHighlights = host.dataset.compactHighlights?.split(' ').map(Number);
      this.highlights = host.dataset.highlights?.split(' ').map(Number);
      const pause = document.createElement('button');
      pause.type = 'button';
      pause.className = 'hc-replay';
      pause.textContent = 'Pause';
      head.insertBefore(pause, head.lastElementChild);
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = this.s.best[0].x;
      slider.max = this.s.best[this.s.best.length - 1].x;
      slider.setAttribute('aria-label', 'Explore measured ' + d.xLabel.toLowerCase() + 's');
      // One tick per run or round. Taller ticks correspond to a new high.
      const strip = document.createElement('div');
      strip.className = 'run-strip';
      strip.title = 'Tall ticks mark new best results. Drag to explore.';
      const ticks = el('svg', { viewBox: `0 0 ${this.s.best.length} 24`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, strip);
      this.s.best.forEach(({ y }, i, best) => {
        const record = !i || y > best[i - 1].y;
        el('path', { d: `M${i + 0.5} ${record ? 5 : 9}V${record ? 19 : 15}`,
          class: record ? 'record' : 'trial', 'vector-effect': 'non-scaling-stroke' }, ticks);
      });
      strip.append(slider);
      this.plot.after(strip);
      this.slider = slider;
      this.pause = pause;
      slider.oninput = () => {
        cancelAnimationFrame(this.raf);
        this.done = false;
        this.scrubbing = true;
        this.update(Number(slider.value));
        pause.textContent = 'Resume';
      };
      pause.onclick = () => {
        if (pause.textContent === 'Resume') this.play(true);
        else {
          cancelAnimationFrame(this.raf);
          pause.textContent = 'Resume';
        }
      };
    }
    this.render();
    this.readout(this.s.best[this.s.best.length - 1].x);

    let lastW = this.plot.clientWidth;
    if ('ResizeObserver' in window) {
      new ResizeObserver(() => requestAnimationFrame(() => {
        const w = this.plot.clientWidth;
        if (Math.abs(w - lastW) > 4) {
          lastW = w;
          this.render();
          this.update(this.cx, true);
        }
      })).observe(this.plot);
    }
  }

  Chart.prototype.render = function () {
    const d = this.d;
    const s = this.s;
    const W = Math.max(280, this.plot.clientWidth || 600);
    const wide = W >= 420;
    const compact = W < 640;
    const H = Math.round(Math.min(440, Math.max(250, W * 0.4)));
    const m = { l: 46, r: 14, t: 12, b: 34 };
    const maxY = Math.max(...s.pts.map((p) => p.y), d.baseline ? d.baseline.value : 0);
    const ys = niceStep(maxY * 1.1, 5);
    const yMax = Math.ceil((maxY * 1.1) / ys) * ys;
    const X = (x) => m.l + ((x - s.x0) / (s.x1 - s.x0)) * (W - m.l - m.r);
    const Y = (y) => m.t + (1 - y / yMax) * (H - m.t - m.b);
    this.X = X;
    this.Y = Y;
    this.m = m;
    this.W = W;
    this.H = H;

    this.plot.innerHTML = '';
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'hc-svg', role: 'img',
      'aria-label': `${d.title}: ${d.metric} rises from ${fmt(s.best[0].y)} to ${fmt(s.best[s.best.length - 1].y)} ${d.unit}` }, this.plot);
    this.svg = svg;

    const defs = el('defs', {}, svg);
    const grad = el('linearGradient', { id: this.id + 'g', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: '0', class: 'hc-g0' }, grad);
    el('stop', { offset: '1', class: 'hc-g1' }, grad);
    const clip = el('clipPath', { id: this.id + 'c' }, defs);
    this.clipRect = el('rect', { x: 0, y: 0, width: 0, height: H }, clip);

    // grid + axes
    const g = el('g', { class: 'hc-axis' }, svg);
    for (let v = 0; v <= yMax + 1e-9; v += ys) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v === 0 ? 'hc-base0' : 'hc-grid' }, g);
      const t = el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, g);
      t.textContent = v.toLocaleString('en-US');
    }
    const xs = niceStep(s.x1 - s.x0, wide ? 10 : 5);
    for (let v = Math.max(0, Math.ceil(s.x0 / xs) * xs); v <= s.x1 - 1; v += xs) {
      const t = el('text', { x: X(v), y: H - m.b + 18, 'text-anchor': 'middle' }, g);
      t.textContent = v;
    }
    const xl = el('text', { x: W - m.r, y: H - 4, 'text-anchor': 'end', class: 'hc-axlabel' }, g);
    xl.textContent = d.xLabel + ' →';

    if (d.baseline) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(d.baseline.value), y2: Y(d.baseline.value), class: 'hc-baseline' }, svg);
    }

    // best-so-far area + step line (revealed through the clip)
    const b = s.best;
    let path = `M${X(b[0].x)},${Y(b[0].y)}`;
    for (let i = 1; i < b.length; i++) path += `H${X(b[i].x).toFixed(1)}V${Y(b[i].y).toFixed(1)}`;
    const lastX = X(b[b.length - 1].x);
    const reveal = el('g', { 'clip-path': `url(#${this.id}c)` }, svg);
    el('path', { d: `${path}V${Y(0)}H${X(b[0].x)}Z`, fill: `url(#${this.id}g)`, class: 'hc-area' }, reveal);

    // dots (all measurements), drawn under the line
    this.dots = s.pts.map((p) => ({ x: p.x, node: el('circle', { cx: X(p.x), cy: Y(p.y), r: wide ? 2.6 : 2.2, class: 'hc-dot' }, svg) }));
    el('path', { d: path, class: 'hc-line' }, reveal);
    this.bestDots = b.filter((p, i) => i === 0 || p.y !== b[i - 1].y)
      .map((p) => ({ x: p.x, node: el('circle', { cx: X(p.x), cy: Y(p.y), r: wide ? 3.4 : 2.8, class: 'hc-bdot' }, svg) }));
    void lastX;

    // annotations
    // Thin the annotations evenly as the plot narrows, keeping both endpoints.
    const limit = wide ? (compact ? 5 : 7) : 3;
    let highlights = !wide && this.compactHighlights ? this.compactHighlights : this.highlights;
    if (highlights && highlights.length > limit) {
      const stride = (highlights.length - 1) / (limit - 1);
      highlights = Array.from({ length: limit }, (_, i) => highlights[Math.round(i * stride)]);
    }
    const notes = (d.notes || []).filter(([x]) => !highlights || highlights.includes(x)).map(([x, label], i) => {
      const bp = bestAt(s, x);
      return { x, y: bp ? bp.y : 0, label, i };
    });
    this.notes = [];
    this.list.innerHTML = '';
    const ng = el('g', { class: 'hc-notes' }, svg);
    const fs = compact ? 11 : 12;
    const font = `500 ${fs}px "Plex Sans", system-ui, sans-serif`;
    const placed = [];
    const invX = (x) => s.x0 + ((x - m.l) / (W - m.l - m.r)) * (s.x1 - s.x0);
    // Does a label box cover the best-so-far line (including its vertical risers)?
    const lineHit = (r) => {
      const xa = invX(r.x - 4);
      const xb = invX(r.x + r.w + 4);
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < b.length; i++) {
        const sx = b[i].x;
        const ex = i + 1 < b.length ? b[i + 1].x : b[i].x;
        if (ex < xa || sx > xb) continue;
        lo = Math.min(lo, Y(b[i].y));
        hi = Math.max(hi, Y(b[i].y));
      }
      if (d.baseline) {
        const yb = Y(d.baseline.value);
        if (r.y < yb + 3 && r.y + r.h > yb - 3) return true;
      }
      return lo !== Infinity && r.y < hi + 4 && r.y + r.h > lo - 4;
    };
    const hit = (r) => placed.some((q) => r.x < q.x + q.w + 4 && r.x + r.w + 4 > q.x && r.y < q.y + q.h + 3 && r.y + r.h + 3 > q.y);

    notes.forEach((n) => {
      const px = X(n.x);
      const py = Y(n.y);
      const grp = el('g', { class: 'hc-note' }, ng);
      if (wide || highlights) {
        const lines = wrap(n.label, compact ? 18 : 24);
        const w = Math.ceil(Math.max(...lines.map((l) => textWidth(l, font)))) + 14;
        const lh = fs + 2;
        const h = lines.length * lh + 8;
        const minX = m.l + 2;
        const maxX = W - m.r - w;
        const clampX = (x) => Math.min(maxX, Math.max(minX, x));
        let rect = null;
        for (let dd = 8; dd < H && !rect; dd += 6) {
          const cands = [
            { x: px + 10 - w, y: py - dd - h, above: true }, // above-left: free of a rising curve
            { x: px - 10, y: py + dd, above: false }, // below-right: also free
            { x: px - w / 2, y: py - dd - h, above: true },
            { x: px - w / 2, y: py + dd, above: false },
          ];
          for (const c of cands) {
            c.x = clampX(c.x);
            c.w = w;
            c.h = h;
            if (c.y < m.t || c.y + h > Y(0) - 3) continue;
            if (hit(c) || lineHit(c)) continue;
            rect = c;
            break;
          }
        }
        if (!rect) rect = { x: clampX(px + 10 - w), y: Math.max(m.t, py - 12 - h), w, h, above: true };
        placed.push(rect);
        const ax = Math.min(rect.x + rect.w - 6, Math.max(rect.x + 6, px));
        const ay = rect.above ? rect.y + rect.h : rect.y;
        el('line', { x1: ax, y1: ay, x2: px, y2: py, class: 'hc-lead' }, grp);
        el('circle', { cx: px, cy: py, r: 4.5, class: 'hc-ring' }, grp);
        el('rect', { x: rect.x, y: rect.y, width: rect.w, height: rect.h, rx: 5, class: 'hc-box' }, grp);
        lines.forEach((l, k) => {
          const t = el('text', { x: rect.x + 7, y: rect.y + 4 + fs + k * lh, class: 'hc-ntext', 'font-size': fs }, grp);
          t.textContent = l;
        });
      } else {
        el('circle', { cx: px, cy: py - 13, r: 8, class: 'hc-num-bg' }, grp);
        const t = el('text', { x: px, y: py - 9.5, 'text-anchor': 'middle', class: 'hc-num-t' }, grp);
        t.textContent = n.i + 1;
        const li = document.createElement('li');
        li.textContent = n.label;
        this.list.appendChild(li);
      }
      this.notes.push({ x: n.x, node: grp, li: this.list.lastElementChild && !wide ? this.list.lastElementChild : null });
    });
    this.list.hidden = wide || !!highlights || !notes.length;

    // cursor + hover guide
    this.cursor = el('line', { x1: 0, x2: 0, y1: m.t, y2: Y(0), class: 'hc-cursor' }, svg);
    this.guide = el('line', { x1: 0, x2: 0, y1: m.t, y2: Y(0), class: 'hc-guide' }, svg);
    this.guideDot = el('circle', { cx: 0, cy: 0, r: 5, class: 'hc-gdot' }, svg);

    svg.addEventListener('pointermove', (e) => {
      if (!this.done) return;
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      const xv = s.x0 + ((px - m.l) / (W - m.l - m.r)) * (s.x1 - s.x0);
      const x = Math.min(b[b.length - 1].x, Math.max(b[0].x, Math.round(xv)));
      const bp = bestAt(s, x);
      this.guide.setAttribute('x1', X(x));
      this.guide.setAttribute('x2', X(x));
      this.guideDot.setAttribute('cx', X(x));
      this.guideDot.setAttribute('cy', Y(bp.y));
      svg.classList.add('hc-hover');
      this.readout(x, true);
    });
    svg.addEventListener('pointerleave', () => {
      svg.classList.remove('hc-hover');
      if (this.slider && !this.done) return;
      this.readout(b[b.length - 1].x);
    });
  };

  Chart.prototype.readout = function (x, inspecting = false) {
    const d = this.d;
    const lastX = this.s.best[this.s.best.length - 1].x;
    x = Math.min(x, lastX);
    const bp = bestAt(this.s, x);
    if (!bp) {
      this.$val.textContent = '–';
      this.$x.textContent = '';
      this.$pill.textContent = '';
      return;
    }
    this.$val.textContent = fmt(bp.y);
    // Expose the full milestone history on demand.
    if (this.slider) {
      const milestone = inspecting && (d.notes || []).filter(([run]) => run <= x).pop();
      this.$pill.textContent = milestone ? milestone[1] : '';
      return;
    }
    this.$x.textContent = `${d.xLabel.toLowerCase()} ${Math.max(this.s.best[0].x, Math.floor(x))}`;
    if (d.baseline) {
      const r = bp.y / d.baseline.value;
      this.$pill.textContent = `${r.toFixed(2)}× ${d.baseline.label}`;
      this.$pill.classList.toggle('up', r >= 1);
    } else {
      const r = bp.y / this.s.best[0].y;
      this.$pill.textContent = `${r.toFixed(1)}× start`;
      this.$pill.classList.toggle('up', r >= 1.05);
    }
  };

  Chart.prototype.update = function (cx, force) {
    this.cx = cx;
    if (this.slider) {
      this.slider.value = Math.floor(cx);
      this.pause.hidden = this.done;
    }
    const px = Math.max(this.m.l, Math.min(this.W, this.X(cx)));
    this.clipRect.setAttribute('width', px);
    const show = (arr) => arr.forEach((o) => o.node.classList.toggle('on', o.x <= cx + 1e-9));
    show(this.dots);
    show(this.bestDots);
    this.notes.forEach((o) => {
      const on = o.x <= cx + 1e-9;
      o.node.classList.toggle('on', on);
      if (o.li) o.li.classList.toggle('on', on);
    });
    const animating = !this.done && cx > this.s.x0 && !force;
    this.cursor.setAttribute('x1', px);
    this.cursor.setAttribute('x2', px);
    this.cursor.classList.toggle('on', animating);
    this.readout(cx, this.scrubbing);
    if (this.slider) {
      const note = this.$pill.textContent;
      this.slider.setAttribute('aria-valuetext',
        `${this.d.xLabel} ${this.slider.value}, best ${this.d.metric} ${this.$val.textContent} ${this.d.unit}${note ? ', ' + note : ''}`);
    }
  };

  Chart.prototype.play = function (resume = false) {
    cancelAnimationFrame(this.raf);
    const s = this.s;
    this.scrubbing = false;
    const start = resume ? this.cx : this.slider ? s.best[0].x : s.x0;
    if (this.pause) this.pause.textContent = 'Pause';
    const end = s.best[s.best.length - 1].x;
    if (reduceMotion && !resume) {
      this.done = true;
      this.update(s.x1, true);
      return;
    }
    this.done = false;
    this.update(start, true);
    const dur = this.slider ? Math.max(200, 14500 * (end - start) / (end - s.x0))
      : Math.min(6000, 2200 + s.pts.length * 18);
    const t0 = performance.now();
    const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      this.update(start + (end - start) * (this.slider ? t : ease(t)));
      if (t < 1) this.raf = requestAnimationFrame(step);
      else {
        this.done = true;
        this.update(s.x1, true);
        this.readout(end);
      }
    };
    this.raf = requestAnimationFrame(step);
  };

  // Reuse the measured series without initializing animation or controls on cards.
  function preview(host, data) {
    const { pts, best } = normalize(data);
    const end = best[best.length - 1];
    const start = best[0];
    const x = v => 16 + 278 * (v - start.x) / (end.x - start.x);
    const y = v => 114 - 70 * v / end.y;
    const svg = el('svg', { viewBox: '0 0 310 146' }, host);
    const label = (x, y, value, anchor='start', cls='') => {
      el('text', { x, y, 'text-anchor': anchor, class: cls }, svg).textContent = value;
    };
    [44,79,114].forEach(top => el('path', {d: `M16 ${top}H294`, class: 'gridline'}, svg));
    pts.forEach(p => el('circle', {cx: x(p.x), cy: y(p.y), r: 1.25, class: 'candidate'}, svg));
    const d = best.map((p, i) => i ? `H${x(p.x)}V${y(p.y)}` : `M${x(p.x)} ${y(p.y)}`).join('');
    el('path', { d, class: 'climb' }, svg);
    el('circle', {cx: x(end.x), cy: y(end.y), r: 3.5, class: 'winner'}, svg);
    if (data.baseline) {
      const top = y(data.baseline.value);
      el('path', { d: `M16 ${top}H294`, class: 'reference' }, svg);
      label(16, top-6, 'SGLang · ' + fmt(data.baseline.value), 'start', 'reference-label');
    }
    label(16, 23, data.metric + ' · tokens/s', 'start', 'heading');
    label(294, 23, fmt(start.y)+' → '+fmt(end.y), 'end', 'winner');
    label(16, 135, data.xLabel + ' ' + start.x);
    label(294, 135, data.xLabel + ' ' + end.x,'end');
  }

  function init() {
    document.querySelectorAll('.thumb[data-cover]').forEach(host => {
      if (DATA[host.dataset.cover]) preview(host, DATA[host.dataset.cover]);
    });
    const hosts = document.querySelectorAll('.hc[data-chart]');
    const charts = [];
    hosts.forEach((host) => {
      const d = DATA[host.dataset.chart];
      if (!d) return;
      const c = new Chart(host, d);
      c.update(c.s.x0, true);
      charts.push(c);
      if (frozen != null) {
        host.classList.add('hc-static');
        const f = Math.min(1, parseFloat(frozen));
        c.done = f >= 1;
        const end = c.s.best[c.s.best.length - 1].x;
        return c.update(f >= 1 ? c.s.x1 : c.s.x0 + (end - c.s.x0) * f, f >= 1);
      }
      if (reduceMotion || !('IntersectionObserver' in window)) return c.play();
      const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          c.play();
        }
      }, { threshold: 0.35 });
      io.observe(host);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
