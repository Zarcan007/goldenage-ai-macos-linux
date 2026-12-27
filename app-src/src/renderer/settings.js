// Ayarlar penceresi: Görünüm (tema, renkler, yazı boyutu), Sohbet, İnternet, Geri bildirim, Bilgisayarım, Hakkında.
// İnternet ve geri bildirim seçenekleri kopyalanmaz: pencere açılınca eski pencerenin düğmeleri buraya taşınır,
// kapanınca geri konur. Böylece ayar tek yerde durur, iki pencere birbirini tutmaz hâle gelemez.
(function () {
  const $ = (id) => document.getElementById(id);
  const overlay = $('settingsOverlay');
  const T = window.theme;

  // --- Sekmeler ---
  const tabs = [...overlay.querySelectorAll('.stab')];
  const panes = [...overlay.querySelectorAll('.spane')];
  function show(name) {
    for (const t of tabs) t.classList.toggle('on', t.dataset.tab === name);
    for (const p of panes) p.hidden = p.dataset.pane !== name;
  }
  for (const t of tabs) t.addEventListener('click', () => show(t.dataset.tab));

  // İnternet ve geri bildirim: eski pencereden ödünç alınan parçalar
  const webDialog = $('webOverlay').querySelector('.dialog');
  const webParts = [...webDialog.children].filter((x) => !x.classList.contains('dialoghead') && x.id !== 'feedbackSettings');
  const feedbackPart = $('feedbackSettings');
  const borrow = () => {
    $('webPane').append(...webParts);
    $('feedbackPane').append(feedbackPart);
  };
  const giveBack = () => { webDialog.append(...webParts, feedbackPart); };

  function open(tab = 'gorunum') {
    for (const o of document.querySelectorAll('.overlay')) o.hidden = true;
    borrow();
    paint();
    show(tab);
    overlay.hidden = false;
  }
  function close() {
    if (overlay.hidden) return;
    overlay.hidden = true;
    giveBack();
  }
  $('openSettings').addEventListener('click', () => open());
  $('closeSettings').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  $('settingsReport').addEventListener('click', () => { close(); $('openReport').click(); });
  // Sorun bildir: gidecek bilgi önce gösterilir
  const sorun = { yazi: $('problemText'), kayit: $('problemLog'), sonuc: $('problemResult') };
  const onizle = async () => { $('problemPreview').textContent = await window.api.problemPreview(sorun.kayit.checked); };
  sorun.kayit.addEventListener('change', onizle);
  $('problemSend').closest('.spane').querySelector('details').addEventListener('toggle', onizle);
  $('problemSend').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    sorun.sonuc.textContent = 'Gönderiliyor…';
    const r = await window.api.problemSend({ text: sorun.yazi.value, log: sorun.kayit.checked, model: document.getElementById('model').value });
    b.disabled = false;
    sorun.sonuc.textContent = r.ok ? '✓ Gönderildi, teşekkürler!' : r.message;
    if (r.ok) sorun.yazi.value = '';
  });
  $('problemSave').addEventListener('click', async () => {
    const r = await window.api.problemSave({ text: sorun.yazi.value, log: sorun.kayit.checked });
    if (!r.canceled) sorun.sonuc.textContent = r.ok ? `✓ Kaydedildi: ${r.filePath}` : r.message;
  });
  $('settingsExport').addEventListener('click', () => { close(); $('exportFeedback').click(); });

  // --- Görünüm: hazır temalar ---
  const cards = [...overlay.querySelectorAll('.themecard')];
  for (const c of cards) {
    c.addEventListener('click', () => {
      const k = c.dataset.preset;
      if (T.PRESETS[k]) T.set({ preset: k, ...T.PRESETS[k] });
      else T.set({ preset: 'kendi' }); // "Kendi temam": son yapılan renkler (ilk seferde şu anki tema)
    });
  }

  // --- Görünüm: renk daireleri (arka plan, düğmeler) ---
  // Daire: açı = renk tonu, merkeze uzaklık = canlılık. Çubuk = parlaklık.
  const hsv2rgb = (h, s, v) => {
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5), f(3), f(1)].map((x) => x * 255);
  };
  const rgb2hsv = ([r, g, b]) => {
    r /= 255; g /= 255; b /= 255;
    const v = Math.max(r, g, b); const c = v - Math.min(r, g, b);
    const h = c ? (v === r ? ((g - b) / c) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60 : 0;
    return [(h + 360) % 360, v ? c / v : 0, v];
  };
  // Kullanıcının son kendi renkleri ayrıca saklanır: hazır temaya geçip geri gelince kaybolmasın
  const own = () => (T.get().own || { bg: T.get().bg, acc: T.get().acc });
  const pickers = [...overlay.querySelectorAll('.picker')];
  for (const pk of pickers) {
    const key = pk.dataset.k;
    const wheel = pk.querySelector('.wheel');
    const setColor = (rgb) => {
      const o = { ...own(), [key]: T.hex(rgb) };
      T.set({ preset: 'kendi', bg: o.bg, acc: o.acc, own: o });
    };
    const pick = (e) => {
      const b = wheel.getBoundingClientRect();
      const r = b.width / 2;
      // Daire (style.css conic-gradient) saat yönünde çiziliyor: açı da saat yönünde (y aşağı) hesaplanmalı.
      // Eskiden y yukarı alınıyordu, daire ayna gibi okunuyordu: yeşile tıklayınca mavi oluyordu (Safa, 2026-12-15).
      const x = e.clientX - b.left - r; const y = (e.clientY - b.top) - r;
      const s = Math.min(1, Math.hypot(x, y) / r);
      const h = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
      let v = rgb2hsv(T.unhex(T.get()[key]))[2];
      if (v < 0.08) v = key === 'bg' ? 0.15 : 0.8; // simsiyahken renk seçilince görünsün
      setColor(hsv2rgb(h, s, v));
    };
    wheel.addEventListener('pointerdown', (e) => { wheel.setPointerCapture(e.pointerId); pick(e); });
    wheel.addEventListener('pointermove', (e) => { if (e.buttons) pick(e); });
    pk.querySelector('input').addEventListener('input', (e) => {
      const [h, s] = rgb2hsv(T.unhex(T.get()[key]));
      setColor(hsv2rgb(h, s, e.target.value / 100));
    });
  }

  // --- Görünüm: yazı boyutu, sıfırla; Sohbet: Enter ---
  for (const b of overlay.querySelectorAll('[data-size]')) b.addEventListener('click', () => T.set({ size: b.dataset.size }));
  for (const b of overlay.querySelectorAll('[data-wave]')) b.addEventListener('click', () => T.set({ wave: b.dataset.wave }));
  for (const b of overlay.querySelectorAll('[data-enter]')) b.addEventListener('click', () => T.set({ enter: b.dataset.enter }));
  $('themeReset').addEventListener('click', () => {
    if (confirm('Tema Gece\'ye, yazı boyutu normale dönsün mü? (Kendi renklerin silinir.)')) T.reset();
  });

  function paint() {
    const s = T.get();
    for (const c of cards) {
      const k = c.dataset.preset;
      const src = T.PRESETS[k] || own();
      const p = T.palette(src.bg, src.acc);
      for (const [n, v] of Object.entries(p)) if (n !== 'scheme') c.style.setProperty('--' + n, v);
      c.classList.toggle('on', s.preset === k);
    }
    for (const pk of pickers) {
      const color = s[pk.dataset.k];
      const [h, sat, v] = rgb2hsv(T.unhex(color));
      const a = h * Math.PI / 180;
      const dot = pk.querySelector('.dot');
      dot.style.left = 50 + 50 * sat * Math.cos(a) + '%';
      dot.style.top = 50 + 50 * sat * Math.sin(a) + '%';
      dot.style.background = color;
      // Daire parlaklığa göre sadece biraz kararır: koyu temada da renkler seçilebilsin
      pk.querySelector('.wheel').style.setProperty('--dim', String((1 - v) * 0.6));
      pk.querySelector('input').value = Math.round(v * 100);
      pk.querySelector('.hex').textContent = color.toUpperCase();
    }
    const low = T.contrast(T.unhex(s.bg), T.unhex(s.acc)) < 1.6;
    $('themeWarn').textContent = low ? 'Dikkat: düğme rengi arka plana çok benziyor, düğmeler zor görünür.' : '';
    for (const b of overlay.querySelectorAll('[data-size]')) b.classList.toggle('on', b.dataset.size === s.size);
    for (const b of overlay.querySelectorAll('[data-wave]')) b.classList.toggle('on', b.dataset.wave === s.wave);
    for (const b of overlay.querySelectorAll('[data-enter]')) b.classList.toggle('on', b.dataset.enter === s.enter);
  }
  T.onChange(() => { if (!overlay.hidden) paint(); });

  // --- Hakkında ---
  window.api.appVersion().then((v) => { $('aboutVersion').textContent = `Sürüm ${v}`; }).catch(() => {});

  window.settings = { open };
})();
