// Sesli konuşma (0.2): kullanıcının sesini yazıya çevirir (whisper.cpp, internetsiz).
// Kayıt arayüzde yapılır (16 kHz WAV), burada whisper-cli ile yazıya çevrilir.
// Ses dosyası sadece geçici klasöre yazılır ve hemen silinir; hiçbir yere gönderilmez.
// Cevabı sesli okumak arayüzde, Windows'un kendi sesiyle yapılır (speechSynthesis).
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { checkChat } = require('./chat-safety');
const { downloadFiles } = require('./downloader');

// Ölçüm (2026-12-15, i5-8365U, 3 sn'lik Türkçe cümleler):
//   small-q5_1 (190 MB) dil otomatik 16-20 sn, dil 'tr' 8,8 sn  → sesli sohbet için çok yavaş
//   base-q5_1  (60 MB)  dil 'tr' + ders kelimesi ipucu 2,2-2,9 sn, cümleler doğru ("Fotoysentez" gibi küçük hata)
// Dil algılama süreyi ikiye katlıyor: dil Türkçe sabit (İngilizce konuşma şimdilik iyi çevrilmez).
// 2026-12-22 (Safa'nın denemesi: "hava nasıl" → "havana sulu"): gürültülü 10 cümlede kelime hatası base %53 (2,4 sn), small %20 (3,3 sn).
// small'ı hızlandıran: 30 sn'lik pencere yerine sesin uzunluğu kadarına bakmak (-ac).
const VOICE_MODEL = { repo: 'ggerganov/whisper.cpp', file: 'ggml-small-q5_1.bin', sizeMB: 190 };
// Pencere: saniyede 50 adım + pay, en az 512; 24 saniyeden uzun kayıtta tam pencere (1500)
const audioCtx = (seconds) => Math.min(1500, Math.max(512, Math.ceil(seconds * 50) + 256));
// Okulda sık geçen kelimeler: modelin bunları doğru yazmasına yardım eder
const HINT = 'Ders soruları: fotosentez, denklem, hücre, mitoz, Osmanlı, Kurtuluş Savaşı, matematik, fizik, kimya, biyoloji, coğrafya, tarih, İngilizce.';
const MAX_SECONDS = 60; // bir kayıt en fazla 1 dakika

// Uygulama tam ses işlenirken kapanırsa kayıt geçici klasörde kalıyordu: açılışta 10 dakikadan eskiler silinir
function eskiKayitlariSil(dir = os.tmpdir()) {
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!/^gaai-ses-[0-9a-f-]{36}\.wav(\.json)?$/.test(f)) continue;
      const y = path.join(dir, f);
      try { if (Date.now() - fs.statSync(y).mtimeMs > 600000) fs.rmSync(y, { force: true }); } catch { /* kullanımda */ }
    }
  } catch { /* geçici klasör okunamadı */ }
}

class SpeechEngine {
  constructor({ dataDir, binRoot }) {
    this.dataDir = dataDir;
    this.binRoot = path.resolve(binRoot); // göreli yol, cwd değişince bozuluyordu
    this.download = null;
    this.proc = null;
    eskiKayitlariSil();
  }

  modelPath() { return path.join(this.dataDir, 'ses', VOICE_MODEL.file); }
  binary() {
    const exe = path.join(this.binRoot, 'cpu', process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
    return fs.existsSync(exe) ? exe : null;
  }
  status() {
    return { available: !!this.binary(), installed: fs.existsSync(this.modelPath()), sizeMB: VOICE_MODEL.sizeMB, downloading: !!this.download };
  }

  async downloadModel(onProgress) {
    if (this.download) throw new Error('Ses paketi zaten indiriliyor');
    const controller = new AbortController();
    this.download = controller;
    try {
      await downloadFiles([{ repo: VOICE_MODEL.repo, file: VOICE_MODEL.file, dest: this.modelPath() }], controller.signal, onProgress);
    } finally {
      this.download = null;
    }
  }
  cancelDownload() { this.download?.abort(); }

  // wav: 16 kHz, mono, 16 bit WAV (Buffer). Dönüş: { text, emin }; emin false ise "Şunu mu dedin?" diye sorulur
  async transcribe(wav, signal) {
    const exe = this.binary();
    if (!exe) throw new Error('Sesli konuşma dosyaları bulunamadı');
    if (!fs.existsSync(this.modelPath())) throw new Error('Ses paketi indirilmemiş');
    if (!Buffer.isBuffer(wav) || wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') throw new Error('Ses kaydı okunamadı');
    if (wav.length > 44 + MAX_SECONDS * 16000 * 2 + 1024) throw new Error('Kayıt çok uzun (en fazla 1 dakika)');
    const file = path.join(os.tmpdir(), `gaai-ses-${crypto.randomUUID()}.wav`);
    await fsp.writeFile(file, wav);
    try {
      const threads = String(Math.max(2, Math.min(6, os.cpus().length - 2)));
      const args = ['-m', this.modelPath(), '-f', file, '-l', 'tr', '-t', threads, '-nt', '-np', '-bs', '1', '-bo', '1', '-ac', String(audioCtx((wav.length - 44) / 32000)), '--prompt', HINT, '-ojf', '-of', file];
      const out = await new Promise((resolve, reject) => {
        const proc = spawn(exe, args, { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        this.proc = proc;
        let text = '';
        let log = '';
        const stop = () => proc.kill();
        signal?.addEventListener('abort', stop);
        proc.stdout.on('data', (d) => { text += d; });
        proc.stderr.on('data', (d) => { log = (log + d).slice(-2000); });
        proc.on('error', reject);
        proc.on('close', (code) => {
          signal?.removeEventListener('abort', stop);
          this.proc = null;
          if (signal?.aborted) return reject(new Error('durduruldu'));
          if (code !== 0) return reject(new Error(`Ses hatası (${code}): ${log.slice(-300)}`));
          resolve(text);
        });
      });
      const text = cleanTranscript(out);
      let emin = true;
      try { emin = eminMi(kelimeGuveni(JSON.parse(await fsp.readFile(`${file}.json`, 'latin1'))), text); } catch { /* güven okunamadı: sormadan devam */ }
      return { text, emin };
    } finally {
      await fsp.rm(`${file}.json`, { force: true }).catch(() => {});
      await fsp.rm(file, { force: true }).catch(() => {});
    }
  }
}

// whisper her kelime parçasına ne kadar emin olduğunu da yazar. Kelimenin güveni en düşük parçasınınkidir (0-1).
function kelimeGuveni(json) {
  const w = [];
  for (const s of json.transcription || []) for (const t of s.tokens || []) {
    if (/^\[_/.test(t.text)) continue; // [_BEG_] gibi işaretler
    const yalnizNokta = /^[\s.,?!…]*$/.test(t.text);
    if (yalnizNokta) continue;
    if (t.text.startsWith(' ') || !w.length) w.push(t.p); else w[w.length - 1] = Math.min(w[w.length - 1], t.p);
  }
  return w;
}
// Ölçüm (2026-12-22, 60 kayıt): kelimelerin %40'ından emin değilse sormak, çok bozuk 13 cümlenin 7'sini yakalıyor,
// 28 doğru cümlede 1 kere boşuna soruyor. Tek iki kelimelik sözlerde ("Merhaba", "evet") eşik daha düşük.
// Acil ya da yasak bir şey duyulduysa sorulmaz: yardım cevabı gecikmesin.
function eminMi(guven, text) {
  if (!guven.length || checkChat(text)) return true;
  const esik = guven.length < 3 ? 0.3 : 0.5;
  return guven.filter((p) => p < esik).length / guven.length < 0.4;
}

// whisper sessizlikte bazen "[Müzik]", "(alkış)", "Altyazı M.K." gibi şeyler uydurur: bunlar atılır
function cleanTranscript(s) {
  return String(s)
    .replace(/\[[^\]]*\]|\([^)]*\)|♪/g, ' ')
    .split('\n').map((l) => l.trim()).filter((l) => l && !/^(altyaz[ıi]|subtitles?|transcri|izlediğiniz için teşekkür|thanks for watching|abone ol)/i.test(l))
    .join(' ').replace(/\s+/g, ' ').trim()
    // Safa'nın denemelerinde yanlış duyulan sözler. Sadece başka anlama gelemeyecek olanlar düzeltilir
    .replace(/(^|[\s,])na5(?=[\s?!.,]|$)/gi, '$1naber')
    .replace(/^((?:merhaba|selam|peki)?,? ?(?:bugün )?)nasıl olsun\?$/i, '$1nasılsın?')
    .replace(/\bsaat gününün tersi/gi, 'saat yönünün tersi');
}

module.exports = { eskiKayitlariSil, kelimeGuveni, eminMi, SpeechEngine, cleanTranscript, audioCtx, VOICE_MODEL };
