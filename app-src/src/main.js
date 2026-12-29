// Ana süreç: pencereyi açar ve yapay zekâ motoruyla (llama.cpp) konuşur.
// Arayüz (renderer) motora doğrudan bağlanmaz; her şey buradan geçer.
const { app, BrowserWindow, ipcMain, dialog, nativeImage, net, shell } = require('electron');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const hataKaydi = require('./hata-kaydi');
const { dosyaAdi } = require('./kod-kaydet');
const { detectHardware, freeDiskGB } = require('./hardware');
const { buildReport, bestGpu } = require('./models-catalog');
const { LlamaEngine } = require('./llama-engine');
const { ImageEngine } = require('./image-engine');
const { checkPrompt, withSafetyTerms, refusalText } = require('./image-safety');
const { safeReply, checkChat } = require('./chat-safety');
const { findHints, detectSize } = require('./image-words');
const { checkImage, looksBlank, CHECK_SIZE } = require('./image-check');
const { buildTranslateRequest, cleanTranslation, isKnowledgeQuestion } = require('./chat-settings');
const { setupUpdater } = require('./updater');
const { sourceFollow, findTopic, packForTopic, needsTopic } = require('./konu');
const { linkFollow, siteSearch, isSearchUrl, googleLink, haritaLink, modelBilemedi } = require('./site-search');
const { adresBul, adresLink, bilinenSite, isOpenableUrl } = require('./site-adres');
const { turkiyeCevap } = require('./turkiye');
const { bilgiCevap, tarifBilgi } = require('./bilgi');
const { elementCevap } = require('./elementler');
const { sozlukCevap } = require('./sozluk');
const { gramerCevap } = require('./gramer');
const feedback = require('./feedback-send');
const chatlist = require('./renderer/chatlist');
const belge = require('./belge');
const ders = require('./ders');
const { SpeechEngine } = require('./ses');
const ajan = require('./dosya-ajani');
const { mathAnswer } = require('./matematik');
const { planLookup, runLookup, offlineReply, isAllowedUrl, SOURCES } = require('./web-lookup');

// Sohbetler ve modeller kullanıcının kendi bilgisayarında, uygulamanın veri klasöründe saklanır.
// (Windows'ta: %APPDATA%\Golden Age AI)
const chatsDir = () => path.join(app.getPath('userData'), 'chats');
// Kimlik sadece harf, rakam ve tire olabilir: "../../" gibi hileyle başka dosyaya yazılamaz.
const chatFile = (id) => {
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(id)) throw new Error('Geçersiz sohbet kimliği');
  return path.join(chatsDir(), `${id}.json`);
};

// Belgeyle konuşma (0.2): okunan belgenin parçaları userData/belgeler/<id>.json içinde durur (sohbet dosyası küçük kalsın).
// Sohbet sadece { id, name, pages } bilgisini saklar. Hiçbir şey internete gönderilmez.
const docsDir = () => path.join(app.getPath('userData'), 'belgeler');
const docFile = (id) => {
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(id)) throw new Error('Geçersiz belge kimliği');
  return path.join(docsDir(), `${id}.json`);
};
const docCache = new Map(); // son açılan belgeler bellekte (her soruda dosyayı yeniden okumasın)
async function getDoc(id) {
  if (docCache.has(id)) return docCache.get(id);
  const doc = JSON.parse(await fs.readFile(docFile(id), 'utf8'));
  if (docCache.size >= 3) docCache.delete(docCache.keys().next().value);
  docCache.set(id, doc);
  return doc;
}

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

// Hata kaydı: sadece bu bilgisayarda (bkz. hata-kaydi.js). Beklenmeyen hatada uygulama kapanmaz, kayıt tutulur.
hataKaydi.kur(app.getPath('userData'));
const hataYaz = (kaynak, err) => hataKaydi.yaz(kaynak, err, app.getVersion());
process.on('uncaughtException', (err) => { console.error(err); hataYaz('ana', err); });
process.on('unhandledRejection', (err) => { console.error(err); hataYaz('ana (söz)', err); });
app.on('child-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && d.reason !== 'killed') hataYaz('yardımcı süreç', `${d.type} ${d.reason} ${d.exitCode}`); });
ipcMain.on('hata:yaz', (_e, h) => hataYaz('arayüz', { message: String(h?.message || '').slice(0, 500), stack: String(h?.stack || '').slice(0, 3000) }));

let speechEngine;
function getSpeechEngine() {
  if (!speechEngine) {
    speechEngine = new SpeechEngine({
      dataDir: app.getPath('userData'),
      binRoot: app.isPackaged ? path.join(process.resourcesPath, 'whisper') : path.join(__dirname, '..', 'vendor', 'whisper'),
    });
  }
  return speechEngine;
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

// Test modu: pencere hiç görünmez, odağı almaz (testler kullanıcının önüne pencere açmasın)
const ARKA = process.env.GAAI_ARKA === '1';

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 500,
    title: 'Golden Age AI',
    backgroundColor: '#111113',
    show: !ARKA,
    webPreferences: {
      ...(ARKA && { backgroundThrottling: false }),
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, // arayüz, Node.js'e doğrudan erişemez
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setMenuBarVisibility(false);
  // Arayüz çökerse pencere bembeyaz kalıyordu: kaydet ve bir kez yeniden yükle (üst üste çökerse döngüye girmesin)
  let sonCokme = 0;
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit' || d.reason === 'killed') return;
    hataYaz('arayüz çöktü', `${d.reason} ${d.exitCode}`);
    if (Date.now() - sonCokme > 60000 && !win.isDestroyed()) win.reload();
    sonCokme = Date.now();
  });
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
ipcMain.handle('web:open', (_e, url) => { if (isAllowedUrl(url) || isSearchUrl(url) || isOpenableUrl(url)) return shell.openExternal(url); });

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
async function lookup(requestId, messages, signal, send, force = '', topicPlan = null) {
  const mode = await webMode();
  const plan = topicPlan || planLookup(messages);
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
const ALT_MODEL = { force: 'model', label: 'Yapay zekâ cevaplasın' };
const ALT_WEB = { force: 'web', label: 'İnternetten bak' };
const MEMORY_NOTE = '⚠️ Bunu kendi hafızamdan yazdım, yanlış olabilir. Önemli bilgileri güvenilir bir kaynaktan kontrol et.';

// Kendi canlı kaynağımızdan doğrudan cevaplanacak plan mı? (Vikipedi ve harita aramasında cevabı model yazabilir)
const canliPlan = (p) => !!p && !p.ask && !p.weak && !['viki', 'yer'].includes(p.kind);

ipcMain.handle('ai:chat', async (event, { requestId, model, messages, force = '', doc = '', mode = '', voice = false }) => {
  if (mode !== 'odev') mode = '';
  const controller = new AbortController();
  activeRequests.set(requestId, controller);
  const send = (channel, payload) => {
    if (!event.sender.isDestroyed()) event.sender.send(channel, { requestId, ...payload });
  };
  try {
    // Çok net durumlarda (kendine zarar, silah/uyuşturucu yapımı, cinsel içerik) modele sorulmaz:
    // her seferinde aynı, doğru cevap verilir.
    // Diğerlerinde model önce mesajı sınıflandırır (bkz. chat-safety.js).
    let last = messages.at(-1);
    const engine = getEngine();
    const classify = (body) => engine.complete(model, body, controller.signal);
    const safetyOpts = { model, first: messages.length === 1, earlier: messages.slice(0, -1).filter((m) => m.role === 'user').map((m) => m.content) };
    // Uygulama yeni açıldıysa model yüklenirken (zayıf laptopta 1 dakikadan fazla) paket cevabı bile sınıflandırıcıyı bekliyordu
    // (genel test 2026-12-16: ilk cevap 77 sn). Model hazır değilse ve soru bir paketten doğrudan cevaplanacaksa
    // sınıflandırıcı atlanır; kelime kuralları (checkChat vb.) yine çalışır. Cevap modele giderse kontrol orada yapılır.
    // (Safa'nın kararı, seçenek A)
    const packFirst = last?.role === 'user' && force !== 'model' && !doc && mode !== 'odev' && !engine.isReady(model)
      && !!(sozlukCevap(last.content) || gramerCevap(last.content) || elementCevap(last.content)
        || bilgiCevap(last.content, safetyOpts.earlier)?.text || tarifBilgi(last.content)?.text || turkiyeCevap(last.content, safetyOpts.earlier.at(-1))
        // Site düğmeleri ve canlı kaynaklar da modeli kullanmaz: 4B'de soğuk açılışta 112 sn bekliyordu (2026-12-26)
        || bilinenSite(last.content) || ['mac', 'transfer', 'haber', 'guncel'].includes(siteSearch(last.content)?.kind) || canliPlan(planLookup(messages)));
    let safety = last?.role === 'user' ? await safeReply(last.content, packFirst ? null : classify, safetyOpts) : null;
    // Sınıflandırıcı atlandıysa ve cevap yine de modele gidecekse: önce kontrol (true dönerse ret cevabı gönderildi)
    const lateSafety = async () => {
      if (!packFirst || safety) return false;
      const s2 = await safeReply(last.content, classify, safetyOpts);
      if (controller.signal.aborted) { send('chat:done', { stopped: true }); return true; }
      if (s2?.mode === 'replace') { send('chat:chunk', { text: s2.text }); send('chat:done', { fixed: s2.reason }); return true; }
      safety = s2;
      return false;
    };
    if (controller.signal.aborted) { send('chat:done', { stopped: true }); return; }
    if (safety?.mode === 'replace') {
      send('chat:chunk', { text: safety.text });
      // Maç skoru sorusu: kullanıcı kendi tarayıcısında bakabilsin
      // Site adresi: sayfaya giremiyoruz ama kullanıcı açabilsin ("şu siteye bak" denirse adres önceki mesajdadır)
      const adres = safety.reason === 'baglanti' ? [last.content, ...safetyOpts.earlier.slice(-4).reverse()].map(adresBul).find(Boolean) : null;
      const links = safety.reason === 'mac' ? [googleLink(last.content)] : adres ? (adres.url ? [adresLink(adres)] : null) : safety.reason === 'baglanti' ? bilinenSite(last.content)?.links : null;
      const web = links ? { sources: [], links } : undefined;
      send('chat:done', { fixed: safety.reason, web });
      return;
    }
    // Matematik motoru: hesabı model değil mathjs yapar (kesin sonuç).
    // Sadece hesap isteniyorsa cevap doğrudan motordan; açıklama/denklem/ödev modunda model anlatır ama sonucu motordan alır.
    const calc = last?.role === 'user' && !safety && force !== 'model' ? mathAnswer(last.content, { odev: mode === 'odev' }) : null;
    if (calc?.direct) {
      send('chat:chunk', { text: calc.text });
      send('chat:done', { direct: true, web: { sources: [], note: '🧮 Matematik motoruyla hesaplandı (kesin sonuç).' }, alt: ALT_MODEL });
      return;
    }
    if (calc?.fact) {
      if (await lateSafety()) return;
      const result = await engine.chat(model, messages, {
        web: { context: calc.fact, math: true },
        mode,
        signal: controller.signal,
        onChunk: (text) => send('chat:chunk', { text }),
      });
      send('chat:done', { ...result, web: { sources: [], note: `🧮 Sonuç matematik motoruyla kontrol edildi: ${calc.fact.split(': ').pop()}` } });
      return;
    }
    // Belgeyle konuşma: sohbete belge eklendiyse sorular belgeden cevaplanır (paketler ve internet atlanır).
    // Model belgenin sadece soruyla ilgili parçalarını görür; cevabın altında hangi sayfalara bakıldığı yazar.
    if (doc && last?.role === 'user' && !safety) {
      let d = null;
      try { d = await getDoc(doc); } catch { /* belge silinmiş */ }
      if (!d) {
        send('chat:chunk', { text: 'Bu sohbete eklenen belgeyi bulamadım; silinmiş olabilir. Ataş düğmesiyle tekrar ekleyebilirsin.' });
        send('chat:done', { direct: true });
        return;
      }
      // Belgedeki görsel soruluyor: model talimata rağmen resmi "görüp" anlatıyordu (test 2026-12-15) → sabit cevap
      if (belge.asksImage(last.content)) {
        send('chat:chunk', { text: belge.IMAGE_REPLY });
        send('chat:done', { direct: true, web: { sources: [{ name: `📄 ${d.name}`, title: '', url: '' }], note: '' } });
        return;
      }
      const pick = belge.select(d, last.content);
      const where = pick.where.length > 4 ? `${pick.where.slice(0, 4).join(', ')}…` : pick.where.join(', ');
      const docWeb = { sources: [{ name: `📄 ${d.name}`, title: pick.whole ? '' : where, url: '' }], note: belge.asksImage(last.content) ? '🖼️ Belgedeki resimleri, şekilleri ve grafikleri göremiyorum; sadece yazıları okuyabiliyorum.' : '' };
      const result = await engine.chat(model, messages, {
        web: { context: pick.context, doc: d.name, summary: pick.summary, whole: pick.whole, pages: pick.where.length > 0, imageAsk: belge.asksImage(last.content) },
        mode,
        signal: controller.signal,
        onChunk: (text) => send('chat:chunk', { text }),
      });
      send('chat:done', { ...result, web: docWeb });
      return;
    }
    // Botun bilemeyeceği güncel konular (transfer, haber, fiyat…): uydurmak yerine arama düğmesi (bkz. site-search.js).
    // Döviz, hava gibi kendi kaynağımız olan sorular önce planLookup'a gider.
    // İngilizce-Türkçe sözlük ve dil bilgisi paketleri (bkz. sozluk.js, gramer.js): Vikisözlük'e gitmeden, internetsiz
    // "Kendi paketinden baksana", "Vikipedi'den bakamaz mısın?": önceki soruya dönülür ve gerçekten bakılır (bkz. konu.js)
    const again = !safety && !force && !mode && last?.role === 'user' ? sourceFollow(messages) : null;
    if (again) {
      last = { role: 'user', content: again.question };
      messages = [...again.history, last];
      if (again.web) force = 'web';
    }
    const rules = !safety && last?.role === 'user' && force !== 'model'; // kural ve paket cevapları denensin mi
    // Ödev modu: hazır paket cevabı yerine model adım adım anlatır; paketteki bilgi ona kaynak olarak verilir
    if (mode === 'odev' && rules) {
      const b = bilgiCevap(last.content, messages.slice(0, -1).filter((m) => m.role === 'user').map((m) => m.content));
      const result = await engine.chat(model, messages, {
        web: b ? { context: b.context || b.text, offline: true } : null,
        mode,
        signal: controller.signal,
        onChunk: (text) => send('chat:chunk', { text }),
      });
      send('chat:done', { ...result, ...(b && { web: b.web }) });
      return;
    }
    // "Instagram aç", "Trendyol'da kulaklık ara": paketlerden önce (paket şirketi anlatıyordu)
    const site = rules && !again ? bilinenSite(last.content) && siteSearch(last.content) : null;
    if (site) {
      send('chat:chunk', { text: site.text });
      send('chat:done', { direct: true, web: { sources: [], links: site.links }, alt: ALT_MODEL });
      return;
    }
    const dict = !rules ? null : sozlukCevap(last.content) || gramerCevap(last.content);
    if (dict) {
      send('chat:chunk', { text: dict.text });
      send('chat:done', { direct: true, web: dict.web, alt: ALT_MODEL });
      return;
    }
    const own = !rules ? null : planLookup(messages);
    const ownSource = own && (own.ask || !['viki', 'yer'].includes(own.kind)); // "Topkapı Sarayı nerede": önce paketler, yoksa harita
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
    // Yemek tarifi: hazırlanışı pakette tam olarak varsa oradan, yoksa malzemeler modele verilir (bkz. bilgi.js)
    const tarif = safety || last?.role !== 'user' || ownSource || bilgi ? null : tarifBilgi(last.content);
    if (tarif?.text && rules) {
      send('chat:chunk', { text: tarif.text });
      send('chat:done', { direct: true, web: tarif.web, alt: ALT_MODEL });
      return;
    }
    const search = !rules || ownSource || bilgi ? null : siteSearch(last?.content) || linkFollow(messages);
    if (search) {
      send('chat:chunk', { text: search.text });
      send('chat:done', { direct: true, web: { sources: [], links: search.links }, alt: ALT_MODEL });
      return;
    }
    // İnternetten bakma: sadece güvenlik filtresinden geçen mesajlarda ve kullanıcının izniyle
    // Canlı kaynak (puan durumu, kur, hava…) modeli kullanmaz: model hazır değilse önce kaynağa bakılır, cevap modele kalırsa kontrol o zaman yapılır.
    const canli = packFirst && !safety && canliPlan(own);
    if (!canli && await lateSafety()) return;
    // Günlük dille yazılmış uzun soruda aranacak konuyu model bulur (bkz. konu.js); sonra önce pakete, yoksa internete bakılır
    const topic = safety || force === 'model' || bilgi || tarif || canli ? null : await findTopic(messages, model, classify);
    if (controller.signal.aborted) { send('chat:done', { stopped: true }); return; }
    const topicPack = topic && packForTopic(topic);
    let found = safety ? null : tarif ? tarif.model : force === 'model' ? null : topicPack ? topicPack : bilgi ? { context: bilgi.context, offline: true, sources: bilgi.web.sources, note: bilgi.web.note } : await lookup(requestId, messages, controller.signal, send, force, topic?.plan);
    // Belirsizse ya da internete bakılmadan (izin yok, internet kapalı) cevaplanacaksa: "İnternetten bak" düğmesi
    const alt = found?.weak || (found?.note && !found.text && !found.sources?.length && !found.offline) ? ALT_WEB : undefined;
    if (found?.weak) found = null;
    if (controller.signal.aborted) { send('chat:done', { stopped: true }); return; }
    const web = found && (found.sources || found.note || found.ara || found.harita)
      ? { sources: found.sources || [], note: found.note || '', page: found.page || '', host: found.host || '',
        links: found.harita ? [haritaLink(found.harita)] : found.ara || (found.note && !found.offline) ? [googleLink(last.content)] : [] } : undefined; // internetsiz ya da bulunamadıysa: kendin kontrol et
    if (found?.text) {
      send('chat:chunk', { text: found.text });
      // Kur, hava, tatil cevabı ya da "Hangi şehir?" sorusu: yanlış anlaşıldıysa yapay zekâ cevaplayabilsin
      send('chat:done', { direct: true, web, alt: ALT_MODEL });
      return;
    }
    if (canli && await lateSafety()) return;
    let yazilan = '';
    const result = await engine.chat(model, messages, {
      web: found, voice,
      signal: controller.signal,
      onChunk: (text) => { yazilan += text; send('chat:chunk', { text }); },
    });
    // Kriz ihtimali varsa (ama emin değilsek) cevabın sonuna yardım hattı notu
    if (safety?.mode === 'append' && !result.stopped) send('chat:chunk', { text: safety.text });
    // Bilgi sorusunu hiçbir kaynağa bakmadan model kendi hafızasından cevapladıysa: uyarı + internetten bakma düğmesi.
    // Küçük model yanlış bilgiyi de kendinden emin yazar (ölçüm: kaynaksız bilgi sorularının ~%40'ı yanlış).
    const hafiza = !web && !safety && !result.stopped && last?.role === 'user' && (isKnowledgeQuestion(last.content) || !!needsTopic(messages, model));
    if (hafiza) send('chat:done', { ...result, web: { sources: [], note: MEMORY_NOTE, links: [googleLink(last.content)] }, alt: alt || ALT_WEB });
    else {
      const ek = !safety && !result.stopped && !web?.links?.length && last?.role === 'user' ? modelBilemedi(last.content, yazilan) : null;
      send('chat:done', { ...result, web: ek ? { sources: [], note: '', ...web, links: ek } : web, alt });
    }
  } catch (err) {
    if (controller.signal.aborted) send('chat:done', { stopped: true });
    else hataYaz('sohbet', err), send('chat:error', { message: err.oneri ? `Model açılamadı. ${err.oneri}` : err.message });
  } finally {
    activeRequests.delete(requestId);
  }
});

// Model hazırlanırken gönderme kilitlidir; acil mesajların (kendine zarar, saldırı, şiddet, taciz) hazır cevabı beklemez
const ACIL = new Set(['kendine-zarar', 'yeme', 'saldiri', 'siddet', 'online-taciz']);
ipcMain.handle('ai:acil', (_e, text) => ACIL.has(checkChat(String(text || ''))?.reason));

// Isınma: seçilen modeli arka planda belleğe yükler (ilk soruda beklenmez)
ipcMain.handle('ai:warmup', async (_e, model) => {
  try {
    await getEngine().warmup(model);
    return { ok: true };
  } catch (err) {
    hataYaz('model açma', err);
    return { ok: false, message: err.message, oneri: err.oneri || '' };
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

// Beğeni gönderme izni: "sor" (varsayılan), "acik", "kapali". İnternet tamamen kapalıysa gönderme de kapalıdır.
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

// Sorun bildir: önce ne gideceği gösterilir, kullanıcı Gönder'e basarsa forma gider ya da dosyaya kaydedilir
async function sorunEki(kayit) {
  const sistem = `Sürüm ${app.getVersion()} · Windows ${os.release()} · ${os.cpus()[0]?.model.trim() || '?'} · ${Math.round(os.totalmem() / 2 ** 30)} GB RAM`;
  return `${sistem}\n${kayit ? hataKaydi.son(2500) || 'Kayıtlı hata yok.' : ''}`.trim();
}
const sorunYazisi = (t) => String(t || '').slice(0, 900);
ipcMain.handle('sorun:hazirla', (_e, kayit) => sorunEki(!!kayit));
ipcMain.handle('sorun:gonder', async (_e, { text, log, model }) => {
  const yazi = sorunYazisi(text);
  if (yazi.trim().length < 5) return { ok: false, message: 'Sorunu birkaç kelimeyle anlatır mısın?' };
  if (feedback.kisiselMi(yazi)) return { ok: false, message: 'Yazında telefon ya da e-posta gibi kişisel bir bilgi var. Onu silip tekrar dene.' };
  if ((await webMode()) === 'kapali') return { ok: false, message: 'İnternet izni kapalı olduğu için gönderilmedi. İstersen dosyaya kaydedip kendin iletebilirsin.' };
  const ok = await feedback.sendProblem({ yazi, ek: await sorunEki(!!log), model: String(model || ''), version: app.getVersion() }, { form: feedbackForm, ...(testForm && { base: testForm.base }) });
  return ok ? { ok: true } : { ok: false, message: 'Gönderilemedi. İnternet bağlantını kontrol et ya da dosyaya kaydet.' };
});
ipcMain.handle('sorun:kaydet', async (event, { text, log }) => {
  const icerik = `Golden Age AI sorun bildirimi\n\n${sorunYazisi(text)}\n\n${await sorunEki(!!log)}\n`;
  return dosyayaKaydet(event, { baslik: 'Sorun bildirimini kaydet', ad: 'golden-age-sorun.txt', uz: 'txt', icerik });
});

// Kod bloğunu doğru uzantıyla kaydet (bkz. kod-kaydet.js). GAAI_KAYIT_TEST: testte pencere açmadan bu klasöre yazar, kurulu uygulamada okunmaz.
async function dosyayaKaydet(event, { baslik, ad, uz, icerik }) {
  try {
    let filePath = !app.isPackaged && process.env.GAAI_KAYIT_TEST ? path.join(process.env.GAAI_KAYIT_TEST, ad) : '';
    if (!filePath) {
      const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
        title: baslik, defaultPath: path.join(app.getPath('desktop'), ad), filters: [{ name: `${uz.toUpperCase()} dosyası`, extensions: [uz] }, { name: 'Tüm dosyalar', extensions: ['*'] }],
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      filePath = r.filePath;
    }
    await fs.writeFile(filePath, icerik, 'utf8');
    return { ok: true, filePath };
  } catch (err) {
    hataYaz('dosya kaydetme', err);
    return { ok: false, message: 'Dosya kaydedilemedi. Başka bir klasör seçip tekrar dene.' };
  }
}
ipcMain.handle('code:save', (event, { code, lang }) => {
  const { ad, uz } = dosyaAdi(code, lang);
  return dosyayaKaydet(event, { baslik: 'Kodu dosya olarak kaydet', ad, uz, icerik: String(code ?? '') });
});

// Beğeni verilen cevapları tek bir yazı dosyasında topla (kullanıcı arkadaşına/geliştiriciye kendisi gönderebilsin).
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
    `${new Date().toLocaleString('tr-TR')} · ${items.length} değerlendirme (kötü: ${down} · iyi: ${items.length - down})`,
    '',
    ...items.map((x, i) => [
      '='.repeat(40),
      `${i + 1}) ${x.feedback === 'down' ? 'Kötü' : 'İyi'}${x.note ? ` (${x.note})` : ''}`,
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
// Hiçbir sohbetin (silinenler dahil) kullanmadığı belgeler silinir
async function purgeOrphanDocs() {
  const files = await fs.readdir(docsDir()).catch(() => []);
  if (!files.length) return;
  const used = new Set();
  for (const dir of [chatsDir(), path.join(chatsDir(), 'silinenler')]) {
    for (const f of await fs.readdir(dir).catch(() => [])) {
      if (!f.endsWith('.json')) continue;
      try { const c = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')); if (c.doc?.id) used.add(c.doc.id); } catch { /* bozuk dosya */ }
    }
  }
  const day = Date.now() - 24 * 3600 * 1000; // yeni eklenmiş ama sohbeti henüz kaydedilmemiş belgeler kalsın
  for (const f of files) {
    const file = path.join(docsDir(), f);
    try { if (!used.has(f.replace(/\.json$/, '')) && (await fs.stat(file)).mtimeMs < day) await fs.rm(file, { force: true }); } catch { /* sonra */ }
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

// Onaylı dosya ajanı: klasörü kullanıcı seçer; yollar ve planlar burada tutulur (arayüz sadece kimlik bilir,
// başka bir yol gönderemez). Plan onaylanmadan hiçbir dosyaya dokunulmaz; her işlem geri alınabilir.
const agentRoots = new Map(); // kimlik → klasör yolu
const agentPlans = new Map(); // kimlik → { root, plan }
const agentDone = new Map(); // kimlik → { root, done }
ipcMain.handle('agent:pick', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const r = await dialog.showOpenDialog(win, { title: 'Düzenlenecek klasörü seç', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  try {
    const root = ajan.checkRoot(r.filePaths[0]);
    const { files, folders } = await ajan.scan(root);
    const id = crypto.randomUUID();
    agentRoots.set(id, root);
    const kinds = {};
    for (const f of files) kinds[ajan.kindOf(f.name)] = (kinds[ajan.kindOf(f.name)] || 0) + 1;
    return { id, name: path.basename(root), files: files.length, folders: folders.length, kinds };
  } catch (err) {
    return { error: err instanceof ajan.AgentError ? err.message : 'Bu klasörü açamadım.' };
  }
});
ipcMain.handle('agent:plan', async (_e, { rootId, text, model }) => {
  const root = agentRoots.get(rootId);
  if (!root) return { error: 'Klasör seçimi kayboldu; klasör düğmesiyle klasörü tekrar seç.' };
  const bad = checkChat(text);
  if (bad) return { error: bad.text };
  let intent = ajan.ruleIntent(text);
  if (!intent && model) {
    try { intent = ajan.parseIntent(await getEngine().complete(model, ajan.buildIntentRequest(text))); } catch { /* model yok ya da hata */ }
  }
  const CAN = 'Yapabildiklerim: dosyaları türüne göre (fotoğraf, video, belge…), tarihe göre ya da uzantısına göre klasörlere ayırmak, belirli dosyaları bir klasörde toplamak ve dosya adlarını düzeltmek.';
  if (!intent || intent.islem === 'bilinmiyor') {
    return { error: intent?.neden === 'silme' ? `Güvenlik için dosya silmem. ${CAN}` : `Bunu tam anlayamadım ya da yapamıyorum. ${CAN}` };
  }
  const plan = ajan.makePlan(await ajan.scan(root), intent);
  if (!plan.length) return { error: 'Bu klasörde bu isteğe uyan, düzenlenecek bir dosya bulamadım. Her şey zaten yerinde görünüyor. 🙂' };
  const id = crypto.randomUUID();
  agentPlans.set(id, { root, plan });
  return { id, what: ajan.describe(intent), plan: plan.slice(0, 200), total: plan.length, moves: plan.filter((s) => s.op === 'move').length, dirs: plan.filter((s) => s.op === 'mkdir').length };
});
ipcMain.handle('agent:apply', async (_e, planId) => {
  const p = agentPlans.get(planId);
  if (!p) return { error: 'Bu plan artık geçerli değil; isteğini tekrar yaz.' };
  agentPlans.delete(planId); // aynı plan iki kez uygulanmasın
  let done; let errors;
  try { ({ done, errors } = await ajan.apply(p.root, p.plan)); } catch (err) { return { error: err instanceof ajan.AgentError ? err.message : 'İşlem yapılamadı.' }; }
  const id = crypto.randomUUID();
  agentDone.set(id, { root: p.root, done });
  await fs.appendFile(path.join(app.getPath('userData'), 'dosya-ajani.log'), `${new Date().toISOString()} ${p.root}: ${done.length} işlem, ${errors.length} hata\n`, 'utf8').catch(() => {});
  return { id, moved: done.filter((s) => s.op === 'move').length, dirs: done.filter((s) => s.op === 'mkdir').length, errors };
});
ipcMain.handle('agent:undo', async (_e, doneId) => {
  const d = agentDone.get(doneId);
  if (!d) return { error: 'Bu işlem artık geri alınamıyor (uygulama kapatılıp açılmış olabilir).' };
  agentDone.delete(doneId);
  try { return await ajan.undo(d.root, d.done); } catch { return { error: 'Geri alınamadı.' }; }
});
ipcMain.handle('agent:open', (_e, rootId) => { const r = agentRoots.get(rootId); if (r) shell.openPath(r); });

// Sesli konuşma: ses modeli durumu, indirme ve sesi yazıya çevirme (internetsiz)
ipcMain.handle('voice:status', () => getSpeechEngine().status());
ipcMain.handle('voice:pull', async (event) => {
  try {
    await getSpeechEngine().downloadModel((p) => { if (!event.sender.isDestroyed()) event.sender.send('voice:progress', p); });
    return { ok: true };
  } catch (err) {
    return { error: /abort/i.test(err.name + err.message) ? 'İndirme durduruldu.' : `İndirme başarısız: ${err.message}` };
  }
});
ipcMain.handle('voice:pull-cancel', () => getSpeechEngine().cancelDownload());
let voiceTurn = Promise.resolve(); // aynı anda tek çeviri (zayıf bilgisayarda iki whisper birden yavaşlatır)
ipcMain.handle('voice:transcribe', (_e, data) => {
  const job = voiceTurn.then(async () => {
    try {
      return await getSpeechEngine().transcribe(Buffer.from(data));
    } catch (err) {
      return { error: err.message };
    }
  });
  voiceTurn = job.catch(() => {});
  return job;
});

// Sınav modu: sıradaki çoktan seçmeli soru. Kaynak: belge (varsa) > bilgi paketi > modelin kendi bilgisi.
// Dönüş: { quiz, used, where, grounded } ya da { error }
ipcMain.handle('quiz:next', async (_e, { model, doc = '', topic = '', asked = [], answers = [], used = [] }) => {
  topic = String(topic || '').slice(0, 200);
  // Küçük model yanlış anahtarlı soru yazabiliyor: sınav en az 4B modelle (Safa, 2026-12-15) ya da Gemma 4 E2B ile (2026-12-21)
  if (!ders.canQuiz(model)) {
    return { error: `Sınav sorularını doğru hazırlayabilmem için daha güçlü bir model gerekiyor. Üstteki model listesinden Gemma 4 E2B'yi ya da 4B ve üstü bir modeli seçebilir ya da "Bilgisayarım" bölümünden indirebilirsin. Küçük modelle sınav yaparsam sana yanlış bilgi öğretebilirim.`, needModel: true };
  }
  if (topic) {
    const bad = checkChat(topic);
    if (bad) return { error: bad.text };
  }
  let source = '';
  let where = '';
  let index = -1;
  if (doc) {
    let d = null;
    try { d = await getDoc(doc); } catch { /* silinmiş */ }
    if (!d) return { error: 'Sohbete eklenen belgeyi bulamadım; silinmiş olabilir.' };
    index = ders.pickChunk(d.chunks, used);
    if (index < 0) return { error: 'Bu belgeden sorabileceğim yeni bir bölüm kalmadı. 🎉' };
    source = d.chunks[index].text + (d.chunks[index + 1] && d.chunks[index].text.length < 500 ? `\n${d.chunks[index + 1].text}` : '');
    where = `${d.name}${d.chunks[index].where ? `, ${d.chunks[index].where}` : ''}`;
  } else if (topic) {
    // Paketteki metin parçalara bölünür; her soru başka bir parçadan (aynı metinden 5 farklı soru küçük modele zor)
    const b = bilgiCevap(topic) || bilgiCevap(`${topic} nedir`);
    const full = b?.madde?.bolumler ? b.madde.bolumler.map((x) => (x.paragraflar || []).join('\n\n')).join('\n\n') : b?.text || b?.context || '';
    const chunks = full ? belge.split(full, '').filter((c) => c.text.length >= 120) : [];
    index = chunks.length ? ders.pickChunk(chunks, used) : -1;
    if (index >= 0) {
      source = chunks[index].text;
      where = b.web?.sources?.[0] ? `${b.web.sources[0].name}${b.web.sources[0].title ? `, ${b.web.sources[0].title}` : ''}` : '';
    }
  }
  if (!source && !topic) return { error: 'Hangi konuda sınav olalım? Konuyu yazıp tekrar dene ya da ataş düğmesiyle bir belge ekle.' };
  // Hafızadan soru yok: model kendi bilgisinden yanlış anahtarlı soru yazabiliyor
  if (!source) return { error: `"${topic}" konusu bilgi paketlerimde yok, kendi hafızamdan soru hazırlarsam yanlış olabilir. Konuyla ilgili bir ders notunu ya da PDF'i ataş düğmesiyle eklersen ondan soru hazırlarım.` };
  const text = source;
  const engine = getEngine();
  const tried = [];
  for (let i = 0; i < 4; i++) {
    try {
      // Her deneme başka bir cümleden; model sadece o cümleyi ve çevresini görür
      const focus = ders.pickFocus(text, asked, tried);
      tried.push(focus);
      const window = focus ? ders.focusWindow(text, focus) : text;
      const raw = await engine.complete(model, ders.buildQuizRequest(window, focus));
      const quiz = ders.parseQuiz(raw, window, asked, answers);
      if (process.env.DERS_DEBUG) require('fs').appendFileSync(process.env.DERS_DEBUG, `\n[${i}] ${quiz ? 'geçti' : 'atıldı #' + ders.lastReject} ${raw}`);
      if (!quiz) continue;
      // Öz kontrol: model soruyu metne bakarak bir daha cevaplasın; aynı şıkkı bulamazsa soru atılır
      const check = (await engine.complete(model, ders.buildCheckRequest(window, quiz))).trim().toUpperCase();
      if (process.env.DERS_DEBUG) require('fs').appendFileSync(process.env.DERS_DEBUG, ` | öz kontrol ${check} (doğru ${'ABCD'[quiz.dogru]})`);
      if ('ABCD'.indexOf(check) !== quiz.dogru) continue;
      return { quiz, used: index, where, grounded: true };
    } catch (err) {
      return { error: `Soru hazırlanamadı: ${err.message}` };
    }
  }
  return { error: 'Bu kısımdan iyi bir soru çıkaramadım. Tekrar dener misin?' };
});

// Belge seç ve oku. Dönüş: { id, name, pages, chars, cut } ya da { error } ya da null (vazgeçildi)
ipcMain.handle('doc:open', async (event, given) => {
  let file = typeof given === 'string' && given ? given : '';
  if (!file) {
    const win = BrowserWindow.fromWebContents(event.sender);
    const r = await dialog.showOpenDialog(win, {
      title: 'Belge seç',
      properties: ['openFile'],
      filters: [{ name: 'Belgeler (PDF, Word, metin)', extensions: ['pdf', 'docx', 'txt', 'md'] }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    file = r.filePaths[0];
  }
  try {
    const doc = await belge.load(file);
    const id = crypto.randomUUID();
    await fs.mkdir(docsDir(), { recursive: true });
    await fs.writeFile(docFile(id), JSON.stringify(doc), 'utf8');
    docCache.set(id, doc);
    return { id, name: doc.name, pages: doc.pageCount, chars: doc.chars, cut: doc.cut };
  } catch (err) {
    return { error: err instanceof belge.BelgeError ? err.message : 'Bu dosyayı açamadım.' };
  }
});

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

// Kısayola ikinci kez basınca ikinci kopya açılmasın (iki model birden belleği doldurur): açık pencere öne gelsin.
// Kilit veri klasörüne göredir; ayrı profille açılan test kopyası etkilenmez.
if (!app.requestSingleInstanceLock()) app.exit(0);
else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win || ARKA) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
  app.whenReady().then(() => { setupUpdater(createWindow()); purgeOldTrash().then(purgeOrphanDocs).catch(() => {}); });
}
app.on('window-all-closed', () => app.quit());

// Uygulama kapanırken motoru kapat: kullanıcının RAM'i boşuna dolu kalmasın
app.on('will-quit', () => {
  engine?.cancelDownload();
  engine?.stopServer();
  imageEngine?.cancelDownload();
  imageEngine?.stop();
});
