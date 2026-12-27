// Ödev ve sınav modu (0.2).
// Ödev modu: model cevabı adım adım, öğretmen gibi açıklar; sonunda kısa bir alıştırma sorar.
// Sınav modu: çoktan seçmeli sorular. Soru bir kaynaktan (yüklenen belge ya da bilgi paketi) üretilir,
// doğru şık uygulamada saklanır ve cevabı uygulama kontrol eder (model "doğru" demek için uydurmaz).
// Küçük model doğru cevabı hep A'ya koyma eğiliminde: şıkların yeri karıştırılır.

const ODEV_HINT = 'Şu an ÖDEV MODUNDASIN: bir öğretmen gibi davran. Soruyu adım adım çöz; her adımda ne yaptığını ve neden yaptığını '
  + 'kısa, basit cümlelerle açıkla. Sonucu en sonda **Cevap:** diye ayrı bir satırda yaz. En sonda öğrencinin kendini deneyebileceği, '
  + 'benzer ama farklı sayılı ya da farklı örnekli tek bir alıştırma sorusu sor (cevabını yazma). Matematik işlemlerini düz yazıyla yaz (örnek: 3x = 15, x = 15 / 3 = 5); $ işareti ve LaTeX kullanma. Sohbet mesajlarına normal cevap ver.';

const QUIZ_SCHEMA = {
  type: 'object',
  properties: {
    soru: { type: 'string', minLength: 10, maxLength: 220 },
    dogru: { type: 'string', minLength: 1, maxLength: 90 },
    yanlislar: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 90 }, minItems: 3, maxItems: 3 },
    aciklama: { type: 'string', minLength: 10, maxLength: 300 },
  },
  required: ['soru', 'dogru', 'yanlislar', 'aciklama'],
};

const QUIZ_SYSTEM = 'Sen öğrenciler için çoktan seçmeli sınav sorusu hazırlayan bir öğretmensin. Sadece Türkçe yaz. '
  + 'Verilen metindeki bir bilgiyi soran TEK bir soru yaz. Doğru cevap metinde açıkça yazıyor olmalı. '
  + 'Üç yanlış şık da aynı türden ve inandırıcı olsun (örneğin doğru cevap bir yılsa yanlışlar da yıl olsun), ama kesinlikle yanlış olsun. '
  + 'Soru, metni görmeyen biri için de anlaşılır olsun: "bu", "şu", "bunlar" gibi metne gönderme yapan kelimeler kullanma, neyi sorduğunu adıyla yaz. Şıklar kısa olsun (en fazla birkaç kelime) ve dördü de aynı uzunlukta olsun. "Hepsi", "Hiçbiri" gibi şıklar yazma. Açıklamada doğru cevabın neden doğru olduğunu metne dayanarak bir-iki cümleyle söyle.';

function norm(s) {
  return String(s).toLocaleLowerCase('tr').replace(/i̇/g, 'i')
    .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c])
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// source: soru yazılacak metin; asked: daha önce sorulan sorular (tekrar etmesin)
// focus: sorunun dayanacağı cümle. Önceki sorular modele GÖSTERİLMEZ: küçük model "bunlardan farklı sor"
// denince tam o soruyu kopyalıyordu (2026-12-15 denemesi: 4 denemenin 4'ü aynı soru). Her soru başka bir cümleden.
function buildQuizRequest(source, focus = '', seed = Math.floor(Math.random() * 1e6)) {
  let user = `Metin:\n"""\n${String(source).slice(0, 2600)}\n"""\n`;
  user += focus ? `Soruyu özellikle şu bilgiyle ilgili hazırla: "${focus}"` : 'Bu metinden bir soru hazırla.';
  return {
    messages: [{ role: 'system', content: QUIZ_SYSTEM }, { role: 'user', content: user }],
    stream: false,
    max_tokens: 400,
    temperature: 0.5,
    seed,
    response_format: { type: 'json_object', schema: QUIZ_SCHEMA },
    // Gemma, JSON istenince düşünme kapalıyken bile düşünüp boş cevap dönüyordu (2026-12-21)
    thinking_budget_tokens: 0,
    chat_template_kwargs: { enable_thinking: false },
  };
}

function shuffle(a, rnd = Math.random) {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}

// Modelin JSON'unu kontrol eder. Dönüş: { soru, secenekler: [4], dogru: 0-3, aciklama } ya da null
// grounded: kaynak metin varsa doğru cevap metinde geçmeli (kelimelerinin çoğu); yoksa soru atılır
// Neden atıldı? (teşhis için: ders.lastReject, sıra numarası)
let lastReject = 0;
const no = (k) => { lastReject = k; return null; };
function parseQuiz(raw, source = '', asked = [], answers = []) {
  let q;
  try { q = JSON.parse(raw); } catch { return no(1); }
  const clean = (s) => String(s || '').replace(/^\s*[A-Da-d][).:-]\s+/, '').replace(/\s+/g, ' ').trim();
  const soru = clean(q.soru);
  const dogru = clean(q.dogru);
  const yanlislar = (Array.isArray(q.yanlislar) ? q.yanlislar : []).map(clean).filter(Boolean);
  const aciklama = clean(q.aciklama);
  if (NUM.test(dogru)) {
    const vals = [dogru, ...yanlislar].map((x) => norm(x).replace(/ /g, ''));
    const numsOf = [dogru, ...yanlislar].map((x) => Number((x.match(/[\d.,]+/) || [''])[0].replace(/\./g, '').replace(',', '.')));
    if (yanlislar.length !== 3 || new Set(vals).size !== 4 || new Set(numsOf).size !== 4) {
      const gen = numericOptions(dogru);
      if (gen) yanlislar.splice(0, yanlislar.length, ...gen);
    }
  }
  if (soru.length < 10 || !dogru || yanlislar.length !== 3 || !aciklama) return no(2);
  const CJK = /[\u3000-\u9fff\uff00-\uffef]/;
  if ([soru, dogru, ...yanlislar, aciklama].some((x) => CJK.test(x))) return no(3); // Çinceye kaymış
  if (dogru.length > 70) return no(4); // şık değil, metinden kopyalanmış uzun cümle
  const avg = yanlislar.reduce((x, y) => x + y.length, 0) / 3;
  if (dogru.length > avg * 2.2 + 10) return no(5); // doğru şık ötekilerden çok uzunsa cevap belli olur
  const all = [dogru, ...yanlislar].map(norm);
  if (new Set(all).size !== 4 || all.some((x) => !x)) return no(6); // aynı şık iki kez
  if (all.some((x) => /^(hepsi|hicbiri|hepsi dogru|hicbiri dogru|yukaridakilerin hepsi)$/.test(x))) return no(7);
  // Metni görmeden anlaşılmayan soru ("Bu tepkimeler ne zaman gerçekleşir?") — 4B testi, 2026-12-15
  if (/(^|[^\p{L}])(bu|şu|bunlar\p{L}*|şunlar\p{L}*|bunu|bunun|buna|bunda|bundan|onlar\p{L}*)(?=[^\p{L}]|$)/iu.test(soru.toLocaleLowerCase('tr'))) return no(8);
  // Şıklar birbirine çok yakın: "Melvin Calvinden / Melvin Calvin'den", "100 / 100,0"
  const bare = [dogru, ...yanlislar].map((x) => norm(x).replace(/ /g, ''));
  const nums = [dogru, ...yanlislar].map((x) => (/^[\d.,\s]+(\s*\p{L}{0,4})?$/u.test(x.trim()) ? Number(x.replace(/[^\d,]/g, '').replace(',', '.')) : NaN));
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    if (!Number.isNaN(nums[i]) && nums[i] === nums[j]) return no(9);
    const [a, b] = [bare[i], bare[j]];
    if (a.length >= 6 && b.length >= 6 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3) return no(10);
  }
  // Aynı bilgi başka sözlerle bir daha soruluyor ("Eski Köprü ne zaman yapıldı" / "ne tarihte inşa edilen köprü")
  if (answers.some((a) => norm(a) === norm(dogru))) return no(13);
  // Önceki sorulara çok benziyorsa (kelimelerinin çoğu aynı) atılır
  const words = (x) => new Set(norm(x).split(' ').filter((w) => w.length > 3).map((w) => w.slice(0, 5)));
  const ws = words(soru);
  if (asked.some((a) => { const wa = words(a); const common = [...ws].filter((w) => wa.has(w)).length; return common / Math.max(1, Math.min(ws.size, wa.size)) >= 0.6; })) return no(11);
  if (source) {
    const text = norm(source);
    const words = norm(dogru).split(' ').filter((w) => w.length >= 2);
    const hit = words.filter((w) => text.includes(w.slice(0, Math.max(3, Math.min(w.length, 5))))).length;
    if (!words.length || hit / words.length < 0.6) return no(12); // doğru cevap metinde yok: model uydurmuş olabilir
    // Metin "kloroplastlarında veya kromatoforlarında" derken biri doğru, öteki yanlış şık olamaz: iki doğru cevap çıkar (E2B ve 1. soru, 2026-12-21)
    const kok = (x) => norm(x).split(' ').filter((w) => w.length >= 4).map((w) => w.slice(0, 7));
    const yan = (x, y) => new RegExp(`\\b${x}[a-z]*(?: [a-z]+)? (?:veya|ya da|ve|ile) (?:[a-z]+ )?${y}`).test(text);
    if (!NUM.test(dogru) && yanlislar.some((w) => kok(dogru).some((x) => kok(w).some((y) => !kok(dogru).includes(y) && (yan(x, y) || yan(y, x)))))) return no(14);
    // Yanlış şıklardan biri metinde doğru cevap gibi geçiyorsa soru belirsiz olur; yine de sayısal şıklarda bunu tam bilemeyiz.
  }
  const secenekler = shuffle([dogru, ...yanlislar]);
  return { soru, secenekler, dogru: secenekler.indexOf(dogru), aciklama };
}

// Sınav için kaynak parçası seçer: belgenin henüz kullanılmamış, yeterince uzun bir parçası
function pickChunk(chunks, used = []) {
  const ok = chunks.map((c, i) => i).filter((i) => !used.includes(i) && chunks[i].text.length >= 200);
  // Kısa belgede (tek parça) bütün parçalar kullanılmış olabilir: aynı parçadan başka bir soru istenir
  // (önceki sorular modele "bunlardan farklı sor" diye verilir)
  const pool = ok.length ? ok : chunks.map((c, i) => i).filter((i) => !used.includes(i));
  if (!pool.length) return chunks.length ? Math.floor(Math.random() * chunks.length) : -1;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Metinden soru sorulabilecek cümleleri seçer (bilgi taşıyan, orta uzunlukta)
function sentences(text) {
  return String(text).split(/(?<=[.!?])\s+(?=[A-ZÇĞİÖŞÜ0-9"“])|\n+/).map((x) => x.trim()).filter((x) => x.length >= 40 && x.length <= 300 && /\p{L}{4,}/u.test(x));
}
// Daha önce sorulan sorularla en az kelime paylaşan cümle (aynı bilgiyi tekrar sormasın)
function pickFocus(text, asked = [], exclude = []) {
  const all = sentences(text);
  const list = all.filter((x) => x.length >= 40 && !exclude.includes(x));
  if (!list.length) return all.find((x) => !exclude.includes(x)) || all[0] || '';
  const askedWords = new Set(asked.flatMap((a) => norm(a).split(' ').filter((w) => w.length > 3).map((w) => w.slice(0, 5))));
  const scored = list.map((x) => ({ x, s: norm(x).split(' ').filter((w) => w.length > 3 && askedWords.has(w.slice(0, 5))).length + Math.random() }));
  scored.sort((a, b) => a.s - b.s);
  return scored[0].x;
}

// Odak cümlesi ve iki yanındaki cümle: modele bütün parça yerine bu kısa pencere verilir.
// 4B, uzun parçada odak ne olursa olsun hep aynı ilginç bilgiyi soruyordu (söğüt deneyi, 4 denemede 4 kez).
function focusWindow(text, focus) {
  const list = sentences(text);
  const i = list.indexOf(focus);
  if (i < 0) return text;
  let a = i, b = i;
  while ((list.slice(a, b + 1).join(' ').length < 350) && (a > 0 || b < list.length - 1)) { if (a > 0) a--; if (b < list.length - 1) b++; }
  return list.slice(a, b + 1).join(' ');
}

// Sayısal cevaplarda (yıl, miktar) model yanlış şıkları çoğu zaman bozuk yazıyor: doğru cevabı tekrar ediyor
// ya da 100 / 100,0 gibi aynı değeri veriyor. Böyle olunca yanlış şıklar kodla üretilir.
const NUM = /^(\D{0,12}?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\D{0,20})$/u;
function numericOptions(dogru) {
  const m = NUM.exec(dogru.trim());
  if (!m) return null;
  const [, pre, intPart, dec, post] = m;
  const grouped = intPart.includes('.');
  const n = Number(intPart.replace(/\./g, '') + (dec ? '.' + dec : ''));
  if (!Number.isFinite(n) || n === 0) return null;
  const fmt = (x) => {
    let [i, d] = (dec ? x.toFixed(dec.length) : String(Math.round(x))).split('.');
    if (grouped) i = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return pre + i + (d ? ',' + d : '') + post;
  };
  const year = !dec && n >= 1000 && n <= 2100 && !grouped;
  const steps = year ? [-12, -7, -5, -3, -2, -1, 1, 2, 3, 5, 7, 12].map((k) => n + k)
    : dec ? [-3, -2, -1, 1, 2, 3].map((k) => n + k * Math.pow(10, -dec.length) * Math.max(1, Math.round(n * Math.pow(10, dec.length) / 50)))
      : [0.5, 0.6, 0.75, 0.8, 1.2, 1.25, 1.5, 2].map((k) => { const step = n >= 100 ? Math.pow(10, String(Math.round(n)).length - 2) : 1; return Math.round((n * k) / step) * step; });
  const out = [...new Set(shuffle(steps).filter((x) => x > 0 && x !== n).map(fmt))].filter((x) => x !== dogru.trim());
  return out.length >= 3 ? out.slice(0, 3) : null;
}

// Öz kontrol: model kendi yazdığı soruyu, metne bakarak bir daha cevaplar (tek harf, sıcaklık 0).
// İşaretlenen doğru şıkla aynı cevabı bulamazsa soru atılır. 1.7B'nin "oksijen üretimi gerçekleşmez" gibi
// yanlış anahtarlı soruları böyle eleniyor (2026-12-15).
function buildCheckRequest(source, quiz) {
  const opts = quiz.secenekler.map((o, i) => `${'ABCD'[i]}) ${o}`).join('\n');
  return {
    messages: [
      { role: 'system', content: 'Verilen metne göre çoktan seçmeli soruyu cevapla. Sadece doğru şıkkın harfini yaz.' },
      { role: 'user', content: `Metin:\n"""\n${String(source).slice(0, 2600)}\n"""\nSoru: ${quiz.soru}\n${opts}\nCevap:` },
    ],
    stream: false, max_tokens: 2, temperature: 0,
    grammar: 'root ::= "A" | "B" | "C" | "D"',
    chat_template_kwargs: { enable_thinking: false },
  };
}
// Model adından boyutu (milyar parametre) çıkarır: "qwen3:1.7b" → 1.7
function modelSize(name) {
  const m = /(\d+(?:\.\d+)?)\s*b\b/i.exec(String(name));
  return m ? Number(m[1]) : 0;
}
const MIN_QUIZ_MODEL = 4;
// Gemma 4 E2B 4B'nin altında ama soruları Qwen3 4B'den iyi çıktı (9/11'e karşı 5/15 geçerli soru, 2026-12-21; Safa onayladı)
const QUIZ_OK = new Set(['gemma4:e2b']);
const canQuiz = (model) => QUIZ_OK.has(model) || modelSize(model) >= MIN_QUIZ_MODEL;

module.exports = { focusWindow, numericOptions, get lastReject() { return lastReject; }, buildCheckRequest, canQuiz, pickFocus, sentences, ODEV_HINT, buildQuizRequest, parseQuiz, pickChunk, shuffle, QUIZ_SCHEMA };
