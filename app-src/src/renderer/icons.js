// Arayüzdeki beklenmeyen hatalar hata kaydına yazılır (bu dosya ilk yüklenen betik; bkz. hata-kaydi.js)
window.addEventListener('error', (e) => window.api?.logError({ message: e.message, stack: e.error?.stack }));
window.addEventListener('unhandledrejection', (e) => window.api?.logError({ message: e.reason?.message || String(e.reason), stack: e.reason?.stack }));
// Arayüz simgeleri: emoji yerine tek tip, ince çizgili simgeler (Safa, 2026-12-17: "emojiler yapay zekâ belirtisi").
// Hepsi 24x24, çizgi rengi yazı rengini izler (currentColor), dolgu yok. style.css: .ic
// Kullanım:
//   icons.svg('pin')                   → <svg …> metni
//   icons.label(el, 'pin', 'Sabitle')  → düğmenin içine simge + yazı
//   <button data-ic="pin">Sabitle</button> → sayfa açılınca simge başa eklenir
//   icons.fromText('🌐 Vikipedi')       → eski emojili metinler (ana süreçten gelen notlar, eski sohbet simgeleri)
(function () {
  const P = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    pin: '<path d="M9 4h6"/><path d="M10 4v5.5L7 13h10l-3-3.5V4"/><path d="M12 13v7"/>',
    file: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M9.5 12h6M9.5 15.5h6"/>',
    trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10.5 11v5.5M13.5 11v5.5"/>',
    box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
    upload: '<path d="M12 15V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M5 20h14"/>',
    monitor: '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-.9 1.4-1.9-.5-1.2.2-2.3 1.5-2.3H17a3.5 3.5 0 0 0 3.5-3.5c0-5-3.8-9.3-8.5-9.3z"/><circle cx="8" cy="11" r="1"/><circle cx="11.5" cy="7.5" r="1"/><circle cx="15.5" cy="9" r="1"/>',
    chat: '<path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5z"/>',
    thumb: '<path d="M7 10v10H4V10z"/><path d="M7 10l4-7a2 2 0 0 1 3 2l-1 4h6a2 2 0 0 1 2 2.3l-1.3 7A2 2 0 0 1 17.7 20H7"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><path d="M12 7.6v.1"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4"/>',
    dot: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    book: '<path d="M4 5.5c2.8-1 5.5-.8 8 1 2.5-1.8 5.2-2 8-1V19c-2.8-1-5.5-.8-8 1-2.5-1.8-5.2-2-8-1z"/><path d="M12 6.5V20"/>',
    pen: '<path d="M15 4.5l4.5 4.5L9 19.5H4.5V15z"/><path d="M12.5 7l4.5 4.5"/>',
    quiz: '<path d="M8 4h8v2.5H8z"/><path d="M8 5.2H5.5V21h13V5.2H16"/><path d="M8.5 11.5l1.5 1.5 3-3M8.5 17h7"/>',
    folder: '<path d="M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/>',
    folderOpen: '<path d="M3.5 18V6.5A1.5 1.5 0 0 1 5 5h4.5l2 2.5H18a1.5 1.5 0 0 1 1.5 1.5v1.5"/><path d="M3.5 18l2.6-6.8A1.5 1.5 0 0 1 7.5 10.2H20.5l-2.8 7.8H3.5z"/>',
    clip: '<path d="M19 11.5l-7.2 7.2a4.5 4.5 0 0 1-6.4-6.4l7.6-7.6a3 3 0 0 1 4.3 4.3l-7.4 7.4a1.5 1.5 0 0 1-2.1-2.1l6.7-6.7"/>',
    brush: '<path d="M19.5 4.5c-3 1.2-7.5 5.3-9.6 8.3l1.3 1.3c3-2.1 7.1-6.6 8.3-9.6z"/><path d="M9.3 13.5c-2 0-3.3 1.4-3.3 3.3 0 1.4-.8 2.3-2 2.7 3.5 1.3 7.3.3 7.3-3.6"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M6 11.5a6 6 0 0 0 12 0"/><path d="M12 17.5V21"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
    wait: '<path d="M7 3.5h10M7 20.5h10"/><path d="M8 3.5c0 4.5 8 4.5 8 8.5s-8 4-8 8.5M16 3.5c0 4.5-8 4.5-8 8.5s8 4 8 8.5"/>',
    calc: '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M8 7.5h8"/><path d="M8.5 12h.1M12 12h.1M15.5 12h.1M8.5 16h.1M12 16h.1M15.5 16h.1"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    undo: '<path d="M9 7L4.5 11.5 9 16"/><path d="M4.5 11.5h10a5 5 0 0 1 0 10H12"/>',
    star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5"/><path d="M12 17.3v.1"/>',
    retry: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
    ruler: '<path d="M4 4v16h16z"/><path d="M8 12.5v3.5h3.5z"/><path d="M4 8h2M4 12h2M4 16h2"/>',
    flask: '<path d="M9.5 3.5h5"/><path d="M10.5 3.5V9L5 18.5A1.5 1.5 0 0 0 6.3 21h11.4a1.5 1.5 0 0 0 1.3-2.5L13.5 9V3.5"/><path d="M7.5 15h9"/>',
    atom: '<circle cx="12" cy="12" r="1.8"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)"/>',
    dna: '<path d="M7.5 3.5c0 5.5 9 6 9 11.5v5.5M16.5 3.5c0 5.5-9 6-9 11.5v5.5"/><path d="M8.2 6h7.6M8.2 18h7.6"/>',
    planet: '<circle cx="12" cy="12" r="5.5"/><path d="M7 9.8c-3 2.2-4.6 4.4-4 5.4.9 1.5 5.6.4 10.600-2.500s8.300-6.400 7.400-7.900c-.6-1-3.200-.8-6.600.5"/>',
    column: '<path d="M3.5 9L12 4l8.5 5z"/><path d="M5.5 9v8.5M9.8 9v8.5M14.2 9v8.5M18.5 9v8.5"/><path d="M3.5 20h17"/>',
    feather: '<path d="M20 4c-6.5 0-11 4.5-11 11v5"/><path d="M9 15c4 0 8-2.5 9.5-7"/><path d="M9 11.5c2.5 0 5-.8 6.5-2.5"/>',
    lang: '<path d="M4 5.5h8M8 4v1.5M10.5 5.5c-.5 3.5-2.8 6.3-6 7.7M6.3 8.5c1 1.8 2.6 3.3 4.7 4"/><path d="M12.5 20l3.5-8.5 3.5 8.5M13.7 17.2h4.6"/>',
    send: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
    play: '<path d="M8 5.5v13l10-6.5z"/>',
    arrowRight: '<path d="M5 12h14M13.5 6.5L19 12l-5.5 5.5"/>',
    link: '<path d="M10 14l4-4"/><path d="M8.5 11.5l-2 2a3 3 0 0 0 4.2 4.2l2-2M15.5 12.5l2-2a3 3 0 0 0-4.2-4.2l-2 2"/>',
  };

  // Hafif dolgulu (iki tonlu) simgeler: ilk şekil kapalı, içi simgenin renginin soluk hâliyle dolar (style.css .ic .fl)
  const DOLGU = new Set(['search', 'pin', 'file', 'trash', 'box', 'monitor', 'palette', 'chat', 'globe', 'thumb', 'info', 'image', 'lock', 'book', 'pen', 'quiz', 'folder', 'clip', 'brush', 'mic', 'stop', 'calc', 'star', 'alert', 'ruler', 'flask', 'planet', 'column', 'play', 'edit', 'dot', 'copy']);
  const svg = (name, cls = '') => {
    const p = P[name];
    if (!p) return '';
    const body = DOLGU.has(name) ? p.replace(/^<(\w+)/, '<$1 class="fl"') : p;
    return `<svg class="ic ic-${name}${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // Simge + yazı (yazı güvenli biçimde eklenir)
  function label(el, name, text = '') {
    el.innerHTML = svg(name) + (text ? `<span>${esc(text)}</span>` : '');
    return el;
  }

  // Eski emojiler → simge adı. Ana süreçten gelen notlar ve kaydedilmiş sohbetlerin simgeleri hâlâ emojili olabilir.
  const EMOJI = {
    '🌐': 'globe', '📄': 'file', '🧮': 'calc', '🖼': 'image', '📚': 'book', '📖': 'book', '🔎': 'search', '🔍': 'search',
    '⚠': 'alert', '✅': 'check', '❌': 'x', '✖': 'x', '🗂': 'folder', '📁': 'folder', '📂': 'folderOpen', '📎': 'clip',
    '🎨': 'brush', '🎤': 'mic', '💬': 'chat', '💻': 'code', '📐': 'ruler', '✍': 'feather', '🔬': 'flask', '🏛': 'column',
    '🌍': 'globe', '📝': 'quiz', '✏': 'pen', '📌': 'pin', '🔒': 'lock', 'ℹ': 'info', '⭐': 'star', '👉': 'arrowRight',
    '🔁': 'retry', '↩': 'undo', '🤖': 'chat', '📋': 'copy', '⏳': 'wait', '⏹': 'stop', '🗑': 'trash', '📦': 'box', '📤': 'upload',
    '🖥': 'monitor', '⚙': 'gear', '👍': 'thumb', '👎': 'thumb', '🔊': 'play', '🧪': 'flask', '⚛': 'atom', '🧬': 'dna', '🪐': 'planet', '📺': 'monitor', '💰': 'box', '🎮': 'monitor', '🎬': 'image', '📘': 'book', '🗺': 'globe', '⚽': 'star',
  };
  const PICT = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;
  // Metnin başındaki emoji simgeye çevrilir, metnin içindeki diğer emojiler silinir. Dönüş: HTML
  function fromText(text) {
    const s = String(text ?? '');
    const m = /^\s*([\p{Extended_Pictographic}][\u{FE0F}\u{200D}\p{Extended_Pictographic}]*)\s*/u.exec(s);
    const lead = m ? EMOJI[[...m[1]][0]] : '';
    const rest = (m ? s.slice(m[0].length) : s).replace(PICT, '').replace(/ {2,}/g, ' ');
    return (lead ? svg(lead) : '') + esc(rest);
  }
  // Sadece emojileri silinmiş düz metin (textContent için)
  const strip = (text) => String(text ?? '').replace(PICT, '').replace(/ {2,}/g, ' ').trim();
  const nameOf = (emoji) => EMOJI[[...String(emoji || '')][0]] || '';

  // <… data-ic="ad"> olan öğelerin başına simge
  function fill(root = document) {
    for (const el of root.querySelectorAll('[data-ic]')) {
      if (el.querySelector(':scope > svg.ic')) continue;
      el.insertAdjacentHTML('afterbegin', svg(el.dataset.ic));
    }
  }
  // Betik sayfanın sonunda yüklenir: öğeler hazır. Sonradan eklenenler için de bir kez daha.
  fill();
  document.addEventListener('DOMContentLoaded', () => fill());

  window.icons = { svg, label, fromText, strip, nameOf, fill, names: Object.keys(P) };
})();
