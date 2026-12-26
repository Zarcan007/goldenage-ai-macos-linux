// İnternetten bakma izni: üstteki "İnternet" düğmesi, ayar penceresi, sohbetteki izin kartı ve kaynak satırı.
// Asıl kural ana süreçte (main.js): izin gelmeden hiçbir kaynağa gidilmez.
(function () {
  const $ = (id) => document.getElementById(id);
  const btn = $('webMode');
  const overlay = $('webOverlay');
  const LABELS = { sor: 'İnternet: sorarak', acik: 'İnternet: açık', kapali: 'İnternet: kapalı' };
  let mode = 'sor';
  let onChange = () => {};

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const button = (text, cls, onClick) => {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };

  function paint() {
    window.icons.label(btn, 'globe', LABELS[mode]);
    btn.classList.toggle('on', mode === 'acik');
    for (const r of overlay.querySelectorAll('input[name=webmode]')) r.checked = r.value === mode;
    onChange(mode);
  }
  async function setMode(value) {
    mode = await window.api.setWebMode(value);
    paint();
    window.feedback?.refresh(); // internet kapanınca değerlendirme gönderme de kapanır
  }

  btn.addEventListener('click', () => { paint(); overlay.hidden = false; });
  $('closeWeb').addEventListener('click', () => { overlay.hidden = true; });
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') overlay.hidden = true; });
  for (const r of overlay.querySelectorAll('input[name=webmode]')) r.addEventListener('change', () => setMode(r.value));

  const ready = window.api.webSettings().then((s) => {
    mode = s.mode;
    const list = $('webSources');
    for (const x of s.sources) {
      const li = el('li');
      li.append(el('strong', '', x.name), `: ${x.what}`);
      list.appendChild(li);
    }
    paint();
  });

  // Sohbetteki izin kartı. answer('evet' | 'hayir') bir kere çağrılır.
  function askCard({ sourceName, query }, answer) {
    const card = el('div', 'webcard');
    const name = el('div', 'name'); window.icons.label(name, 'globe', 'Bunun için internete bakayım mı?'); card.appendChild(name);
    const sub = el('div', 'sub');
    sub.append(el('strong', '', sourceName), ' sitesine sadece şu gönderilir: ', el('span', 'sent', query));
    const row = el('div', 'webrow');
    const choose = async (value, save) => {
      row.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      if (save) await setMode('acik');
      answer(value);
    };
    row.append(
      button('Her zaman bak', 'btn', () => choose('evet', true)),
      button('Bu sefer bak', 'btn secondary', () => choose('evet')),
      button('İnternetsiz cevapla', 'btn secondary', () => choose('hayir')),
    );
    card.append(sub, row, el('div', 'sub webhint', '"Her zaman bak" dersen bir daha sorulmaz. Yukarıdaki "İnternet" düğmesinden istediğin zaman değiştirebilirsin.'));
    return card;
  }

  // Cevabın altındaki kaynak satırı (tıklanınca sayfa tarayıcıda açılır)
  function sourceLine(web) {
    const line = el('div', 'websources');
    // Not ana süreçten emojili gelebilir ("🧮 Matematik motoruyla…"): baştaki emoji simgeye çevrilir
    if (web.note) { const n = el('span', 'webnote'); n.innerHTML = window.icons.fromText(web.note); line.append(n); }
    if (web.sources?.length) line.append('Kaynak: ');
    for (const s of web.sources || []) {
      const label = s.title ? `${s.name}, ${s.title}` : s.name;
      if (!s.url) { const d = el('span', 'docsource'); d.innerHTML = window.icons.fromText(label); line.append(d); continue; } // yüklenen belge: açılacak bir adres yok
      const b = button(label, 'weblink', () => window.api.openSource(s.url));
      b.title = s.url;
      line.append(b);
      if (s.license) line.append(` (${s.license})`);
    }
    if (!web.links?.length) return line;
    // Arama düğmeleri: sayfayı uygulama okumaz, kullanıcının tarayıcısında açılır
    const box = el('div', 'weblinks');
    for (const l of web.links) {
      const b = button(l.label, 'searchbtn', () => window.api.openSource(l.url));
      b.insertAdjacentHTML('afterbegin', window.icons.svg('search'));
      b.title = /^https:/.test(l.query) ? `Tarayıcında açılır: ${l.query}` : `Tarayıcında açılır. Aranacak: ${l.query}`;
      box.append(b);
    }
    const all = el('div');
    if (line.childNodes.length) all.append(line);
    all.append(box);
    return all;
  }

  window.web = { askCard, sourceLine, ready, mode: () => mode, setOnChange: (fn) => { onChange = fn; fn(mode); } };
})();
