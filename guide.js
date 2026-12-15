// Guided tour for the demo page: "Play the demo" runs a short real scenario,
// "Step by step" lets the visitor click through it. Each page sets window.GUIDE.
(() => {
  const G = window.GUIDE; if (!G) return;
  const $ = s => document.querySelector(s);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = ms => new Promise(ok => setTimeout(ok, reduce ? Math.min(ms, 60) : ms));
  const until = async (fn, max = 15000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > max) return false; await new Promise(ok => setTimeout(ok, 60)); } return true; };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // helpers the page config uses
  const h = {
    sleep, until,
    click: sel => { const el = typeof sel === 'string' ? $(sel) : sel; if (el) el.click(); return el; },
    // type a message the way a visitor would, then wait for the reply to finish
    send: async (form, input, text, msgs) => {
      const box = msgs && $(msgs), n = box ? box.children.length : 0;
      const i = $(input); i.value = '';
      if (!reduce) for (let k = 1; k <= text.length; k += Math.max(1, Math.ceil(text.length / 18))) { i.value = text.slice(0, k); await new Promise(ok => setTimeout(ok, 28)); }
      i.value = text;
      const f = $(form); f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      if (box) { await until(() => box.children.length >= n + 2 && !box.querySelector('.typing')); }
      await sleep(250);
    },
    fill: (sel, text) => { const el = $(sel); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); },
  };

  // build the panel in the hero
  const host = $('#guide'); if (!host) return;
  host.innerHTML = `<div class="g-top"><div><b>See it in action</b><span>${esc(G.intro || 'Press play to watch a real scenario, or go through it one step at a time.')}</span></div>
    <div class="g-btns"><button class="pri g-play" type="button">▶ Play the demo</button><button class="g-by" type="button">Step by step</button></div></div>
    <ol class="g-list">${G.steps.map((s, i) => `<li data-i="${i}"><b>${i + 1}</b><span>${esc(s.title)}</span></li>`).join('')}</ol>`;
  const bar = document.createElement('div'); bar.className = 'g-bar'; bar.hidden = true; bar.setAttribute('role', 'status'); bar.setAttribute('aria-live', 'polite');
  bar.innerHTML = `<div class="wrap g-in"><div class="g-txt"><small></small><b></b><p></p></div><div class="g-ctl"><button class="pri g-next" type="button">Next step →</button><button class="g-stop" type="button">Close</button></div></div>`;
  document.body.appendChild(bar);
  const items = [...host.querySelectorAll('.g-list li')];

  let at = -1, busy = false, auto = false, hl = [], token = 0;
  const clearHl = () => { hl.forEach(el => el.classList.remove('g-hl')); hl = []; };
  const highlight = sels => {
    clearHl();
    (Array.isArray(sels) ? sels : [sels]).filter(Boolean).forEach(s => { const el = typeof s === 'function' ? s() : $(s); if (el) { el.classList.add('g-hl'); hl.push(el); } });
    const first = hl[0]; if (!first) return;
    const r = first.getBoundingClientRect(), vh = innerHeight - (bar.offsetHeight || 0);
    if (r.top < 70 || r.bottom > vh) first.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  };
  const show = (i, state) => {
    items.forEach((li, k) => { li.classList.toggle('done', k < i || (k === i && state === 'done')); li.classList.toggle('now', k === i && state !== 'done'); });
    const s = G.steps[i];
    bar.hidden = false; document.body.classList.add('g-on');
    bar.querySelector('small').textContent = `Step ${i + 1} of ${G.steps.length}`;
    bar.querySelector('b').textContent = s.title;
    bar.querySelector('p').textContent = state === 'done' ? s.note : (s.doing || 'Working…');
    const next = bar.querySelector('.g-next');
    next.disabled = state !== 'done' && !auto;
    next.textContent = auto ? 'Pause' : i === G.steps.length - 1 ? 'Try it yourself' : 'Next step →';
  };
  const finish = () => {
    auto = false; clearHl();
    items.forEach(li => { li.classList.remove('now'); li.classList.add('done'); });
    bar.querySelector('small').textContent = 'Done';
    bar.querySelector('b').textContent = G.end || 'That is the whole flow. Now try it with your own message.';
    bar.querySelector('p').textContent = G.endNote || '';
    const next = bar.querySelector('.g-next'); next.disabled = false; next.textContent = 'Try it yourself';
    at = G.steps.length;
  };
  const runStep = async i => {
    const my = token; busy = true; at = i; show(i, 'doing');
    try { await G.steps[i].run(h); } catch (e) { console.error(e); }
    if (my !== token) return;
    highlight(G.steps[i].show); show(i, 'done'); busy = false;
    if (auto) { await sleep(G.steps[i].pause || 3200); if (my !== token || !auto) return; if (i + 1 < G.steps.length) runStep(i + 1); else finish(); }
  };
  const start = async mode => {
    token++; const my = token; auto = mode === 'play'; busy = true; clearHl();
    items.forEach(li => li.classList.remove('done', 'now'));
    if (G.reset) { try { await G.reset(h); } catch (e) { console.error(e); } }
    if (my !== token) return;
    runStep(0);
  };
  const stop = () => { token++; auto = false; busy = false; clearHl(); bar.hidden = true; document.body.classList.remove('g-on'); items.forEach(li => li.classList.remove('now')); at = -1; };

  host.querySelector('.g-play').addEventListener('click', () => start('play'));
  host.querySelector('.g-by').addEventListener('click', () => start('step'));
  bar.querySelector('.g-stop').addEventListener('click', stop);
  bar.querySelector('.g-next').addEventListener('click', () => {
    if (auto) { auto = false; token++; busy = false; show(at, 'done'); return; } // pause
    if (at >= G.steps.length) { stop(); const t = G.yours && $(G.yours); if (t) { t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' }); t.focus({ preventScroll: true }); } return; }
    if (busy) return;
    if (at + 1 < G.steps.length) runStep(at + 1); else finish();
  });
  items.forEach((li, i) => li.addEventListener('click', () => { if (!busy && at >= 0 && i === at + 1) runStep(i); }));
  addEventListener('keydown', e => { if (e.key === 'Escape' && !bar.hidden) stop(); });
  window.GUIDE_API = { start, stop, state: () => ({ at, busy, auto }) };
})();
