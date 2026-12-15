// Fotoğraf motoru: stable-diffusion.cpp'nin "sd-cli" programını her fotoğraf için çalıştırır.
//
// - Tamamen bilgisayarda çalışır; internete hiçbir şey gönderilmez.
// - Model dosyaları %APPDATA%\Golden Age AI\models\image, üretilen fotoğraflar ...\images klasöründe durur.
// - İlerleme (adım 2/4 gibi) programın çıktısından okunur; "Durdur" denince program kapatılır.
// - Aynı anda tek fotoğraf üretilir: düşük RAM'li bilgisayarları zorlamamak için.
const { spawn } = require('child_process');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { IMAGE_MODELS } = require('./models-catalog');
const { downloadFiles } = require('./downloader');
const { NEGATIVE_PROMPT } = require('./image-safety');

// Üretim ayarları (LCM-LoRA için önerilen: 4 adım, düşük yönlendirme)
const IMAGE_SETTINGS = {
  width: 512,
  height: 512,
  steps: 4,           // DreamShaper LCM: 4 adım belirgin şekilde daha detaylı (3 adım: 40 sn, 4 adım: 49 sn)
  // 1.0: olumsuz istem kullanılmaz ama 2 kat hızlı ve yarı bellek (1.5'te bu laptopta 46 sn → 115 sn).
  // Güvenlik bu yüzden istek filtresine (image-safety.js) dayanıyor.
  cfgScale: 1.0,
  sampler: 'lcm',
  loraWeight: 1.0,
  fastDecode: true,  // TAESD: son aşama çok hızlı, biraz daha bulanık
  threads: 0,        // 0: otomatik (fiziksel çekirdek sayısı)
  extraArgs: [],     // denemeler için
};

class ImageEngine {
  constructor({ dataDir, binRoot }) {
    this.modelsDir = path.join(dataDir, 'models', 'image');
    this.imagesDir = path.join(dataDir, 'images');
    this.binRoot = binRoot;          // içinde cpu/ ve vulkan/ klasörleri olan yer
    this.useGpu = false;
    this.gpuBroken = false;          // ekran kartı bozuk (boş/siyah) fotoğraf verdiyse bu oturumda kullanılmaz
    this.job = null;                 // { proc, aborted }
    this.download = null;
  }

  // --- Modeller ---

  findModel(id) {
    const m = IMAGE_MODELS.find((x) => x.id === id);
    if (!m) throw new Error(`Bilinmeyen fotoğraf modeli: ${id}`);
    return m;
  }

  // İndirilen dosyanın yeri
  downloadPath(f) { return path.join(this.modelsDir, f.save); }

  // Kullanılan dosyanın yeri: dönüştürülen modelde dönüştürülmüş hâli
  filePath(f) { return path.join(this.modelsDir, f.convert ? f.convert.save : f.save); }

  isInstalled(m) { return m.files.every((f) => fs.existsSync(this.filePath(f))); }

  listModels() {
    return IMAGE_MODELS.filter((m) => this.isInstalled(m)).map((m) => ({ name: m.id, label: m.label }));
  }

  binaryFor(variant) {
    const name = process.platform === 'win32' ? 'sd-cli.exe' : 'sd-cli';
    const exe = path.join(this.binRoot, variant, name);
    return fs.existsSync(exe) ? exe : null;
  }

  available() { return !!this.binaryFor('cpu'); }

  async downloadModel(modelId, onProgress) {
    if (this.download) throw new Error('Zaten bir model indiriliyor');
    const m = this.findModel(modelId);
    const controller = new AbortController();
    this.download = controller;
    try {
      const todo = m.files.filter((f) => !fs.existsSync(this.filePath(f)));
      const files = todo.map((f) => ({ repo: f.repo, file: f.file, dest: this.downloadPath(f) }));
      await downloadFiles(files, controller.signal, onProgress);
      // Dönüştürülecek dosyalar (ör. model → q8_0): bir kere yapılır, orijinal dosya silinir
      for (const f of todo.filter((x) => x.convert)) {
        onProgress({ status: 'converting', total: 0, completed: 0 });
        await this.#convert(this.downloadPath(f), this.filePath(f), f.convert.type, controller.signal);
        await fsp.rm(this.downloadPath(f), { force: true });
      }
      onProgress({ status: 'success', total: 0, completed: 0 });
    } finally {
      this.download = null;
    }
  }

  // Modeli daha az bellek kullanan biçime çevirir (bu laptopta 9 sn; bellek %23 az, hız %9 fazla)
  #convert(src, dest, type, signal) {
    return new Promise((resolve, reject) => {
      const exe = this.binaryFor('cpu');
      if (!exe) return reject(new Error('Fotoğraf motoru bulunamadı'));
      const part = dest + '.part';
      const proc = spawn(exe, ['-M', 'convert', '-m', src, '-o', part, '--type', type],
        { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      let log = '';
      proc.stderr.on('data', (d) => { log = (log + d).slice(-3000); });
      const abort = () => { try { proc.kill(); } catch { /* kapanmış */ } };
      signal.addEventListener('abort', abort);
      proc.on('error', reject);
      proc.on('exit', async (code) => {
        signal.removeEventListener('abort', abort);
        try {
          if (signal.aborted) throw Object.assign(new Error('İptal edildi'), { name: 'AbortError' });
          if (code !== 0 || !fs.existsSync(part) || fs.statSync(part).size < 1e8) {
            throw new Error('Model hazırlanamadı: ' + lastLines(log));
          }
          await fsp.rename(part, dest);
          resolve();
        } catch (err) {
          await fsp.rm(part, { force: true }).catch(() => {});
          reject(err);
        }
      });
    });
  }

  cancelDownload() { this.download?.abort(); }

  // --- Üretim ---

  // prompt: İngilizce istek (güvenlik kontrolünden geçmiş olmalı)
  // onProgress({ step, steps, phase }) — phase: 'loading' | 'sampling' | 'decoding'
  // Dönüş: { file, seed, ms } veya { stopped: true }
  // size: { width, height } (verilmezse 512×512)
  async generate(modelId, { prompt, seed, size, signal, onProgress = () => {}, cpuOnly = false }) {
    const width = size?.width || IMAGE_SETTINGS.width;
    const height = size?.height || IMAGE_SETTINGS.height;
    if (this.job) throw new Error('Şu an başka bir fotoğraf üretiliyor');
    const m = this.findModel(modelId);
    if (!this.isInstalled(m)) throw new Error(`${m.label} henüz indirilmemiş`);
    const files = Object.fromEntries(m.files.map((f) => [f.key, this.filePath(f)]));

    await fsp.mkdir(this.imagesDir, { recursive: true });
    const id = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const out = path.join(this.imagesDir, `${id}.png`);
    if (!Number.isInteger(seed) || seed < 0) seed = crypto.randomInt(0, 2 ** 31 - 1);

    // İstek dosyayla verilir: komut satırında tırnak/özel karakter sorunu olmaz.
    // "<" ve ">" silinir: kullanıcı isteğine kendi "<lora:...>" komutunu sokamasın.
    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'gaai-img-'));
    // LCM-LoRA sadece hızlandırılmamış modellerde gerekir (Dreamshaper LCM zaten hızlı)
    const lora = files.lora ? ` <lora:${path.basename(files.lora, '.safetensors')}:${IMAGE_SETTINGS.loraWeight}>` : '';
    const clean = String(prompt).replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim();
    const promptFile = path.join(tmp, 'p.txt');
    const negFile = path.join(tmp, 'n.txt');
    await fsp.writeFile(promptFile, clean + lora, 'utf8');
    await fsp.writeFile(negFile, NEGATIVE_PROMPT, 'utf8');

    const args = [
      '-m', files.model,
      ...(files.lora ? ['--lora-model-dir', path.dirname(files.lora)] : []),
      '--prompt-file', promptFile,
      '--negative-prompt-file', negFile,
      '--sampling-method', IMAGE_SETTINGS.sampler,
      '--steps', String(IMAGE_SETTINGS.steps),
      '--cfg-scale', String(IMAGE_SETTINGS.cfgScale),
      '-W', String(width),
      '-H', String(height),
      '-s', String(seed),
      '-t', String(IMAGE_SETTINGS.threads || threadCount()),
      ...(IMAGE_SETTINGS.fastDecode ? ['--taesd', files.taesd] : []),
      ...IMAGE_SETTINGS.extraArgs,
      '-o', out,
    ];

    const gpu = this.useGpu && !this.gpuBroken && !cpuOnly && this.binaryFor('vulkan');
    const order = gpu ? ['vulkan', 'cpu'] : ['cpu'];
    const started = Date.now();
    try {
      let lastErr;
      for (const variant of order) {
        try {
          const r = await this.#run(variant, args, signal, onProgress, `tohum=${seed} istek: ${clean}`);
          if (r.stopped) return { stopped: true };
          if (!fs.existsSync(out)) throw new Error('Fotoğraf dosyası oluşmadı');
          return { file: out, id, seed, ms: Date.now() - started, variant };
        } catch (err) {
          lastErr = err;
          if (signal?.aborted) return { stopped: true };
        }
      }
      throw lastErr;
    } finally {
      fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
  }

  // note: kayda yazılacak kısa bilgi (tohum ve istek)
  #run(variant, args, signal, onProgress, note = '') {
    return new Promise((resolve, reject) => {
      const exe = this.binaryFor(variant);
      if (!exe) return reject(new Error(`Fotoğraf motoru bulunamadı (${variant})`));
      if (signal?.aborted) return resolve({ stopped: true });

      const t0 = Date.now();
      const proc = spawn(exe, args, { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      const job = { proc, aborted: false };
      this.job = job;
      const abort = () => { job.aborted = true; try { proc.kill(); } catch { /* kapanmış */ } };
      signal?.addEventListener('abort', abort);

      let log = '';
      let phase = 'loading';
      onProgress({ phase, step: 0, steps: IMAGE_SETTINGS.steps });
      const onData = (d) => {
        const text = d.toString();
        log = (log + text).slice(-60000);
        // Örnek çıktı: "|=====>    | 2/3 - 12.4s/it" (ilerleme çubuğu \r ile aynı satırı yeniler).
        // Model yüklenirken de başka ilerleme çubukları basılıyor (ör. 686/686 parça): toplamı adım
        // sayımıza eşit olmayanları yok say.
        const total = IMAGE_SETTINGS.steps;
        for (const piece of text.split(/[\r\n]+/)) {
          const p = piece.match(/\|\s*(\d+)\/(\d+)\s*-/);
          if (!p || Number(p[2]) !== total || phase === 'decoding') continue;
          const step = Number(p[1]);
          // Son adım bittiğinde fotoğraf çözülmeye (decode) başlar
          phase = step >= total ? 'decoding' : 'sampling';
          onProgress({ phase, step, steps: total });
        }
      };
      proc.stdout.on('data', onData);
      proc.stderr.on('data', onData);

      proc.on('error', (err) => finish(() => reject(err)));
      proc.on('exit', (code) => finish(() => {
        // Son üretimin kaydı: sorun olursa nedenini görebilmek için (sadece bu bilgisayarda kalır)
        const head = `${new Date().toISOString()} ${variant} çıkış=${code} süre=${Date.now() - t0}ms\n${note}\n`;
        fsp.writeFile(path.join(this.imagesDir, '..', 'foto-son-kayit.log'), head + log.replace(/\r/g, '\n'), 'utf8').catch(() => {});
        if (job.aborted) resolve({ stopped: true });
        else if (code === 0) resolve({ stopped: false });
        else reject(new Error(`Fotoğraf üretilemedi (${variant}): ${lastLines(log)}`));
      }));

      let done = false;
      const finish = (fn) => {
        if (done) return;
        done = true;
        signal?.removeEventListener('abort', abort);
        if (this.job === job) this.job = null;
        fn();
      };
    });
  }

  stop() {
    if (this.job) {
      this.job.aborted = true;
      try { this.job.proc.kill(); } catch { /* kapanmış */ }
    }
  }

  // Uygunluk kontrol modelinin yolu
  checkerPath(modelId) {
    const f = this.findModel(modelId).files.find((x) => x.key === 'checker');
    if (!f) throw new Error('Fotoğraf kontrol modeli tanımlı değil');
    return this.filePath(f);
  }

  // Kayıtlı bir fotoğrafın yolu (kimlik doğrulanır: başka dosyaya erişilemesin)
  imagePath(id) {
    if (!/^[0-9]{10,16}-[0-9a-f]{6}$/.test(id)) throw new Error('Geçersiz fotoğraf kimliği');
    return path.join(this.imagesDir, `${id}.png`);
  }
}

// İşlemcinin fiziksel çekirdek sayısı kadar iş parçacığı en hızlısıdır (mantıksal sayının yarısı)
function threadCount() {
  const logical = os.cpus().length || 4;
  return Math.max(2, Math.floor(logical / 2));
}

const lastLines = (s) => s.trim().split('\n').slice(-3).join(' | ') || 'bilinmeyen hata';

module.exports = { ImageEngine, IMAGE_SETTINGS };
