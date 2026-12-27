// "Bilgisayarım" penceresi: donanım, bütün modeller (artıları, eksileri, indirme düğmesi) ve özelliklerin uyumluluğu.
(function () {
  const overlay = document.getElementById('reportOverlay');
  const body = document.getElementById('reportBody');
  let pulling = null;   // şu an indirilen modelin kimliği
  let message = null;   // son indirmenin sonucu: { id, ok, text }

  const STATUS_TEXT = { 'cok-iyi': 'Çok iyi', iyi: 'İyi', yavas: 'Yavaş', calismaz: 'Çalışmaz' };
  // Model kartındaki etiket hızı anlatır ("Çok temel · Çok iyi" yazınca kalite sanılıyordu)
  const speedText = (m) => (m.blocked ? 'Çalışmaz' : m.speed >= 20 ? 'Hızlı' : m.speed >= 8 ? 'Akıcı' : m.speed >= 4 ? 'Yavaş' : 'Çok yavaş');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // Kullanıcının seçtiği model hatırlanır: uygulama yeniden açılınca önerilene geri dönülmesin
  const remember = (id) => { try { localStorage.setItem('model', id); } catch { /* önemli değil */ } };
  const remembered = () => { try { return localStorage.getItem('model'); } catch { return null; } };

  function actionsHtml(m) {
    if (pulling === m.id) return '<button class="btn secondary" data-do="cancel" type="button">İptal</button>';
    const note = message?.id === m.id ? `<span class="${message.ok ? 'ok' : 'muted'}">${esc(message.text)}</span>` : '';
    if (m.installed) {
      if (message?.id === m.id && message.ok) return note;
      const active = document.getElementById('model').value === m.id;
      return active ? '<span class="ok">✓ Şu an kullanılıyor</span>'
        : '<span class="ok">✓ Kurulu</span><button class="btn secondary" data-do="use" type="button">Bu modeli kullan</button>';
    }
    if (m.blocked) return `<span class="blocked">${esc(m.blocked)}</span>`;
    return `${note}<button class="btn${m.best ? '' : ' secondary'}" data-do="pull" type="button"${pulling ? ' disabled' : ''}>${note ? 'Tekrar dene' : 'İndir ve kullan'}</button>`;
  }

  const cardHtml = (m) => `
    <div class="modelcard${m.best ? '' : ' other'}" data-model="${esc(m.id)}">
      <div class="name">${esc(m.label)} <span class="muted">· ${esc(m.level)}</span>
        ${m.best ? `<span class="badge best">${window.icons.svg('star')}Önerilen</span>` : `<span class="badge ${m.status}">${speedText(m)}</span>`}</div>
      <div class="sub">${m.sizeGB} GB${m.blocked ? '' : ` · ${m.onGpu ? 'Ekran kartında' : 'İşlemcide'} çalışır · tahmini hız ~${m.speed} kelime parçası/sn`}</div>
      <ul class="proscons">
        ${m.pros.map((x) => `<li class="pro">${esc(x)}</li>`).join('')}
        ${m.cons.map((x) => `<li class="con">${esc(x)}</li>`).join('')}
      </ul>
      <div class="actions">${actionsHtml(m)}</div>
      ${pulling === m.id ? '<div><div class="progress"><div id="pullBar"></div></div><div class="progresstext" id="pullText">Başlıyor…</div></div>' : ''}
    </div>`;

  async function render() {
    const r = await window.api.hardwareReport();
    const hw = r.hardware;
    const models = r.models.map((m) => ({ ...m, best: m.id === r.chatModel.id }));
    // Hiç model yoksa sohbet çalışmaz: bunu açıkça söyle (yeni kuranlar pencereyi kapatıp "Gönder çalışmıyor" sandı)
    const needModel = !models.some((m) => m.installed)
      ? '<p class="needmodel">Sohbet edebilmek için önce bir model indirmen gerekiyor. Hangisini seçeceğini bilmiyorsan önerilen modelde <b>İndir ve kullan</b> düğmesine bas. Bu bir kere yapılır, sonra internet gerekmez.</p>'
      : '';
    const gpuText = hw.gpus.length
      ? hw.gpus.map((g) => `${esc(g.name)} (${g.vramGB} GB${g.dedicated ? '' : ', dahili'})`).join('<br>')
      : 'Bulunamadı';

    body.innerHTML = `
      <h3>Donanım</h3>
      <dl class="hwgrid">
        <dt>İşlemci</dt><dd>${esc(hw.cpu.model)} · ${hw.cpu.cores} çekirdek</dd>
        <dt>RAM</dt><dd>${hw.ramGB} GB</dd>
        <dt>Ekran kartı</dt><dd>${gpuText}</dd>
        <dt>Boş disk</dt><dd>${hw.diskFreeGB ?? '?'} GB</dd>
      </dl>

      <h3>Sana önerilen model</h3>
      ${needModel}
      ${models.filter((m) => m.best).map(cardHtml).join('')}

      <h3>Diğer modeller</h3>
      <p class="modelhint">İstediğini seçebilirsin. Büyük model daha bilgilidir ama daha yavaştır ve daha çok yer kaplar.</p>
      ${models.filter((m) => !m.best).map(cardHtml).join('')}

      <h3>Özellikler bu bilgisayarda nasıl çalışır?</h3>
      <ul class="features">
        ${r.features.map((f) => `
          <li><span class="badge ${f.status}">${STATUS_TEXT[f.status]}</span>
            <div><div class="fname">${esc(f.name)}</div><div class="fnote">${esc(f.note)}</div></div></li>`).join('')}
      </ul>`;
  }

  body.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-do]');
    if (!btn) return;
    const id = btn.closest('[data-model]').dataset.model;
    if (btn.dataset.do === 'use') useModel(id);
    else if (btn.dataset.do === 'cancel') window.api.cancelPull();
    else pull(id);
  });

  async function useModel(id) {
    remember(id);
    message = null;
    close();
    await window.loadModels(id);
  }

  async function pull(id) {
    if (pulling) return;
    pulling = id;
    message = null;
    samples = [];
    await render();

    const result = await window.api.pullModel(id);
    pulling = null;
    if (result.ok) {
      remember(id);
      await window.loadModels(id);
      message = { id, ok: true, text: '✓ İndirildi ve seçildi. Sohbete başlayabilirsin.' };
    } else message = { id, ok: false, text: result.cancelled ? 'İndirme iptal edildi.' : 'Hata: ' + result.message };
    await render();
  }

  // Kalan süre tahmini: son ~10 saniyedeki hıza göre
  let samples = [];
  function timeLeft(completed, total) {
    const now = Date.now();
    if (samples.length && completed < samples[samples.length - 1].completed) samples = []; // yeniden başladı
    samples.push({ now, completed });
    while (samples.length > 2 && now - samples[0].now > 10000) samples.shift();
    const first = samples[0];
    if (now - first.now < 3000) return '';
    const speed = (completed - first.completed) / ((now - first.now) / 1000);
    if (speed <= 0) return '';
    const sec = (total - completed) / speed;
    return sec < 60 ? ' · 1 dakikadan az kaldı' : ` · ~${Math.ceil(sec / 60)} dakika kaldı`;
  }

  window.api.onPullProgress(({ status, total, completed }) => {
    const bar = document.getElementById('pullBar');
    const text = document.getElementById('pullText');
    if (!bar) return;
    if (total) {
      const pct = Math.floor((completed / total) * 100);
      bar.style.width = pct + '%';
      text.textContent = `İndiriliyor: %${pct} · ${(completed / 1e9).toFixed(2)} / ${(total / 1e9).toFixed(2)} GB${timeLeft(completed, total)}`;
    } else {
      const words = { 'pulling manifest': 'Hazırlanıyor…', 'verifying sha256 digest': 'Dosya doğrulanıyor…',
        'writing manifest': 'Kaydediliyor…', retrying: 'Bağlantı koptu, yeniden deneniyor…', success: 'Tamamlandı' };
      text.textContent = words[status] || status;
    }
  });

  function open() {
    overlay.hidden = false;
    if (!pulling) render();
  }
  function close() {
    overlay.hidden = true;
    if (!pulling) message = null;
  }

  // Uygulama açılırken: kullanıcının son seçtiği model, yoksa (ya da silindiyse) önerilen model
  async function preload() {
    const names = (await window.api.models()).map((m) => m.name);
    const last = remembered();
    if (names.includes(last)) { await window.loadModels(last); return; }
    const r = await window.api.hardwareReport();
    // Önerilen model kurulu değilse listedeki seçili model ısıtılır
    await window.loadModels(names.includes(r.chatModel.id) ? r.chatModel.id : undefined);
  }

  document.getElementById('openReport').addEventListener('click', open);
  document.getElementById('closeReport').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });

  window.report = { open, preload, timeLeft, remember };
})();
