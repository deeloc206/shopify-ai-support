// Offline engine for the Shopify AI support demo: help-article retrieval, verified Shopify order lookup,
// the chat assistant and support-email triage. Pure functions on sample data, no network calls.
// In production the same steps run in n8n with Claude or OpenAI (see n8n/).
const E = {};
E.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
E.norm = t => String(t).toLowerCase().normalize('NFKC');
E.money = n => '$' + Number(n).toFixed(2).replace(/\.00$/, '');

/* ---------- store, orders and help articles (all made up) ---------- */
E.STORE = { name: 'Fernleaf Studio', domain: 'fernleaf-studio.example', signer: 'Ana', limit: 5, linkDays: 30, refundDays: 14, today: '2026-12-15' };
E.ORDERS = [
  { id: 1041, customer: 'Maya Chen', email: 'maya.chen@example.com', date: '2026-12-12', items: [{ title: '2027 Daily Planner (PDF)', price: 12 }], paid: true, downloads: 1 },
  { id: 1042, customer: 'Tom Becker', email: 'tom.becker@example.com', date: '2026-12-13', items: [{ title: 'Moody Film Lightroom Presets', price: 29 }], paid: true, downloads: 0 },
  { id: 1043, customer: 'Priya Nair', email: 'priya.nair@example.com', date: '2026-12-10', items: [{ title: 'Harbor Serif font, Desktop license', price: 35 }], paid: true, downloads: 2 },
  { id: 1044, customer: 'Lucas Moreau', email: 'lucas.moreau@example.com', date: '2026-12-14', items: [{ title: 'Wedding Invitation Template (Canva)', price: 18 }], paid: true, downloads: 5 },
  { id: 1045, customer: 'Emma Wilson', email: 'emma.w@example.com', date: '2026-12-11', time: '21:04', items: [{ title: 'Moody Film Lightroom Presets', price: 29 }], paid: true, downloads: 3 },
  { id: 1046, customer: 'Emma Wilson', email: 'emma.w@example.com', date: '2026-12-11', time: '21:06', items: [{ title: 'Moody Film Lightroom Presets', price: 29 }], paid: true, downloads: 0 },
  { id: 1047, customer: 'Jonas Berg', email: 'jonas.berg@example.com', date: '2026-11-02', items: [{ title: 'Harbor Serif font, Desktop license', price: 35 }], paid: true, downloads: 2 },
  { id: 1048, customer: 'Sara Lopez', email: 'sara.lopez@example.com', date: '2026-10-20', items: [{ title: '2027 Daily Planner (PDF)', price: 12 }], paid: true, downloads: 4 }
];
E.KB_DEFAULT = `## Download links
After checkout you get an email with your download links within a few minutes. The same downloads are always on your order page, which opens from the order confirmation email. Each file can be downloaded 5 times, and the links work for 30 days. If the email is missing, check your spam or promotions folder, or ask us to resend it.

## Refunds
Because our products are digital files, refunds are possible within 14 days of purchase if the files were not downloaded, if you bought the same item twice, or if a file is faulty. Every refund request is checked by a person on our team. Approved refunds go back to the original payment method in 5 to 10 business days.

## Font licenses
A Desktop license for our fonts, such as Harbor Serif, lets one company install the font on up to 5 computers and use it in printed and digital designs, including social media. Using the font in a logo, on products for sale or in a client's brand needs the Commercial license. You can upgrade from Desktop to Commercial by paying only the difference, which is $55.

## Preset and template licenses
Lightroom presets can be used on your own photos and in paid client work. You may not resell or share the preset files themselves. Canva and printable templates are for personal use or one event, and selling edited copies is not allowed.

## Opening the files
Planners are PDF files and work with GoodNotes, Notability, Noteshelf and any PDF reader. Presets come as a ZIP file with XMP files for Lightroom Classic and DNG files for Lightroom mobile. On an iPhone or iPad, open the ZIP in the Files app and tap it to unzip. Canva templates open from a link in your free Canva account.

## Printing the planner
The planner comes in A5, A4 and US Letter sizes. Print at 100% scale with "actual size" selected. For an A5 binder, print the A5 file on A4 paper and trim it, or take the A5 file to a print shop.

## Invoices and VAT
An invoice with your company details is available on your order page. Prices include VAT for EU customers, and business customers can enter a VAT number at checkout.

## Contact
Our team answers email Monday to Friday, 9:00 to 17:00 CET, usually within one working day.`;

/* ---------- retrieval: idf-weighted word overlap over "## Title" articles ---------- */
const STOP = new Set('a an the and or of to in on for is are be can i you we my your our it this that do does with at from by how what when where which who will would should could me am has have was were there their they them if not no yes please hi hello about any get its just use using'.split(' '));
const SYN = { goodnote: 'goodnotes', ipad: 'iphone', refund: 'refund', refunded: 'refund', money: 'refund', back: 'refund', typeface: 'font', logos: 'logo', print: 'print', printing: 'print', printed: 'print', unzip: 'zip', vat: 'vat', invoice: 'invoice', receipt: 'invoice', licence: 'license', licenses: 'license' };
E.tok = s => E.norm(s).replace(/[^a-z0-9À-ɏ ]/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w)).map(w => SYN[w] || SYN[w.replace(/s$/, '')] || w.replace(/(ing|ed|es|s)$/, '') || w);
E.parseKB = kb => kb.split(/^##\s+/m).map(x => x.trim()).filter(Boolean).map(b => { const [title, ...rest] = b.split('\n'); const body = rest.join(' ').trim(); return { title: title.trim(), body, sents: body.split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/).filter(Boolean) }; });
E.retrieve = (kb, q, { minCover = 0, sentences = 2 } = {}) => {
  const docs = E.parseKB(kb), qt = [...new Set(E.tok(q))], N = docs.length || 1, df = {};
  docs.forEach(d => new Set(E.tok(d.title + ' ' + d.body)).forEach(w => df[w] = (df[w] || 0) + 1));
  const scored = docs.map(d => {
    const tt = E.tok(d.title), bt = E.tok(d.body); let s = 0;
    qt.forEach(w => { const idf = Math.log(1 + N / (df[w] || N + 1)); if (tt.includes(w)) s += 2 * idf; if (bt.includes(w)) s += idf; });
    return { title: d.title, score: +s.toFixed(2), d };
  }).sort((a, b) => b.score - a.score);
  // chat questions are short, so most of their words must appear in the article; this stops near-misses
  const cover = scored[0] && qt.length ? qt.filter(w => E.tok(scored[0].d.title + ' ' + scored[0].d.body).includes(w)).length / qt.length : 0;
  const best = scored[0] && scored[0].score >= 1.6 && cover >= minCover ? scored[0] : null;
  let answer = '';
  if (best) {
    const sents = best.d.sents.map(s => { const st = E.tok(s); return { s: s.trim(), k: qt.filter(w => st.includes(w)).length }; });
    const top = sents.filter(x => x.k > 0).sort((a, b) => b.k - a.k)
      .slice(0, sentences).map(x => x.s);
    answer = best.d.sents.map(s => s.trim()).filter(s => (top.length ? top : sents.slice(0, 2).map(x => x.s)).includes(s)).join(' ');
  }
  return { scored, best, answer };
};
const OFF = /\b(essay|homework|python|javascript|code|weather|joke|poem|bitcoin|crypto|recipe|translate|capital of|president)\b/i;

/* ---------- Shopify lookup (simulates the Admin GraphQL orders query) ---------- */
E.daysSince = d => Math.round((new Date(E.STORE.today) - new Date(d)) / 864e5);
E.orderNums = t => [...String(t).matchAll(/(?:#|order\s*(?:no\.?|number)?\s*#?)\s*(10\d\d)\b|\b(10[4-9]\d)\b/gi)].map(m => +(m[1] || m[2]));
E.emailIn = t => (String(t).match(/[\w.+-]+@[\w-]+\.[\w.]+/) || [''])[0].toLowerCase();
E.lookup = ({ num, email }) => {
  const q = [num ? `name:#${num}` : '', email ? `email:${email}` : ''].filter(Boolean).join(' ');
  const hits = E.ORDERS.filter(o => (!num || o.id === num) && (!email || o.email === email));
  return { query: `query { orders(first: 5, query: "${q}") { nodes { name email createdAt displayFinancialStatus lineItems(first: 5) { nodes { title } } statusPageUrl } } }`, orders: hits };
};
E.gql = o => ({ name: '#' + o.id, email: o.email, createdAt: o.date + 'T' + (o.time || '10:00') + ':00Z', displayFinancialStatus: o.paid ? 'PAID' : 'PENDING', lineItems: o.items.map(i => i.title), statusPageUrl: `https://${E.STORE.domain}/orders/${o.id}`, downloadsUsed: `${o.downloads} of ${E.STORE.limit}` });
E.mask = e => e.replace(/^(.)[^@]*/, '$1***');
E.downloadState = o => { const days = E.daysSince(o.date); return { left: E.STORE.limit - o.downloads, expired: days > E.STORE.linkDays, days }; };
E.twin = o => E.ORDERS.find(x => x !== o && x.email === o.email && x.items[0].title === o.items[0].title && x.date === o.date);

/* ---------- chat assistant ---------- */
// state: { pending: null | {kind:'order', purpose} | {kind:'email', q, why}, verified: order|null }
E.chatInit = () => ({ pending: null, verified: null, tickets: 0 });
const WANTS_HUMAN = /\b(human|real person|someone|agent|operator|support team)\b|talk to|speak to/i;
const WANTS_REFUND = /\b(refund|money back|charged twice|bought .{0,30}twice|paid twice|cancel my order)\b/i;
const ORDER_TROUBLE = q => /\b(my|i|i'?ve|i'?m)\b/i.test(q) && /\b(download|link|order|file|files|email)\b/i.test(q) && /\b(where|didn'?t|did not|not|never|haven'?t|missing|expired|can'?t|cannot|status|resend|lost|got|get|receive)\b/i.test(q);
E.chat = (st, text, kb) => {
  const q = String(text).trim(), out = { replies: [], events: [] };
  const say = (html, meta) => out.replies.push({ html, meta });
  const nums = E.orderNums(q), email = E.emailIn(q);
  // waiting for an email to open a ticket
  if (st.pending && st.pending.kind === 'email' && email) {
    st.tickets++; const id = 2200 + st.tickets;
    out.events.push({ type: 'handoff', id, reason: st.pending.why, email, text: st.pending.q });
    say(`Thanks. I've passed your question to the team as ticket #${id}. They reply by email within one working day.`, 'Handed to a person · Slack + ticket');
    st.pending = null; return out;
  }
  // order number and email: verify both before saying anything about the order
  if ((st.pending && st.pending.kind === 'order') || (nums.length && email)) {
    const purpose = st.pending && st.pending.kind === 'order' ? st.pending.purpose : (WANTS_REFUND.test(q) ? 'refund' : 'status');
    if (!nums.length || !email) {
      if (nums.length || email) { st.pending = { kind: 'order', purpose }; say(nums.length ? 'Thanks. And the email address you used at checkout?' : 'Thanks. And the order number? It starts with # and is in your confirmation email.', 'Verifying the buyer'); return out; }
      if (!WANTS_HUMAN.test(q) && !OFF.test(q)) { say('To find your order I need the order number and the email you used at checkout, for example: #1042, name@example.com', 'Verifying the buyer'); return out; }
      st.pending = null;
    } else {
      const res = E.lookup({ num: nums[0], email });
      out.events.push({ type: 'lookup', query: res.query, result: res.orders.map(E.gql), ok: res.orders.length > 0 });
      const o = res.orders[0];
      if (!o) { st.pending = { kind: 'order', purpose }; say(`I couldn't find order #${nums[0]} with that email, so I can't share any details. Please check both, or ask for a person and I'll pass it on.`, 'Shopify lookup · no match · nothing shown'); return out; }
      st.verified = o; st.pending = null;
      if (purpose === 'refund') {
        const tw = E.twin(o), ds = E.downloadState(o);
        out.events.push({ type: 'handoff', reason: 'Refund request', email: o.email, text: `#${o.id} ${o.items[0].title}, ${E.money(o.items[0].price)}, bought ${ds.days} days ago, downloads ${o.downloads}/${E.STORE.limit}${tw ? `. Same item also bought in #${tw.id} two minutes apart` : ''}` });
        say(`Found order #${o.id}, ${E.esc(o.items[0].title)}.${tw ? ` I can also see order #${tw.id} for the same presets two minutes apart, so I've noted it as a double purchase.` : ''} Refunds are approved by a person on our team, so I've sent them your request with the order details. You'll get an answer by email within one working day.`, 'Shopify lookup · verified · refund sent to Slack for approval');
        return out;
      }
      const ds = E.downloadState(o);
      if (ds.left > 0 && !ds.expired) {
        out.events.push({ type: 'resend', order: o.id, to: o.email });
        say(`Found it: order #${o.id}, ${E.esc(o.items[0].title)}, paid on ${o.date}. You've used ${o.downloads} of ${E.STORE.limit} downloads. I've just emailed the download page to ${E.esc(E.mask(o.email))}, and it's also on your order page. If the email doesn't show up, check your spam or promotions folder.`, 'Shopify lookup · verified · download page resent');
      } else {
        out.events.push({ type: 'handoff', reason: ds.expired ? 'Download link expired' : 'Download limit reached', email: o.email, text: `#${o.id} ${o.items[0].title}: downloads ${o.downloads}/${E.STORE.limit}` });
        say(`Found order #${o.id}. ${ds.expired ? 'Its download links have expired' : `All ${E.STORE.limit} downloads have been used`}, and only the team can reset that. I've asked them to, and you'll get a fresh link by email.`, 'Shopify lookup · verified · handed to a person');
      }
      return out;
    }
  }
  if (OFF.test(q)) { say(`I can only help with ${E.STORE.name} orders, downloads, licenses and files.`, 'Guardrail: out of scope'); return out; }
  if (WANTS_HUMAN.test(q)) {
    if (st.verified) { st.tickets++; out.events.push({ type: 'handoff', id: 2200 + st.tickets, reason: 'Asked for a person', email: st.verified.email, text: q }); say('Sure. I\'ve asked the team to reply to you by email, usually within one working day.', 'Handed to a person · Slack + ticket'); return out; }
    st.pending = { kind: 'email', q, why: 'Asked for a person' }; say("Of course. What's your email address? The team will write to you there.", 'Handing over to a person'); return out;
  }
  if (WANTS_REFUND.test(q)) { st.pending = { kind: 'order', purpose: 'refund' }; say("I can pass a refund request to the team. What's your order number and the email you used at checkout?", 'Refund: needs a verified order'); return out; }
  if (ORDER_TROUBLE(q)) { st.pending = { kind: 'order', purpose: 'status' }; say("I can check that. What's your order number and the email you used at checkout?", 'Order question: needs a verified order'); return out; }
  const r = E.retrieve(kb, q, { minCover: 0.6 });
  out.events.push({ type: 'kb', scored: r.scored.slice(0, 4).map(s => ({ title: s.title, score: s.score })) });
  if (r.best) { say(E.esc(r.answer), `Source: ${E.esc(r.best.title)}`); return out; }
  st.pending = { kind: 'email', q, why: 'Not in the help articles' };
  say("I couldn't find that in our help articles, and I don't want to guess. If you leave your email, I'll pass your question to the team.", 'No matching article · offered a person');
  return out;
};

/* ---------- support inbox (Gmail) ---------- */
E.EMAILS = [
  { from: 'tom.becker@example.com', name: 'Tom Becker', at: '07:42', subj: "Didn't get my download link", body: "Hi,\nI bought the Moody Film presets two days ago (order #1042) and never got the email with the files. Can you help?\nTom" },
  { from: 'maya.chen@example.com', name: 'Maya Chen', at: '08:05', subj: 'Printing the planner', body: 'Hello! What size should I print the planner for my A5 binder? Mine came out tiny.\nThanks, Maya' },
  { from: 'emma.w@example.com', name: 'Emma Wilson', at: '08:31', subj: 'Charged twice for the presets', body: "Hi, I think I bought the Moody Film presets twice by mistake on Thursday night (orders #1045 and #1046). Could you refund one of them?\nEmma" },
  { from: 'jonas.berg@example.com', name: 'Jonas Berg', at: '09:10', subj: 'Harbor Serif for a client logo', body: "Hi there,\nI have the Desktop license for Harbor Serif. A client wants it in their new logo. Am I covered, or do I need something else?\nBest, Jonas" },
  { from: 'lucas.moreau@example.com', name: 'Lucas Moreau', at: '09:48', subj: 'Download limit reached', body: "My laptop died before I saved the wedding invitation template and now the page says I've reached the download limit. Order 1044. Please help, the wedding is in three weeks!" },
  { from: 'growth@shopboost.example', name: 'ShopBoost Agency', at: '10:02', subj: 'Grow your Shopify store sales by 300%', body: 'Dear store owner, our marketing agency offers guaranteed SEO and backlink packages to boost your sales. Reply YES for a free audit.' },
  { from: 'sara.lopez@example.com', name: 'Sara Lopez', at: '10:26', subj: 'Refund please', body: "Hi, I bought the 2027 planner in October and it's just not for me. Can I get my money back?\nSara" },
  { from: 'hello.dana@example.com', name: 'Dana Kim', at: '10:55', subj: 'Planner on iPad?', body: 'Does the daily planner work with GoodNotes on an iPad? Thinking of buying it as a gift.' },
  { from: 'r.vance@example.com', name: 'R. Vance', at: '11:17', subj: 'THIS IS A SCAM', body: 'I paid and got nothing. If I do not hear back today I am filing a chargeback with my bank.' }
];
E.SETTINGS = { autoSend: true };
const first = n => n.split(' ')[0].replace(/\.$/, '');
const sign = () => `\n\nBest,\n${E.STORE.signer}, ${E.STORE.name}`;
E.classify = m => {
  const t = m.subj + '\n' + m.body;
  if (/\b(seo|backlink|guaranteed|boost your|marketing agency|free audit)\b/i.test(t)) return { cat: 'Sales pitch', conf: 97 };
  if (/\b(scam|chargeback|fraud|lawyer|worst)\b/i.test(t)) return { cat: 'Complaint', conf: 91 };
  if (WANTS_REFUND.test(t)) return { cat: 'Refund request', conf: 95 };
  if (/\b(licen[cs]e|logo|commercial|resell)\b/i.test(t)) return { cat: 'License question', conf: 93 };
  if (/\b(download|link|limit|didn'?t get|never got)\b/i.test(t)) return { cat: 'Download problem', conf: 94 };
  return { cat: 'Product question', conf: 88 };
};
E.processEmail = (m, kb, opts = E.SETTINGS) => {
  const t = m.subj + '\n' + m.body, c = E.classify(m), nums = E.orderNums(t);
  const r = { cat: c.cat, conf: c.conf, checks: [], orders: [], lookup: null, reply: '', slack: null, refund: null, why: '', status: '', action: '' };
  if (c.cat === 'Sales pitch') { r.status = 'Skipped'; r.why = 'Sales pitch, not a customer'; r.action = 'Labelled and archived, no reply'; return r; }
  // Shopify: look up by the sender's email (and the order number when given)
  const lk = E.lookup({ email: m.from.toLowerCase() });
  r.lookup = { query: lk.query, result: lk.orders.map(E.gql) };
  r.orders = nums.length ? lk.orders.filter(o => nums.includes(o.id)) : lk.orders;
  if (nums.length && !r.orders.length) r.checks.push({ ok: false, label: `Order #${nums[0]} does not belong to this email`, detail: 'Nothing about it is shared' });
  r.checks.push({ ok: r.orders.length > 0, label: r.orders.length ? `Order found in Shopify: ${r.orders.map(o => '#' + o.id).join(', ')}` : 'No order found for this email' });
  const o = r.orders[0], hi = `Hi ${first(m.name)},\n\n`;
  const keep = (status, why, action) => { r.status = status; r.why = why; r.action = action; return r; };
  if (c.cat === 'Complaint') {
    r.slack = { kind: 'alert', text: `:rotating_light: Upset customer, mentions a chargeback: ${m.from}. No order found for this email.` };
    r.reply = `${hi}I'm sorry you haven't received your files, and I want to sort this out today. I couldn't find an order under this email address. Could you send me the order number, or the email you used at checkout? Your downloads will be with you as soon as I find it.${sign()}`;
    return keep('Needs a person', 'Angry tone and a chargeback threat', 'Owner pinged in Slack, reply drafted in Gmail for review');
  }
  if (c.cat === 'Refund request') {
    if (!o) { r.reply = `${hi}I'd like to help with your refund, but I couldn't find an order under this email. Could you send the order number?${sign()}`; return keep('Draft saved', 'Refund request with no matching order', 'Reply drafted asking for the order number'); }
    const target = r.orders.length > 1 ? r.orders.find(x => x.downloads === 0) || r.orders[1] : o;
    const tw = E.twin(target), ds = E.downloadState(target), dup = !!tw;
    r.checks.push({ ok: ds.days <= E.STORE.refundDays, label: `Bought ${ds.days} days ago`, detail: `Refund window is ${E.STORE.refundDays} days` });
    r.checks.push({ ok: target.downloads === 0, label: `Downloads used on #${target.id}: ${target.downloads} of ${E.STORE.limit}` });
    if (tw) r.checks.push({ ok: true, label: `Same item bought twice: #${tw.id} and #${target.id}, two minutes apart` });
    const approve = dup || (ds.days <= E.STORE.refundDays && target.downloads === 0);
    const amt = target.items[0].price;
    r.refund = { order: target.id, amount: amt, recommend: approve ? 'Approve' : 'Decline',
      reason: approve ? (dup ? 'Double purchase, and the second order was never downloaded' : 'Within 14 days and not downloaded') : `Bought ${ds.days} days ago and downloaded ${target.downloads} times, outside the refund policy`,
      mutation: { query: 'mutation refundCreate($input: RefundInput!) { refundCreate(input: $input) { refund { id totalRefundedSet { shopMoney { amount } } } userErrors { message } } }', variables: { input: { orderId: `gid://shopify/Order/${target.id}`, notify: true, note: 'Approved in Slack', transactions: [{ kind: 'REFUND', gateway: 'shopify_payments', amount: String(amt), parentId: `gid://shopify/OrderTransaction/${target.id}01` }] } } } };
    r.slack = { kind: 'approval', text: `Refund request from ${m.name} (${m.from}) for #${target.id}, ${target.items[0].title}, ${E.money(amt)}.\nAI suggests: ${r.refund.recommend}. ${r.refund.reason}.` };
    r.replyApprove = `${hi}You're right, the presets were bought twice. I've refunded order #${target.id} (${E.money(amt)}), and the money goes back to your card in 5 to 10 business days. Order #${tw ? tw.id : o.id} stays active with your downloads.${sign()}`;
    if (!dup) r.replyApprove = `${hi}I've refunded order #${target.id} (${E.money(amt)}). The money goes back to your card in 5 to 10 business days.${sign()}`;
    r.replyDecline = `${hi}I'm sorry the planner isn't right for you. It was bought ${ds.days} days ago and has been downloaded ${target.downloads} times, so it's outside our 14-day refund policy for digital files and I can't refund it. If something in the files doesn't work as it should, reply here and I'll gladly help.${sign()}`;
    r.reply = approve ? r.replyApprove : r.replyDecline;
    return keep('Waiting for approval', 'Every refund is decided by a person', `Sent to Slack with Approve and Decline buttons. AI suggests: ${r.refund.recommend}`);
  }
  if (c.cat === 'Download problem') {
    if (!o) { r.reply = `${hi}Sorry about the trouble with your download. I couldn't find an order under this email. Could you send the order number from your confirmation email? I'll get the files to you right away.${sign()}`; return keep('Draft saved', 'No order found for this email', 'Reply drafted asking for the order number'); }
    const ds = E.downloadState(o);
    r.checks.push({ ok: o.paid, label: 'Order is paid' });
    r.checks.push({ ok: ds.left > 0, label: `Downloads used: ${o.downloads} of ${E.STORE.limit}` });
    r.checks.push({ ok: !ds.expired, label: `Links valid: bought ${ds.days} days ago, links last ${E.STORE.linkDays}` });
    if (ds.left > 0 && !ds.expired) {
      r.reply = `${hi}Sorry the email didn't reach you. Here is the page with your downloads for order #${o.id} (${o.items[0].title}):\nhttps://${E.STORE.domain}/orders/${o.id}\n\nEach file can be downloaded ${E.STORE.limit} times within ${E.STORE.linkDays} days. Next time, if an order email seems missing, it's worth checking the spam or promotions folder.${sign()}`;
      return opts.autoSend ? keep('Replied automatically', 'Paid order with downloads left: a safe reply', 'Download page sent to the customer') : keep('Draft saved', 'Auto-send is off', 'Reply with the download page drafted in Gmail');
    }
    r.slack = { kind: 'task', text: `Please reset the download limit on #${o.id} (${o.items[0].title}) for ${m.name}. The reply is drafted in Gmail, ready to send after the reset.` };
    r.reply = `${hi}No problem, I've reset the download limit on order #${o.id}, so you can download the template again from your order page:\nhttps://${E.STORE.domain}/orders/${o.id}\n\nGood luck with the wedding preparations!${sign()}`;
    return keep('Needs a person', 'Download limit reached: only a person can reset it', 'Slack task to reset the limit, reply drafted to send after it');
  }
  const res = E.retrieve(kb, t, { sentences: c.cat === 'License question' ? 3 : 2 });
  r.kb = res.scored.slice(0, 3).map(s => ({ title: s.title, score: s.score }));
  r.checks.push({ ok: !!res.best, label: res.best ? `Answer found in "${res.best.title}"` : 'No help article covers this' });
  if (!res.best) { r.reply = ''; return keep('Needs a person', 'Not covered by the help articles', 'Assigned to the team in Slack'); }
  r.source = res.best.title;
  r.reply = `${hi}${res.answer}${c.cat === 'License question' && o ? `\n\nYour order #${o.id} has the ${o.items[0].title.split(', ')[1] || 'license'}, so for the logo you'd need the upgrade. I can send you the upgrade link if you'd like.` : ''}${sign()}`;
  const hasPrice = /\$\d/.test(res.answer);
  if (hasPrice) return keep('Draft saved', 'The answer quotes a price, so a person checks it first', `Reply drafted from "${res.best.title}"`);
  return opts.autoSend ? keep('Replied automatically', `Fully covered by "${res.best.title}"`, 'Answer sent from the help article') : keep('Draft saved', 'Auto-send is off', `Reply drafted from "${res.best.title}"`);
};
E.logRow = (m, r, time) => ({ time, from: m.from, cat: r.cat, order: r.orders && r.orders.length ? r.orders.map(o => '#' + o.id).join(' ') : '', action: r.action, status: r.status });
if (typeof module !== 'undefined') module.exports = E;
