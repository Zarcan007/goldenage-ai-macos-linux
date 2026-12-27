// Beğen/beğenme sonrası "geliştiriciye gönderilsin mi?" kartı ve İnternet penceresindeki ayarı.
// Asıl kural ana süreçte (main.js, feedback-send.js): izin ve uygunluk orada da kontrol edilir.
(function () {
  const box = document.getElementById('feedbackSettings');
  const radios = [...box.querySelectorAll('input[name=feedbackmode]')];
  let state = { available: false, mode: 'sor' };

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  function paint() {
    box.hidden = !state.available;
    for (const r of radios) r.checked = r.value === state.mode;
  }
  async function setMode(mode) {
    state = await window.api.setFeedbackMode(mode);
    paint();
  }
  for (const r of radios) r.addEventListener('change', () => setMode(r.value));
  const refresh = () => window.api.feedbackSettings().then((s) => { state = s; paint(); });
  refresh();

  // turn: cevabın ekrandaki kutusu. item: { rating, question, answer, model }
  async function offer(turn, item) {
    turn.querySelector('.feedbackcard')?.remove();
    if (!item || !state.available || state.mode === 'kapali') return;
    if (!(await window.api.canSendFeedback(item))) return;
    if (turn.querySelector('.feedbackcard')) return; // hızlı çift tıklama
    const card = el('div', 'webcard feedbackcard');
    turn.appendChild(card);
    const send = async (always) => {
      card.replaceChildren(el('div', 'sub', 'Gönderiliyor…'));
      if (always) await setMode('acik');
      const ok = await window.api.sendFeedback(item);
      card.replaceChildren(el('div', 'sub', ok ? '✓ Geliştiriciye gönderildi, teşekkürler!' : 'Gönderilemedi. Değerlendirmen bu bilgisayarda kayıtlı.'));
      setTimeout(() => card.remove(), 4000);
    };
    if (state.mode === 'acik') { send(false); return; }

    const button = (text, cls, onClick) => {
      const b = el('button', cls, text);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    };
    const row = el('div', 'webrow');
    row.append(
      button('Gönder', 'btn', () => send(false)),
      button('Her zaman gönder', 'btn secondary', () => send(true)),
      button('Bu sefer gönderme', 'btn secondary', () => card.remove()),
      button('Hiç gönderme', 'btn secondary', async () => { await setMode('kapali'); card.remove(); }),
    );
    card.append(
      (() => { const n = el('div', 'name'); window.icons.label(n, 'thumb', 'Bu değerlendirme geliştiriciye gönderilsin mi?'); if (item.rating !== 'up') n.querySelector('svg').classList.add('flip'); return n; })(),
      el('div', 'sub', 'Sadece bu soru, bu cevap, beğenip beğenmediğin, model adı ve sürüm gider (Google Formlar ile). Sohbetin geri kalanı gitmez. İçinde özel bir bilgi varsa gönderme.'),
      row,
      el('div', 'sub webhint', 'Yukarıdaki "İnternet" düğmesinden istediğin zaman değiştirebilirsin.'),
    );
    card.scrollIntoView({ block: 'nearest' });
  }

  window.feedback = { offer, refresh };
})();
