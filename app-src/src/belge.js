// Belgeyle konuşma (0.2): kullanıcının yüklediği PDF, Word ya da metin dosyasını okur,
// parçalara böler ve her soruda en ilgili parçaları bulur. Model belgenin tamamını göremez
// (bağlam 4096 token), bu yüzden sadece soruyla ilgili parçalar verilir.
// Her şey bu bilgisayarda olur; belge hiçbir yere gönderilmez.
const fs = require('fs/promises');
const path = require('path');

const MAX_BYTES = 40 * 1024 * 1024; // 40 MB üstü dosyalar açılmaz
const MAX_CHARS = 600000; // ~300 sayfa; fazlası kesilir
const CHUNK = 700; // bir parçanın yaklaşık harf sayısı
const BUDGET = 4200; // modele verilen belge metni (harf); geçmiş ve cevapla birlikte 4096 token'a sığsın
const TYPES = { '.pdf': 'pdf', '.docx': 'docx', '.txt': 'txt', '.md': 'txt' };

class BelgeError extends Error {}

function norm(s) {
  return String(s).toLocaleLowerCase('tr').replace(/i̇/g, 'i')
    .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c]);
}

const STOP = new Set(('ve veya ile bir bu su o da de mi mu mi ki ne nedir neler nasil neden nicin hangi kim kac icin gibi daha en cok '
  + 'olan olarak var yok ama fakat ise ya hem her ben sen biz siz onlar bana sana bunu sunu onu burada orada '
  + 'belge belgede belgedeki dosya dosyada dosyadaki metin metinde metindeki sayfa sayfada yazi yazida yaziyor '
  + 'soyle anlat acikla yaz soyler misin bana goster bul the a an of to in is are and or what how why which').split(' '));

// Kelimenin ilk 5 harfi: Türkçede ekler sonda olduğu için "fotosentezin", "fotosentezde" aynı köke düşer
function tokens(text) {
  return norm(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP.has(w)).map((w) => w.slice(0, 5));
}

// Yazıyı ~CHUNK harflik parçalara böler; paragraf ve cümle sınırlarına dikkat eder
function split(text, where) {
  const out = [];
  const paras = String(text).replace(/\r/g, '').split(/\n\s*\n|\n(?=[A-ZÇĞİÖŞÜ0-9•\-–])/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  let cur = '';
  const push = () => { if (cur.trim()) out.push({ text: cur.trim(), where }); cur = ''; };
  for (const p of paras) {
    if (cur && cur.length + p.length > CHUNK) push();
    if (p.length <= CHUNK) { cur += (cur ? '\n' : '') + p; continue; }
    for (const s of p.match(/[^.!?]+[.!?]*\s*/g) || [p]) {
      if (cur && cur.length + s.length > CHUNK) push();
      cur += s;
      while (cur.length > CHUNK * 1.6) { out.push({ text: cur.slice(0, CHUNK).trim(), where }); cur = cur.slice(CHUNK); }
    }
  }
  push();
  return out;
}

async function readPdf(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  let total = 0;
  try {
    for (let i = 1; i <= doc.numPages && total < MAX_CHARS; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let text = '';
      for (const it of content.items) text += (it.str || '') + (it.hasEOL ? '\n' : (it.str && !/\s$/.test(it.str) ? ' ' : ''));
      text = text.replace(/-\n(?=\p{Ll})/gu, '').replace(/[ \t]+/g, ' ');
      total += text.length;
      pages.push({ where: `sayfa ${i}`, text });
      page.cleanup();
    }
    return { pages, pageCount: doc.numPages };
  } finally {
    await task.destroy();
  }
}

async function readDocx(buf) {
  const mammoth = require('mammoth');
  const { value } = await mammoth.extractRawText({ buffer: buf });
  return { pages: [{ where: '', text: value }], pageCount: 0 };
}

// Dosyayı okur: { name, kind, pageCount, chunks: [{ text, where }], chars, cut }
async function load(file) {
  const kind = TYPES[path.extname(file).toLowerCase()];
  if (!kind) throw new BelgeError('Bu dosya türünü okuyamıyorum. PDF, Word (.docx) ya da metin (.txt) dosyası seçebilirsin.');
  const stat = await fs.stat(file);
  if (stat.size > MAX_BYTES) throw new BelgeError('Bu dosya çok büyük (40 MB üstü). Daha küçük bir dosya seçebilir misin?');
  const buf = await fs.readFile(file);
  let res;
  try {
    res = kind === 'pdf' ? await readPdf(buf) : kind === 'docx' ? await readDocx(buf) : { pages: [{ where: '', text: buf.toString('utf8') }], pageCount: 0 };
  } catch (e) {
    if (process.env.BELGE_DEBUG) console.error(e);
    if (/password/i.test(e?.name || e?.message || '')) throw new BelgeError('Bu PDF şifreli, açamıyorum.');
    throw new BelgeError('Bu dosyayı açamadım; bozuk ya da desteklenmeyen bir biçimde olabilir.');
  }
  let chars = 0;
  let cut = false;
  const chunks = [];
  for (const p of res.pages) {
    for (const c of split(p.text, p.where)) {
      if (chars + c.text.length > MAX_CHARS) { cut = true; break; }
      chars += c.text.length;
      chunks.push(c);
    }
  }
  if (chars < 20) {
    throw new BelgeError(kind === 'pdf'
      ? 'Bu PDF\'te okunabilir yazı bulamadım. Taranmış (fotoğraf gibi) bir belge olabilir; şimdilik sadece içinde yazı olan PDF\'leri okuyabiliyorum.'
      : 'Bu dosyada okunabilir yazı bulamadım.');
  }
  return { name: path.basename(file), kind, pageCount: res.pageCount, chunks, chars, cut };
}

const SUMMARY = /\b(ozet\w*|ozetle\w*|ne anlat\w*|neyi anlat\w*|konusu\w* ne|ana fikr\w*|ana fikir|genel olarak|kisaca anlat|ne hakkinda|neden bahsed\w*|summar\w*|what is (it|this) about)\b/;

// Soruyla en ilgili parçaları seçer (BM25). Özet isteniyorsa belgenin her yerinden eşit aralıklı parçalar.
function select(doc, question, budget = BUDGET) {
  const chunks = doc.chunks;
  if (!chunks.length) return { context: '', parts: [], summary: false };
  const summary = SUMMARY.test(norm(question));
  let picked;
  if (summary || doc.chars <= budget) {
    if (doc.chars <= budget) picked = chunks.map((_, i) => i);
    else {
      const n = Math.max(1, Math.floor(budget / CHUNK));
      picked = [...new Set(Array.from({ length: n }, (_, i) => Math.round((i * (chunks.length - 1)) / Math.max(1, n - 1))))];
    }
  } else {
    const q = [...new Set(tokens(question))];
    const docs = chunks.map((c) => tokens(c.text));
    const avg = docs.reduce((a, d) => a + d.length, 0) / docs.length || 1;
    const df = new Map();
    for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) || 0) + 1);
    const N = docs.length;
    const scores = docs.map((d, i) => {
      const tf = new Map();
      for (const w of d) tf.set(w, (tf.get(w) || 0) + 1);
      let s = 0;
      for (const w of q) {
        const f = tf.get(w);
        if (!f) continue;
        const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
        s += idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.length / avg))));
      }
      return { i, s };
    });
    const ranked = scores.filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    picked = ranked.length ? ranked.map((x) => x.i) : [0, 1, 2].filter((i) => i < chunks.length); // eşleşme yoksa başlangıç
    // Komşu parçayı da ekle: cevap çoğu zaman iki parçanın sınırındadır
    const top = picked[0];
    picked = [top, ...(top + 1 < chunks.length ? [top + 1] : []), ...picked.slice(1)];
    picked = [...new Set(picked)];
  }
  const parts = [];
  let used = 0;
  for (const i of picked) {
    const c = chunks[i];
    if (used + c.text.length > budget && parts.length) continue;
    parts.push(i);
    used += c.text.length;
    if (used >= budget) break;
  }
  parts.sort((a, b) => a - b);
  const context = parts.map((i) => (chunks[i].where ? `[${chunks[i].where}] ` : '') + chunks[i].text).join('\n\n');
  const where = [...new Set(parts.map((i) => chunks[i].where).filter(Boolean))];
  return { context, parts, where, summary, whole: doc.chars <= budget };
}

// Kullanıcı belgedeki bir görselden mi bahsediyor? (model resimleri göremez; uydurmasın)
const IMAGE_ASK = /\b(resim\w*|gorsel\w*|fotograf\w*|foto\w*|sekil(de|deki|e|i|ler\w*|den)?|sekil \d+|grafi[gk]\w*|diyagram\w*|sema(da|daki|ya|yi|lar\w*)?|harita(da|daki|ya|yi)?|cizim\w*|picture|image|figure|chart|graph|diagram)\b/;
const asksImage = (q) => IMAGE_ASK.test(norm(q));
const IMAGE_REPLY = '🖼️ Belgedeki resimleri, şekilleri ve grafikleri göremiyorum; sadece yazıları okuyabiliyorum. Resimde ne olduğunu bana yazarsan ya da belgedeki yazılarla ilgili bir şey sorarsan yardımcı olurum.';

module.exports = { IMAGE_REPLY, asksImage, load, select, tokens, split, BelgeError, TYPES, BUDGET };
