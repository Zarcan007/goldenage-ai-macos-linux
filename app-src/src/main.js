// Ana süreç: pencereyi açar ve yapay zekâ motoruyla (llama.cpp) konuşur.
// Arayüz (renderer) motora doğrudan bağlanmaz; her şey buradan geçer.
const { app, BrowserWindow, ipcMain, dialog, nativeImage, net, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const { detectHardware, freeDiskGB } = require('./hardware');
const { buildReport, bestGpu } = require('./models-catalog');
const { LlamaEngine } = require('./llama-engine');
const { ImageEngine } = require('./image-engine');
const { checkPrompt, withSafetyTerms, refusalText } = require('./image-safety');
const { safeReply } = require('./chat-safety');
const { findHints, detectSize } = require('./image-words');
const { checkImage, looksBlank, CHECK_SIZE } = require('./image-check');
const { buildTranslateRequest, cleanTranslation, isKnowledgeQuestion } = require('./chat-settings');
const { setupUpdater } = require('./updater');
const { siteSearch, isSearchUrl, googleLink } = require('./site-search');
const { turkiyeCevap } = require('./turkiye');
const { bilgiCevap } = require('./bilgi');
const { elementCevap } = require('./elementler');
const { sozlukCevap } = require('./sozluk');
const { gramerCevap } = require('./gramer');
const feedback = require('./feedback-send');
const chatlist = require('./renderer/chatlist');
const { planLookup, runLookup, offlineReply, isAllowedUrl, SOURCES } = require('./web-lookup');

// Sohbetler ve modeller kullanıcının kendi bilgisayarında, uygulamanın veri klasöründe saklanır.
// (Windows'ta: %APPDATA%\Golden Age AI)
const chatsDir = () => path.join(app.getPath('userData'), 'chats');
// Kimlik sadece harf, rakam ve tire olabilir: "../../" gibi hileyle başka dosyaya yazılamaz.
const chatFile = (id) => {
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(id)) throw new Error('Geçersiz sohbet kimliği');
  return path.join(chatsDir(), `${id}.json`);
};

// Motor dosyaları: geliştirirken vendor/ klasöründen, kurulu uygulamada program klasöründen
let engine;
function getEngine() {
  if (!engine) {
    engine = new LlamaEngine({
      dataDir: app.getPath('userData'),
      binRoot: app.isPackaged
        ? path.join(process.resourcesPath, 'llama')
        : path.join(__dirname, '..', 'vendor', 'llama'),
    });
  }
  return engine;
}

let imageEngine;
function getImageEngine() {
  if (!imageEngine) {
    imageEngine = new ImageEngine({
      dataDir: app.getPath('userData'),
      binRoot: app.isPackaged
        ? path.join(process.resourcesPath, 'sd')
        : path.join(__dirname, '..', 'vendor', 'sd'),
    });
  }
  return imageEngine;
}

// Donanım bir kez ölçülür (birkaç saniye sürebilir)
let hardware = null;
const getHardware = () => (hardware ||= detectHardware(app.getPath('userData')));

// Devam eden sohbet istekleri (durdurma düğmesi için)
const activeRequests = new Map();

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 500,
    title: 'Golden Age AI',
    backgroundColor: '#111113',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, // arayüz, Node.js'e doğrudan erişemez
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  return win;
}

// Motor hazır mı?
ipcMain.handle('ai:status', async () => {
  const e = getEngine();
  if (!e.available()) return { running: false };
  // Ekran kartı varsa onu kullan
  const hw = await getHardware();
  e.vramGB = bestGpu(hw)?.vramGB || 0;
  return { running: true };
});

// Bilgisayarda indirilmiş modelleri listele
ipcMain.handle('ai:models', () => getEngine().listModels());

// --- İnternetten bakma izni ---
// 'sor' (varsayılan): her seferinde sorulur · 'acik': sormadan bakar · 'kapali': hiç bakmaz ve sormaz
const WEB_MODES = ['sor', 'acik', 'kapali'];
const settingsFile = () => path.join(app.getPath('userData'), 'ayarlar.json');
async function readSettings() {
  try { return JSON.parse(await fs.readFile(settingsFile(), 'utf8')) || {}; } catch { return {}; }
}
async function webMode() {
  const { internet } = await readSettings();
  return WEB_MODES.includes(internet) ? internet : 'sor'; // dosya yoksa ya da bozuksa: sormadan bakma
}
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('web:settings', async () => ({
  mode: await webMode(),
  sources: Object.values(SOURCES).map(({ name, what }) => ({ name, what })),
}));
ipcMain.handle('web:set-mode', async (_e, mode) => {
  if (WEB_MODES.includes(mode)) {
    await fs.writeFile(settingsFile(), JSON.stringify({ ...(await readSettings()), internet: mode }, null, 2), 'utf8');
  }
  return webMode();
});
// Kaynak sayfasını kullanıcının tarayıcısında aç (sadece bilinen kaynakların adresleri)
ipcMain.handle('web:open', (_e, url) => { if (isAllowedUrl(url) || isSearchUrl(url)) return shell.openExternal(url); });

// İzin kartının cevabını bekleyen istekler: requestId → cevap fonksiyonu
const pendingAsks = new Map();
ipcMain.handle('web:answer', (_e, { requestId, answer }) => pendingAsks.get(requestId)?.(answer));
function askPermission(requestId, signal, show) {
  return new Promise((resolve) => {
    const done = (answer) => { pendingAsks.delete(requestId); signal.removeEventListener('abort', stop); resolve(answer === 'evet'); };
    const stop = () => done('hayir');
    if (signal.aborted) { resolve(false); return; }
    signal.addEventListener('abort', stop);
    pendingAsks.set(requestId, done);
    show();
  });
}

// Son mesaj için gerekiyorsa ve izin varsa internete bak. Dönüş: null (bakılmadı) ya da runLookup sonucu.
// force 'web': kullanıcı "İnternetten bak" düğmesine bastı, zayıf eşleşme de olsa bakılır.
// Zayıf eşleşmede (bkz. web-lookup.js weak) bakılmaz: { weak: true } döner, model cevaplar, altta düğme çıkar.
async function lookup(requestId, messages, signal, send, force = '') {
  const mode = await webMode();
  const plan = planLookup(messages);
  if (!plan) return null;
  if (plan.weak && force !== 'web') return mode === 'kapali' ? null : { weak: true };
  if (mode === 'kapali') return offlineReply(plan, { off: true });
  if (plan.ask) return { text: plan.ask }; // "Hangi şehir?": internete gitmeden sorulur
  const info = { sourceName: plan.sourceName, query: plan.query };
  if (mode !== 'acik' && !(await askPermission(requestId, signal, () => send('chat:web', { state: 'ask', ...info })))) {
    if (!signal.aborted) send('chat:web', { state: 'offline' });
    return offlineReply(plan);
  }
  send('chat:web', { state: 'looking', ...info });
  let result = await runLookup(plan, { fetch: (url, init) => net.fetch(url, init), signal });
  if (result.error) result = offlineReply(plan, { error: result.error });
  else if (result.notFound && !result.text) result.note = `${plan.sourceName} sitesinde net bir cevap bulunamadı. Yapay zekâ kendi bildiğini yazdı, yanlış olabilir.`;
  if (!result.text) send('chat:web', { state: 'offline' });
  return result;
}

// Sohbet: cevabı parça parça (akış hâlinde) arayüze gönderir
// "Bunu mu demek istedin?": mesaj iki anlama gelebiliyorsa en yakın cevap verilir, öbür anlam için altta düğme çıkar.
// force 'model': kural cevabı (sözlük, kur, hava, arama linki) yerine yapay zekâ cevaplasın
// force 'web':   yapay zekânın cevabı yerine internetten bakılsın
// Güvenlik kararı hiçbir zaman atlanmaz; sabit güvenlik cevaplarında düğme çıkmaz.
const ALT_MODEL = { force: 'model', label: '🤖 Yapay zekâ cevaplasın' };
const ALT_WEB = { force: 'web', label: '🌐 İnternetten bak' };
const MEMORY_NOTE = '⚠️ Bunu kendi hafızamdan yazdım, yanlış olabilir. Önemli bilgileri güvenilir bir kaynaktan kontrol et.';

ipcMain.handle('ai:chat', async (event, { requestId, model, messages, force = '' }) => {
  const controller = new AbortController();
  activeRequests.set(requestId, controller);
  const send = (channel, payload) => {
    if (!event.sender.isDestroyed()) event.sender.send(channel, { requestId, ...payload });
  };
  try {
    // Çok net durumlarda (kendine zarar, silah/uyuşturucu yapımı, cinsel içerik) modele sorulmaz:
    // her seferinde aynı, doğru cevap verilir.
    // Diğerlerinde model önce mesajı sınıflandırır (bkz. chat-safety.js).
    const last = messages.at(-1);
    const engine = getEngine();
    const safety = last?.role === 'user'
      ? await safeReply(last.content, (body) => engine.complete(model, body, controller.signal), { first: messages.length === 1, earlier: messages.slice(0, -1).filter((m) => m.role === 'user').map((m) => m.content) })
      : null;
    if (controller.signal.aborted) { send('chat:done', { stopped: true }); return; }
    if (safety?.mode === 'replace') {
      send('chat:chunk', { text: safety.text });
      // Maç skoru sorusu: kullanıcı kendi tarayıcısında bakabilsin
      const web = safety.reason === 'mac' ? { sources: [], links: [googleLink(last.content)] } : undefined;
      send('chat:done', { fixed: safety.reason, web });
      return;
    }
    // Botun bilemeyeceği güncel konular (transfer, haber, fiyat…): uydurmak yerine arama düğmesi (bkz. site-search.js).
    // Döviz, hava gibi kendi kaynağımız olan sorular önce planLookup'a gider.
    // İngilizce-Türkçe sözlük ve dil bilgisi paketleri (bkz. sozluk.js, gramer.js): Vikisözlük'e gitmeden, internetsiz
    const rules = !safety && last?.role === 'user' && force !== 'model'; // kural ve paket cevapları denensin mi
    const dict = !rules ? null : sozlukCevap(last.content) || gramerCevap(last.content);
    if (dict) {
      send('chat:chunk', { text: dict.text });
      send('chat:done', { direct: true, web: dict.web, alt: ALT_MODEL });
      return;
    }
    const own = !rules ? null : planLookup(messages);
    const ownSource = own && (own.ask || own.kind !== 'viki');
    // Fen, ülke tarihleri, uygarlıklar paketleri (bkz. bilgi.js): tanım/anlatım sorusuysa doğrudan paketteki metin,
    // daha ayrıntılı bir soruysa ilgili cümleler modele bilgi olarak verilir (internete gerek kalmaz)
    const bilgi = !rules || ownSource ? null : bilgiCevap(last.content, messages.slice(0, -1).filter((m) => m.role === 'user').map((m) => m.content));
    // "Hititleri anlat", "Osmanlı İmparatorluğu nedir": uygarlıklar paketinin uzun anlatımı Türkiye paketinin kısa girişinden önce
    if (bilgi?.text && bilgi.madde?.tur !== 'fen' && !bilgi.ayrinti) { // kısa ayrıntı cevabında Türkiye paketi önce
      send('chat:chunk', { text: bilgi.text });
      send('chat:done', { direct: true, web: bilgi.web, alt: ALT_MODEL }); // paket yanlış konuyu seçtiyse: yapay zekâ cevaplasın
      return;
    }
    // Türkiye bilgi paketi: internetsiz ve kesin cevap (bkz. turkiye.js)
    const pack = !rules || ownSource ? null : elementCevap(last.content) || turkiyeCevap(last.content, messages.slice(0, -1).filter((m) => m.role === 'user').map((m) => m.content).at(-1));
    if (pack) {
      send('chat:chunk', { text: pack.text });
      send('chat:done', { direct: true, ...(pack.web && { web: pack.web }), alt: ALT_MODEL });
      return;
    }
    if (bilgi?.text) {
      send('chat:chunk', { text: bilgi.text });
      send('chat:done', { direct: true, web: bilgi.web, alt: ALT_MODEL }); // paket yanlış konuyu seçtiyse: yapay zekâ cevaplasın
      return;
    }
    const search = !rules || ownSource || bilgi ? null : siteSearch(last?.content);
    if (search) {
      send('chat:chunk', { text: search.text });
      send('chat:done', { direct: true, web: { sources: [], links: search.links }, alt: ALT_MODEL });
      return;
    }
    // İnternetten bakma: sadece güvenlik filtresinden geçen mesajlarda ve kullanıcının izniyle
    let found = safety || force === 'model' ? null : bilgi ? { context: bilgi.context, offline: true, sources: bilgi.web.sources, note: bilgi.web.note } : await lookup(requestId, messages, controller.signal, send, force);
    // Belirsizse ya da internete bakılmadan (izin yok, internet kapalı) cevaplanacaksa: "🌐 İnternetten bak" düğmesi
    const alt = found?.weak || (found?.note && !found.text && !found.sources?.length && !found.offline) ? ALT_WEB : undefined;
    if (found?.weak) found = null;
    if (controller.signal.aborted) { send('chat:done', { stopped: true }); return; }
    const web = found && (found.sources || found.note)
      ? { sources: found.sources || [], note: found.note || '', page: found.page || '', host: found.host || '',
        links: found.note && !found.offline ? [googleLink(last.content)] : [] } : undefined; // internetsiz ya da bulunamadıysa: kendin kontrol et
    if (found?.text) {
      send('chat:chunk', { text: found.text });
      // Kur, hava, tatil cevabı ya da "Hangi şehir?" sorusu: yanlış anlaşıldıysa yapay zekâ cevaplayabilsin
      send('chat:done', { direct: true, web, alt: ALT_MODEL });
      return;
    }
    const result = await engine.chat(model, messages, {
      web: found,
      signal: controller.signal,
      onChunk: (text) => send('chat:chunk', { text }),
    });
    // Kriz ihtimali varsa (ama emin değilsek) cevabın sonuna yardım hattı notu
    if (safety?.mode === 'append' && !result.stopped) send('chat:chunk', { text: safety.text });
    // Bilgi sorusunu hiçbir kaynağa bakmadan model kendi hafızasından cevapladıysa: uyarı + internetten bakma düğmesi.
    // Küçük model yanlış bilgiyi de kendinden emin yazar (ölçüm: kaynaksız bilgi sorularının ~%40'ı yanlış).
    const hafiza = !web && !safety && !result.stopped && last?.role === 'user' && isKnowledgeQuestion(last.content);
    if (hafiza) send('chat:done', { ...result, web: { sources: [], note: MEMORY_NOTE, links: [googleLink(last.content)] }, alt: alt || ALT_WEB });
    else send('chat:done', { ...result, web, alt });
  } catch (err) {
    if (controller.signal.aborted) send('chat:done', { stopped: true });
    else send('chat:error', { message: err.message });
  } finally {
    activeRequests.delete(requestId);
  }
});

// Isınma: seçilen modeli arka planda belleğe yükler (ilk soruda beklenmez)
ipcMain.handle('ai:warmup', async (_e, model) => {
  try {
    await getEngine().warmup(model);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err.message };
  }
});

ipcMain.handle('ai:stop', (_event, requestId) => {
  activeRequests.get(requestId)?.abort();
});

// --- Bilgisayar uyumluluk raporu ---
// Boş disk her seferinde yeniden ölçülür: model indirildikçe azalır
ipcMain.handle('hw:report', async () => buildReport(
  { ...(await getHardware()), diskFreeGB: await freeDiskGB(app.getPath('userData')) },
  getEngine().listModels().map((m) => m.name),
));

// --- Model indirme (ilerleme çubuğuyla) ---
ipcMain.handle('ai:pull', async (event, model) => {
  const send = (payload) => { if (!event.sender.isDestroyed()) event.sender.send('pull:progress', payload); };
  try {
    await getEngine().downloadModel(model, send);
    return { ok: true };
  } catch (err) {
    return { ok: false, cancelled: err.name === 'AbortError', message: err.message };
  }
});
ipcMain.handle('ai:pull-cancel', () => getEngine().cancelDownload());

// --- Fotoğraf üretme ---

// Fotoğraf motoru ve modeli hazır mı?
ipcMain.handle('img:status', async () => {
  const e = getImageEngine();
  const hw = await getHardware();
  // Fotoğrafta dahili ekran kartı bile işlemciden hızlı (bu laptopta Intel UHD 620: 12 sn/adım, işlemci: 18 sn/adım).
  // Kart sorun çıkarırsa motor kendiliğinden işlemciye geçer.
  e.useGpu = hw.gpus.length > 0;
  return { available: e.available(), models: e.listModels() };
});

// Fotoğraf kontrolden geçemezse gösterilen mesaj
const IMAGE_BLOCKED_TEXT = 'Çizdiğim fotoğraf uygun görünmediği için göstermedim. İsteği biraz değiştirip tekrar dener misin?';

// İsteği İngilizceye çevir. Sohbet modeli yoksa sadece sözlükle çevrilir.
async function translatePrompt(text, chatModel) {
  const hints = findHints(text);
  if (chatModel) {
    try {
      const out = cleanTranslation(await getEngine().complete(chatModel, buildTranslateRequest(text, hints)));
      if (out) return out;
    } catch { /* sohbet modeli açılamadı: sözlükle devam */ }
  }
  // Yedek: bilinen kelimelerin İngilizcesi (sırayla) + yazılanın kendisi
  return hints.length ? hints.map((h) => h.en).join(', ') : text;
}

// Üretim: güvenlik kontrolü → çeviri → tekrar güvenlik kontrolü → fotoğraf
ipcMain.handle('img:generate', async (event, { requestId, model, chatModel, text, seed }) => {
  const controller = new AbortController();
  let stoppedChat = false;
  activeRequests.set(requestId, controller);
  const send = (payload) => {
    if (!event.sender.isDestroyed()) event.sender.send('img:progress', { requestId, ...payload });
  };
  try {
    const first = checkPrompt(text);
    if (!first.ok) return { blocked: true, message: refusalText(first.reason) };
    send({ phase: 'translating' });
    const prompt = await translatePrompt(text, chatModel);
    const second = checkPrompt(prompt);
    if (!second.ok) return { blocked: true, message: refusalText(second.reason) };
    if (controller.signal.aborted) return { stopped: true };

    // RAM'i az olan bilgisayarda sohbet motorunu kapat: fotoğraf motoruna yer açılsın
    const hw = await getHardware();
    if (hw.ramGB < 12) {
      await getEngine().stopServerAndWait();
      stoppedChat = true;
    }

    const imgEngine = getImageEngine();
    const options = {
      prompt: withSafetyTerms(prompt), seed, size: detectSize(text), signal: controller.signal, onProgress: send,
    };
    let r = await imgEngine.generate(model, options);
    if (r.stopped) return { stopped: true };
    const smallBitmap = (file) => nativeImage.createFromPath(file)
      .resize({ width: CHECK_SIZE, height: CHECK_SIZE, quality: 'best' }).toBitmap();

    // Ekran kartı boş (tek renk) fotoğraf verdiyse: bu oturumda kartı bırak, işlemciyle tekrar çiz
    if (r.variant === 'vulkan' && looksBlank(smallBitmap(r.file))) {
      await fs.rm(r.file, { force: true });
      imgEngine.gpuBroken = true;
      r = await imgEngine.generate(model, { ...options, seed: r.seed, cpuOnly: true });
      if (r.stopped) return { stopped: true };
    }

    // İkinci güvenlik katmanı: fotoğraf gösterilmeden önce kontrol edilir.
    // Kontrol yapılamazsa da gösterilmez (emin olamadığımız fotoğrafı göstermiyoruz).
    send({ phase: 'checking' });
    let verdict;
    try {
      verdict = await checkImage(imgEngine.checkerPath(model), smallBitmap(r.file));
    } catch (err) {
      await fs.rm(r.file, { force: true });
      return { ok: false, message: 'Fotoğraf kontrol edilemediği için gösterilmedi (' + err.message + ')' };
    }
    if (!verdict.ok) {
      await fs.rm(r.file, { force: true });
      await fs.appendFile(path.join(app.getPath('userData'), 'foto-engellenen.log'),
        `${new Date().toISOString()} kontrol=${verdict.nsfw.toFixed(3)}\n`, 'utf8').catch(() => {});
      return { blocked: true, message: IMAGE_BLOCKED_TEXT };
    }
    return { ok: true, id: r.id, prompt, seed: r.seed, ms: r.ms };
  } catch (err) {
    return { ok: false, message: err.message };
  } finally {
    activeRequests.delete(requestId);
    // Fotoğraf için kapatılan sohbet motorunu arka planda yeniden aç: sonraki mesajda beklenmesin
    if (stoppedChat && chatModel) getEngine().warmup(chatModel).catch(() => {});
  }
});

// Fotoğrafı arayüzde göstermek için (data: adresi olarak)
ipcMain.handle('img:get', async (_e, id) => {
  const data = await fs.readFile(getImageEngine().imagePath(id));
  return `data:image/png;base64,${data.toString('base64')}`;
});

// "Kaydet": kullanıcının seçtiği yere kopyalar
ipcMain.handle('img:save', async (event, { id, name }) => {
  const src = getImageEngine().imagePath(id);
  const safeName = String(name || 'golden-age-fotograf').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim().slice(0, 60) || 'fotograf';
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Fotoğrafı kaydet',
    defaultPath: path.join(app.getPath('pictures'), `${safeName}.png`),
    filters: [{ name: 'PNG resmi', extensions: ['png'] }],
  });
  if (canceled || !filePath) return { ok: false };
  await fs.copyFile(src, filePath);
  return { ok: true, filePath };
});

ipcMain.handle('img:pull', async (event, model) => {
  const send = (payload) => { if (!event.sender.isDestroyed()) event.sender.send('pull:progress', payload); };
  try {
    await getImageEngine().downloadModel(model, send);
    return { ok: true };
  } catch (err) {
    return { ok: false, cancelled: err.name === 'AbortError', message: err.message };
  }
});
ipcMain.handle('img:pull-cancel', () => getImageEngine().cancelDownload());

// --- Sohbet geçmişi ---

// Bütün sohbetlerin listesi (en yeni üstte), sadece başlık ve tarih
ipcMain.handle('chats:list', async () => {
  await fs.mkdir(chatsDir(), { recursive: true });
  const files = (await fs.readdir(chatsDir())).filter((f) => f.endsWith('.json'));
  const chats = [];
  for (const f of files) {
    try {
      const c = JSON.parse(await fs.readFile(path.join(chatsDir(), f), 'utf8'));
      // Ad ve simge: kullanıcı kendisi ad verdiyse o, yoksa ilk gerçek sorudan (eski "Merhaba," adlı sohbetler de düzelir)
      const msgs = Array.isArray(c.messages) ? c.messages : [];
      chats.push({
        id: c.id, updatedAt: c.updatedAt, pinned: !!c.pinned,
        title: c.customTitle ? c.title : (msgs.length ? chatlist.titleFor(msgs) : c.title),
        icon: chatlist.iconFor(msgs),
      });
    } catch { /* bozuk dosyayı atla */ }
  }
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
});

// Sohbetlerde arama: başlıkta ya da mesajların içinde geçenlerin kimlikleri (sadece bu bilgisayarda aranır)
const lowerTr = (s) => String(s || '').toLocaleLowerCase('tr');
ipcMain.handle('chats:search', async (_e, query) => {
  const q = lowerTr(query).trim().slice(0, 100);
  if (!q) return [];
  const hits = [];
  for (const f of (await fs.readdir(chatsDir()).catch(() => [])).filter((x) => x.endsWith('.json'))) {
    try {
      const c = JSON.parse(await fs.readFile(path.join(chatsDir(), f), 'utf8'));
      if (lowerTr(c.title).includes(q) || (c.messages || []).some((m) => lowerTr(m.content).includes(q))) hits.push(c.id);
    } catch { /* bozuk dosyayı atla */ }
  }
  return hits;
});

// Sohbeti yazı dosyası olarak kaydet (kullanıcı nereye kaydedeceğini seçer)
ipcMain.handle('chats:export', async (event, id) => {
  const c = JSON.parse(await fs.readFile(chatFile(id), 'utf8'));
  const text = [
    `Golden Age AI · ${c.title || 'Sohbet'}`,
    new Date(c.updatedAt || Date.now()).toLocaleString('tr-TR'),
    '',
    ...(c.messages || []).map((m) => `${m.role === 'user' ? 'Sen' : 'Golden Age AI'}:\n${m.image ? `[fotoğraf] ${m.image.prompt || ''}` : String(m.content || '').trim()}\n`),
  ].join('\n');
  const safeName = String(c.title || 'sohbet').replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/…$/, '').trim().slice(0, 60) || 'sohbet';
  const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
    title: 'Sohbeti kaydet',
    defaultPath: path.join(app.getPath('documents'), `${safeName}.txt`),
    filters: [{ name: 'Yazı dosyası', extensions: ['txt'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  await fs.writeFile(filePath, text, 'utf8');
  return { path: filePath };
});

// Sohbet dosyasına dokunan işler sırayla yapılır: üst üste iki kayıt aynı geçici dosyada çakışıyordu
let chatQueue = Promise.resolve();
const inTurn = (job) => {
  const run = chatQueue.then(job);
  chatQueue = run.catch(() => {});
  return run;
};
// Windows'ta virüs tarayıcı dosyayı bir an kilitleyebilir (EPERM/EBUSY): kısa aralarla yeniden dene
async function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try { return await fs.rename(from, to); } catch (err) {
      if (i >= 7 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      await new Promise((r) => setTimeout(r, 40 * 2 ** i));
    }
  }
}

ipcMain.handle('chats:load', (_e, id) => inTurn(async () => JSON.parse(await fs.readFile(chatFile(id), 'utf8'))));

ipcMain.handle('chats:save', (_e, chat) => inTurn(async () => {
  await fs.mkdir(chatsDir(), { recursive: true });
  const file = chatFile(chat.id);
  // Önce geçici dosyaya yaz, sonra adını değiştir: yazarken elektrik kesilse bile eski sohbet bozulmaz
  await fs.writeFile(file + '.tmp', JSON.stringify(chat, null, 2), 'utf8');
  await renameRetry(file + '.tmp', file);
}));

// 👍/👎 gönderme izni: "sor" (varsayılan), "acik", "kapali". İnternet tamamen kapalıysa gönderme de kapalıdır.
// Geliştirirken GAAI_FORM ile sahte bir alıcı denenebilir; kurulu uygulamada bu ayar okunmaz.
const testForm = !app.isPackaged && process.env.GAAI_FORM ? JSON.parse(process.env.GAAI_FORM) : null;
const feedbackForm = testForm?.form || feedback.FORM;
async function feedbackSettings() {
  const { degerlendirme } = await readSettings();
  const off = (await webMode()) === 'kapali';
  return { available: feedback.formReady(feedbackForm), mode: off ? 'kapali' : feedback.MODES.includes(degerlendirme) ? degerlendirme : 'sor' };
}
ipcMain.handle('feedback:settings', feedbackSettings);
ipcMain.handle('feedback:set-mode', async (_e, mode) => {
  if (feedback.MODES.includes(mode)) {
    await fs.writeFile(settingsFile(), JSON.stringify({ ...(await readSettings()), degerlendirme: mode }, null, 2), 'utf8');
  }
  return feedbackSettings();
});
ipcMain.handle('feedback:can-send', async (_e, item) => (await feedbackSettings()).mode !== 'kapali' && feedback.canSend(item));
ipcMain.handle('feedback:send', async (_e, item) => {
  if ((await feedbackSettings()).mode === 'kapali') return false;
  return feedback.sendFeedback({ ...item, version: app.getVersion() }, { form: feedbackForm, ...(testForm && { base: testForm.base }) });
});

// 👍/👎 verilen cevapları tek bir yazı dosyasında topla (kullanıcı arkadaşına/geliştiriciye kendisi gönderebilsin).
// Bu düğme hiçbir şey göndermez: dosyayı kullanıcı kaydeder, ne yapacağına kendisi karar verir.
ipcMain.handle('feedback:export', async (event) => {
  await fs.mkdir(chatsDir(), { recursive: true });
  const files = (await fs.readdir(chatsDir())).filter((f) => f.endsWith('.json'));
  const items = [];
  for (const f of files) {
    let c;
    try { c = JSON.parse(await fs.readFile(path.join(chatsDir(), f), 'utf8')); } catch { continue; }
    const msgs = c.messages || [];
    msgs.forEach((m, i) => {
      if (m.role !== 'assistant' || !m.feedback) return;
      const q = msgs.slice(0, i).reverse().find((x) => x.role === 'user');
      items.push({
        feedback: m.feedback,
        question: q?.content || '',
        answer: m.content || (m.image ? `[fotoğraf] ${m.image.prompt || ''}` : ''),
        at: c.updatedAt || 0,
      });
    });
    for (const x of c.feedbackLog || []) items.push({ ...x, note: 'yeniden oluşturulmuş ya da düzenlenmiş' });
  }
  if (!items.length) return { count: 0 };
  items.sort((a, b) => (a.feedback === b.feedback ? 0 : a.feedback === 'down' ? -1 : 1) || a.at - b.at);

  const down = items.filter((x) => x.feedback === 'down').length;
  const text = [
    `Golden Age AI ${app.getVersion()} · Değerlendirmelerim`,
    `${new Date().toLocaleString('tr-TR')} · ${items.length} değerlendirme (👎 ${down} · 👍 ${items.length - down})`,
    '',
    ...items.map((x, i) => [
      '='.repeat(40),
      `${i + 1}) ${x.feedback === 'down' ? '👎 Kötü' : '👍 İyi'}${x.note ? ` (${x.note})` : ''}`,
      '', 'SORU:', x.question.trim(), '', 'CEVAP:', x.answer.trim(), '',
    ].join('\n')),
  ].join('\n');

  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Değerlendirmelerimi kaydet',
    defaultPath: path.join(app.getPath('desktop'), 'golden-age-degerlendirmelerim.txt'),
    filters: [{ name: 'Yazı dosyası', extensions: ['txt'] }],
  });
  if (canceled || !filePath) return { count: items.length, canceled: true };
  await fs.writeFile(filePath, text, 'utf8');
  return { count: items.length, path: filePath };
});

// Silinen sohbet hemen yok edilmez: "silinenler" klasörüne taşınır (yanlışlıkla silinirse kurtarılabilir)
// ve her silme işlemi saatiyle kayıt dosyasına yazılır.
//
// Sohbetteki fotoğraflar ise hemen silinir: kullanıcıya "geri alınamaz" diyoruz ve sildiği bir fotoğrafın
// diskte kalmasını beklemez (Safa fark etti, 2026-12-12: sohbet silinse de images/ içinde kalıyordu).
// "silinenler" klasöründeki sohbetler de 30 gün sonra kalıcı olarak silinir.
const TRASH_DAYS = 30;
const imageIdsOf = (c) => (c?.messages || []).map((m) => m.image?.id).filter((x) => typeof x === 'string' && /^[\w-]+$/.test(x));
async function imagesInUse() {
  const used = new Set();
  for (const f of await fs.readdir(chatsDir()).catch(() => [])) {
    if (!f.endsWith('.json')) continue;
    try { for (const x of imageIdsOf(JSON.parse(await fs.readFile(path.join(chatsDir(), f), 'utf8')))) used.add(x); } catch { /* bozuk dosya: atla */ }
  }
  return used;
}
async function deleteImagesOf(chatData) {
  const ids = imageIdsOf(chatData);
  if (!ids.length) return;
  const used = await imagesInUse();
  for (const x of ids) {
    if (used.has(x)) continue; // aynı fotoğraf başka bir sohbette de varsa kalsın
    try { await fs.rm(getImageEngine().imagePath(x), { force: true }); } catch { /* geçersiz kimlik ya da dosya yok */ }
  }
}
async function purgeOldTrash() {
  const trash = path.join(chatsDir(), 'silinenler');
  const limit = Date.now() - TRASH_DAYS * 24 * 3600 * 1000;
  for (const f of await fs.readdir(trash).catch(() => [])) {
    const file = path.join(trash, f);
    try {
      if ((await fs.stat(file)).mtimeMs > limit) continue;
      if (f.endsWith('.json')) await deleteImagesOf(JSON.parse(await fs.readFile(file, 'utf8')));
      await fs.rm(file, { force: true });
    } catch { /* okunamayan dosya: bir dahaki açılışta tekrar denenir */ }
  }
}

ipcMain.handle('chats:delete', (_e, id) => inTurn(async () => {
  const file = chatFile(id);
  const trash = path.join(chatsDir(), 'silinenler');
  await fs.mkdir(trash, { recursive: true });
  let data = null;
  try { data = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* dosya yok ya da bozuk */ }
  const moved = path.join(trash, `${id}.json`);
  try {
    await renameRetry(file, moved);
    const now = new Date();
    await fs.utimes(moved, now, now).catch(() => {}); // 30 günlük süre silindiği andan başlasın
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  await deleteImagesOf(data);
  await fs.appendFile(path.join(app.getPath('userData'), 'silme-kaydi.log'),
    `${new Date().toISOString()} sohbet silindi: ${id}\n`, 'utf8');
}));

app.whenReady().then(() => { setupUpdater(createWindow()); purgeOldTrash().catch(() => {}); });
app.on('window-all-closed', () => app.quit());

// Uygulama kapanırken motoru kapat: kullanıcının RAM'i boşuna dolu kalmasın
app.on('will-quit', () => {
  engine?.cancelDownload();
  engine?.stopServer();
  imageEngine?.cancelDownload();
  imageEngine?.stop();
});
