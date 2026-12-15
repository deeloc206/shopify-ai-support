/* Store chat widget for Shopify. Add to theme.liquid before </body>:
   <script src="{{ 'shopify-chat-widget.js' | asset_url }}" data-endpoint="https://your-n8n.example/webhook/shopify-chat" data-title="Help"></script>
   Talks to the n8n "Shopify store chat assistant" workflow. Keeps the last messages so the
   workflow can see the order number and email the visitor already gave. No dependencies. */
(function () {
  var s = document.currentScript, ep = s.getAttribute('data-endpoint'), title = s.getAttribute('data-title') || 'Help';
  var color = s.getAttribute('data-color') || '#1f3d2b';
  var css = '.scw-btn{position:fixed;right:20px;bottom:20px;width:56px;height:56px;border-radius:50%;border:0;background:' + color + ';color:#fff;font-size:24px;cursor:pointer;z-index:99999;box-shadow:0 4px 14px rgba(0,0,0,.2)}' +
    '.scw-box{position:fixed;right:20px;bottom:88px;width:min(370px,calc(100vw - 40px));height:min(500px,calc(100vh - 120px));background:#fff;color:#111;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.2);display:none;flex-direction:column;font:15px/1.45 system-ui,sans-serif;z-index:99999}' +
    '.scw-box.open{display:flex}.scw-h{padding:12px 14px;font-weight:600;border-bottom:1px solid #eee}.scw-m{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}' +
    '.scw-m div{max-width:85%;padding:8px 11px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}.scw-u{align-self:flex-end;background:' + color + ';color:#fff}.scw-a{align-self:flex-start;background:#f2f2f3}.scw-a small{display:block;color:#666;font-size:12px;margin-top:4px}' +
    '.scw-f{display:flex;gap:6px;padding:8px;border-top:1px solid #eee}.scw-f input{flex:1;font:inherit;font-size:16px;padding:10px;border:1px solid #ddd;border-radius:8px}.scw-f button{font:inherit;padding:0 14px;border:0;border-radius:8px;background:' + color + ';color:#fff}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var btn = document.createElement('button'); btn.className = 'scw-btn'; btn.setAttribute('aria-label', 'Open help chat'); btn.textContent = '?';
  var box = document.createElement('div'); box.className = 'scw-box'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', title);
  box.innerHTML = '<div class="scw-h"></div><div class="scw-m" aria-live="polite"></div><form class="scw-f"><input aria-label="Your message" placeholder="Ask about an order, download or license"><button>Send</button></form>';
  box.querySelector('.scw-h').textContent = title;
  document.body.appendChild(btn); document.body.appendChild(box);
  var msgs = box.querySelector('.scw-m'), form = box.querySelector('form'), input = form.querySelector('input');
  var key = 'scw-history', history = [];
  try { history = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch (e) {}
  function add(t, who, src) { var d = document.createElement('div'); d.className = who; d.textContent = t; if (src) { var sm = document.createElement('small'); sm.textContent = 'Source: ' + src; d.appendChild(sm); } msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; }
  function save() { history = history.slice(-10); try { sessionStorage.setItem(key, JSON.stringify(history)); } catch (e) {} }
  btn.onclick = function () {
    box.classList.toggle('open');
    if (!msgs.children.length) { if (history.length) history.forEach(function (h) { add(h.text, h.role === 'user' ? 'scw-u' : 'scw-a'); }); else add('Hi! I can help with downloads, orders, licenses and files.', 'scw-a'); }
    input.focus();
  };
  form.onsubmit = function (e) {
    e.preventDefault(); var q = input.value.trim(); if (!q) return; input.value = ''; add(q, 'scw-u');
    var body = { message: q, history: history.slice() };
    history.push({ role: 'user', text: q }); save();
    fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (r) { var t = r.reply || 'Sorry, I could not answer that. Please email us.'; add(t, 'scw-a', r.source); history.push({ role: 'assistant', text: t }); save(); })
      .catch(function () { add('Sorry, the assistant is offline right now. Please email us and we will reply.', 'scw-a'); });
  };
})();
