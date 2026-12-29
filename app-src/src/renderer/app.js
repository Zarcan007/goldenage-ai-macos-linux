// Sohbet arayüzü
const $ = (id) => document.getElementById(id);
const messagesEl = $('messages');
const input = $('input');
const sendBtn = $('send');
const modelSel = $('model');
const statusEl = $('status');
const chatListEl = $('chatList');

let chat = null;     // Açık sohbet: { id, title, model, createdAt, updatedAt, messages: [...] }
let current = null;  // Şu an cevap yazan istek: { id, turn, bubble, text } (fotoğrafta image: true)
let imageMode = false; // "Fotoğraf" düğmesi açık mı

// ---------- Mesajları ekrana çizme ----------

// Boş sohbetteki örnek kartlar: tıklanınca soru gönderilmez, yazma kutusuna yazılır (kullanıcı değiştirip gönderir)
const SUGGESTIONS = [
  { icon: 'ruler', title: 'Matematik çöz', text: '2x + 5 = 17 denklemini adım adım çöz' },
  { icon: 'lang', title: 'İngilizce kelime', text: 'go fiilinin V2 ve V3 hâli ne?' },
  { icon: 'book', title: 'Konu anlat', text: 'Fotosentezi 9. sınıf seviyesinde anlat' },
  { icon: 'feather', title: 'Yazı yaz', text: 'Okul gezisi hakkında kısa bir hikâye yaz' },
  { icon: 'code', title: 'Kod yaz', text: 'Python ile basit bir hesap makinesi yaz' },
  { icon: 'brush', title: 'Fotoğraf çiz', text: 'Gün batımında sahilde bir deniz feneri', image: true },
];

function showEmpty() {
  messagesEl.innerHTML =
    '<div class="welcome"><div class="logo"></div><h1>Merhaba! Ne yapalım?</h1>' +
    '<p>Bu bilgisayarda, internetsiz çalışıyorum. Sen izin vermeden yazdıkların hiçbir yere gönderilmez.<br>Aşağıdan bir şey seç ya da direkt yaz.</p>' +
    '<div class="wcards"></div>' +
    '<div class="tip">İpucu: <kbd>Ctrl</kbd> + <kbd>N</kbd> yeni sohbet · <kbd>Ctrl</kbd> + <kbd>K</kbd> sohbetlerde ara · sohbete sağ tıkla: adlandır, sabitle</div></div>';
  const box = messagesEl.querySelector('.wcards');
  for (const s of SUGGESTIONS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'wcard';
    const b = document.createElement('b');
    window.icons.label(b, s.icon, s.title);
    const span = document.createElement('span');
    span.textContent = `"${s.text}"`;
    card.append(b, span);
    card.addEventListener('click', () => {
      setImageMode(!!s.image);
      input.value = s.text;
      input.dispatchEvent(new Event('input'));
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
    box.appendChild(card);
  }
}

// Düğme simgeleri (sabit metin; kullanıcı verisi içermez)
const ICONS = {
  speak: '<svg viewBox="0 0 24 24"><path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M12 4v11"/><path d="M7 10.5l5 5 5-5"/><path d="M5 20h14"/></svg>',
  retry: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M7 10v10H4V10z"/><path d="M7 10l4-7a2 2 0 0 1 3 2l-1 4h6a2 2 0 0 1 2 2.3l-1.3 7A2 2 0 0 1 17.7 20H7"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M7 14V4H4v10z"/><path d="M7 14l4 7a2 2 0 0 0 3-2l-1-4h6a2 2 0 0 0 2-2.3l-1.3-7A2 2 0 0 0 17.7 4H7"/></svg>',
};

// Beğen / beğenme: bu bilgisayarda, sohbetin içinde saklanır. Geliştiriciye sadece kullanıcı izin verirse gönderilir (feedback.js).
// "Yeniden oluştur" ya da düzenleme beğeni verilmiş bir cevabı siler. Değerlendirme kaybolmasın diye
// soru + cevap + değerlendirme sohbet dosyasında ayrı bir listede (ekranda görünmez) saklanır.
function keepFeedback(fromIndex) {
  chat.messages.slice(fromIndex).forEach((m, i) => {
    if (!m.feedback) return;
    const at = fromIndex + i;
    const question = chat.messages.slice(0, at).reverse().find((x) => x.role === 'user');
    chat.feedbackLog = chat.feedbackLog || [];
    chat.feedbackLog.push({
      question: question?.content || '',
      answer: m.content || (m.image ? '[fotoğraf] ' + (m.image.prompt || '') : ''),
      feedback: m.feedback,
      at: Date.now(),
    });
  });
}

function feedbackButtons(m) {
  const up = iconButton('up', 'İyi cevap', () => setFeedback('up'));
  const down = iconButton('down', 'Kötü cevap', () => setFeedback('down'));
  const paint = () => {
    up.classList.toggle('on', m.feedback === 'up');
    down.classList.toggle('on', m.feedback === 'down');
  };
  function setFeedback(value) {
    if (m.feedback === value) delete m.feedback; // ikinci tıklama geri alır
    else m.feedback = value;
    paint();
    saveChat();
    const turn = up.closest('.turn');
    if (!turn || m.image) return; // fotoğraflar gönderilmez
    const question = chat.messages.slice(0, chat.messages.indexOf(m)).reverse().find((x) => x.role === 'user');
    window.feedback.offer(turn, m.feedback && { rating: m.feedback, question: question?.content || '', answer: m.content, model: m.model || chat.model || '' });
  }
  paint();
  return [up, down];
}

function iconButton(name, title, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'act ' + name;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.innerHTML = ICONS[name];
  btn.addEventListener('click', () => onClick(btn));
  return btn;
}

async function copyText(text, btn) {
  await navigator.clipboard.writeText(text);
  btn.innerHTML = ICONS.check;
  btn.title = 'Kopyalandı';
  setTimeout(() => { btn.innerHTML = ICONS.copy; btn.title = 'Kopyala'; }, 1500);
}

// Bir mesaj = balon + altında düğmeler
function buildTurn(m, index) {
  const turn = document.createElement('div');
  turn.className = `turn ${m.role}`;
  if (m.image) return buildImageTurn(m, turn);
  if (m.quiz) { turn.dataset.i = String(index); return buildQuizTurn(m, turn, index); }
  if (m.agent) return buildAgentTurn(m, turn, index);
  const bubble = document.createElement('div');
  bubble.className = `msg ${m.role}`;
  setContent(bubble, m.role, m.content);
  if (m.mode === 'image') {
    const tag = document.createElement('div');
    tag.className = 'modetag';
    window.icons.label(tag, 'brush', 'Fotoğraf isteği');
    bubble.prepend(tag);
  }
  turn.appendChild(bubble);
  if (m.web) turn.appendChild(window.web.sourceLine(m.web));

  const bar = document.createElement('div');
  bar.className = 'actions';
  bar.appendChild(iconButton('copy', 'Kopyala', (btn) => copyText(m.content, btn)));
  if (m.role === 'user') {
    bar.appendChild(iconButton('edit', 'Düzenle', () => startEdit(index)));
  } else {
    bar.append(...feedbackButtons(m));
    bar.appendChild(iconButton('speak', 'Sesli oku', () => speak(m.content)));
    bar.appendChild(iconButton('retry', 'Yeniden oluştur', regenerate)); // sadece son cevapta görünür (CSS)
    if (m.meta) {
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = m.meta;
      bar.appendChild(meta);
    }
  }
  turn.appendChild(bar);
  if (m.alt && index === chat.messages.length - 1) turn.appendChild(altLine(m.alt));
  return turn;
}

// "Bunu mu demek istedin?": mesaj iki anlama gelebiliyorsa en yakın cevap verilir, öbür anlam için düğme.
// Basınca bu cevap silinir, aynı soru öbür yoldan cevaplanır (sadece son cevapta görünür).
function altLine(alt) {
  const line = document.createElement('div');
  line.className = 'altline';
  const text = document.createElement('span');
  text.textContent = 'Bunu mu demek istedin?';
  const btn = document.createElement('button');
  btn.className = 'altbtn';
  // Eski sohbetlerde düğme yazısı emojiyle kayıtlı: emojiyi at, simgeyi türüne göre koy
  window.icons.label(btn, alt.force === 'web' ? 'globe' : 'chat', window.icons.strip(alt.label));
  btn.addEventListener('click', () => regenerate(alt.force));
  line.append(text, btn);
  return line;
}

// Kaydedilmeyen bilgi satırı (durduruldu / hata) + "Yeniden dene"
function buildNote(text, isError) {
  const turn = document.createElement('div');
  turn.className = 'turn assistant note';
  const bubble = document.createElement('div');
  bubble.className = 'msg assistant' + (isError ? ' error' : ' muted');
  bubble.textContent = text;
  const bar = document.createElement('div');
  bar.className = 'actions';
  const retry = iconButton('retry', 'Yeniden dene', regenerate);
  retry.append(' Yeniden dene');
  bar.appendChild(retry);
  turn.append(bubble, bar);
  return turn;
}

function renderMessages() {
  if (!chat || !chat.messages.length) return showEmpty();
  messagesEl.innerHTML = '';
  chat.messages.forEach((m, i) => messagesEl.appendChild(buildTurn(m, i)));
  scrollToBottom(true);
}

// Kullanıcının yazdığı düz metin olarak, modelin cevabı Markdown olarak gösterilir
function setContent(el, role, text) {
  if (role === 'assistant') el.innerHTML = window.markdown.render(text);
  else el.textContent = text;
}

// Kullanıcı yukarı kaydırdıysa cevap gelirken onu zorla aşağı çekme
let stickToBottom = true;
const toBottomBtn = $('toBottom');
messagesEl.addEventListener('scroll', () => {
  stickToBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80;
  toBottomBtn.hidden = stickToBottom;
});
toBottomBtn.addEventListener('click', () => {
  messagesEl.scrollTo({ top: messagesEl.scrollHeight, behavior: 'smooth' });
});
function scrollToBottom(force) {
  if (force || stickToBottom) {
    messagesEl.scrollTop = messagesEl.scrollHeight;
    stickToBottom = true;
    toBottomBtn.hidden = true;
  }
}

// Kod bloklarındaki "Kopyala" düğmeleri (kod blokları sonradan eklendiği için tek bir dinleyici yeterli)
messagesEl.addEventListener('click', async (e) => {
  // Formül: "LaTeX" düğmesi ya da satır içi formüle tıklama, formülün LaTeX yazılışını kopyalar
  const tex = e.target.closest('.texcopy') || e.target.closest('.msg.assistant math');
  if (tex) {
    const math = tex.matches('math') ? tex : tex.parentElement.querySelector('math');
    const src = math?.querySelector('annotation')?.textContent;
    if (!src) return;
    await navigator.clipboard.writeText(src);
    const flash = tex.matches('math') ? tex.closest('.math') || tex : tex;
    flash.classList.add('copied');
    if (tex.classList.contains('texcopy')) { window.icons.label(tex, 'check', 'Kopyalandı'); setTimeout(() => { window.icons.label(tex, 'copy', 'LaTeX'); }, 1500); }
    setTimeout(() => flash.classList.remove('copied'), 900);
    return;
  }
  const kaydet = e.target.closest('.savecode');
  if (kaydet) {
    const r = await window.api.saveCode({ code: kaydet.closest('.codeblock').querySelector('code').textContent, lang: kaydet.dataset.lang });
    if (r.canceled) return;
    kaydet.textContent = r.ok ? 'Kaydedildi ✓' : 'Kaydedilemedi';
    kaydet.title = r.ok ? r.filePath : r.message;
    setTimeout(() => (kaydet.textContent = 'Kaydet'), 2500);
    return;
  }
  const btn = e.target.closest('.copy');
  if (!btn || btn.classList.contains('act')) return;
  const code = btn.closest('.codeblock').querySelector('code').textContent;
  await navigator.clipboard.writeText(code);
  btn.textContent = 'Kopyalandı ✓';
  setTimeout(() => (btn.textContent = 'Kopyala'), 1500);
});

// ---------- Düzenleme ve yeniden oluşturma ----------

// Kullanıcı eski bir mesajını düzenler: o mesajdan sonraki her şey silinir, sohbet oradan devam eder
function startEdit(index) {
  if (current) return;
  const turn = messagesEl.children[index];
  const bubble = turn.querySelector('.msg');
  const original = chat.messages[index].content;
  const later = chat.messages.length - index - 1;

  const editor = document.createElement('div');
  editor.className = 'editor';
  const box = document.createElement('textarea');
  box.value = original;
  const row = document.createElement('div');
  row.className = 'editrow';
  const hint = document.createElement('span');
  hint.className = 'edithint';
  hint.textContent = later ? 'Gönderince bu mesajdan sonraki konuşma silinir' : '';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn secondary';
  cancel.textContent = 'İptal';
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'btn';
  save.textContent = 'Gönder';
  row.append(hint, cancel, save);
  editor.append(box, row);

  turn.classList.add('editing');
  bubble.replaceWith(editor);
  const grow = () => { box.style.height = 'auto'; box.style.height = box.scrollHeight + 'px'; };
  box.addEventListener('input', grow);
  grow();
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);

  const close = () => { turn.classList.remove('editing'); editor.replaceWith(bubble); };
  const submit = async () => {
    const text = box.value.trim();
    if (!text || current || (!modelSel.value && !chat.messages[index].mode)) return;
    if (text === original && !later) { close(); return; }
    const mode = chat.messages[index].mode;
    if (mode !== 'image' && kilitli() && await beklemeli(text)) return;
    keepFeedback(index);
    chat.messages = chat.messages.slice(0, index);
    chat.messages.push(mode ? { role: 'user', content: text, mode } : { role: 'user', content: text });
    refreshTitle();
    chat.model = modelSel.value;
    saveChat().then(renderChatList);
    renderMessages();
    respond();
  };
  cancel.addEventListener('click', close);
  save.addEventListener('click', submit);
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  });
}

// Son cevabı silip aynı soruya yeniden cevap ürettir
async function regenerate(force = '') {
  if (typeof force !== 'string') force = ''; // düğmeler tıklanan düğmeyi de gönderiyor
  if (current || !chat) return;
  if (chat.messages.findLast((m) => m.role === 'user')?.mode !== 'image' && kilitli() && await beklemeli()) return;
  if (chat.messages.at(-1)?.role === 'assistant') {
    keepFeedback(chat.messages.length - 1);
    chat.messages.pop();
  }
  if (!chat.messages.length) return;
  chat.model = modelSel.value;
  saveChat();
  renderMessages();
  respond(force);
}

// ---------- Sohbet geçmişi ----------

// İzin kartı açıkken başka sohbete geçilirse istek bırakılır (yoksa tıklamalar boşa giderdi)
function dropPendingAsk() {
  if (!current?.asking) return;
  window.api.stop(current.id);
  current.turn.remove();
  current = null;
  setBusy(false);
}

function newChat() {
  endVoice();
  speaker.stop();
  dropPendingAsk();
  if (current) return; // cevap yazılırken sohbet değiştirme
  chat = null;
  pendingDoc = null;
  showDoc();
  agentRoot = null;
  showAgent();
  showEmpty();
  renderChatList();
  input.focus();
}

async function openChat(id) {
  endVoice();
  speaker.stop();
  if (chat?.id === id) return;
  dropPendingAsk();
  if (current) return;
  chat = await window.api.loadChat(id);
  pendingDoc = null;
  showDoc();
  if (chat.model && [...modelSel.options].some((o) => o.value === chat.model)) modelSel.value = chat.model;
  renderMessages();
  renderChatList();
}

async function deleteChat(id) {
  if (current && !current.asking) return;
  if (!confirm('Bu sohbet silinsin mi? Bu işlem geri alınamaz.')) return;
  if (chat?.id === id) dropPendingAsk();
  await window.api.deleteChat(id);
  if (chat?.id === id) newChat();
  else renderChatList();
}

async function saveChat() {
  chat.updatedAt = Date.now();
  try {
    await window.api.saveChat(chat);
  } catch {
    // Kayıt başarısız olsa da sohbet devam etsin; sonraki mesajda yeniden kaydedilir
    messagesEl.querySelectorAll('.note').forEach((n) => n.remove());
    const note = buildNote('Bu sohbet şu an diske kaydedilemedi. Sonraki mesajında yeniden denenecek.', true);
    note.querySelector('.actions')?.remove();
    messagesEl.appendChild(note);
  }
}

// Liste: sabitlenenler en üstte, sonra Bugün / Dün / Bu hafta…; arama kutusu doluysa sadece bulunanlar
const searchBox = $('chatSearch');
let listToken = 0;
async function renderChatList() {
  const token = ++listToken; // üst üste çağrılırsa sadece en sonuncusu çizsin
  const query = searchBox.value.trim();
  let chats = await window.api.listChats();
  if (query) {
    const hits = new Set(await window.api.searchChats(query));
    chats = chats.filter((c) => hits.has(c.id));
  }
  if (token !== listToken) return;
  chatListEl.innerHTML = '';
  if (!chats.length) {
    const hint = document.createElement('div');
    hint.className = 'sidehint';
    hint.textContent = query ? 'Bulunamadı' : 'Henüz sohbet yok';
    chatListEl.appendChild(hint);
    return;
  }
  let group = '';
  const heading = (text) => {
    const h = document.createElement('div');
    h.className = 'chatgroup';
    h.textContent = text;
    chatListEl.appendChild(h);
  };
  if (query) heading(`${chats.length} sohbet bulundu`);
  const ordered = query ? chats : [...chats.filter((c) => c.pinned), ...chats.filter((c) => !c.pinned)];
  for (const c of ordered) {
    if (!query) {
      const g = c.pinned ? 'Sabitlenenler' : window.chatlist.groupOf(c.updatedAt);
      if (g !== group) { group = g; heading(g); }
    }
    const item = document.createElement('div');
    item.className = 'chatitem' + (c.id === chat?.id ? ' active' : '');
    item.dataset.id = c.id;
    const icon = document.createElement('span');
    icon.className = 'cicon';
    // Eski sohbetlerde simge emoji olarak kayıtlı olabilir
    icon.innerHTML = window.icons.svg(window.icons.names.includes(c.icon) ? c.icon : window.icons.nameOf(c.icon) || 'chat');
    const title = document.createElement('span');
    title.className = 'title';
    // Eski sınav sohbetlerinin başlığı "📝 Sınav: …" diye kayıtlı: listede emojisiz göster
    const shown = String(c.title || '').replace(/^📝\s*/u, '');
    title.title = shown;
    title.append(...highlight(shown, query));
    const del = document.createElement('button');
    del.className = 'del';
    del.type = 'button';
    del.title = 'Sil';
    del.innerHTML = window.icons.svg('trash');
    del.addEventListener('click', (e) => { e.stopPropagation(); deleteChat(c.id); });
    item.append(icon, title, del);
    item.addEventListener('click', () => openChat(c.id));
    item.addEventListener('contextmenu', (e) => { e.preventDefault(); openChatMenu(c, item, e); });
    chatListEl.appendChild(item);
  }
}

// Aranan kelimeyi başlıkta işaretle (metin düğümleriyle: başlık HTML olarak çalışmaz)
function highlight(text, query) {
  if (!query) return [text];
  const low = text.toLocaleLowerCase('tr');
  const q = query.toLocaleLowerCase('tr');
  const parts = [];
  let i = 0;
  for (let at = low.indexOf(q); at >= 0 && q; at = low.indexOf(q, i)) {
    if (at > i) parts.push(text.slice(i, at));
    const mark = document.createElement('mark');
    mark.textContent = text.slice(at, at + q.length);
    parts.push(mark);
    i = at + q.length;
  }
  parts.push(text.slice(i));
  return parts;
}

let searchTimer = null;
searchBox.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderChatList, 200); });
searchBox.addEventListener('keydown', (e) => { if (e.key === 'Escape' && searchBox.value) { e.stopPropagation(); searchBox.value = ''; renderChatList(); } });

// Sağ tık menüsü: yeniden adlandır, sabitle, metin olarak kaydet, sil
const chatMenu = $('chatMenu');
let menuChat = null;
function openChatMenu(c, item, e) {
  menuChat = { ...c, item };
  window.icons.label(chatMenu.querySelector('[data-act=pin]'), 'pin', c.pinned ? 'Sabitlemeyi kaldır' : 'En üste sabitle');
  chatMenu.hidden = false;
  const { innerWidth: w, innerHeight: h } = window;
  const r = chatMenu.getBoundingClientRect();
  chatMenu.style.left = Math.min(e.clientX, w - r.width - 8) + 'px';
  chatMenu.style.top = Math.min(e.clientY, h - r.height - 8) + 'px';
}
const closeChatMenu = () => { chatMenu.hidden = true; };
document.addEventListener('click', (e) => { if (!chatMenu.contains(e.target)) closeChatMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeChatMenu(); });
window.addEventListener('blur', closeChatMenu);
messagesEl.addEventListener('scroll', closeChatMenu);
chatListEl.addEventListener('scroll', closeChatMenu);
chatMenu.addEventListener('click', async (e) => {
  const act = e.target.closest('button')?.dataset.act;
  const c = menuChat;
  closeChatMenu();
  if (!act || !c) return;
  if (act === 'rename') startRename(c);
  else if (act === 'pin') { await changeChat(c.id, { pinned: !c.pinned }); renderChatList(); }
  else if (act === 'export') await window.api.exportChat(c.id).catch(() => alert('Sohbet kaydedilemedi.'));
  else if (act === 'delete') deleteChat(c.id);
});

// Sohbetin dosyasındaki bir bilgiyi değiştir (sırası değişmesin diye tarihine dokunulmaz)
async function changeChat(id, change) {
  if (chat?.id === id) { Object.assign(chat, change); await window.api.saveChat(chat); return; }
  const c = await window.api.loadChat(id);
  await window.api.saveChat({ ...c, ...change });
}

// Yerinde yeniden adlandırma: Enter kaydeder, Esc vazgeçer; boş bırakılırsa otomatik ada döner
function startRename(c) {
  const item = chatListEl.querySelector(`.chatitem[data-id="${CSS.escape(c.id)}"]`);
  if (!item) return;
  const titleEl = item.querySelector('.title');
  const box = document.createElement('input');
  box.className = 'renamebox';
  box.value = c.title;
  box.maxLength = 80;
  titleEl.replaceWith(box);
  item.classList.add('renaming');
  box.focus();
  box.select();
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const value = box.value.replace(/\s+/g, ' ').trim();
    if (save && value !== c.title) {
      await changeChat(c.id, value ? { title: value, customTitle: true } : { customTitle: false });
    }
    renderChatList();
  };
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  box.addEventListener('blur', () => finish(true));
  box.addEventListener('click', (e) => e.stopPropagation());
}

// Sohbetin adı ve simgesi: kullanıcı ad vermediyse ilk gerçek sorudan (bkz. chatlist.js)
function refreshTitle() {
  if (!chat.customTitle) chat.title = window.chatlist.titleFor(chat.messages);
  chat.icon = window.chatlist.iconFor(chat.messages);
}

// Kısa başlık (fotoğraf dosyası adı için)
const makeTitle = (text) => window.chatlist.short(text, 40);

// ---------- Belgeyle konuşma ----------
// Sohbete bir belge eklenir; o sohbetteki sorular belgeye göre cevaplanır.
// Sohbet başlamadan eklenen belge ilk mesajla birlikte sohbete bağlanır.
let pendingDoc = null;
const docOf = () => chat?.doc || pendingDoc;
function showDoc() {
  const d = docOf();
  $('docbar').hidden = !d;
  if (d) window.icons.label($('docname'), 'file', `${d.name}${d.pages ? ` · ${d.pages} sayfa` : ''} · Sorularını bu belgeye göre cevaplıyorum`);
  input.placeholder = d ? 'Belge hakkında bir şey sor… (örn. "Bunu özetle")' : sendHint();
}
async function attachDoc(file) {
  if (current) return;
  const btn = $('attach');
  btn.disabled = true;
  btn.innerHTML = window.icons.svg('wait');
  try {
    const d = await window.api.openDoc(file);
    if (!d) return;
    if (d.error) { messagesEl.appendChild(buildNote(d.error, true)); scrollToBottom(true); return; }
    const meta = { id: d.id, name: d.name, pages: d.pages };
    if (chat) { chat.doc = meta; saveChat(); } else pendingDoc = meta;
    showDoc();
    if (d.cut) messagesEl.appendChild(buildNote('Belge çok uzun olduğu için sadece ilk ~300 sayfasını okuyabildim.', false));
    input.focus();
  } finally {
    btn.disabled = false;
    btn.innerHTML = window.icons.svg('clip');
  }
}
$('attach').addEventListener('click', () => attachDoc());
$('docremove').addEventListener('click', () => {
  if (current) return;
  if (chat?.doc) { delete chat.doc; saveChat(); }
  pendingDoc = null;
  showDoc();
});
// Dosyayı pencereye sürükleyip bırakmak da olur
document.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  e.preventDefault();
  const p = window.api.filePath(f);
  if (p) attachDoc(p);
});

// ---------- Gönderme ve cevap akışı ----------

function setBusy(busy) {
  sendBtn.innerHTML = window.icons.svg(busy ? 'stop' : 'send');
  sendBtn.title = busy ? 'Durdur' : 'Gönder';
  sendBtn.setAttribute('aria-label', sendBtn.title);
  sendBtn.classList.toggle('stop', busy);
  document.body.classList.toggle('busy', busy); // yazarken düzenle / yeniden oluştur gizlenir
}

let listeBekleniyor = false;
let kilitSoruyor = false;
let listeGeldi;
const ilkListe = new Promise((r) => { listeGeldi = r; });
$('composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!voiceSending) endVoice(); // Durdur'a basıldı ya da elle yazıldı: sesli konuşma biter
  if (current) { window.api.stop(current.id); return; } // Durdur düğmesi

  const text = input.value.trim();
  if (!text) return;
  const wantsImage = imageMode || looksLikeImageRequest(text);
  // Uygulama yeni açıldıysa model listesi daha gelmemiş olabilir: "model indir" demeden önce listeyi bekle (0.2.1)
  if (!modelSel.value && !wantsImage) {
    if (listeBekleniyor) return; // Enter'a üst üste basıldı
    listeBekleniyor = true;
    await Promise.race([ilkListe, new Promise((r) => setTimeout(r, 15000))]);
    listeBekleniyor = false;
  }
  if (!modelSel.value && !wantsImage) {
    // Model yokken Gönder eskiden sessizce hiçbir şey yapmıyordu (ilk beta kullanıcısı: "gönder çalışmıyor").
    // Yazdığı mesaj silinmez; ne yapması gerektiği söylenir ve indirme penceresi açılır.
    messagesEl.querySelectorAll('.note').forEach((n) => n.remove());
    const note = buildNote('Sohbet edebilmek için önce bir yapay zekâ modeli indirmen gerekiyor. Açılan pencerede "İndir ve kullan" düğmesine bas; indirme bitince mesajını gönderebilirsin.', true);
    note.querySelector('.actions')?.remove(); // "Yeniden dene" burada anlamsız (sohbet yok)
    messagesEl.appendChild(note);
    window.report.open();
    return;
  }
  // Model hazır olana kadar gönderilmez (acil mesaj ve fotoğraf isteği hariç)
  if (!wantsImage && kilitli()) {
    if (kilitSoruyor) return; // Enter'a üst üste basıldı
    kilitSoruyor = true;
    const bekle = await beklemeli(text);
    kilitSoruyor = false;
    if (bekle || current) return;
  }
  input.value = '';
  input.style.height = '';

  if (!chat) {
    chat = { id: crypto.randomUUID(), title: makeTitle(text), createdAt: Date.now(), messages: [], ...(pendingDoc && { doc: pendingDoc }) };
    pendingDoc = null;
    messagesEl.innerHTML = '';
  }
  messagesEl.querySelectorAll('.note').forEach((n) => n.remove()); // eski "durduruldu/hata" satırları
  chat.model = modelSel.value;
  const msg = agentRoot && !wantsImage ? { role: 'user', content: text, agentMsg: true } : wantsImage ? { role: 'user', content: text, mode: 'image' } : { role: 'user', content: text };
  chat.messages.push(msg);
  refreshTitle();
  messagesEl.appendChild(buildTurn(msg, chat.messages.length - 1));
  scrollToBottom(true);
  saveChat().then(renderChatList); // beklenmez: beklerken tekrar Enter'a basılırsa iki cevap birden başlıyordu
  if (msg.agentMsg) agentRequest(text);
  else respond();
});

// Son kullanıcı mesajına göre cevap: fotoğraf isteğiyse çiz, değilse yaz
function respond(force = '') {
  const last = chat.messages.at(-1);
  if (last?.mode === 'image') generateImage();
  else generate(force);
}

// Modelden cevap iste (sohbetin son mesajı kullanıcının mesajı olmalı)
function generate(force = '') {
  if (!modelSel.value) {
    messagesEl.appendChild(buildNote('Sohbet modeli kurulu değil. "Bilgisayarım" bölümünden indirebilirsin.', true));
    return;
  }
  const turn = document.createElement('div');
  turn.className = 'turn assistant';
  const bubble = document.createElement('div');
  bubble.className = 'msg assistant cursor';
  bubble.appendChild(thinking());
  turn.appendChild(bubble);
  messagesEl.appendChild(turn);
  scrollToBottom();
  current = { id: crypto.randomUUID(), turn, bubble, text: '' };
  setBusy(true);
  if (voiceOn) speaker.begin((ok) => { // cevabın okunması bitti: sıra kullanıcıda
    if (ok && voiceOn && chat === voiceChat) startRec(); else endVoice();
  });
  // Fotoğraf istekleri ve fotoğraflar sohbet modeline gönderilmez (onları göremez, kafası karışır)
  const textOnly = chat.messages.filter((m) => !m.image && m.mode !== 'image' && !m.quiz && !m.quizStart && !m.agent && !m.agentMsg);
  window.api.chat({ requestId: current.id, model: chat.model, messages: textOnly, ...(force && { force }), ...(chat.doc && { doc: chat.doc.id }), ...(studyMode && { mode: studyMode }), ...(voiceOn && { voice: true }) });
}

// İlk kelime gelene kadar: yanıp sönen üç nokta ve ne yapıldığı
function thinking() {
  const el = document.createElement('span');
  el.className = 'thinking';
  const dots = document.createElement('span');
  dots.className = 'dots';
  dots.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  const text = document.createElement('span');
  const warming = /hazırlanıyor/i.test(statusEl.textContent);
  text.textContent = warming ? 'Model hazırlanıyor, birazdan başlıyorum…' : 'Düşünüyor…';
  el.append(dots, text);
  setTimeout(() => { if (el.isConnected && !warming) text.textContent = 'Düşünüyor… (uzun sorularda biraz sürebilir)'; }, 8000);
  return el;
}

// İnternetten bakma: izin kartı ve "bakılıyor" yazısı (cevap gelince yerini cevap alır)
window.api.onWeb(({ requestId, state, sourceName, query }) => {
  if (!current || current.image || requestId !== current.id) return;
  const { id, bubble } = current;
  current.asking = state === 'ask';
  if (voiceOn) { if (state === 'ask') speaker.say(VOICE_TEXT.izin); voiceState(state === 'ask' ? 'izin' : 'dusun'); }
  bubble.classList.toggle('cursor', state !== 'ask');
  if (state === 'ask') bubble.replaceChildren(window.web.askCard({ sourceName, query }, (answer) => window.api.answerWeb(id, answer)));
  else if (state === 'looking') {
    const note = document.createElement('span');
    note.className = 'muted';
    window.icons.label(note, 'globe', `${sourceName} sitesine bakılıyor… `);
    bubble.replaceChildren(note);
  } else bubble.replaceChildren(thinking());
  scrollToBottom();
});

window.api.onChunk(({ requestId, text }) => {
  if (!current || current.image || requestId !== current.id) return;
  current.text += text;
  setContent(current.bubble, 'assistant', current.text);
  scrollToBottom();
  if (voiceOn) speaker.feed(current.text);
});

window.api.onDone(async ({ requestId, stats, stopped, looped, drifted, truncated, fixed, direct, web, alt }) => {
  if (!current || current.image || requestId !== current.id) return;
  const { turn, text } = current;
  current = null;
  setBusy(false);
  // fixed: güvenlik ön filtresinin sabit cevabı (model çalışmadı, hız bilgisi yok)
  // drifted: model başka dile (Çince) kaydığı için cevap orada kesildi; kullanıcıya not göstermeye gerek yok
  // direct: cevap doğrudan internetteki kaynaktan yazıldı (model çalışmadı)
  const meta = fixed || drifted || direct ? '' : looped
    ? 'Model kendini tekrar etmeye başladığı için otomatik durduruldu'
    : stopped
      ? 'Durduruldu'
      : `${(stats.tokens / (stats.ms / 1000)).toFixed(1)} kelime parçası/sn` +
        (truncated ? ' · Uzunluk sınırına ulaşıldı' : '');
  if (!text) {
    turn.replaceWith(buildNote(meta, false));
    if (stopped && voiceOn) speaker.finish(true); else endVoice();
    return;
  }
  const msg = { role: 'assistant', content: text, meta };
  if (voiceOn) { if (stopped) speaker.finish(true); else speaker.feed(text, true); } // durdurulduysa okuma kesilir, yine dinlenir
  if (web) msg.web = web;
  if (alt && !stopped) msg.alt = alt;
  chat.messages.push(msg);
  turn.replaceWith(buildTurn(msg, chat.messages.length - 1));
  scrollToBottom();
  await saveChat();
});

window.api.onError(({ requestId, message }) => {
  if (!current || current.image || requestId !== current.id) return;
  current.turn.replaceWith(buildNote('Hata: ' + message, true));
  endVoice();
  current = null;
  setBusy(false);
});

// ---------- Fotoğraf üretme ----------

// Fotoğraf modu kapalıyken de açıkça "… çiz" diyen istekleri anla (Gemini gibi).
// Matematik/şema istekleri ("üçgen çiz", "grafiğini çiz") fotoğraf sayılmaz.
const IMAGE_ASK = /(resmini|resmi|fotoğrafını|fotoğrafı|görselini|görseli|tablosunu)\s+(çiz|yap|üret|oluştur)|(^|\s)(çiz|çizer misin|çizebilir misin|çizsene|draw)([.!?\s]|$)|(generate|create|make) (an? )?(image|picture|photo)/i;
const NOT_IMAGE = /üçgen|kare|daire|dörtgen|açı|grafi|şema|diyagram|tablo(?!su)|fonksiyon|denklem|koordinat|eksen|kod|python|html|ascii|\d/i;
function looksLikeImageRequest(text) {
  return text.length <= 300 && IMAGE_ASK.test(text) && !NOT_IMAGE.test(text);
}

// Fotoğraf mesajı: resim + altında Kaydet / Kopyala / Yeniden çiz
function buildImageTurn(m, turn) {
  turn.classList.add('imageturn');
  const box = document.createElement('div');
  box.className = 'imgbox';
  const img = document.createElement('img');
  img.alt = m.image.prompt || 'Üretilen fotoğraf';
  img.title = m.image.prompt || '';
  box.appendChild(img);
  window.api.getImage(m.image.id)
    .then((url) => {
      img.onload = () => {
        // Kutu fotoğrafın oranını alsın (yatay / dikey fotoğraflar kırpılmasın)
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        box.style.aspectRatio = `${w} / ${h}`;
        if (w > h) box.style.width = 'min(600px, 100%)';
        else if (h > w) box.style.width = 'min(360px, 100%)';
        scrollToBottom();
      };
      img.src = url;
    })
    .catch(() => { box.classList.add('missing'); box.textContent = 'Bu fotoğraf bilgisayarda bulunamadı.'; });
  turn.appendChild(box);

  const bar = document.createElement('div');
  bar.className = 'actions';
  bar.appendChild(iconButton('save', 'Kaydet', async () => {
    await window.api.saveImage({ id: m.image.id, name: makeTitle(m.image.request || 'fotograf').replace(/…$/, '') });
  }));
  bar.appendChild(iconButton('copy', 'Fotoğrafı kopyala', (btn) => copyImage(img, btn)));
  bar.append(...feedbackButtons(m));
  bar.appendChild(iconButton('retry', 'Yeniden çiz', regenerate));
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = m.meta || '';
  bar.appendChild(meta);
  turn.appendChild(bar);
  return turn;
}

async function copyImage(img, btn) {
  if (!img.src) return;
  const blob = await (await fetch(img.src)).blob();
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
  btn.innerHTML = ICONS.check;
  btn.title = 'Kopyalandı';
  setTimeout(() => { btn.innerHTML = ICONS.copy; btn.title = 'Fotoğrafı kopyala'; }, 1500);
}

const PHASE_TEXT = {
  translating: 'İstek hazırlanıyor…',
  loading: 'Çizim başlıyor…',
  sampling: 'Çiziliyor',
  decoding: 'Son rötuşlar…',
  checking: 'Kontrol ediliyor…',
};

async function generateImage() {
  const status = await window.api.imageStatus();
  const imageModel = status.models[0]?.name;
  if (!imageModel) { showImageInstall(); return; }

  const request = chat.messages.at(-1).content;
  const turn = document.createElement('div');
  turn.className = 'turn assistant imageturn';
  const box = document.createElement('div');
  box.className = 'imgbox pending';
  const label = document.createElement('div');
  label.className = 'imglabel';
  label.textContent = PHASE_TEXT.translating;
  const bar = document.createElement('div');
  bar.className = 'progress';
  const fill = document.createElement('div');
  bar.appendChild(fill);
  box.append(label, bar);
  turn.appendChild(box);
  messagesEl.appendChild(turn);
  scrollToBottom();

  const started = Date.now();
  current = { id: crypto.randomUUID(), turn, bubble: box, image: true, label, fill, phase: 'translating', step: 0, steps: 0 };
  const tick = setInterval(() => updateImageProgress(started), 500);
  setBusy(true);

  const req = current;
  let result;
  try {
    result = await window.api.generateImage({
      requestId: req.id, model: imageModel, chatModel: modelSel.value || null, text: request,
    });
  } catch (err) {
    result = { ok: false, message: err.message };
  }
  clearInterval(tick);
  if (modelSel.value) { warming = null; warmup(modelSel.value); } // fotoğraf için sohbet modeli kapatılmış olabilir
  if (current !== req) return;
  current = null;
  setBusy(false);

  if (result.blocked) {
    // Ret mesajı sohbete kaydedilir (yeniden dene düğmesi tekrar aynı ret verir, sorun değil)
    const msg = { role: 'assistant', content: result.message };
    chat.messages.push(msg);
    turn.replaceWith(buildTurn(msg, chat.messages.length - 1));
    await saveChat();
    return;
  }
  if (result.stopped) { turn.replaceWith(buildNote('Durduruldu', false)); return; }
  if (!result.ok) { turn.replaceWith(buildNote('Fotoğraf üretilemedi: ' + result.message, true)); return; }

  const secs = Math.round(result.ms / 1000);
  const msg = {
    role: 'assistant',
    content: '',
    image: { id: result.id, prompt: result.prompt, seed: result.seed, request },
    meta: `${secs} sn`,
  };
  chat.messages.push(msg);
  turn.replaceWith(buildTurn(msg, chat.messages.length - 1));
  scrollToBottom();
  await saveChat();
}

function updateImageProgress(started) {
  if (!current?.image) return;
  const { phase, step, steps, label, fill } = current;
  const secs = Math.floor((Date.now() - started) / 1000);
  let text = PHASE_TEXT[phase] || 'Çiziliyor';
  if (phase === 'sampling' && steps) text += ` · adım ${step}/${steps}`;
  label.textContent = `${text} · ${secs} sn`;
  // Çubuk: çeviri %5; açılış ve ilk adım yavaşça %35'e kadar (çıktı vermiyor, takılmış görünmesin);
  // sonraki adımlar %35→%90; son rötuş %95
  const pct = phase === 'translating' ? 5
    : phase === 'loading' ? Math.min(35, 5 + secs * 1.5)
    : phase === 'sampling' ? 35 + (steps ? (step / steps) * 55 : 0) : 95;
  fill.style.width = pct + '%';
}

window.api.onImageProgress(({ requestId, phase, step, steps }) => {
  if (!current?.image || requestId !== current.id) return;
  current.phase = phase;
  if (step != null) current.step = step;
  if (steps != null) current.steps = steps;
});

// Fotoğraf modeli kurulu değilse: indirme kartı (sohbetin içinde)
function showImageInstall() {
  const turn = document.createElement('div');
  turn.className = 'turn assistant note';
  const card = document.createElement('div');
  card.className = 'msg assistant installcard';
  card.innerHTML =
    '<div class="name">' + window.icons.svg('brush') + 'Fotoğraf üretmek için fotoğraf modeli gerekiyor</div>' +
    '<div class="sub">Bir kere indirilir (2,2 GB), sonra internetsiz çalışır. Fotoğraflar sadece bu bilgisayarda kalır.</div>' +
    '<div class="license">Model: DreamShaper 8 (CreativeML OpenRAIL-M lisansı). İndirerek lisanstaki kurallara uymayı ' +
    'kabul edersin: yasa dışı, birine zarar veren, taciz eden, yanlış bilgi yayan veya birini kandırmaya yönelik ' +
    'fotoğraf üretmek yasaktır.</div>' +
    '<div class="installrow"><button class="btn" type="button">İndir</button></div>' +
    '<div class="installprog" hidden><div class="progress"><div></div></div><div class="progresstext">Başlıyor…</div></div>';
  turn.appendChild(card);
  messagesEl.appendChild(turn);
  scrollToBottom();

  const row = card.querySelector('.installrow');
  const prog = card.querySelector('.installprog');
  const fill = prog.querySelector('.progress > div');
  const text = prog.querySelector('.progresstext');
  const start = async () => {
    row.innerHTML = '<button class="btn secondary" type="button">İptal</button>';
    row.querySelector('button').addEventListener('click', () => window.api.cancelImagePull());
    prog.hidden = false;
    installProgress = (d) => {
      if (d.total) {
        const pct = Math.floor((d.completed / d.total) * 100);
        fill.style.width = pct + '%';
        text.textContent = `İndiriliyor: %${pct} · ${(d.completed / 1e9).toFixed(2)} / ${(d.total / 1e9).toFixed(2)} GB${window.report.timeLeft(d.completed, d.total)}`;
      } else {
        text.textContent = { retrying: 'Bağlantı koptu, yeniden deneniyor…', converting: 'Model hazırlanıyor (birkaç saniye)…', success: 'Tamamlandı' }[d.status] || 'Hazırlanıyor…';
      }
    };
    const r = await window.api.pullImageModel('dreamshaper8-lcm');
    installProgress = null;
    if (r.ok) {
      turn.remove();
      // İstek hâlâ sonda bekliyorsa hemen çiz
      if (!current && chat.messages.at(-1)?.mode === 'image') generateImage();
    } else {
      prog.hidden = true;
      row.innerHTML = `<span class="muted"></span> <button class="btn" type="button">Tekrar dene</button>`;
      row.querySelector('.muted').textContent = r.cancelled ? 'İndirme iptal edildi.' : 'Hata: ' + r.message;
      row.querySelector('button').addEventListener('click', start);
    }
  };
  row.querySelector('button').addEventListener('click', start);
}
let installProgress = null;
window.api.onPullProgress((d) => installProgress?.(d));

// ---------- Başlangıç ----------

async function init() {
  showEmpty();
  renderChatList();

  const s = await window.api.status();
  if (!s.running) {
    statusEl.textContent = 'Motor bulunamadı, uygulamayı yeniden kurun';
    statusEl.className = 'status bad';
    return;
  }
  statusEl.textContent = 'Hazırlanıyor…';
  statusEl.className = 'status';

  // Burada ısıtma yok: önce listedeki ilk model ısıtılıp hemen sonra hatırlanan modele geçiliyordu,
  // iki model yüklemesi çakışıyor ve "Hazır" yazmasına rağmen ilk mesaj ~15 sn bekliyordu.
  const models = await loadModels(undefined, false);
  // Hiç model yoksa uyumluluk raporunu açıp uygun modeli indirmeyi öner
  if (!models.length) window.report.open();
  else window.report.preload().catch(() => loadModels()); // son seçilen ya da önerilen modeli seçer ve onu ısıtır
}

// Kurulu modelleri listeye doldurur. "preferred" verilirse onu seçer.
async function loadModels(preferred, warm = true) {
  const models = await window.api.models();
  const previous = preferred || modelSel.value;
  modelSel.innerHTML = '';
  for (const m of models) {
    const opt = document.createElement('option');
    opt.value = m.name;
    opt.textContent = `${m.label} (${(m.size / 1e9).toFixed(1)} GB)`;
    modelSel.appendChild(opt);
  }
  if (models.some((m) => m.name === previous)) modelSel.value = previous;
  if (!models.length) {
    statusEl.textContent = 'Kurulu model yok';
    statusEl.className = 'status bad';
  } else if (statusEl.textContent === 'Kurulu model yok') {
    statusEl.textContent = readyText();
    statusEl.className = 'status ok';
  }
  if (warm && modelSel.value) warmup(modelSel.value);
  listeGeldi();
  return models;
}
window.loadModels = loadModels;

// İnternet izni "açık" iken "Çevrimdışı" yazmak doğru olmaz
const readyText = () => (window.web.mode() === 'acik' ? 'Hazır' : 'Hazır · Çevrimdışı');
window.web.setOnChange(() => { if (statusEl.textContent.startsWith('Hazır ·') || statusEl.textContent === 'Hazır') statusEl.textContent = readyText(); });

// ---------- Hazırlık kilidi (0.2.3) ----------
// Model belleğe yüklenip ısınana kadar mesaj gönderilmez; yazmak serbesttir. Eskiden mesaj sıraya giriyor,
// kullanıcı "Model hazırlanıyor" yazısına bakarak bekliyordu (Safa, 2026-12-27).
// Acil mesaj (kendine zarar, saldırı…) ve fotoğraf isteği kilide takılmaz: ikisi de sohbet modelini beklemez.
let hazirModel = null;   // ısınması biten model
let acilamayan = null;   // açılamayan model: kilit takılı kalmasın, hata görünsün
let hazirSaat = null;
const KILIT_EN_FAZLA = 240; // saniye; ısınma takılırsa kullanıcı sonsuza kadar kilitli kalmasın
const kilitli = () => !!modelSel.value && hazirModel !== modelSel.value && acilamayan !== modelSel.value;
window.modelHazir = () => !!modelSel.value && !kilitli();
function kilitCiz(metin = '', tekrar = false) {
  $('readybar').hidden = !metin;
  $('readytext').textContent = metin;
  $('readyretry').hidden = !tekrar;
  const k = kilitli();
  sendBtn.classList.toggle('bekle', k);
  sendBtn.setAttribute('aria-disabled', String(k));
}
function kilitBaslat(model) {
  clearInterval(hazirSaat);
  const t0 = Date.now();
  kilitCiz();
  hazirSaat = setInterval(() => {
    const sn = Math.round((Date.now() - t0) / 1000);
    if (sn >= KILIT_EN_FAZLA) { hazirModel = model; kilitBitir(); return; }
    kilitCiz(`Model hazırlanıyor… ${sn} sn. Mesajını yazabilirsin, hazır olunca gönderirsin.`);
  }, 1000); // 1 saniyeden kısa süren hazırlıkta çubuk hiç görünmez
}
function kilitBitir(hata = '') {
  clearInterval(hazirSaat);
  kilitCiz(hata, !!hata);
}
// Gönderme şimdi beklemeli mi? Beklemeliyse çubuğu yakıp söndürür; yazılan mesaj kutuda kalır.
async function beklemeli(text = '') {
  if (!kilitli()) return false;
  if (text && await window.api.urgent(text)) return false;
  if (!kilitli()) return false; // bu arada hazır oldu
  if ($('readybar').hidden) kilitCiz('Model hazırlanıyor… Mesajını yazabilirsin, hazır olunca gönderirsin.');
  $('readybar').classList.remove('vurgu');
  void $('readybar').offsetWidth; // animasyon baştan başlasın
  $('readybar').classList.add('vurgu');
  return true;
}
$('readyretry').addEventListener('click', () => { if (modelSel.value) warmup(modelSel.value); });

// Seçili modeli arka planda belleğe yükle: ilk soruda beklemeyelim
let warming = null;
async function warmup(model) {
  if (warming === model) return;
  warming = model;
  hazirModel = null;
  acilamayan = null;
  kilitBaslat(model);
  statusEl.textContent = 'Model hazırlanıyor…';
  statusEl.className = 'status';
  const r = await window.api.warmup(model);
  if (warming !== model) return; // bu arada başka model seçildi
  if (r && !r.ok) {
    warming = null; // bir dahaki seçimde tekrar denensin
    acilamayan = model;
    kilitBitir(`Model açılamadı. ${r.oneri || 'Başka programları kapatıp yeniden deneyebilir ya da daha küçük bir model seçebilirsin.'}`);
    statusEl.textContent = 'Model açılamadı';
    statusEl.title = r.message;
    statusEl.className = 'status bad';
    return;
  }
  hazirModel = model;
  kilitBitir();
  statusEl.textContent = readyText();
  statusEl.title = '';
  statusEl.className = 'status ok';
}
modelSel.addEventListener('change', () => { if (!modelSel.value) return; window.report.remember(modelSel.value); warmup(modelSel.value); });

$('newChat').addEventListener('click', newChat);

function setImageMode(on) {
  imageMode = on;
  const btn = $('imageMode');
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', String(on));
  input.placeholder = on
    ? 'Ne çizmemi istersin? (örn. kırmızı bir deniz feneri)'
    : sendHint();
}
// Gönderme tuşu Ayarlar > Sohbet'ten seçilir: Enter (varsayılan) ya da Ctrl+Enter
const ctrlSends = () => window.theme.get().enter === 'ctrl';
// Kısayol bilgisi kutunun içinde değil, alttaki araç satırında küçük yazı olarak durur (kutudan taşıyordu)
const sendHint = () => {
  $('keyHint').textContent = ctrlSends() ? 'Ctrl+Enter gönderir · Enter yeni satır' : 'Enter gönderir · Shift+Enter yeni satır';
  return 'Bir şey sor…';
};
window.theme.onChange(() => setImageMode(imageMode));
input.placeholder = sendHint();
setBusy(false); // Gönder düğmesinin simgesi
$('imageMode').addEventListener('click', () => { setImageMode(!imageMode); input.focus(); });

// ---------- Onaylı dosya ajanı ----------
// Klasör düğmesiyle klasör seçilir; sonraki mesajlar ajana gider ("türüne göre ayır"). Ajan önce planı gösterir,
// kullanıcı onaylamadan hiçbir dosyaya dokunmaz. Silme yok; her işlem geri alınabilir.
let agentRoot = null; // { id, name, files }
function showAgent() {
  $('agentbar').hidden = !agentRoot;
  if (agentRoot) window.icons.label($('agentname'), 'folder', `Dosya ajanı: ${agentRoot.name} klasörü · ${agentRoot.files} dosya · Ne yapmamı istediğini yaz`);
}
function pushAgent(agent, content) {
  if (!chat) { chat = { id: crypto.randomUUID(), title: makeTitle(`Dosya ajanı: ${agentRoot?.name || ''}`), createdAt: Date.now(), messages: [] }; messagesEl.innerHTML = ''; }
  const m = { role: 'assistant', content, agent };
  chat.messages.push(m);
  messagesEl.appendChild(buildTurn(m, chat.messages.length - 1));
  scrollToBottom(true);
  saveChat().then(renderChatList);
  return m;
}
$('agentBtn').addEventListener('click', async () => {
  if (current) return;
  const r = await window.api.agentPick();
  if (!r) return;
  if (r.error) { messagesEl.appendChild(buildNote(r.error, true)); scrollToBottom(true); return; }
  agentRoot = r;
  showAgent();
  const kinds = Object.entries(r.kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k.toLocaleLowerCase('tr')}`).join(', ');
  pushAgent({ kind: 'info' }, `**${r.name}** klasörünü seçtin: ${r.files} dosya${kinds ? ` (${kinds})` : ''}.\n\nNe yapmamı istersin? Örnekler:\n- "Dosyaları türüne göre ayır"\n- "Fotoğrafları yıllara göre ayır"\n- "PDF'leri \"Okul\" adlı klasöre topla"\n- "Dosya adlarını düzelt"\n\nNe yapacağımı önce sana göstereceğim; sen onaylamadan hiçbir dosyaya dokunmam ve hiçbir dosyayı silmem.`);
  input.focus();
});
$('agentremove').addEventListener('click', () => { agentRoot = null; showAgent(); });

async function agentRequest(text) {
  current = { id: crypto.randomUUID(), agent: true };
  setBusy(true);
  let r;
  try { r = await window.api.agentPlan({ rootId: agentRoot.id, text, model: modelSel.value || '' }); } catch (err) { r = { error: err.message }; }
  current = null;
  setBusy(false);
  if (r.error) { pushAgent({ kind: 'info' }, r.error); return; }
  pushAgent({ kind: 'plan', planId: r.id, what: r.what, plan: r.plan, total: r.total, moves: r.moves, dirs: r.dirs, state: 'bekliyor' },
    `Plan: ${r.what}. ${r.dirs} yeni klasör, ${r.moves} dosya taşınacak/adı değişecek.`);
}

function buildAgentTurn(m, turn, index) {
  const a = m.agent;
  const bubble = document.createElement('div');
  bubble.className = 'msg assistant agentcard';
  if (a.kind !== 'plan') { setContent(bubble, 'assistant', m.content); turn.appendChild(bubble); return turn; }
  const head = document.createElement('div');
  head.className = 'quizhead';
  window.icons.label(head, 'folder', `Plan: ${a.what}`);
  const sum = document.createElement('div');
  sum.textContent = `${a.dirs ? `${a.dirs} yeni klasör oluşturulacak, ` : ''}${a.moves} dosya taşınacak ya da adı değişecek. Hiçbir dosya silinmeyecek.`;
  const list = document.createElement('ul');
  list.className = 'agentlist';
  for (const s of a.plan.slice(0, 25)) {
    const li = document.createElement('li');
    if (s.op === 'mkdir') window.icons.label(li, 'folder', `Yeni klasör: ${s.to}`);
    else if (s.to.includes('/')) window.icons.label(li, 'file', `${s.from} → ${s.to.split('/')[0]}/`);
    else window.icons.label(li, 'edit', `${s.from} → ${s.to}`);
    list.appendChild(li);
  }
  if (a.total > 25) { const li = document.createElement('li'); li.textContent = `… ve ${a.total - 25} işlem daha`; list.appendChild(li); }
  bubble.append(head, sum, list);
  const bar = document.createElement('div');
  bar.className = 'altline';
  const btn = (ic, label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'altbtn'; window.icons.label(b, ic, label); b.addEventListener('click', fn); bar.appendChild(b); return b; };
  const redraw = () => { turn.replaceWith(buildTurn(m, index)); saveChat(); };
  if (a.state === 'bekliyor') {
    btn('check', 'Onayla ve uygula', async () => {
      bar.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      const r = await window.api.agentApply(a.planId);
      if (r.error) { a.state = 'hata'; a.result = r.error; } else { a.state = 'yapildi'; a.doneId = r.id; a.result = `Tamam: ${r.moved} dosya düzenlendi${r.dirs ? `, ${r.dirs} klasör oluşturuldu` : ''}.${r.errors.length ? ` ${r.errors.length} dosyada sorun oldu: ${r.errors.slice(0, 3).join('; ')}` : ''}`; }
      redraw();
    });
    btn('x', 'Vazgeç', () => { a.state = 'iptal'; a.result = 'Vazgeçildi, hiçbir dosyaya dokunmadım.'; redraw(); });
  } else {
    bar.append(a.result || '');
    if (a.state === 'yapildi' && a.doneId) {
      btn('undo', 'Geri al', async () => {
        bar.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        const r = await window.api.agentUndo(a.doneId);
        a.state = 'geri'; a.result = r.error || (r.errors?.length ? `Çoğu geri alındı; ${r.errors.length} dosyada sorun oldu.` : 'Geri alındı, dosyalar eski yerlerinde.');
        redraw();
      });
      if (agentRoot) btn('folderOpen', 'Klasörü aç', () => window.api.agentOpen(agentRoot.id));
    }
  }
  turn.append(bubble, bar);
  return turn;
}

// ---------- Sesli konuşma ----------
// Mikrofon düğmesi karşılıklı konuşmayı başlatır: kullanıcı susunca ses bu bilgisayarda yazıya çevrilir (whisper.cpp),
// mesaj gönderilir, cevap yazılırken cümle cümle Windows'un sesiyle okunur, okuma bitince yeniden dinlenir (2026-12-22).
// 8 saniye konuşulmazsa, "Bitir"e basılırsa ya da başka sohbete geçilirse mikrofon kapanır.
// Hiçbir ses kaydı saklanmaz ya da gönderilmez.
let rec = null; // { stream, ctx, node, chunks, timer }
let voiceOn = false; // karşılıklı konuşma açık mı
let voiceChat = null; // konuşmanın geçtiği sohbet (başka sohbete geçilirse konuşma biter)
let voiceSending = false; // mesajı ses mi gönderdi, kullanıcı mı yazdı
const VOICE_TEXT = { dinle: 'Dinliyorum… Susunca cevaplarım.', duydum: 'Dinliyorum…', cevir: 'Düşünüyorum…', dusun: 'Düşünüyorum…', konus: 'Konuşuyorum… Sözümü kesmek için mikrofona bas.', izin: 'İnternete bakmam için ekrandan izin verir misin?' };
function voiceState(k) {
  $('voicebar').hidden = !voiceOn;
  document.body.classList.toggle('sesli', voiceOn); // sesli konuşmada dalga hep açık
  if (k && voiceOn) $('voicename').textContent = k === 'dusun' && /hazırlanıyor/i.test(statusEl.textContent) ? 'Model hazırlanıyor, ilk cevap biraz sürecek…' : VOICE_TEXT[k];
}
// Söylenenden emin olunamadıysa gönderilmez, "Şunu mu dedin?" diye sorulur (sesle ya da düğmeyle cevaplanır)
let heard = null; // { text, note }
function clearHeard() { heard?.note.remove(); heard = null; }
function askHeard(text) {
  const note = buildNote(`Tam duyamadım. Şunu mu dedin: “${text}”`, false);
  const bar = note.querySelector('.actions');
  bar.textContent = '';
  const btn = (ad, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = ad; b.addEventListener('click', fn); bar.appendChild(b); };
  const kapat = () => { speaker.stop(); if (rec) closeRec(); setMic(''); };
  btn('Evet, onu dedim', () => { kapat(); sendHeard(text); });
  btn('Hayır, tekrar söyleyeyim', () => { kapat(); retryHeard(); });
  heard = { text, note };
  messagesEl.appendChild(note);
  scrollToBottom(true);
  speaker.begin(() => { if (voiceOn && heard) startRec(); });
  speaker.feed(`Tam duyamadım. Şunu mu dedin: ${text}`, true);
}
function retryHeard() {
  clearHeard();
  again = true;
  speaker.begin(() => { if (voiceOn) startRec(); });
  speaker.feed('Tamam, tekrar söyler misin?', true);
}
let again = false; // tekrar söyletildi: bu sefer sormadan gönderilir, konuşma soru-cevaba dönmesin
function sendHeard(text) {
  clearHeard();
  again = false;
  if (current || chat !== voiceChat) { endVoice(); return; }
  input.value = text;
  voiceSending = true;
  $('composer').requestSubmit();
  voiceSending = false;
  voiceChat = chat;
  if (!current || current.image || current.agent) { endVoice(); return; } // model yok, fotoğraf ya da dosya işi: konuşma sürmez
  voiceState('dusun');
}
function endVoice(note = '') {
  clearHeard();
  again = false;
  if (!voiceOn) return;
  voiceOn = false;
  if (rec) closeRec();
  speaker.stop();
  voiceState();
  setMic('');
  if (note) { messagesEl.appendChild(buildNote(note, false)); scrollToBottom(true); }
}
$('voicestop').addEventListener('click', () => endVoice());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') endVoice(); });
const micBtn = $('mic');
function setMic(state) {
  micBtn.dataset.state = state;
  micBtn.classList.toggle('on', state === 'rec');
  micBtn.setAttribute('aria-pressed', String(state === 'rec'));
  micBtn.innerHTML = window.icons.svg(state === 'rec' ? 'stop' : state === 'busy' ? 'wait' : 'mic');
  micBtn.title = state === 'rec' ? 'Bitirdim, gönder' : state === 'busy' ? 'Düşünüyorum…' : 'Sesli konuş: bas ve konuş. Susunca cevaplar, sonra yine dinlerim.';
}
async function ensureVoiceModel() {
  const st = await window.api.voiceStatus();
  if (!st.available) { messagesEl.appendChild(buildNote('Sesli konuşma bu kurulumda yok. Uygulamayı yeniden kurmayı dene.', true)); return false; }
  if (st.installed) return true;
  if (!confirm(`Sesli konuşabilmemiz için ses paketini bir kere indirmem gerekiyor (${st.sizeMB} MB). Sesin bu bilgisayarda kalır, hiçbir yere gönderilmez. İndireyim mi?`)) return false;
  const note = buildNote('Ses paketi indiriliyor… %0', false);
  note.querySelector('.actions')?.remove();
  messagesEl.appendChild(note);
  scrollToBottom(true);
  const off = (p) => { if (p.total) note.querySelector('.msg').textContent = `Ses paketi indiriliyor… %${Math.floor((p.completed / p.total) * 100)}`; };
  window.api.onVoiceProgress(off);
  setMic('busy');
  const r = await window.api.pullVoice();
  setMic('');
  note.remove();
  if (r.error) { messagesEl.appendChild(buildNote(r.error, true)); return false; }
  messagesEl.appendChild(buildNote('Ses paketi hazır. Mikrofon düğmesine basıp konuşabilirsin.', false));
  return false; // ilk seferde kayıt başlamasın: kullanıcı hazır olunca bassın
}
async function startRec() {
  if (current || rec) return;
  if (kilitli() && await beklemeli()) { endVoice(); return; }
  if (!(await ensureVoiceModel())) { endVoice(); return; }
  if (current || rec) return;
  speaker.stop();
  if (!voiceOn) { voiceOn = true; voiceChat = chat; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  } catch {
    endVoice();
    messagesEl.appendChild(buildNote('Mikrofona ulaşamadım. Mikrofonun takılı mı, Windows ayarlarında uygulamaların mikrofonu kullanmasına izin verilmiş mi kontrol eder misin?', true));
    scrollToBottom(true);
    return;
  }
  // İzin beklenirken konuşma bitirildiyse ya da mesaj yazıldıysa mikrofon açık kalmasın
  if (!voiceOn || current || rec) { stream.getTracks().forEach((t) => t.stop()); return; }
  const ctx = new AudioContext({ sampleRate: 16000 });
  const src = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(2048, 1, 1);
  const chunks = [];
  const vad = new window.sesOkuma.SusmaAlgilayici(ctx.sampleRate);
  const mine = { stream, ctx, node, chunks, vad, timer: setTimeout(() => stopRec(), 59000) }; // en fazla 1 dakika
  node.onaudioprocess = (e) => {
    if (rec !== mine) return;
    const x = new Float32Array(e.inputBuffer.getChannelData(0));
    chunks.push(x);
    const o = vad.ekle(x);
    if (o === 'basladi') voiceState('duydum');
    else if (o === 'bitti') stopRec();
    else if (o === 'sessiz') { if (heard) input.value = heard.text; endVoice('Bir süre ses duymadım, mikrofonu kapattım. Devam etmek için mikrofona bas.'); }
  };
  src.connect(node);
  node.connect(ctx.destination);
  rec = mine;
  setMic('rec');
  voiceState('dinle');
}
function closeRec() {
  const r = rec;
  rec = null;
  clearTimeout(r.timer);
  r.node.disconnect();
  r.stream.getTracks().forEach((t) => t.stop());
  const rate = r.ctx.sampleRate;
  return r.ctx.close().catch(() => {}).then(() => rate);
}
function toWav(chunks, rate) {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  let o = 44;
  for (const c of chunks) for (let i = 0; i < c.length; i++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, c[i])) * 0x7fff, true);
  return buf;
}
async function stopRec() {
  if (!rec) return;
  const { chunks, vad } = rec;
  const rate = await closeRec();
  if (!voiceOn) return;
  if (!vad.basladi) { endVoice(); return; } // hiç konuşmadan basıldı: konuşmayı bitir
  setMic('busy');
  voiceState('cevir');
  const r = await window.api.transcribe(toWav(chunks, rate));
  setMic('');
  if (!voiceOn) return; // çevrilirken "Bitir"e basıldı
  if (r.error || !r.text) {
    endVoice();
    messagesEl.appendChild(buildNote(r.error ? `Seni duyarken bir sorun oldu: ${r.error}` : 'Ne dediğini anlayamadım. Biraz daha yüksek sesle tekrar dener misin?', true));
    scrollToBottom(true);
    return;
  }
  if (heard) { // "Şunu mu dedin?" sorusuna sesli cevap
    const a = window.sesOkuma.soruCevabi(r.text);
    if (a.tur === 'evet') sendHeard(heard.text);
    else if (a.tur === 'hayir') retryHeard();
    else sendHeard(a.metin);
    return;
  }
  if (r.emin === false && !again && !current && chat === voiceChat) { askHeard(r.text); return; }
  sendHeard(r.text);
}
// Konuşurken basış sözü keser ve dinlemeye geçer; dinlerken basış "bitirdim" demektir
micBtn.addEventListener('click', () => {
  if (rec) stopRec();
  else if (micBtn.dataset.state === 'busy') return;
  else if (voiceOn && current) { window.speechSynthesis.cancel(); window.api.stop(current.id); } // cevap durunca onDone yeniden dinlemeye geçer
  else startRec();
});
setMic('');

// Okuyucu: cümleleri sıraya koyar. Türkçe metne Türkçe, İngilizceye İngilizce ses (Windows'ta yüklü olanlar)
let voiceWarned = false;
const speaker = {
  splitter: null, queue: [], timer: null, onEnd: null,
  begin(onEnd) { this.stop(); this.splitter = new window.sesOkuma.CumleBolucu(); this.onEnd = onEnd; },
  feed(text, done = false) {
    if (!this.splitter) return;
    for (const t of this.splitter.al(text, done)) if (!this.say(t)) { this.finish(false); return; }
    if (done) this.watch();
  },
  say(t) {
    const synth = window.speechSynthesis;
    const en = /^[\x00-\x7F]*$/.test(t) && /\b(the|is|are|you|and|what|how|of|to|it|can)\b/i.test(t);
    const voice = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith(en ? 'en' : 'tr'));
    if (!voice && !en) {
      if (!voiceWarned) messagesEl.appendChild(buildNote('Bilgisayarında Türkçe ses yüklü değil, o yüzden cevabı sesli okuyamıyorum. Windows Ayarlar → Saat ve dil → Konuşma → "Ses ekle" kısmından Türkçe ses ekleyebilirsin.', false));
      voiceWarned = true;
      return false;
    }
    const u = new SpeechSynthesisUtterance(t.slice(0, 1500));
    if (voice) u.voice = voice;
    u.lang = en ? 'en-US' : 'tr-TR';
    u.rate = 1.05;
    this.queue.push(u); // tutulmazsa tarayıcı okuma bitmeden silebiliyor
    synth.speak(u);
    if (voiceOn) voiceState('konus');
    return true;
  },
  // "Bitti" olayı bazen gelmediği için okumanın bittiğine bakarak karar verilir
  watch() {
    clearInterval(this.timer);
    let quiet = 0;
    this.timer = setInterval(() => {
      const s = window.speechSynthesis;
      quiet = s.speaking || s.pending ? 0 : quiet + 1;
      if (quiet >= 2) this.finish(true);
    }, 200);
  },
  finish(ok) { const f = this.onEnd; this.stop(); f?.(ok); },
  stop() { clearInterval(this.timer); this.splitter = null; this.onEnd = null; this.queue = []; window.speechSynthesis.cancel(); },
};
// 🔊 düğmesi: cevabı oku, ikinci basış susturur
function speak(text) {
  const talking = window.speechSynthesis.speaking;
  endVoice();
  speaker.stop();
  if (talking) return;
  speaker.begin(null);
  speaker.feed(text, true);
}
window.speechSynthesis.getVoices(); // ses listesini önceden yükle

// ---------- Ödev ve sınav modu ----------
let studyMode = ''; // 'odev': cevaplar adım adım, öğretmen gibi
const QUIZ_TOTAL = 5;
function setStudyMode(m) {
  studyMode = m;
  const btn = $('studyMode');
  btn.classList.toggle('on', !!m);
  window.icons.label(btn, m === 'odev' ? 'pen' : 'book', m === 'odev' ? 'Ödev modu' : 'Ders');
  $('odevBtn').querySelector('.mlabel').textContent = m === 'odev' ? 'Ödev modunu kapat' : 'Ödev modu';
}
$('studyMode').addEventListener('click', (e) => { e.stopPropagation(); $('studyMenu').hidden = !$('studyMenu').hidden; });
document.addEventListener('click', (e) => { if (!$('studyMenu').contains(e.target)) $('studyMenu').hidden = true; });
$('odevBtn').addEventListener('click', () => { $('studyMenu').hidden = true; setStudyMode(studyMode === 'odev' ? '' : 'odev'); input.focus(); });
$('sinavBtn').addEventListener('click', () => { $('studyMenu').hidden = true; startQuiz(); });

// Sınav: konu mesaj kutusundan alınır (ya da sohbete eklenen belgeden). 5 soru, cevabı uygulama kontrol eder.
async function startQuiz() {
  if (current) return;
  if (!modelSel.value) { messagesEl.appendChild(buildNote('Sınav için önce bir yapay zekâ modeli indirmen gerekiyor.', true)); return; }
  const topic = input.value.trim();
  if (!topic && !docOf()) {
    messagesEl.querySelectorAll('.note').forEach((n) => n.remove());
    messagesEl.appendChild(buildNote('Hangi konuda sınav olmak istersin? Konuyu mesaj kutusuna yaz (örneğin "fotosentez" ya da "Kurtuluş Savaşı") ve tekrar Ders → Sınav ol\'a bas. İstersen ataş düğmesiyle bir belge de ekleyebilirsin.', false));
    scrollToBottom(true);
    input.focus();
    return;
  }
  if (kilitli() && await beklemeli()) return;
  input.value = '';
  if (!chat) {
    chat = { id: crypto.randomUUID(), title: makeTitle(`Sınav: ${topic || docOf().name}`), createdAt: Date.now(), messages: [], ...(pendingDoc && { doc: pendingDoc }) };
    pendingDoc = null;
    messagesEl.innerHTML = '';
  }
  chat.model = modelSel.value;
  chat.quiz = { topic, asked: [], used: [], score: 0, count: 0 };
  const start = { role: 'user', content: `Sınav: ${topic || chat.doc?.name}`, quizStart: true };
  chat.messages.push(start);
  messagesEl.appendChild(buildTurn(start, chat.messages.length - 1));
  nextQuestion();
}

async function nextQuestion() {
  const q = chat.quiz;
  const turn = document.createElement('div');
  turn.className = 'turn assistant';
  const bubble = document.createElement('div');
  bubble.className = 'msg assistant cursor';
  bubble.appendChild(thinking());
  turn.appendChild(bubble);
  messagesEl.appendChild(turn);
  scrollToBottom(true);
  current = { id: crypto.randomUUID(), turn, bubble, text: '', quiz: true };
  setBusy(true);
  let r;
  try {
    r = await window.api.nextQuiz({ model: chat.model, doc: chat.doc?.id || '', topic: q.topic, asked: q.asked, answers: q.answers || [], used: q.used });
  } catch (err) {
    r = { error: err.message };
  }
  turn.remove();
  current = null;
  setBusy(false);
  if (r.error) {
    const note = buildNote(r.error, true);
    note.querySelector('.actions')?.remove(); // "Yeniden dene" sohbet cevabını yeniler, burada yanlış olur
    const bar = document.createElement('div');
    bar.className = 'altline';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'altbtn';
    window.icons.label(b, 'retry', 'Tekrar dene');
    b.addEventListener('click', () => { note.remove(); nextQuestion(); });
    bar.appendChild(b);
    if (!r.needModel) note.appendChild(bar); // model küçükse tekrar denemek işe yaramaz
    messagesEl.appendChild(note);
    scrollToBottom(true);
    saveChat();
    return;
  }
  q.count++;
  q.asked.push(r.quiz.soru);
  (q.answers ||= []).push(r.quiz.secenekler[r.quiz.dogru]);
  if (r.used >= 0) q.used.push(r.used);
  const m = { role: 'assistant', content: r.quiz.soru, quiz: { ...r.quiz, no: q.count, where: r.where, grounded: r.grounded } };
  chat.messages.push(m);
  messagesEl.appendChild(buildTurn(m, chat.messages.length - 1));
  scrollToBottom(true);
  saveChat().then(renderChatList);
}

function buildQuizTurn(m, turn, index) {
  const z = m.quiz;
  const card = document.createElement('div');
  card.className = 'msg assistant quizcard';
  const head = document.createElement('div');
  head.className = 'quizhead';
  head.textContent = `Soru ${z.no}/${QUIZ_TOTAL}`;
  const soru = document.createElement('div');
  soru.className = 'quizq';
  soru.textContent = z.soru;
  card.append(head, soru);
  const opts = document.createElement('div');
  opts.className = 'quizopts';
  z.secenekler.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = `${'ABCD'[i]}) ${s}`;
    if (z.secim != null) {
      b.disabled = true;
      if (i === z.dogru) b.classList.add('right');
      else if (i === z.secim) b.classList.add('wrong');
    } else {
      b.addEventListener('click', () => answerQuiz(index, i));
    }
    opts.appendChild(b);
  });
  card.appendChild(opts);
  if (z.secim != null) {
    const res = document.createElement('div');
    res.className = 'quizres';
    res.classList.add(z.secim === z.dogru ? 'ok' : 'bad');
    window.icons.label(res, z.secim === z.dogru ? 'check' : 'x', `${z.secim === z.dogru ? 'Doğru!' : `Yanlış. Doğru cevap: ${'ABCD'[z.dogru]}) ${z.secenekler[z.dogru]}`} ${z.aciklama}`);
    card.appendChild(res);
  }
  if (z.where || !z.grounded) {
    const src = document.createElement('div');
    src.className = 'websources';
    src.textContent = z.grounded ? `Kaynak: ${z.where}` : 'Bu soruyu kendi hafızamdan hazırladım, yanlış olabilir. Daha güvenilir sorular için bir belge ekleyebilirsin.';
    card.appendChild(src);
  }
  turn.appendChild(card);
  // Son soru cevaplandıysa: sonraki soru ya da sonuç
  if (z.secim != null && index === chat.messages.length - 1 && chat.quiz) {
    const bar = document.createElement('div');
    bar.className = 'altline';
    if (z.no < QUIZ_TOTAL) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'altbtn';
      window.icons.label(b, 'arrowRight', 'Sonraki soru');
      b.addEventListener('click', () => { bar.remove(); nextQuestion(); });
      bar.appendChild(b);
    } else {
      const s = chat.quiz.score;
      bar.append(`Sınav bitti! Sonuç: ${s}/${QUIZ_TOTAL}${s === QUIZ_TOTAL ? ' · Hepsi doğru, tebrikler!' : s >= 3 ? ' · Güzel iş.' : ' · Biraz daha çalışınca olacak.'} `);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'altbtn';
      window.icons.label(b, 'retry', 'Yeni sınav');
      b.addEventListener('click', () => { bar.remove(); input.value = chat.quiz.topic || ''; startQuiz(); });
      bar.appendChild(b);
    }
    turn.appendChild(bar);
  }
  return turn;
}

function answerQuiz(index, i) {
  const m = chat.messages[index];
  if (!m?.quiz || m.quiz.secim != null) return;
  m.quiz.secim = i;
  if (chat.quiz && i === m.quiz.dogru) chat.quiz.score++;
  const old = messagesEl.children[[...messagesEl.children].findIndex((t) => t.querySelector('.quizcard') && t.dataset.i === String(index))] || null;
  const fresh = buildTurn(m, index);
  fresh.dataset.i = String(index);
  if (old) old.replaceWith(fresh);
  else renderMessages();
  scrollToBottom(true);
  saveChat();
}

// Enter: gönder, Shift+Enter: yeni satır; Ctrl+N: yeni sohbet; kutu yazdıkça büyüsün
input.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  if (ctrlSends() ? e.ctrlKey : !e.ctrlKey) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newChat(); }
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); searchBox.focus(); searchBox.select(); }
});
input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
});

init();

// Beğeni verilen cevapları dosyaya kaydet
document.getElementById('exportFeedback').addEventListener('click', async () => {
  const r = await window.api.exportFeedback();
  if (!r.count) alert('Henüz hiçbir cevabı beğenmedin ya da beğenmediğini belirtmedin.');
  else if (r.path) alert(`${r.count} değerlendirme kaydedildi:
${r.path}

Bu dosyayı istersen Golden Age AI ekibine gönderebilirsin.`);
});
