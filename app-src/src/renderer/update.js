// Güncelleme: sol menüde parlayan "güncellenmeyi bekliyor" düğmesi, Onayla/Boşver penceresi
// ve "Boşver" denen sürümlerin beklediği "Bekleyen güncellemelerim" kutusu.
(function () {
  const light = document.getElementById('updateLight');
  const pending = document.getElementById('pendingUpdates');
  const overlay = document.getElementById('updateOverlay');
  const title = document.getElementById('updateTitle');
  const body = document.getElementById('updateBody');
  let state = { status: 'yok' };
  let mode = 'yeni'; // yeni: Onayla/Boşver · bekleyen: Bekleyen güncellemelerim listesi

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const busy = () => state.status === 'iniyor' || state.status === 'hazir';

  function renderSidebar() {
    const has = state.version && state.status !== 'yok';
    light.hidden = !has || (state.postponed && !busy());
    pending.hidden = !has || !state.postponed || busy();
  }

  function progressHtml() {
    if (state.status === 'hazir') {
      return '<div class="bar"><div></div></div><p class="muted">İndirildi, şimdi kuruluyor. Uygulama kapanacak ve <strong>1-2 dakika içinde kendiliğinden açılacak</strong>. O sırada kısayola basma.</p>';
    }
    return `<div class="bar"><div></div></div>
      <p class="muted">İndiriliyor… %${state.percent || 0}. Bitince uygulama kendini yeniden başlatacak.</p>`;
  }

  function renderDialog() {
    if (overlay.hidden) return;
    document.getElementById('closeUpdate').hidden = busy();
    const v = esc(state.version || '');
    const notes = state.notes ? `<p class="notes">${esc(state.notes)}</p>` : '';
    const err = state.status === 'hata' ? `<p class="err">${esc(state.error || 'Bir sorun oldu.')}</p>` : '';

    if (busy()) {
      title.textContent = `Golden Age AI ${state.version} kuruluyor`;
      body.innerHTML = progressHtml();
      // Satır içi stil güvenlik kuralına (CSP) takılır; genişliği koddan veriyoruz
      body.querySelector('.bar > div').style.width = `${state.status === 'hazir' ? 100 : state.percent || 0}%`;
      return;
    }
    if (mode === 'bekleyen') {
      title.textContent = 'Bekleyen güncellemelerim';
      body.innerHTML = `
        <div class="pendingitem">
          <div><strong>Golden Age AI ${v}</strong><div class="muted">Sonraya bıraktın</div></div>
          <div class="updbtns"><button type="button" class="primary" data-act="install">Şimdi güncelle</button></div>
        </div>${notes}${err}`;
      return;
    }
    title.textContent = 'Yeni güncelleme var';
    body.innerHTML = `
      <p>Golden Age AI <strong>${v}</strong> sürümü hazır. Şimdi güncellemek ister misin?</p>
      ${notes}${err}
      <p class="muted small">Sohbetlerin ve indirdiğin modeller silinmez. Uygulama 1-2 dakika kapanır, sonra kendiliğinden açılır.</p>
      <div class="updbtns">
        <button type="button" data-act="later">Boşver</button>
        <button type="button" class="primary" data-act="install">Onayla</button>
      </div>`;
  }

  function open(m) {
    mode = m;
    overlay.hidden = false;
    renderDialog();
  }
  function close() {
    if (busy()) return; // kurulurken kapatılmasın
    overlay.hidden = true;
  }

  function apply(s) {
    state = s || { status: 'yok' };
    renderSidebar();
    renderDialog();
  }

  light.addEventListener('click', () => open('yeni'));
  pending.addEventListener('click', () => open('bekleyen'));
  document.getElementById('closeUpdate').addEventListener('click', async () => {
    // Pencereyi kapatmak da "Boşver" sayılır: ışık sönsün, güncelleme bekleyenlere gitsin
    if (!busy() && mode === 'yeni' && state.version && !state.postponed) await window.api.postponeUpdate();
    close();
  });
  overlay.addEventListener('click', (e) => { if (e.target === overlay) document.getElementById('closeUpdate').click(); });
  body.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'install') {
      await window.api.installUpdate();
    } else if (act === 'later') {
      await window.api.postponeUpdate();
      close();
    }
  });

  window.api.onUpdate(apply);
  window.api.updateState().then(apply);
})();
