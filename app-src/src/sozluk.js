// İngilizce-Türkçe sözlük paketi: "apple ne demek", "kalemin İngilizcesi", "eat fiilinin 3. hali", "mouse çoğulu"
// sorularına internetsiz ve kesin cevap verir (model uydurmasın). Veri: sozluk.json (bkz. scripts/sozluk/).
// Kelimeler WikDict'ten (Vikisözlük), CC BY-SA (bkz. licenses/UCUNCU-TARAF.md).
const fs = require('fs');
const path = require('path');
const { NO_LOOKUP, PERSONAL_DATA, norm } = require('./web-lookup');

const NOT = '📖 Sözlük paketinden, internetsiz (WikDict, CC BY-SA).';
const cevap = (text) => ({ text, web: { note: NOT, sources: [] } });
const kucuk = (s) => String(s).toLocaleLowerCase('tr');

let V = null;
let EN = null; // küçük harfli İngilizce → asıl yazılış
let TR = null; // küçük harfli Türkçe → asıl yazılış
function yukle() {
  if (V) return true;
  try { V = JSON.parse(fs.readFileSync(path.join(__dirname, 'sozluk.json'), 'utf8')); } catch { return false; } // paket yoksa sohbet normal sürer
  EN = new Map(); TR = new Map();
  for (const w of Object.keys(V.en)) if (!EN.has(w.toLowerCase()) || w === w.toLowerCase()) EN.set(w.toLowerCase(), w);
  for (const w of Object.keys(V.tr)) if (!TR.has(kucuk(w)) || w === kucuk(w)) TR.set(kucuk(w), w);
  return true;
}

// Kelimenin aldığı eki at: "kalemin" → kalem, "elmanın" → elma, "apple'ın" → apple
const EKLER = ["'nın", "'nin", "'nun", "'nün", "'ın", "'in", "'un", "'ün", "'ı", "'i", "'u", "'ü", 'nın', 'nin', 'nun', 'nün', 'ın', 'in', 'un', 'ün'];
function kokler(w) {
  const x = kucuk(w).replace(/[’`]/g, "'");
  const out = [x];
  for (const e of EKLER) if (x.endsWith(e) && x.length - e.length >= 2) out.push(x.slice(0, -e.length));
  return [...new Set(out.flatMap((k) => [k, k.replace(/ğ$/, 'k'), k.replace(/b$/, 'p'), k.replace(/c$/, 'ç'), k.replace(/d$/, 't')]))];
}
const bulEN = (w) => { for (const k of kokler(w)) { const x = EN.get(k.replace(/'$/, '')); if (x) return x; } return null; };
const bulTR = (w) => { for (const k of kokler(w)) { const x = TR.get(k.replace(/'$/, '')); if (x) return x; } return null; };
const turkceMi = (w) => /[çğıöşüÇĞİÖŞÜ]/.test(w);

const SON = String.raw`\s*(ne(dir|ydi)?|nedir|nasıl (söylenir|denir|yazılır)|ne demek(tir)?|ne anlama gel\w*|olur|nasıl)?\s*[?.!]*$`;
const KELIME = String.raw`["'“‘]?([A-Za-zÇĞİÖŞÜçğıöşüâî][A-Za-zÇĞİÖŞÜçğıöşüâî'’ -]{0,28}?)["'”’]?`;
const KELIMESI = String.raw`(?:\s+(?:nın|nin|nun|nün|ın|in|un|ün))?(?:\s+(?:kelimesi(?:nin)?|sözcüğü(?:nün)?|fiili(?:nin)?|ismi(?:nin)?))?`;
const R_TURKCESI = new RegExp(`^${KELIME}${KELIMESI}\\s+(?:türkçe(?:si|de|ye)?|türkçe anlamı|anlamı)${SON}`, 'iu');
const R_NE_DEMEK = new RegExp(`^${KELIME}${KELIMESI}\\s+(?:ne demek(?:tir)?|ne anlama gel\\w*)(?:\\s+(?:ingilizcede|ingilizce))?\\s*[?.!]*$`, 'iu');
const R_INGILIZCEDE = new RegExp(`^ingilizcede\\s+${KELIME}\\s+(?:ne demek(?:tir)?|ne anlama gel\\w*)\\s*[?.!]*$`, 'iu');
const R_INGILIZCESI = new RegExp(`^${KELIME}${KELIMESI}\\s+(?:ingilizce(?:si|de)?|ingilizce karşılığı)${SON}`, 'iu');
const R_INGILIZCE_NE = new RegExp(`^ingilizcede\\s+${KELIME}\\s+(?:ne|nasıl)\\s*(?:denir|söylenir|demek)?\\s*[?.!]*$`, 'iu');
const R_FIIL = new RegExp(`^${KELIME}${KELIMESI}\\s+(?:(?:2\\.?|ikinci|3\\.?|üçüncü|2\\.? ve 3\\.?|ikinci ve üçüncü)\\s*hal(?:i|leri)|v2(?:\\s*(?:ve|,|\\/|-)?\\s*v3)?|v3|past simple|past participle|geçmiş (?:zaman )?(?:\\([^)]*\\)\\s*)?hali|düzensiz hali|halleri)(?:\\s+hal(?:i|leri))?(?:\\s*\\([^)]*\\))?${SON}`, 'iu');
const R_COGUL = new RegExp(`^${KELIME}${KELIMESI}\\s+(?:çoğulu|çoğul hali|plural)${SON}`, 'iu');
// Sıfatın karşılaştırma hâlleri: "good kelimesinin comparative hali", "big'in superlative hali"
const R_KARS = new RegExp(`^${KELIME}${KELIMESI}\\s+(?:comparative|superlative|karşılaştırma|üstünlük|en üstünlük)(?:\\s+(?:ve\\s+)?(?:superlative|üstünlük))?(?:\\s+(?:hali|halleri|derecesi|formu))?(?:\\s*\\([^)]*\\))?${SON}`, 'iu');
const KARS = { good: ['better', 'the best'], well: ['better', 'the best'], bad: ['worse', 'the worst'], far: ['farther / further', 'the farthest / the furthest'], many: ['more', 'the most'], much: ['more', 'the most'], little: ['less', 'the least'] };
const heceSay = (w) => (w.replace(/e$/, '').match(/[aeiouy]+/g) || []).length || 1;
function karsYap(w) {
  if (KARS[w]) return [...KARS[w], 'düzensiz sıfat, ezberlenir'];
  const h = heceSay(w);
  if (h === 1) {
    if (/e$/.test(w)) return [`${w}r`, `the ${w}st`, 'tek heceli ve -e ile bitiyor: -r / -st'];
    if (/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(w)) return [`${w}${w.at(-1)}er`, `the ${w}${w.at(-1)}est`, 'ünsüz + ünlü + ünsüz ile bitiyor: son harf ikilenir'];
    return [`${w}er`, `the ${w}est`, 'tek heceli: -er / -est'];
  }
  if (h === 2 && /[^aeiou]y$/.test(w)) return [`${w.slice(0, -1)}ier`, `the ${w.slice(0, -1)}iest`, 'ünsüz + y ile bitiyor: -ier / -iest'];
  return [`more ${w}`, `the most ${w}`, 'iki ve daha çok heceli: more / most (bazı iki heceli sıfatlar -er de alabilir: clever → cleverer)'];
}
const R_TEKIL =new RegExp(`^${KELIME}${KELIMESI}\\s+(?:tekili|tekil hali|singular)${SON}`, 'iu');

function enCevap(w) {
  const t = V.en[w];
  const satir = t.map(([tur, a]) => `${tur ? `*${tur}:* ` : ''}${a.join(', ')}`);
  const fiil = V.fiiller.find((f) => f[0] === w.toLowerCase());
  const duz = !fiil && V.duzenli.find((f) => f[0] === w.toLowerCase());
  const ek = fiil ? `\n\nDüzensiz fiil: ${fiil[0]} → ${fiil[1]} → ${fiil[2]}` : duz ? `\n\nDüzenli fiil: ${duz[0]} → ${duz[1]} → ${duz[2]}` : '';
  return cevap(satir.length === 1 ? `**${w}**: ${satir[0]}${ek}` : `**${w}**\n${satir.map((s) => `- ${s}`).join('\n')}${ek}`);
}
function trCevap(w) {
  const a = V.tr[w];
  return cevap(`**${w}** İngilizcede: ${a.join(', ')}`);
}
function cogulYap(w) {
  if (/(s|x|z|ch|sh)$/.test(w)) return `${w}es`;
  if (/[^aeiou]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  return `${w}s`;
}

function sozlukCevap(text) {
  const raw = String(text || '').trim().replace(/\s+/g, ' ').replace(/İ(?=[a-zçğıöşü])/g, 'i');
  if (!raw || raw.length > 90 || raw.includes('\n') || PERSONAL_DATA.test(raw) || NO_LOOKUP.test(norm(raw))) return null;
  if (/internetten|internette|vikipedi|google/i.test(raw)) return null; // özellikle internet istendi
  if (!/(türkçe|ingilizce|demek|anlam|hal(i|leri)\b|v2|v3|past|çoğul|tekil|plural|singular|comparative|superlative|karşılaştırma|üstünlük)/iu.test(raw)) return null;
  if (!yukle()) return null;
  // "Bunun İngilizcesi ne?": önceki mesaja bakıyor, kelime sorulmuyor (model ya da Vikisözlük cevaplasın)
  const ilk = kucuk(raw.replace(/^["'“‘]/, '')).split(/[\s'’]/)[0];
  if (/^(bu|şu|o|bunu|şunu|onu|bunun|şunun|onun|bunların|şunların|onların|bunlar|şunlar|onlar|ne|neyin|şey|şeyin|bunda|onda|benim|senin|cümlenin|cümlesinin|yukarıdakinin|sonuncunun|kanka|aga)$/.test(ilk)) return null;
  let m;
  // Düzensiz fiil: "eat fiilinin 3. hali", "go'nun 2. hali"
  if ((m = R_FIIL.exec(raw))) {
    const k = kokler(m[1]).map((x) => x.replace(/'$/, ''));
    const f = V.fiiller.find((x) => k.includes(x[0]) || k.some((y) => x[1].split(' / ').includes(y) || x[2].split(' / ').includes(y)));
    if (f) return cevap(`**${f[0]}** (${f[3]}) düzensiz bir fiildir:\n- 2. hâli (past simple): **${f[1]}**\n- 3. hâli (past participle): **${f[2]}**`);
    const d = V.duzenli.find((x) => k.includes(x[0]) || k.includes(x[1]));
    if (d) return cevap(`**${d[0]}** (${d[3]}) düzenli bir fiildir, sonuna -ed alır:\n- 2. hâli (past simple): **${d[1]}**\n- 3. hâli (past participle): **${d[2]}**`);
    const w = k.find((y) => /^[a-z]+$/.test(y) && V.en[EN.get(y)]?.some(([t]) => t === 'fiil'));
    if (w) { const ed = /e$/.test(w) ? `${w}d` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ied` : `${w}ed`; return cevap(`**${w}** düzenli bir fiildir, 2. ve 3. hâli genelde sonuna -ed eklenerek yapılır: **${ed}**`); }
    return null;
  }
  // Sıfatta karşılaştırma
  if ((m = R_KARS.exec(raw))) {
    const k = kokler(m[1]).map((x) => x.replace(/'$/, ''));
    const w = k.find((y) => KARS[y] || (/^[a-z]+$/.test(y) && V.en[EN.get(y)]?.some(([t]) => t === 'sıfat')));
    if (!w) return null;
    const [c, s, kural] = karsYap(w);
    const tr = V.en[EN.get(w)]?.find(([t]) => t === 'sıfat')?.[1][0];
    return cevap(`**${w}**${tr ? ` (${tr})` : ''}\n- Comparative (daha): **${c}**\n- Superlative (en): **${s}**\n\nKural: ${kural}.`);
  }
  // Çoğul ve tekil
  if ((m = R_COGUL.exec(raw) || R_TEKIL.exec(raw))) {
    const tekil = !!R_TEKIL.exec(raw);
    const k = kokler(m[1]).map((x) => x.replace(/'$/, ''));
    const c = V.cogullar.find((x) => k.includes(tekil ? x[1] : x[0]));
    if (c) return cevap(tekil ? `**${c[1]}** kelimesinin tekili **${c[0]}** (${c[2]}).` : `**${c[0]}** (${c[2]}) kelimesinin çoğulu **${c[1]}**. Bu düzensiz bir çoğuldur.`);
    const w = k.find((y) => /^[a-z]+$/.test(y) && V.en[EN.get(y)]);
    if (!w || tekil || turkceMi(m[1])) return null;
    return cevap(`**${w}** kelimesinin çoğulu **${cogulYap(w)}**.`);
  }
  // Türkçe → İngilizce: "kalemin İngilizcesi", "elma ingilizce ne", "İngilizcede masa nasıl denir"
  if ((m = R_INGILIZCESI.exec(raw) || R_INGILIZCE_NE.exec(raw))) {
    const w = bulTR(m[1]);
    if (w) return trCevap(w);
    if (!R_INGILIZCEDE.exec(raw)) return null;
  }
  // İngilizce → Türkçe: "'Apple' kelimesinin Türkçesi", "unfortunately ne demek", "İngilizcede light ne demek"
  const acik = R_TURKCESI.exec(raw) || R_INGILIZCEDE.exec(raw);
  m = acik || R_NE_DEMEK.exec(raw);
  if (!m || turkceMi(m[1])) return null;
  const w = bulEN(m[1]);
  if (!w) return null;
  // "ne demek" tek başına sorulduysa ve kelime Türkçe de olabiliyorsa Türkçe sözlüğe bırak ("kim", "bar");
  // İngilizcede çok daha yaygınsa ("nice", "set") İngilizce anlamını ver. ikiDil: [İngilizce sırası, Türkçe sırası]
  const ingilizceDiye = /ingilizce/iu.test(raw) || /["'“‘]/.test(raw.slice(0, 2));
  const iki = V.ikiDil?.[w.toLowerCase()];
  if (!acik && !ingilizceDiye && TR.has(kucuk(m[1])) && !(iki && iki[0] * 10 < iki[1])) return null;
  return enCevap(w);
}

module.exports = { sozlukCevap };
