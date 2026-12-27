// Tema: iki hazır tema (Gece = varsayılan, Beyaz-sarı) ya da kullanıcının iki renkten yaptığı tema.
// Kullanıcı her parçayı ayrı seçmez: sadece arka plan ve düğme rengini seçer, gerisi buradan hesaplanır.
// Yazı rengi arka plana göre otomatik seçilir (okunmayan tema yapılamaz).
// Bu dosya sayfanın başında yüklenir: renkler sayfa çizilmeden uygulanır, açılışta yanıp sönme olmaz.
// Ayar bu bilgisayarda (localStorage) saklanır, hiçbir yere gönderilmez.
(function () {
  const KEY = 'gaai-tema';
  const PRESETS = {
    gece: { bg: '#111113', acc: '#d4a72c' },
    beyaz: { bg: '#ffffff', acc: '#e2b015' },
  };
  const SIZES = { kucuk: 14, normal: 15, buyuk: 17, cokbuyuk: 19 };
  const DEFAULT = { preset: 'gece', ...PRESETS.gece, size: 'normal', enter: 'enter', wave: 'dalga' };
  const WAVES = ['dalga', 'cerceve', 'kapali'];

  const unhex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (rgb) => '#' + rgb.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const lum = (rgb) => {
    const [r, g, b] = rgb.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const valid = (h) => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h);

  // Arka plan ve vurgu renginden bütün tonlar. Koyu zeminde tonlar beyaza, açık zeminde siyaha doğru kayar.
  // Gece temasında sonuç eski style.css renklerinin aynısıdır.
  function palette(bgHex, accHex) {
    if (bgHex === PRESETS.gece.bg && accHex === PRESETS.gece.acc) {
      return { bg: '#111113', panel: '#1b1b1f', side: '#0c0c0e', border: '#2c2c33', text: '#ececf1', muted: '#9a9aa5', user: '#2a2a31',
        code: '#1f1f25', code2: '#16161a', soft: '#3a3a42', gold: '#d4a72c', goldtext: '#d4a72c', onacc: '#111111', scheme: 'dark' };
    }
    const bg = unhex(bgHex); const acc = unhex(accHex);
    // Koyu mu açık mı: beyaz yazı mı siyah yazı mı daha okunaklı (orta tonlu mavide eşik yanılıyordu)
    const dark = contrast(bg, [255, 255, 255]) >= contrast(bg, [0, 0, 0]);
    const to = dark ? [255, 255, 255] : [0, 0, 0];
    // Vurgu rengi yazı olarak da kullanılır (logodaki "AI", rozetler): zeminde okunmuyorsa koyulaştır/açıklaştır
    let text = mix(bg, to, 0.9);
    if (contrast(text, bg) < 4.8) text = to; // orta tonda tam beyaz / tam siyah (yuvarlama payı bırakıldı)
    let goldtext = acc;
    for (let i = 0; i < 12 && contrast(goldtext, bg) < 3.2; i++) goldtext = mix(goldtext, to, 0.15);
    return {
      bg: hex(bg), side: hex(dark ? mix(bg, [0, 0, 0], 0.3) : mix(bg, [0, 0, 0], 0.035)),
      panel: hex(mix(bg, to, 0.06)), user: hex(mix(bg, to, 0.11)), border: hex(mix(bg, to, 0.16)),
      code: hex(mix(bg, to, 0.08)), code2: hex(dark ? mix(bg, [0, 0, 0], 0.15) : mix(bg, to, 0.04)), soft: hex(mix(bg, to, 0.2)),
      text: hex(text), muted: hex(mix(bg, to, 0.55)),
      gold: hex(acc), goldtext: hex(goldtext), onacc: contrast(acc, [17, 17, 17]) >= contrast(acc, [255, 255, 255]) ? '#111111' : '#ffffff', scheme: dark ? 'dark' : 'light',
    };
  }

  function load() {
    try {
      const s = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
      if (!valid(s.bg) || !valid(s.acc)) Object.assign(s, PRESETS.gece, { preset: 'gece' });
      if (!SIZES[s.size]) s.size = 'normal';
      if (!WAVES.includes(s.wave)) s.wave = 'dalga';
      return s;
    } catch { return { ...DEFAULT }; }
  }

  function apply(s) {
    const root = document.documentElement;
    const p = palette(s.bg, s.acc);
    for (const [k, v] of Object.entries(p)) if (k !== 'scheme') root.style.setProperty('--' + k, v);
    root.style.setProperty('--fs', SIZES[s.size] + 'px');
    root.style.colorScheme = p.scheme;
    root.dataset.scheme = p.scheme;
    root.dataset.wave = s.wave;
  }

  let state = load();
  apply(state);
  const listeners = [];
  window.theme = {
    PRESETS, SIZES, palette, contrast, unhex, hex,
    get: () => ({ ...state }),
    set(change) {
      state = { ...state, ...change };
      apply(state);
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* kaydedilemese de bu oturumda çalışır */ }
      listeners.forEach((fn) => fn(state));
    },
    reset() { state = { ...DEFAULT }; this.set({}); },
    onChange: (fn) => listeners.push(fn),
  };
})();
