// Türkiye bilgi paketi: il, ilçe, yöresel lezzet, dağ, göl, nehir, tarih ve edebiyat soruları internetsiz,
// doğrudan paketteki bilgiyle cevaplanır (model uydurmasın). Veri: turkiye.json (bkz. scripts/turkiye/).
// Metinler Türkçe Vikipedi'den, CC BY-SA 4.0 (bkz. licenses/UCUNCU-TARAF.md).
const fs = require('fs');
const path = require('path');
const { norm, NO_LOOKUP, PERSONAL_DATA } = require('./web-lookup');

const n = (x, d = 2) => Number(x).toLocaleString('tr-TR', { maximumFractionDigits: d });
const liste = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ve ${a.at(-1)}`);
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const tarihYaz = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); return m ? `${+m[3]} ${AYLAR[m[2] - 1]} ${m[1]}` : s; };

// Aynı adın farklı yazılışları tek biçime iner: "Fatih Sultan Mehmet Savaşı" = "… mehmed muharebesi"
const sade = (s) => norm(String(s).replace(/\([^)]*\)/g, ' ')).replace(/\b(meh|ah|mah)m[eu]t\b/g, (m) => m.slice(0, -1) + 'd')
  .replace(/\b(meydan|deniz) (muharebe|savas)/g, '$2').replace(/\bmuharebesi/g, 'savasi').replace(/\bmuharebeler/g, 'savaslar').replace(/\bmuharebe/g, 'savas').replace(/\bhz\b/g, '').replace(/\s+/g, ' ').trim();

// Kelimenin ek almış hâlinden olası kökleri: "ankaranin" → ankara, "irmagi" → irmak
const EK = /(?:lar|ler)?(?:i|u|si|su|yi|yu|ni|nu|in|un|nin|nun|a|e|ya|ye|na|ne|da|de|ta|te|nda|nde|dan|den|tan|ten|ndan|nden|daki|deki|taki|teki|ndaki|ndeki|dir|dur|tir|tur|la|le|yla|yle)$/;
function kokler(w) {
  const out = [w];
  for (let i = 1; i <= 6 && w.length - i >= 2; i++) {
    const bas = w.slice(0, -i);
    if (!EK.test(w.slice(-i)) || EK.exec(w.slice(-i)).index !== 0) continue;
    out.push(bas);
    if (/g$/.test(bas)) out.push(`${bas.slice(0, -1)}k`);
    if (/b$/.test(bas)) out.push(`${bas.slice(0, -1)}p`);
    if (/d$/.test(bas)) out.push(`${bas.slice(0, -1)}t`);
    if (/c$/.test(bas)) out.push(`${bas.slice(0, -1)}c`);
  }
  return out;
}
const EK_KELIME = new Set('nin nun in un i u yi yu ni nu si su a e ya ye na ne da de ta te nda nde dan den tan ten daki deki taki teki dir dur tir tur'.split(' '));

const eksiz = (t) => t.split(' ').filter((w) => !EK_KELIME.has(w)).join(' ') || t;

let V = null;
let D = null; // dizinler
function yukle() {
  if (V) return true;
  try { V = JSON.parse(fs.readFileSync(path.join(__dirname, 'turkiye.json'), 'utf8')); } catch { return false; } // paket yoksa sohbet normal sürer
  const dizin = (a, adlar) => { const m = new Map(); for (const x of a) for (const ad of [adlar(x)].flat()) { const k = eksiz(sade(ad)); if (k && !m.get(k)?.includes(x)) m.set(k, [...(m.get(k) || []), x]); } return m; };
  const geoAd = (x) => [x.ad, x.ad.replace(/ (Nehri|Irmağı|Çayı|Dağı|Dağları|Gölü)$/, (m) => (x.ad.split(' ').length > 1 && /Nehri|Irmağı/.test(m) ? '' : m)), ...(x.uzunluk || x.dokulur ? [`${x.ad.replace(/ (Nehri|Irmağı|Çayı)$/, '')} Nehri`, `${x.ad.replace(/ (Nehri|Irmağı|Çayı)$/, '')} Irmağı`] : []), ...(/dağı?$/i.test(x.ad) ? [] : x.rakim && !x.alan && !x.akar && !x.derinlik ? [`${x.ad} Dağı`] : [])];
  const madde = [...V.tarih, ...V.kisiler, ...V.yerler, ...V.kultur, ...V.cografya, ...V.siradaglar, ...V.yemekler];
  D = {
    il: dizin(V.iller, (x) => [x.ad, ...({ Şanlıurfa: ['Urfa'], Gaziantep: ['Antep'], Kahramanmaraş: ['Maraş'], Afyonkarahisar: ['Afyon'], Kocaeli: ['İzmit'], Sakarya: ['Adapazarı'], Hatay: ['Antakya'], Mersin: ['İçel'] }[x.ad] || [])]),
    ilce: dizin(V.ilceler.filter((x) => x.ad !== 'Merkez'), (x) => [x.ad, x.ad.replace(/^Karadeniz /, '')]),
    geo: dizin([...V.daglar.map((x) => ({ ...x, cins: 'dag' })), ...V.goller.map((x) => ({ ...x, cins: 'gol' })), ...V.nehirler.map((x) => ({ ...x, cins: 'nehir' }))], (x) => [...geoAd(x), ...(/^Cilo/.test(x.ad) ? ['Cilo Dağı', 'Uludoruk'] : [])]),
    eser: dizin(V.yazarlar.flatMap((y) => y.eserler.map((e) => ({ eser: e, yazar: y.ad }))), (x) => [x.eser, konu(sade(x.eser), false), konu(sade(x.eser))]),
    yazar: dizin(V.yazarlar, (x) => [x.ad, ...(x.ad.split(' ').length > 2 ? [x.ad.split(' ').slice(-1)[0]] : [])]),
    madde: dizin(madde, (x) => [x.ad, x.aranan, ...(/^İstanbul'un [Ff]ethi/.test(x.aranan) ? ['İstanbul fethedildi', 'İstanbul fethi'] : []), ...({ 'Lozan Antlaşması': ['Lozan'], 'Sevr Antlaşması': ['Sevr'], 'Montrö Boğazlar Sözleşmesi': ['Montrö', 'Montrö Sözleşmesi'], Kapadokya: ['Peribacaları', 'Peri bacaları'] }[x.aranan] || [])]),
    padisah: dizin(V.padisahlar, (x) => [x.ad, ...({ 'II. Mehmed': ['Fatih Sultan Mehmed', 'Fatih'], 'I. Süleyman': ['Kanuni Sultan Süleyman', 'Kanuni'], 'I. Selim': ['Yavuz Sultan Selim', 'Yavuz'], 'I. Bayezid': ['Yıldırım Bayezid'], 'I. Osman': ['Osman Bey', 'Osman Gazi'], Orhan: ['Orhan Bey', 'Orhan Gazi'], 'II. Osman': ['Genç Osman'] }[x.ad] || [])]),
  };
  return true;
}

// Soruda geçen en uzun adı bul (kelime dizileri; son kelime ek almış olabilir)
function bul(dizin, soru, enAz = 1) {
  const w = soru.split(' ');
  for (let len = Math.min(6, w.length); len >= enAz; len--) {
    for (let i = 0; i + len <= w.length; i++) {
      const bas = w.slice(i, i + len - 1);
      for (const k of kokler(w[i + len - 1])) { const x = dizin.get([...bas, k].join(' ')); if (x) return { kayit: x, ad: [...bas, k].join(' '), i, len }; }
    }
  }
  return null;
}

// Sorudan soru kelimelerini at, geriye konu kalsın; konu tam olarak bir ada eşit olmalı
const SORU = new Set(('kim kimdir kimdi kimin kime nedir neydi ne neresi neresidir nere nerede nerededir nerde nereye nerenin hangi hangisi hangisidir kac kacta kacinci zaman yil yilda yilinda tarihte tarihinde oldu olmustur yapildi yapilmistir kuruldu imzalandi dogdu oldu oldu basladi bitti ilan edildi gerceklesti acildi'
  + ' hakkinda bilgi ver verir misin anlat anlatir kisaca soyle biliyor musun bana lutfen peki acaba ya kanka tam olarak bulunur yer alir bulunuyor aliyor mi mu bir').split(' '));
const TUR = new Set(('yazdi yazmistir yazari yazar sairi eseri eserin eserinin eser romani romanini romaninin roman kitabi kitabini kitabinin kitap siiri siirini siir hikayesi hikayesini oyunu tiyatrosu destani adli isimli').split(' '));
const konu = (t, tur = true) => t.split(' ').filter((w) => !SORU.has(w) && !EK_KELIME.has(w) && !(tur && TUR.has(w))).join(' ');
function tam(dizin, t) {
  for (const k of [konu(t, false), konu(t)]) {
    if (!k) continue;
    const w = k.split(' '); const bas = w.slice(0, -1);
    for (const s of kokler(w.at(-1))) { const x = dizin.get([...bas, s].join(' ')); if (x) return x; }
  }
  return null;
}

const kaynak = (x) => (x ? [{ name: 'Vikipedi', title: x.ad, url: `https://tr.wikipedia.org/wiki/${encodeURIComponent(x.ad.replace(/ /g, '_'))}`, license: 'CC BY-SA 4.0' }] : []);
const NOT = '📦 Türkiye bilgi paketinden, internetsiz.';
const cevap = (text, x) => ({ text, web: { note: NOT + (x ? ' ' : ''), sources: kaynak(x) } });

const BOLGE = [['marmara', 'Marmara'], ['ege', 'Ege'], ['akdeniz', 'Akdeniz'], ['ic anadolu', 'İç Anadolu'], ['karadeniz', 'Karadeniz'], ['guneydogu anadolu', 'Güneydoğu Anadolu'], ['guney dogu anadolu', 'Güneydoğu Anadolu'], ['dogu anadolu', 'Doğu Anadolu']];
const bolgeBul = (t) => BOLGE.find(([k]) => new RegExp(`\\b${k}( bolge|\\w{0,3} |\\w{0,3}$)`).test(t))?.[1];
const SIRA = [['ilk|birinci|1', 1], ['ikinci|2', 2], ['ucuncu|3', 3], ['dorduncu|4', 4], ['besinci|5', 5], ['altinci|6', 6], ['yedinci|7', 7], ['sekizinci|8', 8], ['dokuzuncu|9', 9], ['onuncu|10', 10], ['on birinci|onbirinci|11', 11], ['on ikinci|onikinci|12', 12]];
const siraBul = (t) => SIRA.slice().reverse().find(([k]) => new RegExp(`\\b(${k})\\b`).test(t))?.[1];
const yerYaz = (x) => [x.il?.length ? `${liste(x.il)} ${x.il.length > 1 ? 'illerinde' : 'ilinde'}` : '', x.bolge?.length ? `${liste(x.bolge)} Bölgesi'nde` : ''].filter(Boolean).join(', ');
const BASKA = /\b(dunya\w*|avrupa\w*|asya\w*|afrika\w*|amerika\w*|avustralya\w*|fransa\w*|almanya\w*|rusya\w*|cin\w{0,4}|japonya\w*|italya\w*|ingiltere\w*|yunanistan\w*|ispanya\w*|misir\w{0,3}|hindistan\w*|gunes sistemi\w*)\b/;

// --- "En" soruları ---
// "en kalabalık 5 il", "nüfusu en yoğun 5 ili hangileri", "ilk 10 şehir": sıralı liste
// (Safa'nın denemesi 2026-12-22: Türkiye'nin toplam nüfusu söyleniyordu; "en kalabalık 3 şehri" → "5. en kalabalık il Antalya")
const SAYI = { iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 };
function ilkler(t, b) {
  const m = /\b(\d{1,2}|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on) (?:buyuk |kalabalik |tane )?(il|ili|ilini|iller\w*|sehir|sehri|sehrini|sehirler\w*|ilce|ilcesi|ilcesini|ilceler\w*)\b/.exec(t)
    || /\ben kalabalik (\d{1,2})( )(?!inci|uncu|sira|ulke|kita)\w+/.exec(t); // ses "5 ilini"yi "5 yılliğini" yazabiliyor
  if (!m || /\b(cok|az) ilce|\bdeprem|\bdag|\bgol|\bnehir/.test(t)) return null;
  const kac = SAYI[m[1]] || +m[1];
  if (kac < 2 || kac > 20) return null;
  const ilce = m[2].startsWith('ilce');
  const az = /\ben (az|kucuk|seyrek)\b/.test(t);
  const sik = /\bnufus yogunlugu\b/.test(t);
  const alan = !sik && !/kalabalik|nufus|yogun/.test(t);
  if (alan && !/\ben (buyuk|genis|kucuk)\b/.test(t)) return null;
  const deger = (x) => (sik ? x.nufus / x.alan : alan ? x.alan : x.nufus);
  const a = (ilce ? V.ilceler : V.iller).filter((x) => deger(x) > 0 && (!b || [x.bolge].flat().includes(b))).sort((p, q) => (az ? 1 : -1) * (deger(p) - deger(q))).slice(0, kac);
  if (a.length < kac) return null;
  const ne = sik ? `nüfus yoğunluğu en ${az ? 'düşük' : 'yüksek'}` : alan ? `yüz ölçümü en ${az ? 'küçük' : 'büyük'}` : `en ${az ? 'az nüfuslu' : 'kalabalık'}`;
  return cevap(`${b ? `${b} Bölgesi'nin` : 'Türkiye\'nin'} ${ne} ${kac} ${ilce ? 'ilçesi' : 'ili'}${alan ? '' : ' (2025)'}:\n\n${a.map((x, i) => `${i + 1}. **${x.ad}**${ilce ? ` (${x.il})` : ''}: ${n(deger(x))} ${sik ? 'kişi/km²' : alan ? 'km²' : 'kişi'}`).join('\n')}`);
}
function enler(t) {
  const m = /\ben (yuksek|buyuk|uzun|derin|kalabalik|kucuk|genis|cok nufus\w*|az nufus\w*|cok ilce\w*|az ilce\w*|yogun|fazla|seyrek|dusuk)\b/.exec(t);
  if (!m || BASKA.test(t)) return null;
  const b = bolgeBul(t);
  if (!b && !/\b(turkiye\w*|ulkemiz\w*|yurdumuz\w*)\b/.test(t)) return null;
  const ilk = ilkler(t, b);
  if (ilk) return ilk;
  if (/^(yogun|fazla|seyrek|dusuk)$/.test(m[1])) return null;
  const s = siraBul(t.slice(0, m.index + m[0].length + 10)) || 1;
  const kapsam = b ? `${b} Bölgesi'nin` : 'Türkiye\'nin';
  const sira = s > 1 ? `${s}. ` : '';
  const sec = (a) => a.filter((x) => !b || [x.bolge].flat().includes(b))[s - 1];
  const o = m[1];
  let x;
  if (/\b(dag\w*|zirve\w*|tepe\w*)\b/.test(t) && /yuksek|buyuk/.test(o)) return (x = sec(V.daglar)) && cevap(`${kapsam} ${sira}en yüksek dağı ${x.ad}: ${n(x.rakim)} metre${x.il?.length ? ` (${liste(x.il)})` : ''}. ⛰️`);
  if (/\b(gol\w*)\b/.test(t) && !/baraj/.test(t)) {
    const g = V.goller.filter((y) => !/Baraj/.test(y.tur || ''));
    if (o === 'derin') return (x = sec(g.filter((y) => y.derinlik).sort((p, q) => q.derinlik - p.derinlik))) && cevap(`${kapsam} ${sira}en derin gölü ${x.ad}: en derin yeri yaklaşık ${n(x.derinlik)} metre${x.il?.length ? ` (${liste(x.il)})` : ''}.`);
    if (!/buyuk|genis/.test(o)) return null;
    const tatli = /\btatli su/.test(t);
    if (tatli && !b && s === 1) x = g.find((y) => y.ad === 'Beyşehir Gölü'); else if (tatli) return null; else x = sec(g);
    return x && cevap(`${kapsam} ${sira}en büyük ${tatli ? 'tatlı su gölü' : 'doğal gölü'} ${x.ad}: yaklaşık ${n(x.alan)} km²${x.il?.length ? ` (${liste(x.il)})` : ''}. 🌊`);
  }
  if (/\b(nehir\w*|nehri\w*|akarsu\w*|irma[kg]\w*)\b/.test(t) && /uzun|buyuk/.test(o)) {
    if (b) return (x = sec(V.nehirler)) && cevap(`${b} Bölgesi'nden geçen ${sira}en uzun nehir ${x.ad}: Türkiye'deki uzunluğu ${n(x.uzunluk)} km.`);
    x = V.nehirler[s - 1];
    if (s === 1) return cevap('Türkiye\'nin en uzun nehri Kızılırmak: 1.355 km. Sivas\'tan doğar, Samsun\'un Bafra ilçesinden Karadeniz\'e dökülür. (Fırat toplamda daha uzundur, yaklaşık 2.800 km, ama Türkiye\'deki bölümü 1.263 km.)');
    return x && cevap(`Türkiye'nin ${sira}en uzun nehri ${x.ad}: Türkiye'deki uzunluğu ${n(x.uzunluk)} km.`);
  }
  if (/\bbaraj\w*/.test(t) && !b) {
    const a = V.barajlar.filter((y) => (o === 'yuksek' ? y.yukseklik : y.hacim)).sort((p, q) => (o === 'yuksek' ? q.yukseklik - p.yukseklik : q.hacim - p.hacim));
    x = a[s - 1];
    return x && cevap(o === 'yuksek' ? `Türkiye'nin ${sira}en yüksek barajı ${x.ad}: ${n(x.yukseklik)} metre (${x.il}).` : `Türkiye'nin ${sira}en büyük barajı ${x.ad} (${x.il}); su hacmi yaklaşık ${n(x.hacim / 1000, 1)} milyar m³.`);
  }
  const ilce = /\bilce(si|sidir|ler\w*)?\b/.test(t) && !/ilce say|cok ilce|az ilce/.test(t);
  if (!ilce && !/\b(il|ili|ilidir|iller\w*|sehir|sehri|sehridir|kent|kenti)\b/.test(t)) return null;
  const a = [...(ilce ? V.ilceler : V.iller)];
  const ad = ilce ? 'ilçesi' : 'ili'; const tam_ = (y) => (ilce ? `${y.ad} (${y.il})` : y.ad);
  if (/cok ilce|az ilce/.test(o) || /\ben (cok|az) ilce/.test(t)) return (x = sec(a.sort((p, q) => (/cok/.test(t) ? 1 : -1) * (q.ilceler.length - p.ilceler.length)))) && cevap(`${kapsam} en ${/cok/.test(t) ? 'çok' : 'az'} ilçesi olan ili ${x.ad}: ${x.ilceler.length} ilçe.`);
  const nufus = /kalabalik|nufus/.test(t);
  if (nufus) { const az = /\b(az|kucuk)\b/.test(o); x = sec(a.sort((p, q) => (az ? p.nufus - q.nufus : q.nufus - p.nufus))); return x && cevap(`${kapsam} ${sira}en ${az ? 'az nüfuslu' : 'kalabalık'} ${ad} ${tam_(x)}: ${n(x.nufus)} kişi (2025).`); }
  if (/buyuk|genis|kucuk/.test(o)) {
    const kucuk = o === 'kucuk'; x = sec(a.sort((p, q) => (kucuk ? p.alan - q.alan : q.alan - p.alan)));
    const kal = !kucuk && !ilce && !b && s === 1 ? ' Nüfusça en büyüğü ise İstanbul.' : '';
    return x && cevap(`Yüz ölçümüne göre ${kapsam} ${sira}en ${kucuk ? 'küçük' : 'büyük'} ${ad} ${tam_(x)}: ${n(x.alan)} km².${kal}`);
  }
  return null;
}

// --- İl ve ilçe ---
const MESHUR = /\b(meshur\w*|unlu\w*|populer|ne(yi|si)? yenir|neler yenir|yoresel|nesiyle|neyiyle|neyi (guzel|meshur))\b/;
function iller(t) {
  let m = /\b(\d{1,2}) (plaka\w*|nere\w*(nin)? plaka\w*|hangi (il|sehr)\w* plaka\w*)/.exec(t) || /\bplaka\w* (kodu )?(\d{1,2})\b/.exec(t);
  if (m) { const p = +(m[1] && /^\d+$/.test(m[1]) ? m[1] : m[2]); const x = V.iller.find((y) => y.plaka === p); if (x) return cevap(`${String(p).padStart(2, '0')} plaka ${x.ad} iline ait.`); }
  if (/\b(kac|toplam) (tane )?(il|sehir)( var| bulun|$)|\b(il|sehir) sayisi/.test(t) && /turkiye|ulkemiz/.test(t)) return cevap('Türkiye\'de 81 il ve 973 ilçe var.');
  if (/\b(kac|toplam) (tane )?ilce/.test(t) && /\bturkiye|ulkemiz/.test(t)) return cevap('Türkiye\'de 973 ilçe ve 81 il var.');
  if (/\bkac (tane )?(cografi )?bolge/.test(t) && /turkiye|ulkemiz/.test(t) || /turkiye\w*( nin)? (cografi )?bolgeleri/.test(t)) return cevap('Türkiye\'de 7 coğrafi bölge var: Marmara, Ege, Akdeniz, İç Anadolu, Karadeniz, Doğu Anadolu ve Güneydoğu Anadolu.');
  const b = bolgeBul(t);
  if (b && /\b(hangi|kac|neler|hangileri|say\w*|listele\w*)\b/.test(t) && /\b(il|iller\w*|sehir\w*|illeri)\b/.test(t) && !/\bhangi bolge/.test(t)) { const a = V.iller.filter((x) => x.bolge === b).map((x) => x.ad); return cevap(`${b} Bölgesi'nde ${a.length} il var: ${liste(a)}.`); }
  if (b && MESHUR.test(t) && !bul(D.il, t)) {
    const a = V.iller.filter((x) => x.bolge === b); const i = /\b(tatli)/.test(t) ? 1 : /\b(meyve|sebze|urun)/.test(t) ? 2 : /\byeme[kg]/.test(t) ? 0 : -1;
    return cevap(`${b} Bölgesi'nin ünlü ${['yemekleri', 'tatlı ve hamur işleri', 'ürünleri'][i] || 'lezzetleri'}:\n\n${a.filter((x) => (i < 0 ? true : x.meshur[i])).map((x) => `- **${x.ad}:** ${i < 0 ? x.meshur.filter(Boolean).map((y) => y.split(', ')[0]).join(', ') : x.meshur[i]}`).join('\n')}`);
  }

  // "Kadıköy hangi ilde?", "Ürgüp nerenin ilçesi?"
  const baglı = /\b(hangi (il|sehir|sehr|kent)\w*|nerenin ilce\w*|nereye bagli|hangi ile bagli)\b/.test(t);
  if (baglı && !/\b(plaka|meshur|unlu|yetis|ozgu)/.test(t)) {
    const x = tam(D.ilce, t.replace(/\b(il|ilde|iline|ile|ilin|ilinde|ilindedir|iller\w*|ilce\w*|sehir\w*|sehr\w*|kent\w*|bagli\w*|sinir\w*|icinde\w*)\b/g, ' ').replace(/\s+/g, ' ').trim());
    const ilAdi = x && V.iller.some((y) => y.ad === x[0].ad);
    if (x && !ilAdi) return x.length === 1 ? cevap(`${x[0].ad}, ${x[0].il} iline bağlı bir ilçe (${x[0].bolge} Bölgesi). Nüfusu ${n(x[0].nufus)} (2025).`) : cevap(`${x[0].ad} adında ${x.length} ilçe var: ${liste(x.map((y) => `${y.il} iline bağlı`))}.`);
  }
  const hit = bul(D.il, t);
  if (/\bhangi (cografi )?bolge/.test(t)) {
    const k = t.replace(/\b(cografi|bolge\w*|ili|ilce\w*|sehri|yer|alir|aliyor|bulun\w*)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const i = tam(D.il, k); if (i) return cevap(`${i[0].ad} ili ${i[0].bolge} Bölgesi'nde.`);
    const g = tam(D.geo, k); if (g) return cevap(g.map((x) => `${x.ad}, ${liste(x.bolge)} Bölgesi'nde${x.il?.length ? ` (${liste(x.il)})` : ''}.`).join('\n'));
    const d = tam(D.ilce, k); if (d) return cevap(d.map((x) => `${x.ad} (${x.il}) ${x.bolge} Bölgesi'nde.`).join('\n'));
    return null;
  }
  if (!hit) return null;
  const il = hit.kayit[0];
  const kalan = t.split(' ').filter((_, i) => i < hit.i || i >= hit.i + hit.len).join(' ');
  if (/\bilce(leri|lerini|si|ler)?\b/.test(kalan) && /\b(kac|neler|nelerdir|hangileri\w*|say\w*|yaz|listele\w*|nedir|soyle\w*|ilceleri|ilcelerini)\b/.test(kalan) && !/\ben \w+/.test(kalan)) return cevap(`${il.ad} ilinin ${il.ilceler.length} ilçesi var: ${liste(il.ilceler.map((x) => (x === il.ad ? `${x} (merkez)` : x)))}.`);
  if (/\b(nerede\w*|neresi\w*|nerde)\b/.test(kalan) && !konu(kalan).replace(/\b(ili|sehri|turkiye\w*)\b/g, '').trim()) return cevap(`${il.ad}, ${il.bolge} Bölgesi'nde bir il.${il.ad === 'Ankara' ? ' Türkiye\'nin başkenti.' : ''} ${il.ilceler.length} ilçesi var, nüfusu ${n(il.nufus)} (2025).`);
  if (/\bplaka\w*/.test(kalan)) return cevap(`${il.ad} ilinin plaka kodu ${String(il.plaka).padStart(2, '0')}.`);
  if (/\b(telefon|alan) kodu\b/.test(kalan)) return cevap(`${il.ad} ilinin telefon kodu ${il.ad === 'İstanbul' ? '212 (Avrupa yakası) ve 216 (Anadolu yakası)' : il.telefon}.`);
  if (/\bnufus\w*|\bkac kisi (yasiyor|yasar)/.test(kalan) && konu(kalan).split(' ').length <= 4 && !/\b(1[89]|20)\d\d\b/.test(kalan)) return cevap(`${il.ad} ilinin nüfusu ${n(il.nufus)} (2025).`);
  if (/\byuz ?olcum\w*|\bkac (km|kilometre)\w* ?kare/.test(kalan)) return cevap(`${il.ad} ilinin yüz ölçümü ${n(il.alan)} km².`);
  if (/\b(rakim\w*|denizden yuksekli\w*)/.test(kalan) && !bul(D.geo, t, 2)) return cevap(`${il.ad} il merkezinin rakımı yaklaşık ${n(il.rakim)} metre.`);
  if (MESHUR.test(kalan) && !/\b(kisi\w*|insan\w*|sanatci\w*|sarkici\w*|futbolcu\w*|yazar\w*|sair\w*|yer\w*|mekan\w*|tarihi|turistik|restoran\w*|lokanta\w*)\b/.test(kalan)) {
    const [y, ta, u] = il.meshur;
    if (/\btatli/.test(kalan) && ta) return cevap(`${il.ad} ilinin meşhur tatlıları ve hamur işleri: ${ta}. 😋`);
    if (/\b(meyve|sebze)/.test(kalan)) return cevap(`${il.ad} ilinin öne çıkan ürünleri: ${u}.`);
    if (/\byeme[kg]|yenir/.test(kalan) && y) return cevap(`${il.ad} ilinin meşhur yemekleri: ${y}.${ta ? ` Tatlı olarak: ${ta}.` : ''} 😋`);
    return cevap(`${il.ad} bunlarla meşhur:\n\n${[['Yemek', y], ['Tatlı ve hamur işi', ta], ['Ürün', u]].filter(([, x]) => x).map(([a, x]) => `- **${a}:** ${x}`).join('\n')}`);
  }
  return null;
}

// --- "Cağ kebabı nerenin?", "Kayısı hangi ilde yetişir?" ---
const URUN_SORU = /\b(nerenin|nereye (ait|ozgu)|hangi (il|sehir|sehr|yore|bolge)\w* (meshur|unlu|ait|ozgu|yeme\w*|tatli\w*|yoresel)|hangi (il|sehir|sehr|yore)\w*( \w+)? (meshur\w*|unlu\w*|ait\w*|ozgu\w*|yetis\w*|uretil\w*)|nerede (yetis\w*|meshur\w*|unlu\w*)|hangi (ilin|sehrin|yorenin)|en iyi nerede yetis\w*)\b/;
function urun(t) {
  if (!URUN_SORU.test(t) || /\bplaka|ilce|takim|futbol|uyruk|ulke/.test(t)) return null;
  const w = konu(t).split(' ').filter((x) => !/^(meshur\w*|unlu\w*|ait\w*|ozgu\w*|yore\w*|il|ili|ilin|ilde|ildedir|iline|ile|iller\w*|sehir\w*|sehr\w*|yetis\w*|uretil\w*|yemegi\w*|yemek|yemegidir|tatlisidir|cok|en|iyi|bizim|turkiye\w*)$/.test(x));
  if (!w.length || w.length > 4) return null;
  const kok = w.map((x) => x.slice(0, Math.max(4, Math.min(x.length - 1, 6))));
  const uyar = (ad) => { const a = sade(ad).split(' '); return kok.every((k, i) => a.some((y) => (w[i].length <= 4 ? kokler(y).includes(w[i]) : y.startsWith(k)))); };
  const oz = []; for (const il of V.iller) for (const m of il.meshur.join(', ').split(', ')) if (m && uyar(m)) oz.push({ il: il.ad, ad: m, tam: sade(m).split(' ').length === w.length });
  const yetis = /\b(yetis|uretil)/.test(t);
  const te = V.urunler.filter((x) => uyar(x.ad) && (!yetis || /Meyve|Sebze|yemiş|Tahıl|Bal/.test(x.grup))).sort((a, b) => a.ad.split(' / ')[0].split(' ').length - b.ad.split(' / ')[0].split(' ').length);
  const sayi = (il) => te.filter((x) => x.il === il).length;
  const bas = [...new Set((oz.some((x) => x.tam) ? oz.filter((x) => x.tam) : oz).map((x) => x.il))].sort((a, b) => sayi(b) - sayi(a));
  if (!bas.length && !te.length) return null;
  const cok = te.slice(0, 6).map((x) => `${x.ad.split(' / ')[0]} (${x.il})`);
  const tescil = te.length ? ` Tescilli olan${te.length > 1 ? 'lar' : ''}: ${cok.join(', ')}${te.length > 6 ? ` ve ${te.length - 6} ürün daha` : ''}.` : '';
  return cevap(bas.length ? `En çok ${liste(bas.slice(0, 5))} ${bas.length > 1 ? 'illeri' : 'ili'} ile bilinir.${tescil}` : tescil.trim());
}

// --- Dağ, göl, nehir ---
function cografya(t) {
  const h = bul(D.geo, t); if (!h) return null;
  const istek = t.split(' ').filter((_, i) => i < h.i || i >= h.i + h.len).join(' ');
  if (konu(istek).split(' ').filter((w) => w && !/^(metre\w*|km|kilometre\w*|yuksek\w*|uzun\w*|derin\w*|rakim\w*|kaynag\w*|dok\w*|dog\w*|deniz\w*|il|ilde|ilinde\w*|ili|iller\w*|sehir\w*|sehr\w*|alan\w*|buyuk\w*|yuz|olcum\w*|yuzolcum\w*|kol\w*|tur\w*|gol\w*|dag\w*|nehir\w*|nehri\w*|irma\w*|akarsu\w*|nereden|nerden|bulun\w*|kadar\w*|en|olus\w*|nasil|sinir\w*|icinde\w*|var|turkiye\w*|gec\w*|uzerinde\w*)$/.test(w)).length) return null;
  const a = h.kayit; const coklu = a.length > 1;
  const don = (f) => { const r = a.map((x) => [x, f(x)]).filter(([, y]) => y); if (!r.length) return null; return cevap(r.map(([x, y]) => (coklu ? `- ${x.ad}${x.il?.length ? ` (${liste(x.il)})` : ''}: ${y}` : y)).join('\n')); };
  if (/\b(dokul\w*|hangi denize)\b/.test(istek)) return don((x) => x.dokulur && `${x.ad}${x.dokulur.length > 1 ? ` önce ${x.dokulur[0]} ile birleşir, suları en son ${x.dokulur.at(-1)}'${/[ıi]$|z$/.test(x.dokulur.at(-1)) ? '' : ''}` : ''}`.replace(/'$/, '') + (x.dokulur.length > 1 ? ' sularına ulaşır.' : ` şuraya dökülür: ${x.dokulur[0]}.`));
  if (/\b(nereden|nerden|nerede|hangi ilden|hangi il\w*) dog\w*|\bkaynag\w*|\bdogdugu\b/.test(istek)) return don((x) => x.kaynak && `${x.ad} şuradan doğar: ${x.kaynak}.`);
  if (/\bderin\w*/.test(istek)) return don((x) => x.derinlik && `${x.ad} en derin yerinde yaklaşık ${n(x.derinlik)} metre.`);
  if (/\b(uzunlu\w*|kac (km|kilometre)\w*|ne kadar uzun)\b/.test(istek) && !/kare/.test(istek)) return don((x) => x.uzunluk && (x.toplam && x.toplam !== x.uzunluk ? `${x.ad} Türkiye'de ${n(x.uzunluk)} km, toplamda yaklaşık ${n(x.toplam)} km uzunluğunda.` : `${x.ad} ${n(x.uzunluk)} km uzunluğunda.`));
  if (/\b(kac metre\w*|yuksekli\w*|rakim\w*|ne kadar yuksek)\b/.test(istek)) return don((x) => x.rakim && (x.cins === 'dag' ? `${x.ad} ${n(x.rakim)} metre yüksekliğinde.` : `${x.ad} denizden ${n(x.rakim)} metre yüksekte.`));
  if (/\b(yuz ?olcum\w*|alani\w*|buyuklu\w*|kac (km|kilometre)\w* ?kare|ne kadar buyuk)\b/.test(istek)) return don((x) => x.alan && `${x.ad} yaklaşık ${n(x.alan)} km².`);
  if (/\bkollari\b/.test(istek)) return don((x) => x.kollar && `${x.ad} için başlıca kollar: ${liste(x.kollar)}.`);
  if (/\b(il|sehir|sehr|nere)\w* gec\w*/.test(istek)) return don((x) => x.il?.length && x.cins === 'nehir' && `${x.ad} şu ${x.il.length > 1 ? 'illerden' : 'ilden'} geçer: ${liste(x.il)}.`);
  if (/\b(nerede\w*|neresi\w*|nerde|hangi (il|sehir|sehr)\w*)\b/.test(istek)) {
    const r = don((x) => yerYaz(x) && `${x.ad} ${yerYaz(x)}.`);
    const d = D.ilce.get(h.ad); // aynı adda ilçe de varsa ikisini de söyle (Meriç, Kızılırmak)
    if (d) return cevap([r?.text, `${d[0].ad} adında ilçe de var: ${liste(d.map((x) => x.il))} iline bağlı.`].filter(Boolean).join('\n'));
    return r;
  }
  if (/\b(nedir|hakkinda|anlat\w*|nasil olus\w*|bilgi)\b/.test(istek)) { const x = a.find((y) => y.giris); return x && !coklu ? cevap(x.giris, x) : don((y) => y.giris); }
  return null;
}

// --- Edebiyat, devlet başkanları, devrimler, ilkler ---
function kultur(t) {
  if (/\b(kim (yazdi|yazmis\w*|yazar\w*)|yazari (kim\w*|nedir)|sairi (kim\w*)|kimin (eseri|romani|kitabi|siiri|oyunu|hikayesi|destani)\w*|kime ait\w*|hangi yazar\w*|hangi sair\w*)\b/.test(t)) {
    const x = tam(D.eser, t.replace(/\b(hangi|ait\w*|yazarin\w*|yazara|sairin\w*|eseridir|eserdir|romanidir|kitabidir|siiridir)\b/g, ' ').replace(/\s+/g, ' ').trim());
    if (x) return cevap(`"${x[0].eser}" adlı eserin yazarı ${x[0].yazar}. 📚`);
  }
  if (/\b(eserleri|kitaplari|romanlari|siirleri|hikayeleri)\b/.test(t) && /\b(neler\w*|nedir|hangileri\w*|say\w*|yaz|soyle\w*|eserleri)\b/.test(t)) {
    const x = tam(D.yazar, t.replace(/\b(eserleri\w*|kitaplari\w*|romanlari\w*|siirleri\w*|hikayeleri\w*|neler\w*|hangileri\w*|say\w*|yaz|soyle\w*|unlu|onemli|en|bilinen|baslica)\b/g, ' ').replace(/\s+/g, ' ').trim());
    if (x) return cevap(`${x[0].ad} eserlerinden bazıları: ${liste(x[0].eserler)}. 📚`);
  }
  const s = siraBul(t);
  if (/\bcumhurbaskan\w*/.test(t) && !BASKA.test(t) && /\bturkiye\w*|\bcumhuriyet\w*|ulkemiz/.test(t) && s && /\bkim/.test(t)) { const x = V.cumhurbaskanlari[s - 1]; if (x) return cevap(`Türkiye'nin ${s}. cumhurbaşkanı ${x.ad} (${x.bas} - ${x.son === 'Görevde' ? 'görevde' : x.son}).`); }
  if (/\bpadisah\w*/.test(t)) {
    if (/\bson\b/.test(t) && /\bosmanli/.test(t) && /\bkim/.test(t)) { const x = V.padisahlar.at(-1); return cevap(`Osmanlı'nın son padişahı ${x.ad} (Vahdettin): ${x.bas} - ${x.son}.`); }
    const no = /\b(\d{1,2})\b/.exec(t)?.[1];
    if (/\bosmanli/.test(t) && /\bkim/.test(t) && (no || s)) { const x = V.padisahlar.find((y) => y.sira === +(no || s)); if (x) return cevap(`${x.sira}. Osmanlı padişahı ${x.ad}${x.lakap ? ` (${x.lakap})` : ''}: ${x.bas} - ${x.son}.`); }
    if (/\bkacinci\b/.test(t)) { const x = tam(D.padisah, t.replace(/\b(osmanli|padisah\w*)\b/g, ' ').replace(/\s+/g, ' ').trim()); if (x) return cevap(`${x[0].ad}, Osmanlı Devleti'nin ${x.find((y) => y.sira)?.sira}. padişahı (${x.map((y) => `${y.bas} - ${y.son}`).join('; ')}).`); }
  }
  if (/\btahta\b/.test(t) && /\b(ne zaman|hangi yil\w*|kac yilinda)\b/.test(t)) { const x = tam(D.padisah, t.replace(/\b(tahta|cikti|cikmistir|gecti|gecmistir)\b/g, ' ').replace(/\s+/g, ' ').trim()); if (x) return cevap(x.length > 1 ? `${x[0].ad} iki kez tahta çıktı: ${liste(x.map((y) => y.bas))}.` : `${x[0].ad} tahta şu tarihte çıktı: ${x[0].bas}.`); }
  if (/\b(ne zaman|hangi yil\w*|hangi tarih\w*|kac yilinda)\b/.test(t)) {
    if (/\b(ataturk|mustafa kemal)/.test(t) && /\bsamsun\w*/.test(t) && /\b(cik|ayak bas|git|var)/.test(t)) return cevap('Mustafa Kemal Atatürk 19 Mayıs 1919\'da Samsun\'a çıktı. 19 Mayıs bugün Atatürk\'ü Anma, Gençlik ve Spor Bayramı olarak kutlanır.');
    const k = konu(t).split(' ').filter((w) => !/^(kabul|edil\w*|kaldiril\w*|cikar\w*|yapil\w*)$/.test(w));
    if (k.length >= 1) {
      const x = V.devrimler.filter((d) => /^\d{4}-/.test(d.tarih)).find((d) => { const a = sade(d.ad).replace(/\bhilafetin\b/, 'halifeligin hilafetin').split(' '); const cekirdek = a.filter((w) => !/^(ve|ne|iliskin|kanunun|kabulu|kaldirilmasi|kurulmasi|acilmasi|ilani|nun|nin|n|i)$/.test(w)); return k.every((w) => a.some((y) => y.slice(0, 5) === w.slice(0, 5))) && cekirdek.slice(0, 1).every((y) => k.some((w) => y.slice(0, 5) === w.slice(0, 5)) || /halife/.test(y)); });
      if (x && (k.length > 1 || /kaldir|ilan|kabul|devrim|kanun/.test(t))) return cevap(`${x.ad}: ${tarihYaz(x.tarih)}.`);
      const g = V.bayramlar.find((y) => /^\d/.test(y[0]) && k.every((w) => sade(y[1]).split(' ').some((z) => z.slice(0, 5) === w.slice(0, 5))) && k.length >= Math.min(2, sade(y[1]).split(' ').length));
      if (g) return cevap(`${g[1]}: ${g[0]}. (${g[2]})`);
    }
  }
  if (/\bilk\b/.test(t) && !BASKA.test(t) && /\b(hangi\w*|kim\w*|nedir|ne)\b/.test(t)) {
    const k = konu(t.replace(/\b(turk|turkiye\w*|edebiyat\w*|tarihin\w*|tarihimiz\w*|osmanli\w*|cumhuriyet\w*)\b/g, ' ').replace(/\s+/g, ' ').trim(), false).split(' ').filter((w) => w !== 'ilk');
    const x = k.length && V.ilkler.filter(([ad]) => /^(ilk|nobel|bilim|uzaya|turkiye|cumhuriyetin)/i.test(sade(ad))).find(([ad]) => { const a = sade(ad).split(' ').filter((w) => !/^(ilk|turk|turkce|nin|in|un|turkiye|cumhuriyetin|dalinda|bir|ve|olan|alan|giden|denemesi)$/.test(w)); const soru = k.filter((w) => !/^(alan|giden|turk|turkce|odulu\w*|olarak|yazilan|kabul|edilen)$/.test(w)); return a.length && soru.length === a.length && a.every((w) => soru.some((y) => y.slice(0, 5) === w.slice(0, 5))); });
    if (x) return cevap(`${x[0]}: ${x[1]}.`);
  }
  if (/\bkomsu\w*/.test(t) && /\bturkiye/.test(t) && /\b(kac|hangi\w*|neler\w*|kim\w*|say\w*)\b/.test(t)) return cevap(`Türkiye'nin 8 kara komşusu var: ${liste(V.komsular.map((x) => x[0]))}. En uzun sınır Suriye ile (${V.komsular[0][1]} km).`);
  if (/\bturkiye\w*( nin)? (en uzun|en kisa) (kara )?sinir/.test(t)) return cevap(/kisa/.test(t) ? 'Türkiye\'nin en kısa kara sınırı Azerbaycan (Nahçıvan) ile: 18 km.' : 'Türkiye\'nin en uzun kara sınırı Suriye ile: 911 km.');
  return null;
}

// --- "X nedir / kimdir / ne zaman oldu?" : maddenin kendi yazısı ---
function maddeler(t) {
  const zaman = /\b(ne zaman|hangi yil\w*|hangi tarih\w*|kac yilinda)\b/.test(t);
  const tanim = /\b(nedir|kimdir|kimdi|neydi|hakkinda|kim|nerede\w*|neresi\w*|anlat\w*|hangi ilde\w*|hangi sehirde\w*)\b/.test(t);
  if (!zaman && !tanim) return null;
  const x = tam(D.madde, t.replace(/\b(yapil\w*|imzalan\w*|gercekles\w*|kazan\w*|ilde\w*|sehirde\w*)\b/g, ' ').replace(/\s+/g, ' ').trim())?.[0];
  if (!x) return null;
  const c = x.giris.split(/(?<=[a-zçğıöşü)'’"]{2}[.!?]) (?=[A-ZÇĞİÖŞÜ0-9"])/);
  if (zaman) { // içinde yıl geçen cümle yoksa cevap burada değildir
    if (/\b(dogdu|oldu|olmus\w*|dogmus\w*)\b/.test(t) && V.kisiler.includes(x)) return /\(.*\d{3,4}.*\)/.test(c[0]) ? cevap(c[0], x) : null;
    const y = c.find((s) => /\b\d{3,4}\b/.test(s)); return y ? cevap(y, x) : null;
  }
  return cevap(c.slice(0, 3).join(' '), x);
}

const YAZMA = /\b(yaz|yazar misin|yazsana|(hikaye|masal)\w* anlat\w*|cevir\w*|ingilizce\w*|kod (yaz\w*|ornegi)|kodla\w*|python|html|kompozisyon|senaryo\w*|slogan\w*|siir yaz\w*|tarifi?|nasil yapilir|hava(si|da|lar)?|kac derece|mac(i|in|ta|lar|lari)?|otobus|bilet\w*|ucak\w*|deprem\w*)\b/;
// Dönüş: null ya da { text, web } (hazır cevap)
// Devam sorusu: "Ankara hakkında konuşalım" → "Nüfusu ne kadar?" Özne yoksa önceki mesajdaki il, dağ, göl ya da nehir alınır.
const DEVAM = /^(peki |ya )*(nufusu|plakasi|plaka kodu|ilceleri|kac ilcesi|yuz ?olcumu|telefon kodu|nesi meshur|neyi meshur|hangi bolgede|uzunlugu|derinligi|yuksekligi|kac metre|nereye dokul\w*|hangi denize dokul\w*|nereden dog\w*|hangi illerden gec\w*|rakimi|meshur (yemek|tatli)\w*)\b/;
function turkiyeCevap(text, onceki) {
  const r = tekCevap(text);
  if (r || !onceki || String(onceki).length > 160 || !DEVAM.test(sade(String(text || '')))) return r;
  if (!yukle()) return null;
  const o = sade(String(onceki)); const h = bul(D.geo, o, 2) || bul(D.il, o) || bul(D.geo, o);
  return h ? tekCevap(`${h.kayit[0].ad} ${String(text).replace(/^\s*(peki|ya)[\s,]+/i, '')}`) : null;
}

function tekCevap(text) {
  const raw = String(text || '').trim();
  if (!raw || raw.length > 160 || raw.includes('\n') || PERSONAL_DATA.test(raw)) return null;
  const t = sade(raw.replace(/\b(\d{1,2})\.(?=\s*(il|şeh|ilçe))/gi, '$1 sırada')); // "5. ili" sıra, "5 ili" liste
  if (!t || NO_LOOKUP.test(t) || YAZMA.test(t.replace(/\byaz(ari|ar|ar(i|in))\b/g, ' '))) return null;
  if (/internetten|internette|vikipedi|google/.test(t)) return null; // özellikle internet istendi
  if (/^(peki )?(turkiye\w*|ulkemiz\w*)( (nin|cumhuriyeti\w*))* baskenti( (neresi(dir)?|nere|neresiydi|hangi (sehir|il)(dir)?|nedir|ne|ankara mi(dir)?|istanbul mu(dur)?))?$/.test(t)) return cevap("Türkiye'nin başkenti Ankara. 🇹🇷 Ankara 13 Ekim 1923'te başkent oldu.");
  if (!yukle()) return null;
  for (const f of [enler, kultur, urun, cografya, iller, maddeler]) { const r = f(t); if (r) return r; }
  return null;
}

module.exports = { turkiyeCevap };
