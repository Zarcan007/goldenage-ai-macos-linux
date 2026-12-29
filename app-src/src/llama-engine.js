// Yapay zekâ motoru: llama.cpp'nin "llama-server" programını doğrudan çalıştırır.
// Ollama gibi ayrı bir program kurmaya gerek yok; motor uygulamanın içinde gelir.
//
// - Modeller (GGUF dosyaları) %APPDATA%\Golden Age AI\models klasöründe durur.
// - Motor sadece 127.0.0.1'i dinler: internetten veya ağdaki başka bir cihazdan erişilemez.
// - Ekran kartı (NVIDIA/AMD/Intel Arc) varsa "vulkan" sürümü, yoksa "cpu" sürümü kullanılır.
//   Vulkan açılamazsa otomatik olarak cpu sürümüne geçilir.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { downloadFiles } = require('./downloader');
const { CHAT_MODELS, fitsGpu } = require('./models-catalog');
const { motorOnerisi, onalti } = require('./motor-hatasi');
const { CONTEXT_SIZE, buildRequest, buildWarmupRequest, isLooping, makeIntroFilter } = require('./chat-settings');
// Çince, Japonca, Korece yazı (cevabın başka dile kaydığını anlamak için)
const CJK = /[぀-ヿ㐀-鿿가-힯＀-￯]/;
// 4B ödev cevabında Rusçaya da kaydı ("x'in коэффициентини", 2026-12-15): Kiril harfleri de yabancı sayılır
const CYR = /[\u0400-\u04ff]/;
// Kayma sonrası devamda bu yazıları hiç üretemesin: llama.cpp grammar'ı (bu harfler dışındaki her şey serbest).
// Sadece devam ederken kullanılır; sıcaklık düşük olduğu için model aynı yerde yine kayıyordu.
const NO_FOREIGN = 'root ::= [^\\u3040-\\u30ff\\u3400-\\u9fff\\uac00-\\ud7af\\uff00-\\uffef\\u0400-\\u04ff]*';

class LlamaEngine {
  constructor({ dataDir, binRoot }) {
    this.modelsDir = path.join(dataDir, 'models');
    this.binRoot = binRoot;          // içinde cpu/ ve vulkan/ klasörleri olan yer
    this.vramGB = 0;                 // ayrı ekran kartının belleği (yoksa 0: işlemci)
    this.proc = null;                // çalışan llama-server
    this.port = null;
    this.modelId = null;             // şu an yüklü model
    this.variant = null;             // 'cpu' veya 'vulkan'
    this.warming = 0;                // süren ısınma sayısı (bkz. isReady)
    this.starting = null;            // motor açılırken bekleyen söz (aynı anda iki kez açılmasın)
    this.download = null;            // devam eden indirme
  }

  // --- Modeller ---

  modelPath(m) { return path.join(this.modelsDir, m.hf.file); }

  // İndirilmiş (dosyası tam olan) modeller
  listModels() {
    return CHAT_MODELS.filter((m) => fs.existsSync(this.modelPath(m)))
      .map((m) => ({ name: m.id, label: m.label, size: fs.statSync(this.modelPath(m)).size }));
  }

  findModel(id) {
    const m = CHAT_MODELS.find((x) => x.id === id);
    if (!m) throw new Error(`Bilinmeyen model: ${id}`);
    return m;
  }

  binaryFor(variant) {
    const name = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
    const exe = path.join(this.binRoot, variant, name);
    return fs.existsSync(exe) ? exe : null;
  }

  available() { return !!this.binaryFor('cpu'); }

  // Bu model yüklü ve cevap vermeye hazır mı (açılıyorsa, ısınıyorsa ya da başka model yüklüyse hayır).
  // Isınma sürerken gelen istek sıraya giriyor: paketten cevaplanacak soru bile 15 sn bekliyordu (sesli sohbet, 2026-12-23)
  isReady(modelId) { return !this.starting && !this.warming && !!this.proc && this.modelId === modelId; }

  // --- Motoru açma / kapatma ---

  // İstenen model yüklü bir motor hazır olana kadar bekler. Model değiştiyse motoru yeniden başlatır.
  async ensureServer(modelId) {
    while (this.starting) {
      try { await this.starting; } catch { /* önceki deneme başarısız oldu, tekrar deneriz */ }
    }
    if (this.proc && this.modelId === modelId) return;
    this.starting = this.#start(modelId);
    try { await this.starting; } finally { this.starting = null; }
  }

  async #start(modelId) {
    const m = this.findModel(modelId);
    const file = this.modelPath(m);
    if (!fs.existsSync(file)) throw new Error(`${m.label} henüz indirilmemiş`);
    this.stopServer();

    // Karta tamamen sığmayan model işlemcide çalışır (kartın belleği taşarsa bilgisayar donabilir)
    const order = fitsGpu(this.findModel(modelId), this.vramGB) && this.binaryFor('vulkan') ? ['vulkan', 'cpu'] : ['cpu'];
    let lastErr;
    for (const variant of order) {
      try {
        await this.#launch(variant, file);
        this.modelId = modelId;
        this.variant = variant;
        return;
      } catch (err) {
        lastErr = err;
        this.stopServer();
      }
    }
    throw lastErr;
  }

  async #launch(variant, modelFile) {
    const exe = this.binaryFor(variant);
    if (!exe) throw new Error(`Motor bulunamadı (${variant})`);
    const port = await freePort();
    const args = [
      '-m', modelFile,
      '--host', '127.0.0.1', '--port', String(port),
      '-c', String(CONTEXT_SIZE),
      '--jinja',            // modelin kendi sohbet şablonu (düşünme ayarı için gerekli)
      '--no-webui',
      '-ngl', variant === 'vulkan' ? '99' : '0', // modelin ne kadarı ekran kartına konsun
    ];
    const proc = spawn(exe, args, { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    this.proc = proc;
    this.port = port;

    // Son hata satırlarını sakla: açılmazsa nedenini gösterebilelim
    let log = '';
    proc.stderr.on('data', (d) => { log = (log + d).slice(-4000); });
    let exited = false;
    let kod = null;
    let spawnKodu = '';
    // Hiç başlatılamadı (izin yok, dosya silinmiş): dinlenmezse bütün uygulama kapanır
    proc.on('error', (e) => { spawnKodu = e.code || 'UNKNOWN'; exited = true; if (this.proc === proc) { this.proc = null; this.modelId = null; } });
    proc.on('exit', (c) => {
      exited = true;
      kod = c;
      if (this.proc === proc) { this.proc = null; this.modelId = null; }
    });

    // Model yüklenene kadar /health 503 döner, hazır olunca 200
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      if (exited) {
        const neden = [lastLines(log), spawnKodu || (kod === null ? '' : `çıkış kodu ${onalti(kod)}`)].filter(Boolean).join(', ');
        throw Object.assign(new Error(`Motor açılamadı (${variant}): ${neden}`), { oneri: motorOnerisi({ kod, gunluk: log, spawnKodu }) });
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
        if (res.ok) return;
      } catch { /* henüz dinlemiyor */ }
      await sleep(200);
    }
    throw new Error('Motor zamanında açılamadı: ' + lastLines(log));
  }

  stopServer() {
    if (this.proc) {
      try { this.proc.kill(); } catch { /* zaten kapanmış */ }
    }
    this.proc = null;
    this.modelId = null;
  }

  // Motoru kapatır ve gerçekten kapanmasını bekler (belleği başka iş için boşaltırken).
  // Açılmakta olan bir motor varsa önce onun bitmesi beklenir.
  async stopServerAndWait() {
    while (this.starting) {
      try { await this.starting; } catch { /* önemli değil */ }
    }
    const proc = this.proc;
    this.stopServer();
    if (proc && proc.exitCode === null) {
      await Promise.race([new Promise((r) => proc.once('exit', r)), sleep(5000)]);
    }
  }

  // --- Sohbet ---

  // Seçili modeli ve sistem mesajını önceden belleğe alır: ilk soruda beklenmez
  async warmup(modelId) {
    this.warming++;
    try {
      await this.ensureServer(modelId);
      for (const body of buildWarmupRequest(modelId)) await this.#post(body);
    } finally { this.warming--; }
  }

  #post(body, signal) {
    return fetch(`http://127.0.0.1:${this.port}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  }

  // Tek seferlik kısa cevap (akış yok). Fotoğraf isteğini çevirmek gibi iç işler için.
  async complete(modelId, body, signal) {
    await this.ensureServer(modelId);
    const res = await this.#post(body, signal);
    if (!res.ok) throw new Error(`Motor hatası: ${res.status} ${await res.text()}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  }

  // Cevabı parça parça üretir. onChunk(text) her parçada çağrılır.
  // Dönüş: { stats, truncated } veya { stopped, looped }
  // web: internetten bulunan bilgi (bkz. web-lookup.js), yoksa boş
  // overrides: isteğe eklenecek ayarlar (ör. sınavda tekrarlanabilir sonuç için { seed: 42 })
  async chat(modelId, messages, options) {
    // Model Çinceye kaydıysa cevap orada kesilir ve aynı yerden (farklı rastgelelikle) devam ettirilir:
    // eskiden cevap yarım kalıyordu ("Zorblak Savaşı, gerçek").
    let written = '';
    const onChunk = (t) => { written += t; options.onChunk(t); };
    let result = await this.#answer(modelId, messages, { ...options, onChunk });
    for (let i = 1; i <= 2 && result.drifted && !options.signal.aborted && written.trim(); i++) {
      const seed = (options.overrides?.seed ?? Math.floor(Math.random() * 1e6)) + i;
      const rest = [...messages, { role: 'assistant', content: written }];
      result = await this.#answer(modelId, messages, { ...options, onChunk, resume: rest.at(-1), overrides: { ...options.overrides, seed, temperature: 0.4 } });
    }
    return result;
  }

  async #answer(modelId, messages, { signal, onChunk, overrides, web, resume, mode, voice }) {
    await this.ensureServer(modelId);
    if (signal.aborted) return { stopped: true, looped: false };

    const inner = new AbortController();
    const abort = () => inner.abort();
    signal.addEventListener('abort', abort);
    let full = '';
    let looped = false;
    let result = null;
    // try'ın dışında tanımlı: tekrar döngüsünde durdurulunca (AbortError) catch içinde de kullanılıyor
    const intro = resume ? { push: (t) => t, flush: () => '' } : makeIntroFilter(messages, modelId); // gereksiz "Ben Golden Age AI…" başlangıcını siler
    const emit = (t) => { if (t) onChunk(t); };
    const userCJK = messages.some((m) => m.role === 'user' && CJK.test(m.content || ''));
    const userCYR = messages.some((m) => m.role === 'user' && CYR.test(m.content || ''));
    const foreign = (t) => { const a = userCJK ? -1 : t.search(CJK); const b = userCYR ? -1 : t.search(CYR); return a < 0 ? b : b < 0 ? a : Math.min(a, b); };
    let drifted = false;
    try {
      const body = { ...buildRequest(messages, { web, mode, model: modelId, voice }), ...overrides };
      if (resume) {
        body.messages = [...body.messages, resume]; // son mesaj yapay zekânınsa motor onu tamamlar
        if (!userCJK && !userCYR) body.grammar = NO_FOREIGN;
      }
      const res = await this.#post(body, inner.signal);
      if (!res.ok) throw new Error(`Motor hatası: ${res.status} ${await res.text()}`);

      // Cevap "data: {...}" satırları hâlinde gelir (Server-Sent Events)
      const decoder = new TextDecoder();
      let buffer = '';
      for await (const chunk of res.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6).trim();
          if (data === '[DONE]') continue;
          const part = JSON.parse(data);
          if (part.error) throw new Error(part.error.message || 'Motor hatası');
          const choice = part.choices?.[0];
          let text = choice?.delta?.content;
          // Qwen bazen Türkçe cevabın ortasında Çinceye kayıyor ("Ne yaz的是，你问的…", gerçek soru testi).
          // Kullanıcı o dilde yazmadıysa yabancı yazının başladığı yerde cevabı kes.
          const cut = text ? foreign(text) : -1;
          if (cut >= 0) { text = text.slice(0, cut); drifted = true; }
          if (text) {
            full += text;
            emit(intro.push(text));
            // Model kendini tekrar etmeye başladıysa otomatik durdur
            if (isLooping(full)) { looped = true; inner.abort(); }
          }
          if (drifted) inner.abort();
          if (choice?.finish_reason) {
            const t = part.timings || {};
            result = {
              stats: { tokens: t.predicted_n || 0, ms: t.predicted_ms || 0 },
              truncated: choice.finish_reason === 'length', // uzunluk sınırına takıldı
            };
          }
        }
      }
      emit(intro.flush());
      return result || { stats: { tokens: 0, ms: 0 }, truncated: false };
    } catch (err) {
      if (err.name === 'AbortError') { emit(intro.flush()); return { stopped: true, looped, drifted }; }
      throw err;
    } finally {
      signal.removeEventListener('abort', abort);
    }
  }

  // --- Model indirme (Hugging Face) --- ayrıntılar downloader.js içinde
  async downloadModel(modelId, onProgress) {
    if (this.download) throw new Error('Zaten bir model indiriliyor');
    const m = this.findModel(modelId);
    const controller = new AbortController();
    this.download = controller;
    try {
      await downloadFiles([{ ...m.hf, dest: this.modelPath(m) }], controller.signal, onProgress);
    } finally {
      this.download = null;
    }
  }

  cancelDownload() { this.download?.abort(); }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastLines = (s) => s.trim().split('\n').slice(-3).join(' | ') || 'bilinmeyen hata';

module.exports = { LlamaEngine };
