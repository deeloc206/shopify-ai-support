// UI for the Shopify AI support demo. Static: answers come from engine.js; in production the same
// steps run in n8n (n8n/shopify-chat.json and n8n/support-email.json) with Claude or OpenAI.
{
const $ = s => document.querySelector(s), esc = E.esc;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(ok => setTimeout(ok, reduce ? 0 : ms));

/* ================= Part 1: store chat ================= */
const kbIn = $('#c-kb'); kbIn.value = E.KB_DEFAULT;
let C = E.chatInit(), team = [];
const msgs = $('#c-msgs');
const bubble = (who, html) => { const d = document.createElement('div'); d.className = 'm ' + who; d.innerHTML = html; msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d; };
const renderTeam = () => { $('#c-team').innerHTML = team.length ? team.map(t => `<li><b>${t.id ? '#' + t.id + ' ' : ''}${esc(t.reason)}</b> · ${esc(t.email)}<br><span class="mute">${esc(t.text)}</span></li>`).join('') : '<li class="mute">Nothing yet</li>'; };
const renderLookup = ev => {
  $('#c-lookup').innerHTML = `<p style="margin:0 0 6px;font-size:14px">${ev.ok ? 'Order number and email match<span class="ok-b">verified</span>' : 'No order with this number and email<span class="no-b">nothing shared</span>'}</p><div class="tabs" role="group" aria-label="Lookup details"><button data-v="res" aria-pressed="true">Result</button><button data-v="q" aria-pressed="false">GraphQL query</button></div><pre class="code" id="c-lk-pre">${esc(JSON.stringify(ev.result, null, 2))}</pre>`;
  $('#c-lookup').dataset.q = ev.query; $('#c-lookup').dataset.r = JSON.stringify(ev.result, null, 2);
};
$('#c-lookup').addEventListener('click', e => {
  const b = e.target.closest('button[data-v]'); if (!b) return;
  $('#c-lookup').querySelectorAll('button[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b));
  $('#c-lk-pre').textContent = b.dataset.v === 'q' ? $('#c-lookup').dataset.q : $('#c-lookup').dataset.r;
});
const chatSend = async q => {
  q = q.trim(); if (!q) return;
  bubble('me', esc(q));
  const t = bubble('bot typing', '<span class="mute">typing…</span>');
  const out = E.chat(C, q, kbIn.value);
  await wait(out.events.some(e => e.type === 'lookup') ? 700 : 450);
  t.remove();
  out.events.forEach(ev => {
    if (ev.type === 'lookup') renderLookup(ev);
    if (ev.type === 'kb') $('#c-hits').innerHTML = ev.scored.map((s, i) => `<li class="${i === 0 && out.replies[0].meta.startsWith('Source') ? 'hit' : ''}"><span style="width:${Math.min(100, s.score * 9)}%"></span><b>${esc(s.title)}</b><em>${s.score}</em></li>`).join('') || '<li class="mute">Nothing matched</li>';
    if (ev.type === 'handoff') { team.push(ev); renderTeam(); }
    if (ev.type === 'resend') { team.push({ reason: 'Download page emailed automatically', email: ev.to, text: `Order #${ev.order}, no person needed` }); renderTeam(); }
  });
  out.replies.forEach(r => bubble('bot', `${r.html}<small>${esc(r.meta)}</small>`));
};
const chatReset = () => {
  C = E.chatInit(); team = []; msgs.innerHTML = ''; kbIn.value = E.KB_DEFAULT;
  bubble('bot', 'Hi! I can help with downloads, orders, licenses and files from Fernleaf Studio.');
  $('#c-hits').innerHTML = '<li class="mute">Ask a question</li>'; renderTeam();
  $('#c-lookup').innerHTML = '<p class="mute" style="font-size:14px;margin:0">No lookup yet. The bot only searches Shopify after it has both the order number and the checkout email.</p>';
};
$('#c-form').addEventListener('submit', e => { e.preventDefault(); const i = $('#c-in'); const v = i.value; i.value = ''; chatSend(v); });
$('#c-chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) chatSend(b.textContent); });
$('#c-restore').addEventListener('click', () => { kbIn.value = E.KB_DEFAULT; });

/* ================= Part 2: support inbox ================= */
const TAG = { 'Replied automatically': ['auto', 'Answered'], 'Draft saved': ['draft', 'Draft to check'], 'Waiting for approval': ['appr', 'Waiting for approval'], 'Needs a person': ['human', 'Needs a person'], Skipped: ['skip', 'Skipped'], Refunded: ['done', 'Refunded'], Declined: ['done', 'Refund declined'] };
const tag = st => st ? `<i class="tag ${TAG[st][0]}">${TAG[st][1]}</i>` : '<i class="tag wait">New</i>';
const S = { items: [], res: {}, log: [], sel: null, tab: 'reply', clock: 0 };
const stamp = () => { S.clock++; const d = new Date(2026, 11, 15, 11, 20 + S.clock); return d.toTimeString().slice(0, 5); };
const init = () => { S.items = E.EMAILS.map((m, i) => ({ ...m, id: i })); S.res = {}; S.log = []; S.sel = null; S.clock = 0; S.tab = 'reply'; render(); };
const render = () => { renderInbox(); renderDetail(); renderLog(); renderStats(); };
const renderInbox = () => {
  $('#inbox').innerHTML = S.items.map(m => `<li data-id="${m.id}" class="${S.sel === m.id ? 'sel' : ''}" tabindex="0" role="button" aria-label="${esc(m.name + ': ' + m.subj)}"><b>${esc(m.subj)}</b><span class="st">${tag(S.res[m.id] && S.res[m.id].status)}</span><span class="meta">${esc(m.name)} · ${esc(m.from)} · ${esc(m.at)}</span></li>`).join('');
};
const renderStats = () => {
  const v = Object.values(S.res), c = st => v.filter(r => st.includes(r.status)).length;
  $('#s-all').textContent = v.length; $('#s-auto').textContent = c(['Replied automatically']); $('#s-draft').textContent = c(['Draft saved']);
  $('#s-appr').textContent = v.filter(r => r.refund).length; $('#s-human').textContent = c(['Needs a person']);
};
const renderLog = () => {
  $('#log').innerHTML = S.log.length ? S.log.map(r => `<tr><td>${esc(r.time)}</td><td>${esc(r.from)}</td><td>${esc(r.cat)}</td><td>${esc(r.order || '—')}</td><td>${esc(r.action)}</td><td>${tag(r.status)}</td></tr>`).join('') : '<tr><td colspan="6" class="mute">Empty</td></tr>';
};
const replyLabel = r => ({ 'Replied automatically': 'Sent from Gmail', 'Draft saved': 'Saved as a Gmail draft, one click to send', 'Waiting for approval': 'Prepared. It is sent only after the decision in Slack', 'Needs a person': 'Saved as a Gmail draft for the person handling it', Refunded: 'Sent from Gmail after approval', Declined: 'Sent from Gmail after the decision' }[r.status] || '');
const renderDetail = () => {
  const m = S.items.find(x => x.id === S.sel);
  if (!m) { $('#d-title').textContent = 'Pick an email'; $('#d-tag').innerHTML = ''; $('#detail').innerHTML = '<p class="mute">Process the inbox, then open any email to see how the AI read it, what it found in Shopify and what it did.</p>'; return; }
  const r = S.res[m.id];
  $('#d-title').textContent = m.subj; $('#d-tag').innerHTML = tag(r && r.status);
  const orig = `<h3>Original email</h3><p class="mute" style="font-size:13px;margin:0 0 4px">From ${esc(m.name)} &lt;${esc(m.from)}&gt; at ${esc(m.at)}</p><pre class="mail orig">${esc(m.body)}</pre>`;
  if (!r) { $('#detail').innerHTML = '<p class="mute">Not processed yet. Press Process inbox.</p>' + orig; return; }
  const o = r.orders[0];
  const fields = [['Type', `${r.cat} (${r.conf}% sure)`], ['Customer', m.name], ['Shopify order', r.orders.length ? r.orders.map(x => `#${x.id} ${x.items[0].title}, ${E.money(x.items[0].price)}, ${x.date}`).join('; ') : (r.lookup ? 'None found for this email' : '—')], ['Answer source', r.source || '—']];
  const checks = r.checks.length ? `<h3>Checks</h3><ul class="checks">${r.checks.map(c => `<li><span class="${c.ok ? 'ok' : 'bad'}" aria-label="${c.ok ? 'passed' : 'failed'}">${c.ok ? '✓' : '!'}</span>${esc(c.label)}${c.detail ? `<span class="d">${esc(c.detail)}</span>` : ''}</li>`).join('')}</ul>` : '';
  let slack = '';
  if (r.slack) {
    const btn = r.status === 'Waiting for approval' ? `<div class="row"><button class="yes" data-act="approve">Approve refund</button><button data-act="decline">Decline</button></div>` : '';
    const done = r.decided ? `<p class="mute" style="font-size:13px">${esc(r.decided)}</p>` : '';
    slack = `<h3>Slack · #support-approvals</h3><div class="slack"><div class="who"><i>AI</i><b>Support agent</b><span>11:2${Math.min(9, m.id)}</span></div><p>${esc(r.slack.text)}</p>${btn}${done}</div>`;
  }
  const tabs = [['reply', 'Reply'], r.lookup ? ['shopify', 'Shopify lookup'] : null, r.refund && r.status !== 'Declined' ? ['refund', 'Refund API call'] : null].filter(Boolean);
  if (!tabs.some(t => t[0] === S.tab)) S.tab = 'reply';
  const tabBody = S.tab === 'shopify' ? `<pre class="code">${esc(r.lookup.query + '\n\n' + JSON.stringify(r.lookup.result, null, 2))}</pre>` : S.tab === 'refund' ? `<pre class="code">${esc(JSON.stringify(r.refund.mutation, null, 2))}</pre><small>${r.status === 'Refunded' ? 'Sent to the Shopify Admin API after approval.' : 'Prepared. Sent to Shopify only if someone presses Approve.'}</small>` : (r.reply ? `<pre class="mail">${esc(r.reply)}</pre><small>${esc(replyLabel(r))}</small>` : '<p class="mute">No reply. ' + (r.status === 'Skipped' ? 'The email was labelled and archived.' : 'A person writes this one.') + '</p>');
  const tabsHtml = r.status === 'Skipped' ? '' : `<div class="tabs" role="group" aria-label="Details">${tabs.map(([k, l]) => `<button data-tab="${k}" aria-pressed="${S.tab === k}">${l}</button>`).join('')}</div>${tabBody}`;
  $('#detail').innerHTML = `<div class="decision"><b>${esc(r.action)}</b>${esc(r.why)}.</div><dl class="fields">${fields.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${checks}${slack}${tabsHtml}${orig}`;
};
const processOne = m => {
  const r = E.processEmail(m, kbIn.value, { autoSend: $('#auto').checked });
  S.res[m.id] = r; r.row = E.logRow(m, r, stamp()); S.log.push(r.row);
  if (S.sel === null) S.sel = m.id;
};
const run = async () => {
  const btn = $('#run'); btn.disabled = true;
  for (const m of S.items) {
    if (S.res[m.id]) continue;
    btn.textContent = `Reading: ${m.subj.slice(0, 20)}…`;
    await wait(260); processOne(m); render();
  }
  btn.disabled = false; btn.textContent = 'Process inbox';
};
const open = id => { S.sel = id; renderInbox(); renderDetail(); if (innerWidth < 860) $('#d-card').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); };
$('#inbox').addEventListener('click', e => { const li = e.target.closest('li'); if (li) open(+li.dataset.id); });
$('#inbox').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('li')) { e.preventDefault(); open(+e.target.closest('li').dataset.id); } });
$('#detail').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab) { S.tab = b.dataset.tab; renderDetail(); return; }
  const r = S.res[S.sel]; if (!r || !r.refund) return;
  if (b.dataset.act === 'approve') { r.status = 'Refunded'; r.reply = r.replyApprove; r.action = `Refunded ${E.money(r.refund.amount)} on #${r.refund.order} in Shopify and replied`; r.why = 'Approved in Slack'; r.decided = '✓ Approved by Ana. Refund created in Shopify, reply sent.'; S.tab = 'reply'; }
  if (b.dataset.act === 'decline') { r.status = 'Declined'; r.reply = r.replyDecline; r.action = 'Refund declined, polite reply sent'; r.why = 'Declined in Slack'; r.decided = '✕ Declined by Ana. Reply sent, no refund.'; S.tab = 'reply'; }
  Object.assign(r.row, { status: r.status, action: r.action });
  render();
});
$('#run').addEventListener('click', run);
$('#reset').addEventListener('click', init);
$('#auto').addEventListener('change', () => { if (Object.keys(S.res).length) { init(); } });

window.APP = { reset: () => { chatReset(); init(); $('#auto').checked = true; } };
chatReset(); init();
}
