(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function el(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    Object.assign(n, attrs);
    n.append(...children);
    return n;
  }

  function onceVisible(target, cb, margin = '0px 0px -12% 0px') {
    if (!target) return;
    if (!('IntersectionObserver' in window)) { cb(); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); cb(); }
    }, { rootMargin: margin, threshold: 0.08 });
    io.observe(target);
  }

  function makeTabs(container, labels, onChange) {
    if (!container) return [];
    const buttons = labels.map((label) => {
      const b = el('button', { type: 'button', role: 'tab', textContent: label });
      b.addEventListener('click', () => select(buttons.indexOf(b)));
      return b;
    });
    function select(i) {
      buttons.forEach((b, j) => {
        b.setAttribute('aria-selected', String(i === j));
        b.tabIndex = i === j ? 0 : -1;
      });
      onChange(i);
    }
    container.addEventListener('keydown', (ev) => {
      const dir = { ArrowRight: 1, ArrowLeft: -1 }[ev.key];
      if (!dir) return;
      ev.preventDefault();
      const cur = buttons.indexOf(document.activeElement);
      const next = (cur + dir + buttons.length) % buttons.length;
      buttons[next].focus();
      select(next);
    });
    container.replaceChildren(...buttons);
    select(0);
    return buttons;
  }

  /* ------------------------------------------------------------------ */
  /* right-hand section rail                                             */
  /* ------------------------------------------------------------------ */
  function initRail() {
    const side = $('#side');
    if (!side) return;
    const links = [...side.querySelectorAll('a')];
    const sections = links.map((a) => $(a.getAttribute('href'))).filter(Boolean);
    const fill = $('#side-fill');
    let queued = false;

    function update() {
      queued = false;
      const anchor = innerHeight * 0.42;
      const y = scrollY;
      const tops = sections.map((s, i) => (i === 0 ? 0 : s.getBoundingClientRect().top + y));
      let active = 0;
      for (let i = 0; i < tops.length; i++) if (y + anchor >= tops[i]) active = i;
      const atBottom = y + innerHeight >= document.documentElement.scrollHeight - 2;
      if (atBottom) active = tops.length - 1;
      let frac = 0;
      if (tops.length > 1) {
        if (active < tops.length - 1) {
          const local = clamp((y + anchor - tops[active]) / Math.max(1, tops[active + 1] - tops[active]), 0, 1);
          frac = (active + local) / (tops.length - 1);
        } else {
          frac = 1;
        }
      }
      fill.style.transform = `scaleY(${frac})`;
      links.forEach((a, i) => {
        a.classList.toggle('past', i <= active);
        if (i === active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }
    function queue() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    if ('ResizeObserver' in window) new ResizeObserver(queue).observe($('main'));
    update();
  }

  /* ------------------------------------------------------------------ */
  /* e2ee-core: load the exact demo when the section gets close          */
  /* ------------------------------------------------------------------ */
  function initE2EELoader() {
    const target = $('#e2ee');
    if (!target) return;
    let loaded = false;
    const load = () => {
      if (loaded) return;
      loaded = true;
      const s = document.createElement('script');
      s.src = 'e2ee.js?v=1';
      s.defer = true;
      document.body.append(s);
    };
    if (!('IntersectionObserver' in window)) { load(); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: '900px' });
    io.observe(target);
  }

  /* ------------------------------------------------------------------ */
  /* netwatch: one synthetic frame, end to end                          */
  /* ------------------------------------------------------------------ */
  const NW_SCENARIOS = [
    {
      label: 'new device',
      note: 'a new mac sends its first frame. it gets a name, a maker, and a place in the review queue.',
      steps: ['capture', 'identify', 'flow', 'history', 'rule', 'deliver'],
      stepNotes: [
        '00:14:22.918 — 98 bytes copied. headers only, snaplen 128.',
        '24:0a:c4 → Espressif Inc. new mac. no operator name yet.',
        'one flow opens: udp/5353 → the router.',
        'daily row created for 2026-12-26.',
        'rule new_device fires once for this mac.',
        'notable alert spooled and sent.'
      ],
      frame: '# 00:14:22.918  iface lan0  snaplen 128\neth  24:0a:c4:9f:31:6e → ff:ff:ff:ff:ff:ff\nip   10.77.0.62 → 255.255.255.255  udp/5353\nwire 128 B   captured 98 B',
      device: [
        ['mac', '24:0a:c4:9f:31:6e'],
        ['maker', 'Espressif Inc.'],
        ['ip', '10.77.0.62'],
        ['name', 'unnamed — review queue']
      ],
      decision: { kind: 'new_device', severity: 'notable', state: 'sent' },
      why: 'first frame from 24:0a:c4:9f:31:6e. unknown mac, added to the review queue and sent once.'
    },
    {
      label: 'sleeping phone',
      note: 'a randomised phone address does not get a guessed maker. it does not get a page at 3am either.',
      steps: ['capture', 'identify', 'flow', 'history', 'rule', 'deliver'],
      stepNotes: [
        '00:17:04.221 — a link-local IPv6 frame, 86 bytes.',
        'locally administered mac → unknown, randomised. no maker guessed.',
        '7 packets in 3m. no ipv4, no ports, no domains.',
        'device silent for 15m; the offline clock starts.',
        'device_offline. this mac already alerted inside the 6h cooldown.',
        'muted. kept in the dashboard, not sent.'
      ],
      frame: '# 00:17:04.221  iface lan0  snaplen 128\neth  3a:7f:2c:11:9e:b1 → 33:33:00:00:00:fb\nip6  fe80::387f:2cff:fe11:9eb1 → ff02::1:ff11:9eb1\nicmp6 neighbor solicitation   wire 86 B',
      device: [
        ['mac', '3a:7f:2c:11:9e:b1'],
        ['maker', 'unknown, randomised'],
        ['ip6', 'fe80::387f:2cff:fe11:9eb1'],
        ['ports', 'none observed']
      ],
      decision: { kind: 'device_offline', severity: 'info', state: 'suppressed' },
      why: 'silent for 15m; this mac last alerted inside the 6h cooldown. visible in the dashboard, muted on the wire.'
    },
    {
      label: 'over budget',
      note: 'a known laptop crosses its daily allowance. the alert carries the numbers, not just a hunch.',
      steps: ['capture', 'identify', 'flow', 'history', 'rule', 'deliver'],
      stepNotes: [
        '14:32:07.004 — one tls frame from the laptop.',
        '3c:22:fb → Apple, Inc. · operator name: m-thinkpad.',
        'flow tcp/443 → a cdn. addresses, ports and bytes only.',
        'day total 5.9 GiB — the 5.0 GiB budget is now crossed.',
        'quota_exceeded rule fires with the total in its why string.',
        'sent. the dashboard shows the same counter that tripped the rule.'
      ],
      frame: '# 14:32:07.004  iface lan0  snaplen 128\neth  3c:22:22:00:00:00 → 80:af:ca:42:e6:ac\nip   10.77.0.41 → 203.0.113.10  tcp/443\nwire 128 B   captured 66 B',
      device: [
        ['mac', '3c:22:fb:7a:10:4c'],
        ['maker', 'Apple, Inc.'],
        ['name', 'm-thinkpad'],
        ['budget', '5.0 GiB / day']
      ],
      decision: { kind: 'quota_exceeded', severity: 'alert', state: 'sent' },
      why: 'today 5.9 GiB against a 5.0 GiB daily budget. crossed at 14:32 UTC; the why string carries the numbers.'
    }
  ];
  // the frame for the third scenario is fixed here so the mac above and frame agree
  NW_SCENARIOS[2].frame = NW_SCENARIOS[2].frame.replace('3c:22:22:00:00:00', '3c:22:fb:7a:10:4c');

  function prettyJSON(obj) {
    return JSON.stringify(obj, null, 2).split('\n').map((line) => {
      const m = line.match(/^(\s*)("[^"]+":\s*)?(.*?)(,?)$/);
      const indent = m[1].length / 2;
      const key = m[2] || '';
      const val = m[3] || '';
      const comma = m[4] || '';
      const valueClass = /^"/.test(val) ? 's' : (/^\d/.test(val) ? 'u' : 'i');
      return `<div style="--in:${indent}"><i>${esc(key)}</i><${valueClass}>${esc(val)}</${valueClass}><i>${comma}</i></div>`;
    }).join('');
  }

  function initNetwatch() {
    const tabsEl = $('#nw-tabs');
    const stepsEl = $('#nw-steps');
    const packet = $('#nw-packet');
    const noteEl = $('#nw-note');
    const frameEl = $('#nw-frame');
    const deviceEl = $('#nw-device');
    const decisionEl = $('#nw-decision');
    const whyEl = $('#nw-why');
    const stateEl = $('#nw-state');
    const runBtn = $('#nw-run');
    if (!tabsEl || !stepsEl || !packet) return;

    let scenario = 0;
    let timers = [];
    let started = false;
    let running = false;

    function clearTimers() {
      timers.forEach((t) => clearTimeout(t));
      timers = [];
    }
    function setSteps(active, doneThrough) {
      [...stepsEl.children].forEach((s, i) => {
        s.classList.toggle('active', i === active);
        s.classList.toggle('done', i <= doneThrough && i !== active);
      });
    }
    function movePacket(step) {
      packet.style.left = ((step + 0.5) / 6 * 100) + '%';
    }
    function showNote(text) {
      noteEl.innerHTML = `<b></b> ${esc(text)}`;
    }
    function paintScenario(opts = {}) {
      const s = NW_SCENARIOS[scenario];
      frameEl.textContent = s.frame;
      deviceEl.replaceChildren(...s.device.flatMap(([k, v]) => [
        el('span', { className: 'k', textContent: k }),
        el('span', { className: 'v', textContent: v })
      ]));
      decisionEl.innerHTML = prettyJSON(s.decision);
      whyEl.textContent = s.why;
      stateEl.textContent = s.decision.state;
      stateEl.classList.toggle('muted', s.decision.state === 'suppressed');
      stepsEl.replaceChildren(...s.steps.map((label) => el('div', { className: 'nw-step', textContent: label })));
      if (opts.final) {
        setSteps(5, 5);
        movePacket(5);
        showNote(s.stepNotes[5]);
        running = false;
      }
    }
    function run(animate = true) {
      clearTimers();
      const s = NW_SCENARIOS[scenario];
      running = true;
      if (stepsEl.children.length !== 6) paintScenario();
      if (!animate || reducedMotion) {
        paintScenario({ final: true });
        return;
      }
      setSteps(0, -1);
      movePacket(0);
      showNote(s.stepNotes[0]);
      s.stepNotes.slice(1).forEach((text, i) => {
        const step = i + 1;
        timers.push(setTimeout(() => {
          setSteps(step, step - 1);
          movePacket(step);
          showNote(text);
          if (step === s.stepNotes.length - 1) running = false;
        }, 300 + step * 560));
      });
    }

    makeTabs(tabsEl, NW_SCENARIOS.map((s) => s.label), (i) => {
      scenario = i;
      paintScenario({ final: true });
      run(true);
      started = true;
    });

    // initial paint before it scrolls into view
    paintScenario({ final: true });

    runBtn?.addEventListener('click', () => run(true));
    onceVisible($('#netwatch'), () => {
      if (started) return;
      started = true;
      run(true);
    }, '0px 0px -25% 0px');
  }

  /* ------------------------------------------------------------------ */
  /* zf-trading: synthetic candle + rsi replay                          */
  /* ------------------------------------------------------------------ */
  const ZF_CLOSES = [
    2664.2, 2661.8, 2663.1, 2659.4, 2657.0, 2658.6, 2654.2, 2651.8, 2653.5, 2650.1,
    2646.4, 2648.2, 2644.8, 2641.6, 2643.0, 2639.4, 2636.8, 2638.5, 2634.2, 2631.0,
    2633.6, 2628.4, 2625.8, 2628.2, 2624.0, 2620.7, 2623.1, 2618.6, 2616.9, 2620.4,
    2622.8, 2625.5
  ];
  const ZF_N = ZF_CLOSES.length;

  function rsiSeries(closes, period = 14) {
    const out = new Array(closes.length).fill(null);
    let gains = 0, losses = 0;
    for (let i = 1; i <= period && i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      gains += Math.max(d, 0); losses += Math.max(-d, 0);
    }
    let ag = gains / period, al = losses / period;
    out[period] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    for (let i = period + 1; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      ag = (ag * (period - 1) + Math.max(d, 0)) / period;
      al = (al * (period - 1) + Math.max(-d, 0)) / period;
      out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    }
    return out;
  }
  const ZF_RSI = rsiSeries(ZF_CLOSES);
  const ZF_CANDLES = ZF_CLOSES.map((close, i) => {
    const prev = i === 0 ? close + 0.7 : ZF_CLOSES[i - 1];
    const open = (prev + close) / 2 + Math.sin(i * 1.7) * 0.43;
    const high = Math.max(open, close) + 0.55 + ((i * 7) % 5) * 0.14;
    const low = Math.min(open, close) - 0.55 - ((i * 3) % 4) * 0.12;
    return { open, close, high, low };
  });
  const ZF_LOW = Math.min(...ZF_CANDLES.map((c) => c.low)) - 6;
  const ZF_HIGH = Math.max(...ZF_CANDLES.map((c) => c.high)) + 5;

  const ZF_STAGES = [
    ['01', 'feed', 'mt5 ticks → h1 buffer'],
    ['02', 'watch', 'divergence at structure'],
    ['03', 'confirm', 'first reversal candle'],
    ['04', 'gate', 'context + llm veto'],
    ['05', 'decide', 'risk pass → dispatch']
  ];
  const ZF_THRESHOLDS = [0.08, 0.30, 0.90, 0.93, 0.98];

  function initZF() {
    const canvas = $('#zf-canvas');
    const stepsEl = $('#zf-steps');
    const noteEl = $('#zf-note');
    const whyEl = $('#zf-why');
    const card = $('#zf-card');
    const scrub = $('#zf-scrub');
    const clock = $('#zf-clock');
    const playBtn = $('#zf-play');
    const veto = $('#zf-veto');
    if (!canvas || !stepsEl) return;

    stepsEl.replaceChildren(...ZF_STAGES.map(([n, name, desc]) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="n">${n}</span><span>${esc(name)}<br><small class="fine">${esc(desc)}</small></span><span class="s"></span>`;
      return li;
    }));

    let progress = 1;
    let playing = false;
    let raf = 0;
    let lastTs = 0;
    let started = false;
    let viewW = 0, viewH = 0, dpr = 1;

    function draw() {
      if (!viewW) return;
      const ctx = canvas.getContext('2d');
      const W = viewW, H = viewH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const visible = Math.round(progress * ZF_N);
      const pMin = ZF_LOW, pMax = ZF_HIGH;
      const rsiTop = H - 82, rsiH = 52;
      const priceTop = 26, priceBottom = rsiTop - 14;
      const left = 10, right = W - 42;
      const plotW = Math.max(20, right - left);
      const yP = (v) => priceTop + (pMax - v) / (pMax - pMin) * (priceBottom - priceTop);

      // subtle grid
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#191919';
      for (let i = 0; i <= 4; i++) {
        const y = priceTop + i * (priceBottom - priceTop) / 4;
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      }
      ctx.strokeStyle = '#1d1d1d';
      ctx.beginPath(); ctx.moveTo(left, rsiTop); ctx.lineTo(right, rsiTop); ctx.stroke();

      // axis labels
      ctx.fillStyle = '#777472';
      ctx.font = '10px "Share Tech Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (let i = 0; i <= 4; i++) {
        const v = pMax - i * (pMax - pMin) / 4;
        const y = priceTop + i * (priceBottom - priceTop) / 4;
        ctx.fillText(v.toFixed(0), right + 7, y);
      }

      // support zone
      const zy1 = yP(2620.6), zy2 = yP(2615.3);
      ctx.fillStyle = 'rgba(225,29,54,.07)';
      ctx.fillRect(left, zy1, plotW, zy2 - zy1);
      ctx.strokeStyle = 'rgba(225,29,54,.35)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(left, zy1); ctx.lineTo(right, zy1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(left, zy2); ctx.lineTo(right, zy2); ctx.stroke();
      ctx.setLineDash([]);

      // entry + stop once the setup is confirmed
      if (progress >= 0.50) {
        const ey1 = yP(2624.0), ey2 = yP(2621.6);
        ctx.fillStyle = 'rgba(244,241,236,.055)';
        ctx.fillRect(left, ey1, plotW, ey2 - ey1);
        ctx.strokeStyle = 'rgba(244,241,236,.28)';
        ctx.setLineDash([2, 5]);
        ctx.beginPath(); ctx.moveTo(left, ey1); ctx.lineTo(right, ey1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(left, ey2); ctx.lineTo(right, ey2); ctx.stroke();
        const sy = yP(2613.8);
        ctx.strokeStyle = 'rgba(255,70,93,.6)';
        ctx.beginPath(); ctx.moveTo(left, sy); ctx.lineTo(right, sy); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(244,241,236,.62)';
        ctx.fillText('entry', left + 5, ey1 - 6);
        ctx.fillStyle = 'rgba(255,70,93,.85)';
        ctx.fillText('stop', left + 5, sy - 6);
      }

      // candles
      const stepW = plotW / ZF_N;
      const bodyW = Math.max(2, Math.min(9, stepW * 0.56));
      for (let i = 0; i < visible; i++) {
        const c = ZF_CANDLES[i];
        const x = left + (i + 0.5) * stepW;
        const up = c.close >= c.open;
        const color = up ? '#d7d3cb' : '#e11d36';
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, yP(c.high)); ctx.lineTo(x, yP(c.low)); ctx.stroke();
        const yO = yP(c.open), yC = yP(c.close);
        ctx.fillRect(x - bodyW / 2, Math.min(yO, yC), bodyW, Math.max(1.2, Math.abs(yO - yC)));
      }

      // rsi line
      ctx.strokeStyle = 'rgba(225,29,54,.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let startedLine = false;
      for (let i = 0; i < visible; i++) {
        const r = ZF_RSI[i];
        if (r == null) continue;
        const x = left + (i + 0.5) * stepW;
        const y = rsiTop + (100 - r) / 100 * rsiH;
        if (!startedLine) { ctx.moveTo(x, y); startedLine = true; } else ctx.lineTo(x, y);
      }
      if (startedLine) ctx.stroke();

      // rsi guides + labels
      ctx.strokeStyle = '#2a2a2a';
      ctx.setLineDash([2, 4]);
      for (const lv of [30, 70]) {
        const y = rsiTop + (100 - lv) / 100 * rsiH;
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
        ctx.fillStyle = '#666';
        ctx.font = '9px "Share Tech Mono", monospace';
        ctx.fillText(String(lv), right + 7, y);
      }
      ctx.setLineDash([]);

      // divergence guides between the two swing lows
      if (visible > 28) {
        const i1 = 19, i2 = 28;
        const x1 = left + (i1 + 0.5) * stepW, x2 = left + (i2 + 0.5) * stepW;
        ctx.strokeStyle = 'rgba(255,70,93,.55)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, yP(ZF_CLOSES[i1]) + 6); ctx.lineTo(x2, yP(ZF_CLOSES[i2]) + 6); ctx.stroke();
        const ry1 = rsiTop + (100 - ZF_RSI[i1]) / 100 * rsiH;
        const ry2 = rsiTop + (100 - ZF_RSI[i2]) / 100 * rsiH;
        ctx.beginPath(); ctx.moveTo(x1, ry1); ctx.lineTo(x2, ry2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,70,93,.9)';
        ctx.font = '9px "Share Tech Mono", monospace';
        ctx.fillText('price LL', x2 - 30, yP(ZF_CLOSES[i2]) + 18);
        ctx.fillText('rsi HL', x2 - 30, ry2 + 14);
      }

      // playhead
      if (visible > 0 && visible < ZF_N) {
        const x = left + visible * stepW;
        ctx.strokeStyle = 'rgba(244,241,236,.35)';
        ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(x, priceTop - 4); ctx.lineTo(x, rsiTop + rsiH); ctx.stroke();
        ctx.setLineDash([]);
      }

      // small caption
      ctx.fillStyle = '#777472';
      ctx.font = '9px "Share Tech Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('synthetic · 15m view', left, 14);
      ctx.textAlign = 'right';
      ctx.fillText(`${visible}/${ZF_N}`, right, 14);
    }

    function render() {
      const visible = Math.round(progress * ZF_N);
      const reached = ZF_THRESHOLDS.filter((t) => progress >= t).length;
      const current = clamp(reached - 1, 0, ZF_STAGES.length - 1);
      const gateActive = progress >= ZF_THRESHOLDS[3];
      const gateBlocked = veto.checked && gateActive;
      const emitted = !veto.checked && progress >= ZF_THRESHOLDS[4];

      [...stepsEl.children].forEach((li, i) => {
        li.classList.toggle('active', i === current && !(gateBlocked && i > 3));
        li.classList.toggle('done', i < current || (i === 3 && gateActive && !gateBlocked && emitted));
        li.classList.toggle('blocked', (gateBlocked && i === 3) || (gateBlocked && i === 4));
        const status = li.querySelector('.s');
        let text = 'waiting';
        if (i === 0) text = progress >= ZF_THRESHOLDS[0] ? 'read' : 'waiting';
        if (i === 1) text = progress >= 0.80 ? 'candidate' : (progress >= ZF_THRESHOLDS[1] ? 'scanning' : 'waiting');
        if (i === 2) text = progress >= ZF_THRESHOLDS[2] ? 'confirmed' : (progress >= 0.80 ? 'waiting' : 'waiting');
        if (i === 3) text = gateActive ? (gateBlocked ? 'vetoed' : 'clear') : (progress >= ZF_THRESHOLDS[2] ? 'armed' : 'waiting');
        if (i === 4) text = emitted ? 'emit' : (gateBlocked ? 'stand down' : (progress >= ZF_THRESHOLDS[3] ? 'waiting' : 'waiting'));
        status.textContent = text;
      });

      if (progress < ZF_THRESHOLDS[0]) {
        noteEl.textContent = 'reading the last candles into the h1 buffer.';
      } else if (progress < 0.80) {
        noteEl.textContent = 'scanning for rsi divergence at support and resistance.';
      } else if (progress < ZF_THRESHOLDS[2]) {
        noteEl.textContent = 'price made a lower low; rsi made a higher low. candidate queued.';
      } else if (progress < ZF_THRESHOLDS[3]) {
        noteEl.textContent = 'first reversal candle closed. the candidate is waiting at the context gate.';
      } else if (gateBlocked) {
        noteEl.textContent = 'context gate: vetoed. the setup is dropped before dispatch.';
      } else if (!emitted) {
        noteEl.textContent = 'context gate clear. waiting for the risk pass.';
      } else {
        noteEl.textContent = 'risk pass done. the signal card would be dispatched.';
      }

      let why = '';
      if (progress < ZF_THRESHOLDS[3]) {
        why = '<b>synthetic replay.</b> no live market data; the engine is still reading candles. the context gate has not been asked yet.';
      } else if (gateBlocked) {
        why = '<b>vetoed.</b> the context gate rejected the candidate before dispatch. <span class="fine">turn the context gate off to see the card it blocked. the replay stops at the decision; no outcome is implied.</span>';
      } else if (emitted) {
        why = '<b>cleared.</b> the deterministic core found the setup, the gate did not object, and the risk pass built the card. this is the shape that would be dispatched — synthetic, not a signal. the replay stops at dispatch; no outcome is implied.';
      } else {
        why = '<b>gate clear.</b> waiting for the risk pass.';
      }
      whyEl.innerHTML = why;
      card.hidden = !emitted;
      clock.textContent = `${String(visible).padStart(2, '0')}/${ZF_N}`;
      scrub.value = String(Math.round(progress * 100));
      draw();
    }

    function setProgress(p) {
      progress = clamp(p, 0, 1);
      render();
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0; playing = false; lastTs = 0;
      playBtn.textContent = 'play replay';
    }
    function tick(ts) {
      if (!playing) return;
      if (!lastTs) lastTs = ts;
      const dt = ts - lastTs;
      lastTs = ts;
      progress += dt / 8400;
      if (progress >= 1) {
        progress = 1;
        stop();
        render();
        return;
      }
      render();
      raf = requestAnimationFrame(tick);
    }
    function play() {
      if (playing) { stop(); return; }
      if (progress >= 1) setProgress(0);
      playing = true;
      playBtn.textContent = 'pause';
      lastTs = 0;
      raf = requestAnimationFrame(tick);
    }

    function size() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      viewW = Math.round(rect.width);
      viewH = Math.round(rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      draw();
    }

    playBtn?.addEventListener('click', play);
    scrub?.addEventListener('input', () => { stop(); setProgress(Number(scrub.value) / 100); });
    veto?.addEventListener('change', () => { render(); });
    if ('ResizeObserver' in window) new ResizeObserver(size).observe(canvas.parentElement);
    addEventListener('resize', size, { passive: true });

    size();
    setProgress(1);

    onceVisible($('#zf-trading'), () => {
      if (started) return;
      started = true;
      if (!reducedMotion) { setProgress(0); play(); }
    }, '0px 0px -25% 0px');
  }

  /* ------------------------------------------------------------------ */
  /* mimmick: fleet snapshot + migration preview                        */
  /* ------------------------------------------------------------------ */
  const MM_STAGES = ['export', 'inspect', 'preview', 'approve', 'cutover', 'observe'];
  const MM_NODES = [
    {
      id: 'fra-1', region: 'frankfurt', status: 'healthy', role: 'static',
      sites: 4, cap: 12, heartbeat: '3s', addr: '10.42.0.11',
      note: 'static node. serves pages from nginx; eligible for new moves.'
    },
    {
      id: 'fra-2', region: 'frankfurt', status: 'healthy', role: 'static',
      sites: 3, cap: 12, heartbeat: '2s', addr: '10.42.0.12',
      note: 'static node. the current target for this move; eligible for new work.'
    },
    {
      id: 'nbg-1', region: 'nuremberg', status: 'draining', role: 'static',
      sites: 8, cap: 12, heartbeat: '9s', addr: '10.42.1.21',
      note: 'draining. sites are moving off; no new placements here until it is empty.'
    },
    {
      id: 'hel-1', region: 'helsinki', status: 'cordoned', role: 'static',
      sites: 0, cap: 12, heartbeat: '1m', addr: '10.42.2.31',
      note: 'cordoned after a patch window. no new placements until an operator uncordons it.'
    },
    {
      id: 'lab-1', region: 'homelab', status: 'healthy', role: 'wordpress pilot',
      sites: 1, cap: 4, heartbeat: '6s', addr: '10.42.3.5',
      note: 'wordpress pilot. healthy, but not a target for a static move.'
    }
  ];

  function initMimmick() {
    const nodesEl = $('#mm-nodes');
    const countEl = $('#mm-count');
    const nameEl = $('#mm-name');
    const statusEl = $('#mm-status');
    const descEl = $('#mm-desc');
    const statsEl = $('#mm-stats');
    const targetEl = $('#mm-target');
    const moveStateEl = $('#mm-move-state');
    const trackEl = $('#mm-track');
    const previewBtn = $('#mm-preview');
    const liveBtn = $('#mm-live');
    const noteEl = $('#mm-note');
    if (!nodesEl || !trackEl) return;

    const byId = new Map(MM_NODES.map((n) => [n.id, n]));
    let selected = 'fra-2';
    let completed = 3;          // export, inspect, preview done; approve is next
    let busy = false;
    let timers = [];
    let started = false;

    const node = () => byId.get(selected);
    const eligible = (n) => !!n && n.status === 'healthy' && n.role === 'static';
    const target = () => (eligible(node()) ? node() : null);

    function clearTimers() {
      timers.forEach((t) => clearTimeout(t));
      timers = [];
    }

    function renderNodes() {
      const healthy = MM_NODES.filter((n) => n.status === 'healthy').length;
      countEl.textContent = `${healthy}/${MM_NODES.length} healthy`;
      nodesEl.replaceChildren(...MM_NODES.map((n) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mm-node' + (n.id === selected ? ' sel' : '');
        b.dataset.id = n.id;
        b.dataset.status = n.status;
        b.setAttribute('aria-pressed', String(n.id === selected));
        b.setAttribute('aria-label', `${n.id}, ${n.region}, ${n.status}, ${n.role}`);
        b.innerHTML = `<span class="mm-dot" aria-hidden="true"></span><span class="mm-nmain"><span class="mm-nname">${esc(n.id)}</span><span class="mm-nregion">${esc(n.region)} · ${n.sites}/${n.cap} sites</span></span><span class="mm-nstate">${esc(n.status)}</span>`;
        b.addEventListener('click', () => selectNode(n.id));
        return b;
      }));
    }

    function renderDetail() {
      const n = node();
      if (!n) return;
      nameEl.textContent = n.id;
      statusEl.textContent = `${n.status} · ${n.role}`;
      statusEl.classList.toggle('bad', n.status !== 'healthy');
      descEl.textContent = n.note;
      statsEl.innerHTML = [
        ['region', n.region],
        ['role', n.role],
        ['capacity', `${n.sites} / ${n.cap} sites`],
        ['heartbeat', `${n.heartbeat} ago`]
      ].map(([k, v]) => `<div class="mm-stat"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    }

    function setNote(text) {
      noteEl.textContent = text;
    }

    function stateLabel() {
      if (!target()) return 'no target';
      if (completed >= 6) return 'live';
      if (completed >= 5) return 'observing';
      if (completed >= 4) return 'cutover';
      if (completed >= 3) return 'preview ready';
      if (completed >= 2) return 'preview';
      if (completed >= 1) return 'inspecting';
      return 'exporting';
    }

    function renderMove() {
      const t = target();
      targetEl.textContent = t ? t.id : 'no eligible target';
      targetEl.classList.toggle('bad', !t);
      moveStateEl.textContent = stateLabel();

      trackEl.replaceChildren(...MM_STAGES.map((label, i) => {
        const d = document.createElement('div');
        const cls = i < completed ? ' done' : (i === completed && completed < 6 ? ' active' : '');
        d.className = 'mm-step' + cls;
        d.innerHTML = `<i>${String(i + 1).padStart(2, '0')}</i><span>${esc(label)}</span>`;
        return d;
      }));

      const tOk = !!t;
      previewBtn.disabled = busy || !tOk;
      liveBtn.disabled = busy || !tOk || completed < 3 || completed >= 6;

      if (!tOk) {
        setNote(`${node().id} is ${node().status} — pick a healthy static node to target.`);
      } else if (completed >= 6) {
        setNote('live. two independent probes green; the old host stays warm for seven days.');
      } else if (completed >= 5) {
        setNote(busy ? 'dns switched. checking tls, content and redirects from two probes.' : 'live observation window.');
      } else if (completed >= 4) {
        setNote('approval recorded. reading dns and the old origin before the switch.');
      } else if (completed >= 3) {
        setNote('private preview ready. no live dns was touched. approving the live switch is a separate step.');
      } else {
        setNote(busy ? 'private preview: export → inspect → preview. no live dns is touched.' : 'preview reset.');
      }
    }

    function renderAll() {
      renderNodes();
      renderDetail();
      renderMove();
    }

    function selectNode(id) {
      if (id === selected) return;
      clearTimers();
      busy = false;
      selected = id;
      completed = 3;
      renderAll();
      const b = nodesEl.querySelector(`[data-id="${id}"]`);
      b?.focus({ preventScroll: true });
    }

    function runPreview() {
      if (busy || !target()) return;
      clearTimers();
      completed = 0;
      busy = true;
      renderMove();
      [1, 2, 3].forEach((step, i) => {
        timers.push(setTimeout(() => {
          completed = step;
          if (step === 3) busy = false;
          renderMove();
        }, 460 * (i + 1)));
      });
    }

    function runLive() {
      if (busy || !target() || completed < 3 || completed >= 6) return;
      clearTimers();
      busy = true;
      completed = 4;
      renderMove();
      timers.push(setTimeout(() => {
        completed = 5;
        renderMove();
      }, 650));
      timers.push(setTimeout(() => {
        completed = 6;
        busy = false;
        renderMove();
      }, 1350));
    }

    previewBtn?.addEventListener('click', runPreview);
    liveBtn?.addEventListener('click', runLive);

    renderAll();
    // auto-run the preview once when the section first comes into view
    if (!reducedMotion) {
      onceVisible($('#mimmick'), () => {
        if (started) return;
        started = true;
        runPreview();
      }, '0px 0px -25% 0px');
    }
  }

  /* ------------------------------------------------------------------ */
  /* homelab: static snapshot graph                                     */
  /* ------------------------------------------------------------------ */
  const LAB_NODES = [
    {
      id: 'internet', label: 'internet', sub: 'uplink', x: 8, y: 23, kind: 'edge',
      title: 'internet', tag: 'edge uplink',
      desc: 'the wan side of the lan. one route in; the router is the only node that touches it. pi-hole uses it for upstream dns.',
      tags: ['wan']
    },
    {
      id: 'router', label: 'lan router', sub: 'dhcp · gateway', x: 25, y: 23,
      title: 'lan router', tag: 'dhcp · gateway',
      desc: 'dhcp, default route and the edge firewall. the lan path in and out; pi-hole forwards upstream through here.',
      tags: ['dhcp', 'gateway']
    },
    {
      id: 'pihole', label: 'pi-hole', sub: 'dns sink', x: 22, y: 74,
      title: 'pi-hole', tag: 'dns sink',
      desc: 'dns sink and ad blocking. listens on port 53 on the lan and the libvirt bridge; forwards upstream over ipv4.',
      tags: ['dns', 'blocklist']
    },
    {
      id: 'host', label: 'homeserver', sub: 'one box · debian', x: 50, y: 48, kind: 'core',
      title: 'homeserver', tag: 'one box · debian',
      desc: 'one debian host. systemd units and kvm guests, each service under its own user, tailscale for remote access.',
      tags: ['debian', 'systemd', 'kvm']
    },
    {
      id: 'netwatch', label: 'netwatch', sub: 'passive nids', x: 74, y: 20,
      title: 'netwatch', tag: 'passive nids',
      desc: 'rust daemon bound to the lan interface. snaplen 128, headers only; device inventory, flow history, budgets, alert rules and the dashboard live in one binary.',
      tags: ['rust', 'pcap', 'sqlite']
    },
    {
      id: 'zf', label: 'zf-trading', sub: 'xauusd engine', x: 83, y: 43,
      title: 'zf-trading', tag: 'xauusd engine',
      desc: 'mt5 feed, deterministic watcher, context gate, dispatcher. runs on its own schedule and writes a market-state digest every scan.',
      tags: ['python', 'mt5', 'llm veto']
    },
    {
      id: 'hermes', label: 'hermes', sub: 'agent gateway', x: 71, y: 66,
      title: 'hermes', tag: 'agent gateway',
      desc: 'self-hosted agent gateway. telegram and whatsapp front ends; the webapp listens on loopback only.',
      tags: ['gateway', 'telegram', 'loopback']
    },
    {
      id: 'vault', label: 'vaultwarden', sub: 'tailnet only', x: 85, y: 84,
      title: 'vaultwarden', tag: 'tailnet only',
      desc: 'password vault. bound to the tailnet; not exposed to the lan or the internet.',
      tags: ['tailnet', 'secrets']
    },
    {
      id: 'sentinel', label: 'sentinel', sub: 'osint', x: 31, y: 89,
      title: 'sentinel', tag: 'tailnet only',
      desc: 'self-hosted osint workspace behind the tailnet. separate app user and service; not part of the public surface.',
      tags: ['tailnet', 'osint']
    }
  ];
  const LAB_EDGES = [
    ['internet', 'router'], ['router', 'host'], ['router', 'pihole'], ['host', 'pihole'],
    ['host', 'netwatch'], ['host', 'zf'], ['host', 'hermes'],
    ['host', 'vault', 'tailnet'], ['host', 'sentinel', 'tailnet']
  ];

  function initHomelab() {
    const canvas = $('#lab-canvas');
    const svg = $('#lab-edges');
    const host = $('#lab-nodes');
    const detail = $('#lab-detail');
    if (!canvas || !svg || !host) return;
    const NS = 'http://www.w3.org/2000/svg';
    const byId = new Map(LAB_NODES.map((n) => [n.id, n]));
    const W = 1000, H = 620;
    const buttons = new Map();
    const edges = [];
    let selected = 'host';
    let raf = 0;

    const mobilePos = {
      internet: [9, 14], router: [34, 14], pihole: [22, 74], host: [52, 49],
      netwatch: [78, 13], zf: [86, 41], hermes: [74, 64],
      vault: [86, 85], sentinel: [30, 91]
    };
    function pos(n) {
      if (innerWidth <= 760 && mobilePos[n.id]) return mobilePos[n.id];
      return [n.x, n.y];
    }
    function edgePath(a, b) {
      const pa = pos(a), pb = pos(b);
      const x1 = pa[0] * W / 100, y1 = pa[1] * H / 100;
      const x2 = pb[0] * W / 100, y2 = pb[1] * H / 100;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const nx = -(y2 - y1) * 0.055, ny = (x2 - x1) * 0.055;
      return `M${x1.toFixed(1)},${y1.toFixed(1)} Q${(mx + nx).toFixed(1)},${(my + ny).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
    }

    LAB_EDGES.forEach(([from, to, kind]) => {
      const a = byId.get(from), b = byId.get(to);
      if (!a || !b) return;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', edgePath(a, b));
      path.setAttribute('class', 'edge' + (kind === 'tailnet' ? ' tailnet' : ''));
      path.dataset.from = from; path.dataset.to = to;
      if (kind === 'tailnet') path.style.strokeDasharray = '3 4';
      svg.append(path);
      const edge = { from, to, el: path, len: 0, dot: null, phase: Math.random(), speed: 0.03 + Math.random() * 0.025 };
      edges.push(edge);
    });
    // append particles after lines so they sit above them
    edges.forEach((edge, i) => {
      try { edge.len = edge.el.getTotalLength(); } catch (_) { edge.len = 3; }
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('r', '2.2');
      dot.setAttribute('class', 'dust');
      dot.style.opacity = String(0.35 + (i % 4) * 0.12);
      svg.append(dot);
      edge.dot = dot;
    });

    LAB_NODES.forEach((n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lab-node' + (n.kind ? ' ' + n.kind : '');
      b.dataset.id = n.id;
      b.style.left = n.x + '%';
      b.style.top = n.y + '%';
      b.setAttribute('aria-label', n.title + ' — ' + (n.tag || ''));
      b.innerHTML = `<i class="orb" aria-hidden="true"></i><span class="lbl">${esc(n.label)}</span>${n.sub ? `<span class="sub">${esc(n.sub)}</span>` : ''}`;
      b.addEventListener('click', () => selectNode(n.id, true));
      b.addEventListener('mouseenter', () => highlight(n.id));
      b.addEventListener('focus', () => highlight(n.id));
      b.addEventListener('mouseleave', () => highlight(selected));
      b.addEventListener('blur', () => highlight(selected));
      host.append(b);
      buttons.set(n.id, b);
    });

    function highlight(id) {
      const touching = new Set();
      edges.forEach((e) => {
        const hit = e.from === id || e.to === id;
        e.el.classList.toggle('active', hit);
        e.el.classList.toggle('dim', !hit);
        if (hit) touching.add(e.from === id ? e.to : e.from);
      });
      buttons.forEach((b, nid) => {
        b.classList.toggle('sel', nid === id);
        b.style.opacity = (nid === id || touching.has(nid) || nid === 'host') ? '' : '0.42';
      });
    }

    function renderDetail(id) {
      const n = byId.get(id);
      if (!n || !detail) return;
      detail.innerHTML = `<div class="title">${esc(n.title)} <span>${esc(n.tag || '')}</span></div><p class="desc">${esc(n.desc)}</p><div class="tags">${n.tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>`;
    }
    function selectNode(id, pin = false) {
      selected = id;
      renderDetail(id);
      highlight(id);
      if (pin) buttons.get(id)?.focus({ preventScroll: true });
    }

    function animate(ts) {
      const sec = ts / 1000;
      edges.forEach((e) => {
        if (!e.dot || !e.len) return;
        const p = (sec * e.speed + e.phase) % 1;
        const pt = e.el.getPointAtLength(p * e.len);
        e.dot.setAttribute('cx', pt.x.toFixed(1));
        e.dot.setAttribute('cy', pt.y.toFixed(1));
      });
      raf = requestAnimationFrame(animate);
    }

    selectNode('host');
    renderDetail('host');

    function layout() {
      LAB_NODES.forEach((n) => {
        const b = buttons.get(n.id);
        if (!b) return;
        const [px, py] = pos(n);
        b.style.left = px + '%';
        b.style.top = py + '%';
      });
      edges.forEach((e) => {
        const a = byId.get(e.from), b = byId.get(e.to);
        if (!a || !b) return;
        e.el.setAttribute('d', edgePath(a, b));
        try { e.len = e.el.getTotalLength(); } catch (_) { e.len = 1; }
      });
      highlight(selected);
    }
    layout();
    let rz;
    addEventListener('resize', () => {
      clearTimeout(rz);
      rz = setTimeout(layout, 120);
    }, { passive: true });

    if (!reducedMotion) raf = requestAnimationFrame(animate);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = 0; }
      else if (!reducedMotion && !raf) raf = requestAnimationFrame(animate);
    });
  }

  /* ------------------------------------------------------------------ */
  /* sentinel: synthetic case graph — provenance + proposal review      */
  /* ------------------------------------------------------------------ */
  const SN_NODES = [
    {
      id: 'person', label: 'n. hale', type: 'person', x: 20, y: 30,
      facts: [['role', 'logistics coordinator'], ['first seen', '2026-12-18'], ['sources', '2 public records']],
      source: { module: 'github_user', evidence: 'profile full name matches the handle and the mailbox local part', record: 'ev_8f2c · github.com/nhale' }
    },
    {
      id: 'email', label: 'n.hale@protonmail.com', type: 'email', x: 50, y: 15,
      facts: [['provider', 'protonmail.com'], ['breach rows', '0 in the simulated set']],
      source: { module: 'dork_engine', evidence: 'address surfaced in a public paste index result; title and snippet kept with the hit', record: 'ev_3c71 · paste index' }
    },
    {
      id: 'handle', label: 'nhale', type: 'username', x: 20, y: 73,
      facts: [['platforms', 'github · gitlab'], ['account age', 'since 2019']],
      source: { module: 'username_enum', evidence: 'same handle on two platforms with the same bio line', record: 'ev_1a90 · github.com/nhale' }
    },
    {
      id: 'domain', label: 'northwind-logistics.co', type: 'domain', x: 79, y: 30,
      facts: [['registrar', 'namecheap'], ['created', '2024-02-11']],
      source: { module: 'whois_lookup', evidence: 'registrant name matches n. hale; privacy proxy disabled', record: 'ev_5be2 · whois record' }
    },
    {
      id: 'sub', label: 'vpn.northwind-logistics.co', type: 'subdomain', x: 79, y: 70,
      facts: [['record', 'A · 203.0.113.42'], ['tls', 'certificate issued 2026-11-02']],
      source: { module: 'dns_enum', evidence: 'address record resolved through a public resolver', record: 'ev_9d07 · dns answer' }
    },
    {
      id: 'ip', label: '203.0.113.42', type: 'ip', x: 49, y: 85,
      facts: [['asn', 'AS64500'], ['netblock', 'documentation range']],
      source: { module: 'asn_info', evidence: 'asn and netblock looked up from the public routing table', record: 'ev_22af · ip whois' }
    }
  ];
  const SN_EDGES = [
    { a: 'person', b: 'email', type: 'linked_email' },
    { a: 'person', b: 'handle', type: 'uses_handle' },
    { a: 'domain', b: 'sub', type: 'subdomain_of' },
    { a: 'sub', b: 'ip', type: 'resolves_to' }
  ];
  const SN_PROPOSALS = [
    {
      id: 'p1', a: 'handle', b: 'domain', type: 'same_operator', rule: 'handle_domain_match',
      conf: 0.62, evidence: 'handle appears in the registrant contact for the domain and the whois name shares the surname.'
    }
  ];

  function initSentinel() {
    const graph = $('#sn-graph');
    const svg = $('#sn-edges');
    const host = $('#sn-nodes');
    const noteEl = $('#sn-note');
    const titleEl = $('#sn-title');
    const typeEl = $('#sn-type');
    const factsEl = $('#sn-facts');
    const sourceEl = $('#sn-source');
    const propsEl = $('#sn-props');
    const countEl = $('#sn-prop-count');
    const resetBtn = $('#sn-reset');
    if (!graph || !svg || !host || !noteEl) return;

    const NS = 'http://www.w3.org/2000/svg';
    const byId = new Map(SN_NODES.map((n) => [n.id, n]));
    const buttons = new Map();
    const props = SN_PROPOSALS.map((p) => ({ ...p, status: 'proposed' }));
    const edges = [];
    let selected = 'person';
    let rz = 0;
    const isMobile = () => innerWidth <= 760;
    const mobilePos = {
      person: [20, 21], email: [50, 16], handle: [17, 55],
      domain: [76, 32], sub: [76, 65], ip: [47, 84]
    };
    const pos = (n) => (isMobile() && mobilePos[n.id] ? mobilePos[n.id] : [n.x, n.y]);

    function edgePath(a, b) {
      const pa = pos(a), pb = pos(b);
      const H = isMobile() ? 800 : 520;
      const x1 = pa[0] * 10, y1 = pa[1] * H / 100;
      const x2 = pb[0] * 10, y2 = pb[1] * H / 100;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const nx = -(y2 - y1) * 0.06, ny = (x2 - x1) * 0.06;
      return `M${x1.toFixed(1)},${y1.toFixed(1)} Q${(mx + nx).toFixed(1)},${(my + ny).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
    }

    SN_EDGES.forEach((e) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('class', 'sn-edge');
      path.dataset.a = e.a; path.dataset.b = e.b;
      svg.append(path);
      edges.push({ ...e, el: path, proposal: null });
    });
    props.forEach((p) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('class', 'sn-edge proposed');
      path.dataset.a = p.a; path.dataset.b = p.b;
      svg.append(path);
      edges.push({ a: p.a, b: p.b, type: p.type, el: path, proposal: p });
    });

    SN_NODES.forEach((n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-node';
      b.dataset.id = n.id;
      b.setAttribute('aria-label', `${n.label}, ${n.type}`);
      const orb = el('span', { className: 'orb' });
      orb.setAttribute('aria-hidden', 'true');
      const lbl = el('span', { className: 'lbl', textContent: n.label });
      const kind = el('span', { className: 'kind', textContent: n.type });
      b.append(orb, lbl, kind);
      b.addEventListener('click', () => { selected = n.id; paint(); });
      host.append(b);
      buttons.set(n.id, b);
    });

    function layout() {
      const H = isMobile() ? 800 : 520;
      svg.setAttribute('viewBox', `0 0 1000 ${H}`);
      SN_NODES.forEach((n) => {
        const b = buttons.get(n.id);
        const [x, y] = pos(n);
        b.style.left = `${x}%`;
        b.style.top = `${y}%`;
      });
      edges.forEach((e) => {
        const a = byId.get(e.a), b = byId.get(e.b);
        if (a && b) e.el.setAttribute('d', edgePath(a, b));
      });
    }

    function paintEdges() {
      edges.forEach((e) => {
        const p = e.proposal;
        const status = p ? p.status : 'accepted';
        const active = selected === e.a || selected === e.b;
        e.el.style.display = status === 'rejected' ? 'none' : '';
        // a pending proposal never dims: it is the one thing asking for a decision
        const dim = !active && !(p && status === 'proposed');
        e.el.setAttribute('class', 'sn-edge'
          + (p && status === 'proposed' ? ' proposed' : '')
          + (active ? ' active' : (dim ? ' dim' : '')));
      });
      const pendingNodes = new Set();
      props.forEach((p) => {
        if (p.status === 'proposed') { pendingNodes.add(p.a); pendingNodes.add(p.b); }
      });
      buttons.forEach((b, id) => {
        b.classList.toggle('sel', id === selected);
        b.classList.toggle('pending', pendingNodes.has(id));
        b.setAttribute('aria-pressed', String(id === selected));
      });
    }

    function paintDetail() {
      const n = byId.get(selected);
      if (!n) return;
      titleEl.textContent = n.label;
      typeEl.textContent = n.type;
      factsEl.replaceChildren(...n.facts.map(([k, v]) => {
        const row = el('div', { className: 'sn-fact' });
        row.append(el('span', { textContent: k }), el('b', { textContent: v }));
        return row;
      }));
      const src = n.source;
      sourceEl.replaceChildren(
        el('span', { className: 'src-k', textContent: 'provenance' }),
        ...[['module', src.module], ['evidence', src.evidence], ['record', src.record]].map(([k, v]) => {
          const row = el('div', { className: 'src-row' });
          row.append(el('span', { textContent: k }), el('b', { textContent: v }));
          return row;
        })
      );
    }

    function paintProps() {
      const pending = props.filter((p) => p.status === 'proposed').length;
      countEl.textContent = `${pending} pending`;
      propsEl.replaceChildren(...props.map((p) => {
        const card = el('div', { className: `sn-prop ${p.status}` });
        const rule = el('div', { className: 'rule' });
        rule.append(el('span', { textContent: `${p.a} → ${p.b} · ${p.type}` }),
          el('b', { textContent: p.conf.toFixed(2) }));
        card.append(rule, el('p', { textContent: p.evidence }));
        if (p.status === 'proposed') {
          const acts = el('div', { className: 'acts' });
          const accept = el('button', { type: 'button', textContent: 'accept' });
          const reject = el('button', { type: 'button', textContent: 'reject' });
          accept.addEventListener('click', () => decide(p, 'accepted'));
          reject.addEventListener('click', () => decide(p, 'rejected'));
          acts.append(accept, reject);
          card.append(acts);
        } else {
          card.append(el('div', {
            className: 'settled',
            textContent: p.status === 'accepted'
              ? 'accepted by operator · edge recorded'
              : 'rejected · no edge drawn'
          }));
        }
        return card;
      }));
    }

    function decide(p, status) {
      p.status = status;
      selected = status === 'accepted' ? p.a : selected;
      noteEl.textContent = status === 'accepted'
        ? `accepted: ${p.a} → ${p.b} · ${p.type} is now an accepted edge. the rule and confidence stay attached to it.`
        : `rejected: ${p.rule} stays on record as a proposal, and no edge is drawn.`;
      paint();
    }

    function paint() {
      paintEdges();
      paintDetail();
      paintProps();
    }

    resetBtn?.addEventListener('click', () => {
      props.forEach((p) => { p.status = 'proposed'; });
      selected = 'person';
      noteEl.textContent = 'click an entity to see the module and evidence behind it. the dashed line is a proposal, not a fact yet.';
      paint();
    });

    addEventListener('resize', () => {
      clearTimeout(rz);
      rz = setTimeout(layout, 120);
    }, { passive: true });

    noteEl.textContent = 'click an entity to see the module and evidence behind it. the dashed line is a proposal, not a fact yet.';
    layout();
    paint();
  }

  /* ------------------------------------------------------------------ */
  try { initRail(); } catch (e) { console.error('rail', e); }
  try { initE2EELoader(); } catch (e) { console.error('e2ee loader', e); }
  try { initNetwatch(); } catch (e) { console.error('netwatch', e); }
  try { initZF(); } catch (e) { console.error('zf', e); }
  try { initMimmick(); } catch (e) { console.error('mimmick', e); }
  try { initSentinel(); } catch (e) { console.error('sentinel', e); }
  try { initHomelab(); } catch (e) { console.error('homelab', e); }
})();
