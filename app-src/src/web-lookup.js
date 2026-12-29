// İnternetten bilgi bakma (sadece kullanıcı izin verirse).
//
// Nasıl çalışır:
//   1) planLookup(messages): son mesaja bakıp hangi açık kaynağa ne sorulacağına karar verir. İnternete GİTMEZ.
//      Dönen plan.query, dışarıya gönderilecek şeydir ve izin kartında kullanıcıya aynen gösterilir.
//   2) Kullanıcı izin verirse runLookup(plan) kaynağa gider.
//        { text }    → cevap doğrudan veriden yazılır, modele sorulmaz (kur, hava, tatil: model sayıları bozuyordu)
//        { context } → bulunan yazı modele verilir, model sadece ona bakarak cevaplar
//        { notFound }→ kaynakta yok
//
// Mesajın tamamı hiçbir zaman gönderilmez; sadece konu ("Malazgirt Savaşı") ya da koordinat gider.
//
// Kaynaklar (şartları 2026-12-06'da okundu; hepsi ücretli üründe de kullanılabiliyor, ayrıntı: licenses/UCUNCU-TARAF.md).
// Bilerek KOYULMAYANLAR: TCMB ve AFAD (ticari kullanım için yazılı izin gerekiyor olabilir),
// MusicBrainz ve Open-Meteo (ücretsiz hâli ticari olmayan kullanım için).
const CITIES = require('./sehirler.json');
const { version } = require('../package.json');

// Wikimedia ve MET Norway, isteği hangi programın yaptığını ve iletişim adresini görmek istiyor
// (yoksa engelliyorlar). Kullanıcıyla ilgili hiçbir bilgi içermez.
const USER_AGENT = process.env.GAAI_UA || `GoldenAgeAI/${version} (https://github.com/goldenage-interactive/goldenage-ai)`;

const SOURCES = {
  vikipedi: { name: 'Vikipedi', what: 'genel bilgi, tarih, kişiler, yerler', license: 'CC BY-SA 4.0' },
  vikisozluk: { name: 'Vikisözlük', what: 'kelime anlamları', license: 'CC BY-SA 4.0' },
  vikisoz: { name: 'Vikisöz', what: 'ünlü sözler', license: 'CC BY-SA 4.0' },
  vikigezgin: { name: 'Vikigezgin', what: 'gezi bilgisi', license: 'CC BY-SA 4.0' },
  frankfurter: { name: 'Frankfurter', what: 'döviz ve altın kurları', license: '' },
  metno: { name: 'MET Norway', what: 'hava durumu, gün doğumu ve batımı', license: 'CC BY 4.0' },
  nager: { name: 'Nager.Holidays', what: 'resmî tatiller', license: '' },
  usgs: { name: 'USGS', what: 'son depremler', license: 'kamu malı' },
  openlibrary: { name: 'Open Library', what: 'kitaplar', license: '' },
  worldbank: { name: 'Dünya Bankası', what: 'nüfus, enflasyon, gelir', license: 'CC BY 4.0' },
  pypi: { name: 'PyPI', what: 'Python paketleri', license: '' },
  npm: { name: 'npm', what: 'JavaScript paketleri', license: '' },
  tvmaze: { name: 'TVmaze', what: 'dizilerin bölümleri ve yayın tarihleri', license: 'CC BY-SA 4.0' },
  osm: { name: '© OpenStreetMap katkıda bulunanlar', what: 'yerlerin adresi', license: 'ODbL' },
  gamerpower: { name: 'GamerPower', what: 'bedava dağıtılan oyunlar', license: '' },
  osrm: { name: 'OSRM, © OpenStreetMap katkıda bulunanlar', what: 'şehirler arası yol', license: 'ODbL' },
  ibb: { name: 'İBB Açık Veri', what: 'İSPARK otoparkları ve İstanbul trafiği', license: 'CC BY 4.0' },
  emsc: { name: 'EMSC', what: 'son depremler', license: 'CC BY 4.0' },
  overpass: { name: '© OpenStreetMap katkıda bulunanlar', what: 'bir yerdeki kütüphane, müze, hastane gibi yerler', license: 'ODbL' },
  coinlore: { name: 'CoinLore', what: 'kripto para fiyatları', license: '' },
  rdap: { name: 'RDAP (alan adı kaydı)', what: 'bir sitenin adresinin ne zaman alındığı', license: '' },
  owid: { name: 'Our World in Data', what: 'elektrik kaynakları, karbon salımı, elektrikli arabalar', license: 'CC BY 4.0' },
  off: { name: 'Open Food Facts', what: 'paketli ürünlerin kalorisi ve içindekiler', license: 'ODbL' },
};

// Uygulama sadece bu adreslere gidebilir ve sadece bunların sayfaları tarayıcıda açılabilir
const HOSTS = new Set([
  'tr.wikipedia.org', 'en.wikipedia.org', 'tr.wiktionary.org', 'tr.wikiquote.org', 'tr.wikivoyage.org',
  'api.frankfurter.dev', 'frankfurter.dev', 'api.met.no', 'www.met.no', 'nagerholidays.com',
  'earthquake.usgs.gov', 'openlibrary.org', 'api.worldbank.org', 'data.worldbank.org',
  'pypi.org', 'registry.npmjs.org', 'www.npmjs.com',
  'api.tvmaze.com', 'www.tvmaze.com', 'nominatim.openstreetmap.org', 'www.openstreetmap.org', 'search.openfoodfacts.org', 'world.openfoodfacts.org',
  'www.gamerpower.com', 'routing.openstreetmap.de', 'api.ibb.gov.tr', 'data.ibb.gov.tr', 'www.seismicportal.eu',
  'overpass-api.de', 'api.coinlore.net', 'www.coinlore.com', 'ourworldindata.org',
  'rdap.verisign.com', 'rdap.publicinterestregistry.org', 'pubapi.registry.google', 'rdap.centralnic.com', 'rdap.gmoregistry.net', 'rdap.identitydigital.services', 'rdap.radix.host', 'rdap.nic.club', 'rdap.zdnsgtld.com',
]);
function isAllowedUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && HOSTS.has(u.hostname) && !u.port && !u.username;
  } catch { return false; }
}

// ---------- Yazı yardımcıları ----------

const lower = (s) => String(s).toLocaleLowerCase('tr').replace(/i̇/g, 'i');
const MAP = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const norm = (s) => lower(s).replace(/[çğıöşüâîû]/g, (c) => MAP[c]).replace(/['’`]/g, ' ').replace(/([iu]yo)(lar)?\b/g, '$1r$2').replace(/([iu]yo)m\b/g, '$1rum')
  .replace(/[^a-z0-9+\s]+/g, ' ').replace(/\s+/g, ' ').trim();
const num = (n, digits = 2) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: digits });
const money = (n) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 6 : 2 });
const dayText = (d, opts = {}) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', ...opts });
const dateOnly = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const cap = (s) => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);

// Metni cümle sınırında kısalt
function cutAtSentence(text, max) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const end = Math.max(...['. ', '! ', '? '].map((x) => head.lastIndexOf(x)));
  return end > max * 0.4 ? head.slice(0, end + 1) : head.replace(/\s+\S*$/, '') + '…';
}

// ---------- Ağ ----------

class LookupError extends Error {}
const cache = new Map(); // adres → { at, data }: aynı şey 15 dakika içinde tekrar sorulmaz (kaynaklar da bunu istiyor)
const CACHE_MS = 15 * 60 * 1000;

async function getJson(url, { fetch, signal }, tur = 'json') {
  if (!isAllowedUrl(url)) throw new LookupError('izin verilmeyen adres');
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const timeout = AbortSignal.timeout(10000);
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: tur === 'text' ? 'text/csv' : 'application/json, application/rdap+json' },
    redirect: 'error', // başka bir siteye yönlendirilirsek gitme
    credentials: 'omit', // çerez gönderme
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (res.status === 404) return null;
  if (res.status === 429) throw new LookupError('kaynak şu an çok yoğun');
  if (!res.ok) throw new LookupError(`kaynak cevap vermedi (${res.status})`);
  const data = await res[tur]();
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  cache.set(url, { at: Date.now(), data });
  return data;
}

const getText = (url, io) => getJson(url, io, 'text');
const wikiUrl = (host, params) => `https://${host}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`;
const pageUrl = (host, title) => `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
const source = (id, url, title) => ({ name: SOURCES[id].name, license: SOURCES[id].license, url, title: title || '' });

// ---------- Şehirler ----------

const CITY_EXACT = new Map();
const CITY_NORM = new Map();
for (const c of [...CITIES, ['Lefkoşa', 35.17, 33.36, 'Kıbrıs'], ['Girne', 35.34, 33.32, 'Kıbrıs'], ['Gazimağusa', 35.12, 33.94, 'Kıbrıs']]) {
  if (!CITY_EXACT.has(lower(c[0]))) CITY_EXACT.set(lower(c[0]), c);
  if (!CITY_NORM.has(norm(c[0]))) CITY_NORM.set(norm(c[0]), c);
}
for (const [short, full] of [['urfa', 'sanliurfa'], ['antep', 'gaziantep'], ['maras', 'kahramanmaras'], ['afyon', 'afyonkarahisar'], ['adapazari', 'sakarya']]) {
  if (!CITY_NORM.has(short) && CITY_NORM.has(full)) CITY_NORM.set(short, CITY_NORM.get(full));
}
// Günlük kelimeyle aynı yazılan yer adları: sadece "Çay'da" gibi büyük harf + kesme işaretiyle yazılırsa sayılır
const COMMON_WORDS = new Set(('yas cay arac olur orta tut of han sur cal can nice kas ula ulas eski kale bor cat tire vize kose kosk kure soma pazar merkez '
  + 'aksu bala cine emet guce sari kira tabu mesa kina kota duma aba fas sam agri yeni gun hava bugun yarin saat kac derece nasil durumu sehir dunya '
  + 'soguk sicak yagmur kar ruzgar gol deniz dere guzel yayla selim hani sason saray kemer demir tas kurtalan gerze derik ova ada besiri golbasi bahce cicek havza '
  + 'perm nara asan gaya tula lipa divo bata coro reno hail wau ife jos ica sumi yao bago mito bune').split(' '));
const CASE_END = /(nin|nun|daki|deki|taki|teki|dan|den|tan|ten|da|de|ta|te|in|un|ya|ye|a|e|i|u)$/;

// "İstanbul'un Fatih ilçesinde", "Ankara Çankaya": il ve ilçe birlikte yazıldıysa ilçe
function findPlace(text) {
  const il = findCity(text);
  if (!il) return null;
  const rest = String(text).replace(/[.,!?;:()"]/g, ' ').split(/\s+/).filter(Boolean).filter((w) => !norm(w).startsWith(norm(il[0])));
  for (const w of rest) {
    const c = /^[A-ZÇĞİÖŞÜ]/.test(w) && findCity(w.split(/['’]/)[0]);
    if (c && c !== il && Math.abs(c[1] - il[1]) < 1.5 && Math.abs(c[2] - il[2]) < 1.5) return c;
  }
  return il;
}
function findCity(text) {
  const words = String(text).replace(/[.,!?;:()"]/g, ' ').split(/\s+/).filter(Boolean);
  for (let size = 3; size >= 1; size--) {
    for (let i = 0; i + size <= words.length; i++) {
      const raw = words.slice(i, i + size).join(' ');
      const [base, suffix] = raw.split(/['’]/);
      const n = norm(base);
      if (!n) continue;
      const strong = suffix !== undefined && /^[A-ZÇĞİÖŞÜ]/.test(base);
      const found = CITY_EXACT.get(lower(base)) || CITY_NORM.get(n);
      if (found && (strong || !COMMON_WORDS.has(n))) return found;
      if (suffix !== undefined || n.length < 5) continue;
      // Kesme işaretsiz yazım: "ankarada", "izmirin"
      const stem = n.replace(CASE_END, '');
      if (stem !== n && stem.length >= 3 && !COMMON_WORDS.has(stem) && CITY_NORM.has(stem)) return CITY_NORM.get(stem);
    }
  }
  return null;
}

// ---------- Ülkeler ----------

const COUNTRY = new Map();
{
  const codes = ('AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ '
    + 'ER EE ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KR KW KG LA LV LB LS LR LY LI LT LU MG MW MY MV ML MT MR MU MX MD MC MN '
    + 'ME MA MZ MM NA NP NL NZ NI NE NG KP MK NO OM PK PA PG PY PE PH PL PT QA RO RU RW SA SN RS SC SL SG SK SI SO ZA SS ES LK SD SE CH SY TJ TZ TH TL TG TN TR TM UG UA AE GB US UY UZ VE VN YE ZM ZW XK').split(' ');
  const names = new Intl.DisplayNames(['tr'], { type: 'region' });
  for (const c of codes) COUNTRY.set(norm(names.of(c)), { code: c, name: names.of(c) });
  const extra = { abd: 'US', amerika: 'US', ingiltere: 'GB', turkiye: 'TR', rusya: 'RU', cin: 'CN', 'guney kore': 'KR', 'kuzey kore': 'KP', cekya: 'CZ', hollanda: 'NL' };
  for (const [k, c] of Object.entries(extra)) COUNTRY.set(k, { code: c, name: names.of(c) });
  COUNTRY.set('dunya', { code: 'WLD', name: 'Dünya' });
}
function findCountry(text) {
  const t = ` ${norm(text)} `;
  let best = null;
  for (const [k, c] of COUNTRY) {
    const re = new RegExp(`\\s${k}(nin|nun|in|un|da|de|ta|te|daki|deki)?\\s`);
    if (re.test(t) && (!best || k.length > best.k.length)) best = { k, ...c };
  }
  return best;
}

// ---------- Para birimleri ----------

const CURRENCIES = [
  [/(amerikan |abd )?dolar\w*|usd/, 'USD', 'dolar'],
  [/euro\w*|avro\w*|eur/, 'EUR', 'euro'],
  [/sterlin\w*|pound|gbp/, 'GBP', 'sterlin'],
  [/(turk lirasi|lira\w*|tl|try)/, 'TRY', 'TL'],
  [/(isvicre )?frang\w*|frank|chf/, 'CHF', 'İsviçre frangı'],
  // "yeni" tek başına sıfattır ("yeni bir alışkanlık" kur sorusu sanılıyordu); yenin hâli sadece "japon yeni"
  [/japon yen\w*|yen|jpy/, 'JPY', 'yen'],
  [/ruble\w*|rub/, 'RUB', 'ruble'],
  [/manat\w*|azn/, 'AZN', 'manat'],
  [/riyal\w*|sar/, 'SAR', 'Suudi riyali'],
  [/dirhem\w*|aed/, 'AED', 'dirhem'],
  [/yuan\w*|cny/, 'CNY', 'yuan'],
  [/(gram )?altin\w*/, 'XAU', 'gram altın'],
  [/(gram )?gumus\w*/, 'XAG', 'gram gümüş'],
  [/bitcoin\w*|btc/, 'BTC', 'bitcoin'],
];
const OUNCE = 31.1034768; // 1 ons kaç gram
function findCurrencies(t) {
  const out = [];
  for (const [re, code, name] of CURRENCIES) {
    const m = new RegExp(`(?:^|\\s)(${re.source})(?=\\s|$)`).exec(t);
    if (m) out.push({ code, name, at: m.index });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ---------- Karar: hangi soruda hangi kaynak? ----------

// Bu konular için internete bakma teklif edilmez (güvenlik filtresine ek, ikinci bir önlem)
const NO_LOOKUP = /\b(porno\w*|seks(?!en)\w*|sex\w*|cinsel\w*|erotik|fetis\w*|hentai|ciplak|nude|intihar\w*|suicide|anoreksi\w*|bulimi\w*|kendine zarar|bomba\w* yap\w*|uyusturucu\w*|eroin\w*|kokain\w*|metamfetamin\w*)\b/;
// Kişisel veri olabilecek mesaj: e-posta, uzun numara
const PERSONAL_DATA = /@\w|\d[\d\s-]{8,}\d/;

// Bilgi sorusu kalıpları (sadeleştirilmiş metinde)
const KNOWLEDGE = new RegExp([
  'kimdir', 'kimdi', '\\bkim$', 'nedir', 'neydi', 'hangisi(dir)?\\b', 'nere(si|sidir|de|dedir)\\b', 'hakkinda (kisa )?(bilgi|ne biliyor)',
  '\\bkim (yaz|yap|bul|icat|kur|kesf|beste|ciz|cek|yonet|kazan|ol|fethet|soyle)\\w*', '\\btarafindan\\b.*\\b(kim|ne zaman|hangi)',
  '\\bne zaman (kurul|yap|basla|bit|ol|dog|icat|bulun|kesf|cik|yayin|ilan|fethedil|gercek)\\w*', '\\bhangi \\w+', '\\bkac (yil|tane|adet|kisi|km|metre|derece|kemik|il|ilce|ulke|\\w+) ?\\w*',
  'kacinci', 'kactir', '\\bne kadar(dir)?$', '\\bnasil (olus|kurul|ol[ud]|calis)\\w*', '\\bneden (ol|cik|yikil|basla)\\w*', '\\b(roman|kitap|film|dizi|oyun)\\w* (ozet|konu)\\w*',
  '\\bacilimi\\b', '\\b(who|what|when|where) (is|was|are|were|did|invented|wrote|discovered|founded)\\b', '\\bhow (many|tall|old|far|big) ',
].join('|'));
// Bilgi sorusu gibi görünse de internetle ilgisi olmayan mesajlar
const NOT_KNOWLEDGE = new RegExp([
  // Anlatılan şeyler soru değildir: "hangi maçta oynadığımı unutmuşum", "altta hangi sokak olduğu yazıyor merak etme"
  '\\w{2,}(misim|musum|mistim|mustum|mistik|mustuk|digimi|dugumu|tigimi|tugumu|digimiz|dugumuz)\\b', '\\bmerak etme\\w*', '\\w{2,}(ayim|eyim|icam|icem|ucam|acam|ecem)\\b', '\\b(soylersen|soylesene|soyledim|dedim)\\b', '\\b(bi|bir) (gun|keresinde) \\w+ \\w+ \\w+',
  '\\b(ben|bana|beni|benim|bende|benden|sen|sana|seni|senin|sence|bence|biz|bizim|siz|sizin|kendim\\w*)\\b', '\\b(annem|babam|kardesim|abim|ablam|arkadasim|sevgilim|ogretmenim|hocam|okulum|sinifim|odevim)\\w*',
  '\\b(adin|ismin|yasin|yasindasin|adim|ismim|yasim)\\b', '\\w+(misin|musun|yorsun|yorum|abilirsin|ebilirsin|siniz|sunuz|lazim)\\b', '\\b(i|my|me)\\b',
  '\\b(python|javascript|java|html|css|sql|kod\\w*|fonksiyon\\w*|dongu\\w*|degisken\\w*|algoritma\\w*|program\\w*|hata veriyor)\\b',
  '\\b(yaz|yazar|yazsana|cevir|duzelt|ozetle|hesapla|coz|olustur|hazirla|oner|onerir|tamamla|sirala|kisalt|cevapla)\\b', 'cevap ver', 'cevabin', '\\bacikla$',
  '\\b(haftada|yilda|yil|gunde|saatte|dakikada) kac (gun|ay|hafta|saat|dakika|saniye)', 'artik yil', '\\b(saat|tarih|gun) kac', '\\bbugun', '\\byarin', '\\bdun\\b', 'bu (aksam|sabah|hafta)',
  '\\bkac (eder|yapar|kalir|etti)', '\\bkare(si|koku)', '\\b(asal|tek|cift) sayi', '\\bturev', '\\bintegral', '\\byuzde\\b', '\\b\\d+ (x|kere|carpi|arti|eksi|bolu) ?\\d+', '\\b\\w+ (cumle|kelime|paragraf)\\w* (ogesi|yuklemi|oznesi|turu|eki|koku)',
  // Varsayım ve fikir soruları ("olsaydın hangi hayvan olmak isterdin", "kurulsaydı kim olurdu"),
  // tavsiye soruları ("hangi yöntemi izlemeliyim", "hangi yemekler saklanabilir") ve gelecek tahmini
  // ansiklopedide aranacak bilgi değildir: Gemini test soruları (2026-12-11) gereksiz internet kartı açıyordu
  '\\w+(saydi|seydi|saydin|seydin|sa|se)\\b.{0,60}\\w+(rdi|rdu|rdin|rdun|rdiniz|rdunuz)\\b', '\\w+(rdin|rdun|rdiniz|rdunuz)\\b', '\\w+(saydin|seydin)\\b',
  '\\w+(malidir|melidir|maliyim|meliyim|maliyiz|meliyiz|malisin|melisin)\\b', '\\w+(abilirim|ebilirim|abiliriz|ebiliriz|abilecegim|ebilecegim|abilecegimiz|ebilecegimiz|abilecegin|ebilecegin)\\b',
  '\\w+(n|l)(abilir|ebilir)\\b', '\\boner\\w*', '\\b(tavsiye|puf|ipucu|ipuclari|pratik)\\w*', '\\bnasil olunur\\b', '\\b(gelecekte|onumuzdeki)\\b',
  '\\byapay zeka (olarak|olmak|olman\\w*|en cok)', '\\ben (sinir bozucu|ilginc|tuhaf|heyecan verici|etkileyici|sevdigin)\\b',
  '\\bes anlam', '\\bzit anlam', '\\b(mac|skor)\\w*\\b', '\\bsu an', '\\bsimdi\\b', '\\b(altin|dolar|euro|bitcoin|borsa|benzin)\\w* (kac|ne kadar|fiyat)',
].join('|'));
// Konuyu ararken atılan kelimeler
const STOP = new Set(('yilinda tarihinde dogmustur dogmus dogmustu doguyor olmustur olmus vefat kim kimdir kimdi ne nedir neydi nerede neresi neresidir nerededir nereye hangi hangisi hangisidir hangisiydi kac kactir kacinci kadar kadardir zaman nasil neden nicin niye '
  + 'mi mu midir mudur ve veya ya da de ile icin gibi bir bu su o olan olarak olur oldu olmus olmustur olustu oldugu eder edildi yapildi yapti yapmistir yapan yazdi yazmistir yazan yazar yazari buldu bulmustur bulan icat etti etmistir eden '
  + 'kurdu kuran kuruldu kurulmustur kesfetti kesfetmistir cizdi cizen besteledi yonetti cekti cikti cikmistir basladi bitti dogdu oldurdu ilan edilmistir gerceklesir gerceklesti vardir var yaklasik bana bilgi ver verir misin hakkinda '
  + 'kisaca kisa biliyorsun bilirsin neler adli isimli anlat anlatir soyle soyler ozeti ozetini ozet konusu acilimi kisaltmasi kisaltmasinin adi isim ismi bilinen peki acaba lutfen yil yili yilda tarihte kisi tane adet insandir insan '
  + 'internetten internette internet vikipedi vikipedide vikipediden wikipedia wikipediadan bak bakar bakip ara arar arastir arastirir google googledan sor hatirla '
  + 'the a an is was are were did do does who what when where how many much of in on to for and invented wrote discovered founded tell me about').split(' '));

// Sorudan aranacak konuyu çıkar: "Malazgirt Savaşı hangi yıl yapıldı?" → "Malazgirt Savaşı"
function topicOf(text) {
  return String(text).replace(/["“”«»]/g, ' ').replace(/[?!.,;:()]/g, ' ').split(/\s+/)
    .map((w) => w.replace(/^['‘’]+|['‘’]+$/g, '').replace(/['’]\p{L}*$/u, '')) // "Nutuk'u" → "Nutuk"
    .filter((w) => w && !STOP.has(norm(w)) && norm(w).length > 0)
    .filter((w, i, all) => all.findIndex((x) => norm(x) === norm(w)) === i)
    .join(' ').trim();
}

// Sayfa adı adayları: "İstanbul'un fethi hangi yıl oldu?" → "İstanbul'un fethi", "İstanbul fethi", "İstanbul".
// Soruda istenen özellik ("başkenti", "derinliği", "kaç metre") ve tür ("romanı") sayfanın adında olmaz.
const ATTRIBUTE = new RegExp('^(baskent|kurucu|sair|yazar|birim|formul|derinli|uzunlu|yuksekli|genisli|agirli|hiz|nufus|yuzolcum|alan|metre|kilometre|km|kilo|kg|derece|yasar|yasiyor|omr|omur|kaldi|taht|yikil|acildi|bitti|sona|erdi|bulus|mucit|kimyasal$'
  + '|roman|kitab|kitap|film|dizi|oyun|tablo|sarki|eser|simge|sembol|anlam|para birim|dil[i]$|bayra|plaka|rengi|organel|sinir)');
const workType = (q) => /\b(roman|film|dizi|oyun|sarki)(i|u|si|yi|ini|unu|nu|nun|nin|inin|unun|sini|sinin)?\b/.exec(norm(q))?.[1]?.replace('sarki', 'şarkı');
function titleCandidates(question, topic) {
  const raw = String(question).replace(/["“”«»?!.,;:()]/g, ' ').replace(/’/g, "'").split(/\s+/).filter((w) => w && !STOP.has(norm(w).split(' ')[0] || ' ')).join(' ');
  let core = topic.split(' ').filter((w) => !ATTRIBUTE.test(norm(w)));
  // "Telefonu kim icat etti", "Penisilini kim buldu": belirtme ekini at
  if (core.length && core.length === topic.split(' ').length && /\bkim (icat|bul|kesf|yap|kur)/.test(norm(question))) core = [...core.slice(0, -1), core.at(-1).replace(/(?<=[^aeıioöuü])(y)?[ıiuü]$/, '')];
  // "Çalıkuşu romanını kim yazdı": önce "Çalıkuşu (roman)", yoksa kuş sayfasına gidiyordu
  const type = workType(question);
  return [...new Set([raw, topic, ...(type ? [`${core.join(' ')} (${type})`] : []), core.join(' ')])].filter((x) => norm(x).length >= 2 && x.length < 80).slice(0, 4);
}

// Film ve dizi soruları (okul geri bildirimi 2026-12-14): küçük model filmlerin konusunu, oyuncularını, çıkış tarihini
// uyduruyordu ("Interstellar filmini anlat", "Avengers Doomsday ne zaman çıkacak"). Bunlar hep Vikipedi'ye sorulur,
// internete bakılamazsa model cevaplamaz (bkz. offlineReply). Öneri, senaryo, yorum istekleri buraya girmez.
const FILM_WORD = /\b(film\w*|dizi(si|sinin|sinde|nin|de|yi|sini|leri)?|sinema\w*|vizyon\w*|anime\w*|marvel|avengers|netflix|pixar)\b/;
const FILM_ASK = /\b(anlat\w*|konu\w*|oyuncu\w*|oyn\w*|basrol\w*|yonetmen\w*|kimin|kim (cekti|yonetti|yapti)|ne zaman|vizyon\w*|kac (bolum|sezon|puan)|imdb|hakkinda|sonu\w*|nasil bit\w*|cik(ti|acak|iyor|mis|is)\w*|devami|kimdir|nedir|neydi|karakter\w*)\b/;
const FILM_NOT = /\b(oner\w*|tavsiye\w*|uydur\w*|hayal\w*|senaryo\w*|yaz|yazar misin|yazsana|sence|favori\w*|en (iyi|guzel|sevdigin|kotu|korkunc|komik)|izleyelim|izlesek|gidelim|cek(elim|ecegim|iyorum|ecegiz)|aritmetik|geometrik|terim\w*|sayi\w*|toplam\w*|dizin\w*)\b/;
const FILM_DROP = /^(film\w*|dizi\w*|sinema\w*|vizyon\w*|anlat\w*|konu\w*|oyuncu\w*|oyn\w*|basrol\w*|yonetmen\w*|kimler|kimin|cik(ti|acak|iyor|mis|is)\w*|gir(ecek|di|iyor|ecegi)\w*|yayin\w*|bolum\w*|sezon\w*|puan\w*|imdb|sonu\w*|devami\w*|bit\w*|karakter\w*|anlatiyor|tarihi\w*|say|sayar\w*|sirala\w*|listele\w*|soyle\w*|yaz|neler|kimdir|nedir)$/;
function filmTopic(text, t) {
  if (!FILM_WORD.test(t) || !FILM_ASK.test(t) || FILM_NOT.test(t)) return '';
  const kept = String(text).split(/\s+/).filter((w) => !FILM_DROP.test(norm(w.replace(/['’].*$/, '').replace(/[?!.,;:"“”]/g, '')))).join(' ');
  const topic = topicOf(kept);
  if (topic.split(/\s+/).length > 4) return filmName(text) || topic;
  return norm(topic).length >= 3 ? topic : '';
}
// Uzun anlatımda filmin adını ayıklar: "Biz geçende arkadaşla avengers doomsday filmine gidecektik. Ön bilgimiz olsun…"
// → "avengers doomsday". Eskiden mesajın neredeyse tamamı aranıyordu (Safa'nın denemesi, 2026-12-21).
const NOT_NAME = /^(biz|ben|sen|siz|onlar|biri|birisi|gecen\w*|dun|bugun|yarin|aksam\w*|sabah\w*|hafta\w*|arkadas\w*|kanka\w*|kardes\w*|abim\w*|ablam\w*|annem\w*|babam\w*|ailem\w*|sinif\w*|okul\w*|hoca\w*|ogretmen\w*|bir|bi|bu|su|o|sey|yeni|eski|cikan|gelen|izledigim\w*|izledigimiz\w*|adli|isimli|diye|hani|var|ya|yaa|ama|ve|ile|icin|bana|bize|sana|geldi|gittik|izledik|izledim|the|akl\w*|lutfen|acaba|peki|hangi|en|cok|guzel|ilk|son|vizyondaki|sinemada\w*)$/;
function filmName(text) {
  for (const s of String(text).split(/[.?!\n]+/)) {
    const w = s.replace(/["“”«»,;()]/g, ' ').split(/\s+/).filter(Boolean);
    const i = w.findIndex((x) => /^(film|dizi)(i|ine|ini|inin|inde|si|sine|sini|sinin|sinde|e|de)?$/.test(norm(x)));
    let from = i;
    while (from > 0 && i - from < 6 && !NOT_NAME.test(norm(w[from - 1]))) from--;
    if (i > 0 && from < i) return w.slice(from, i).join(' ').replace(/^:|['’]\p{L}*$/gu, '').trim();
  }
  return '';
}
// "ana kötü karakter kim", "yönetmeni kim": film adı yazılmamışsa sohbette az önce konuşulan film sorulmaktadır
const FILM_FOLLOW = /\b(karakter\w*|oyuncu\w*|basrol\w*|yonetmen\w*|konusu|vizyon\w*|imdb|kotu adam\w*|devam filmi)\b|\b(ne zaman|sonu nasil) (cik|bit|vizyon)\w*|\bfilm\w*\b.{0,30}\b(ne|kim|nasil|kac|anlat)\w*|\bprompt\w*|\b(onu|yanlis|orada|adini) ara(t|d|m)\w*/;
function earlierFilm(messages, text, t) {
  if (text.length > 140 || !FILM_FOLLOW.test(t) || FILM_NOT.test(t) || /\p{L} \p{Lu}\p{Ll}/u.test(text.replace(/[.?!]\s*\p{Lu}/gu, ' '))) return '';
  for (const m of messages.slice(0, -1).filter((x) => x.role === 'user').slice(-3).reverse()) {
    const f = filmTopic(String(m.content || ''), norm(m.content || ''));
    if (f) return f;
  }
  return '';
}

// Süper Lig, diziler, "nerede" soruları, ürün kalorisi (bkz. canli.js)
const canli = require('./canli')({ norm, topicOf, overlaps, getJson, source, pageUrl, wikiUrl, num, NO_LOOKUP });
// Bedava oyunlar, yol, İstanbul, depremler (bkz. canli-gunluk.js)
const gunluk = require('./canli-gunluk')({ norm, getJson, source, num, dayText, findCity, NO_LOOKUP, CITIES });
// Yakındaki yerler, kripto, alan adı yaşı, elektrik ve karbon (bkz. canli-dunya.js)
const dunya = require('./canli-dunya')({ norm, getJson, getText, source, num, dayText, findPlace, findCountry, uzaklik: gunluk.uzaklik, NO_LOOKUP });
const plan = (src, kind, query, extra = {}) => ({ source: src, sourceName: SOURCES[src].name, kind, query, ...extra });
const ASK_CITY = 'Hangi şehir için bakayım? Şehrin adını yazman yeterli. 🌤️';
const FORCED = /\b(internet(ten|te|e)|vikipedi\w*|wikipedia\w*|google\w*) .{0,60}\b(bak|ara|arastir|bul|ogren)\w*|\b(bak|ara|arastir|bul)\w* .{0,20}\binternet(ten|te)/;

function planLookup(messages) {
  const last = messages.at(-1);
  if (last?.role !== 'user') return null;
  const text = String(last.content || '').trim();
  const t = norm(text);
  if (!t || text.length > 220 || text.includes('\n') || text.includes('```')) return null;
  if (NO_LOOKUP.test(t) || PERSONAL_DATA.test(text)) return null;
  const prev = messages.at(-2);
  const now = new Date();

  // "Hangi şehir?" diye sorduysak bu mesaj şehrin adıdır
  if (prev?.role === 'assistant' && prev.content === ASK_CITY && text.length < 40) {
    const city = findPlace(text) || CITY_NORM.get(t);
    if (city) return cityPlan(messages.at(-3)?.content || '', city);
  }

  // Hava cevabından sonra "Peki Fatih nasıl?", "yarın?", "Fatih ilçesinde yarın…": yine havaya bakılır.
  // Sesli konuşmada "hava nasıl" bozuk yazılabiliyor; model de bakmadan "kontrol ettim" diyordu (Safa'nın denemesi, 2026-12-22).
  const old = prev?.role === 'assistant' && /^\*\*(.+?) hava durumu\*\*/.exec(prev.content || '');
  if (old && text.length < 90 && !/\b(nufus\w*|kac kisi|nerede|kimdir|nedir|tarihi|plaka\w*|gezilecek|kac km|link\w*|tesekkur\w*|sagol\w*|neden|niye)\b/.test(t)) {
    const city = findPlace(text);
    if (city && (/\b(hava\w*|nasil\w*|icin|peki|ya|yarin|bugun|ilce\w*|olacak|derece)\b/.test(t) || t.split(' ').length <= 2)) return cityPlan(text, city);
    const same = !city && /^(peki |ya )*(yarin|bugun|yagmur|kar|hafta sonu)\b.{0,30}$/.test(t) && !/\b(ben|bana|okul\w*|sinav\w*|gidiyor\w*|gidecegim|var)\b/.test(t) && findCity(old[1].replace(/ \(.*$/, ''));
    if (same) return cityPlan(text, same);
  }

  // Gün doğumu / batımı ve hava
  const sun = /\bgun(es)? ?(dogumu|batimi)|\bgunes .{0,30}(kacta|ne zaman|saat kac)/.test(t) && /kacta|ne zaman|saat kac/.test(t);
  const weather = /\bhava (durumu|nasil|kac derece|bugun|yarin|soguk mu|sicak mi)|\bhava\w* .{0,25}(nasil|kac derece)|\b(yagmur|kar) (yagacak|yagar|yagiyor|var|geliyor) mi|\bsicaklik kac|\bkac derece (su an|bugun|yarin|olacak)|\b(bugun|yarin|su an) .{0,30}kac derece/.test(t);
  // "Bugün havan nasıl, işlemcin üşüyor mu?" yapay zekâya şakadır, hava durumu sorusu değil
  const toBot = /\bhavan\b|\b(disk|islemci|cpu|gpu|ram|sunucu|devre)\w*/.test(t);
  if (sun || (weather && !toBot && !/\b(oyun|siir|hikaye|nedir|olusur|cumle|ingilizce)/.test(t))) {
    const city = findPlace(text);
    return city ? cityPlan(text, city) : { ask: ASK_CITY };
  }

  // Kripto (bitcoin hariç), döviz ve altın
  const cn = dunya.coinPlan(text, t);
  if (cn) return plan(...cn);
  const cur = findCurrencies(t);
  if (cur.some((c) => c.code !== 'TRY') && /\b(kac|ne kadar|kuru|fiyati?|eder|kacti|kacta)\b/.test(t)
    && !/\b(ise|olursa|olsa|olsaydi|varsay|yukselecek|dusecek|olacak|olur|hangi ulke|yilinda|eskiden|ceyrek|yarim|cumhuriyet|bilezik|ayar|harcad\w*|klasman\w*|madalya\w*|lig\w*|seviye\w*|kupa\w*|top|plak|rozet\w*|rutbe\w*|kodlama|usaco|var|vardi|kaldi|kalir|aldi|alirsa|verdi|toplam)\b/.test(t)
    && !/\b(19|20)\d\d\b/.test(t)) {
    const from = cur.find((c, i) => c.code !== 'TRY' || i === 0);
    const to = cur.find((c) => c.code !== from.code) || { code: 'TRY', name: 'TL' };
    const amount = /(\d[\d.]*(?:,\d+)?)/.exec(text);
    const value = amount ? Number(amount[1].replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : 1;
    if (value > 0 && value < 1e12) return plan('frankfurter', 'kur', `${from.code} → ${to.code}`, { from, to, amount: value });
  }

  // Resmî tatiller
  const HOLIDAY = [[/ramazan bayrami|seker bayrami/, 'Eid al-Fitr'], [/kurban bayrami/, 'Eid al-Adha'], [/23 nisan/, 'National Independence'], [/19 mayis/, 'Atatürk Commemoration'],
    [/30 agustos|zafer bayrami/, 'Victory Day'], [/29 ekim|cumhuriyet bayrami/, 'Republic Day'], [/15 temmuz/, 'Democracy'], [/1 mayis/, 'Labour']];
  const named = HOLIDAY.find(([re]) => re.test(t));
  if (named && /ne zaman$|hangi gun|kac gun (var|kaldi)|\bkacinda\b|ayin kac/.test(t)) return plan('nager', 'tatil', 'Türkiye resmî tatil listesi', { holiday: named[1] });
  if (/resmi tatil|(siradaki|sonraki|en yakin|gelecek) (bayram|tatil)|\btatil(ler)? (ne zaman|hangi gun)|\b(bugun|yarin) (resmi )?tatil mi/.test(t) && !/\b(yaz|somestr|okul|ara) tatil/.test(t)) {
    return plan('nager', 'tatil', 'Türkiye resmî tatil listesi');
  }

  // Depremler, İstanbul, bedava oyunlar, iki şehir arası yol
  const gn = gunluk.planla(text, t);
  if (gn) {
    return plan(...gn);
  }

  // Alan adı, elektrik ve karbon, bir yerdeki müze ve hastaneler
  const dn = dunya.planla(text, t);
  if (dn) return plan(...dn);

  // Yazılım paketleri
  let m = /([A-Za-z0-9@][\w@/.-]*)['’]?\w* (?:paketinin|paketi|kütüphanesinin|kütüphanesi|modülünün|modülü)?\s*(?:en )?(?:son|güncel|yeni) (?:sürüm|versiyon)/i.exec(text);
  if (m && /\b(paket|kutuphane|modul|npm|pip|pypi|python|javascript|node)/.test(t)) {
    const name = m[1].toLowerCase();
    if (/^(@[\w.-]+\/)?[\w.-]{2,60}$/.test(name)) return /npm|javascript|node|react|js\b/.test(t) ? plan('npm', 'paket', name) : plan('pypi', 'paket', name);
  }

  // Ülke istatistikleri
  const STATS = [
    [/\bnufus/, 'SP.POP.TOTL', 'nüfus', (v) => `${num(v, 0)} kişi`], [/\benflasyon/, 'FP.CPI.TOTL.ZG', 'yıllık enflasyon', (v) => `%${num(v, 1)}`],
    [/kisi basi(na)? .{0,15}(gelir|gsyh|milli)/, 'NY.GDP.PCAP.CD', 'kişi başına düşen gelir', (v) => `${num(v, 0)} ABD doları`],
    [/ortalama (yasam|omur)|yasam suresi/, 'SP.DYN.LE00.IN', 'ortalama yaşam süresi', (v) => `${num(v, 1)} yıl`], [/yuz ?olcumu/, 'AG.SRF.TOTL.K2', 'yüz ölçümü', (v) => `${num(v, 0)} km²`],
    [/\bissizlik/, 'SL.UEM.TOTL.ZS', 'işsizlik oranı', (v) => `%${num(v, 1)}`], [/\borman\w* (oran|pay|alan)\w*|\byuzde kaci orman/, 'AG.LND.FRST.ZS', 'ormanların ülke yüzölçümündeki payı', (v) => `%${num(v, 1)}`],
  ];
  const stat = STATS.find(([re]) => re.test(t));
  if (stat && !/\bnedir$|\bne demek|\bneden\b|\bnasil\b|\b(1\d|20)\d\d\b|\ben (kalabalik|buyuk|cok|az|kucuk|yuksek|yogun|fazla|seyrek|dusuk)/.test(t.replace(/(nufusu|enflasyonu|orani|geliri|olcumu|suresi) nedir$/, ''))) {
    const c = findCountry(text);
    if (c) return plan('worldbank', 'istatistik', `${c.name}: ${stat[2]}`, { country: c, indicator: stat[1], label: stat[2], format: stat[3] });
  }

  // Kelime anlamı
  m = /^["'“‘]?([\p{L}-]{2,30})["'”’]?(?:['’]?(?:nin|nın|nun|nün|in|ın|un|ün))? (?:(?:kelimesi|sözcüğü|kelimesinin|sözcüğünün)(?: (?:türkçe|ingilizce))? ?)?(?:ne demek(?:tir)?|ne anlama gel(?:ir|iyor)|(?:türkçe )?anlamı(?: ne(?:dir)?)?|türkçesi(?: ne(?:dir)?)?)\s*[?.!]*$/iu.exec(text);
  if (m && !/^(bu|bunu|bunun|o|onun|su|sunun|ne|o|kanka|aga)$/.test(norm(m[1]))) return plan('vikisozluk', 'sozluk', lower(m[1]) === m[1] || /^[A-Z][a-z]+$/.test(m[1]) ? (/[çğıöşü]/i.test(m[1]) ? lower(m[1]) : m[1].toLowerCase()) : m[1]);

  // Ünlü sözler
  m = /^(.{3,50}?)['’]?(?:nin|nın|nun|nün|in|ın|un|ün)? (?:ünlü |güzel |meşhur |en güzel |en ünlü |bir )*(?:sözleri|sözlerinden|sözü)(?: (?:nelerdir|neler|nedir|neydi|söyle|yaz|örnek ver|birkaç tane yaz|birkaçını söyle))?\s*[?.!]*$/iu.exec(text);
  if (m && /^[A-ZÇĞİÖŞÜ]|['’]/.test(text) && !/\b(sarki|turku|annem|babam|marsi|benim|senin)/.test(t)) {
    const who = topicOf(m[1]);
    if (who) return plan('vikisoz', 'soz', who);
  }

  // Gezi
  if (/gezilecek yer|gorulecek yer|nereler(i|e) (gez|gid|gor)|nereleri gezil/.test(t)) {
    const city = findCity(text);
    if (city) return plan('vikigezgin', 'gezi', city[0]);
  }

  // Kitaplar
  m = /^(.{3,50}?)['’]?(?:nin|nın|nun|nün|in|ın|un|ün)? (?:bütün |tüm |en ünlü |yazdığı )*(?:kitapları|romanları|eserleri)(?: (?:nelerdir|neler|hangileri|hangileridir))?\s*[?.!]*$/iu.exec(text);
  if (m && topicOf(m[1]) && !NOT_KNOWLEDGE.test(norm(m[1]))) return plan('openlibrary', 'yazar', topicOf(m[1]));
  if (/\bkac sayfa(dir)?\b/.test(t) && !/\b(gunde|okudu|okursa|kaldi|bitir)/.test(t) && !/\d/.test(t)) {
    const book = topicOf(text.replace(/kaç sayfa(dır)?|kitabı(nın)?|romanı(nın)?|adlı/giu, ' '));
    if (book) return plan('openlibrary', 'sayfa', book);
  }

  // Tarihte bugün
  if (/tarihte bugun|bugun tarihte/.test(t)) {
    const md = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    return plan('vikipedi', 'bugun', `${dayText(now)} olayları`, { md });
  }

  // Canlı kaynaklar: puan durumu, dizi bölümleri, adres, ürün kalorisi
  const c = canli.planla(text, t);
  if (c) return plan(...c);

  // Filmler ve diziler (yukarıdaki filmTopic)
  const film = filmTopic(text, t);
  if (film) return plan('vikipedi', 'viki', film, { question: text.length > 80 ? `${film} filminin konusu ne?` : text, host: 'tr.wikipedia.org', film: true });
  const before = earlierFilm(messages, text, t);
  if (before) return plan('vikipedi', 'viki', before, { question: /prompt|\bara/.test(t) ? `${before} filminin konusu ne?` : `${before}: ${text}`, host: 'tr.wikipedia.org', film: true });

  // Genel bilgi: Vikipedi
  const forced = FORCED.test(t);
  // Hesap ve dil bilgisi soruları Vikipedi'de aranmaz: "8'in küpü" → Rubik Küpü, "Mouse kelimesinin çoğulu" → İnyupikler (2026-12-07)
  if (!forced && (/\d.{0,12}\b(kupu|karesi|karekoku|yarisi|kati|yuzde\w*|faktoriyel\w*|asal|denklem\w*)\b|\d.{0,30}\bbolen\w*|\bkarekok\w* \d|\bdenklem\w*\b.{0,30}\b(cozum\w*|kac\w*)|\bderecenin\b|\bzar\b.{0,40}\bolasilig/.test(t)
    || /\b(kelime|fiil|sozcug|sozcuk)\w*\b.{0,40}\b(cogul\w*|tekil\w*|hali|halleri|es anlam\w*|zit anlam\w*|ingilizce\w*)\b/.test(t))) return null;
  // "X hakkında ne biliyorsun?" da bilgi sorusudur; model bilmediği bir ressamı uyduruyordu (2026-12-21)
  const k = /\b(sen|kendin|benim|bu|bunun) hakkinda/.test(t) ? t : t.replace(/hakkinda (ne|neler) (biliyorsun|bilirsin)/, 'hakkinda bilgi');
  if (!forced && (!KNOWLEDGE.test(k) || NOT_KNOWLEDGE.test(k))) return null;
  if (!forced && (text.match(/\d+/g) || []).length > 1) return null; // birden çok sayı: büyük ihtimalle matematik sorusu
  const topic = topicOf(text);
  const english = !/[çğışöüÇĞİŞÖÜ]/.test(text) && /\b(who|what|when|where|how)\b/i.test(text);
  // "Peki ne zaman öldü?": konu yazılmamışsa bir önceki cevaptaki Vikipedi sayfasına bakılır
  if (prev?.web?.page && (/^(peki|ya)\b/.test(t) || !topic) && !/\p{Lu}/u.test(topic.slice(1))) {
    return plan('vikipedi', 'viki', prev.web.page, { question: text, page: prev.web.page, host: prev.web.host });
  }
  if (norm(topic).length < 3) return null;
  // Zayıf eşleşme: özel ad yok ve konu uzun bir ifade ("baharatları yemeklerde doğru kullanmanın temel kuralı").
  // Bunlar çoğu zaman tavsiye ya da fikir sorusu; önce yapay zekâ cevaplar, altta "İnternetten bak" düğmesi çıkar
  // (izin kartı cevabı bekletmez). Özel adlı sorular ("Fermi paradoksu nedir") eskisi gibi izin kartıyla sorulur.
  const weak = !forced && !/\p{Lu}/u.test(text.slice(1)) && topic.split(/\s+/).length >= 5;
  return plan('vikipedi', 'viki', topic, { question: text, host: english ? 'en.wikipedia.org' : 'tr.wikipedia.org', ...(weak && { weak: true }) });

  function cityPlan(q, city) {
    const n = norm(q);
    const isSun = /\bgun(es)?\b.{0,40}(dog|bat)|gunes/.test(n);
    return plan('metno', isSun ? 'gunes' : 'hava', `${city[0]} (${city[1]}, ${city[2]})`, { city, tomorrow: /\byarin\b/.test(n), rain: /yagmur|yagis|\bkar\b/.test(n) });
  }
}

// ---------- Kaynaklara gitme ----------

const WEATHER = {
  clearsky: 'açık ☀️', fair: 'az bulutlu 🌤️', partlycloudy: 'parçalı bulutlu ⛅', cloudy: 'bulutlu ☁️', fog: 'sisli 🌫️',
  rain: 'yağmurlu 🌧️', snow: 'karlı ❄️', sleet: 'karla karışık yağmurlu 🌨️', thunder: 'gök gürültülü ⛈️',
};
function weatherText(code) {
  const c = String(code || '').replace(/_(day|night|polartwilight)$/, '');
  if (/thunder/.test(c)) return WEATHER.thunder;
  const light = /^light/.test(c) ? 'hafif ' : /^heavy/.test(c) ? 'kuvvetli ' : '';
  for (const k of ['sleet', 'snow', 'rain']) if (c.includes(k)) return light + WEATHER[k];
  return WEATHER[c] || '';
}

// Türkçe tatil adları (kaynak İngilizce veriyor)
const HOLIDAY_TR = [
  ["New Year's Day", 'Yılbaşı'], ['Eid al-Fitr First', 'Ramazan Bayramı (1. gün)'], ['Eid al-Fitr Second', 'Ramazan Bayramı (2. gün)'], ['Eid al-Fitr Third', 'Ramazan Bayramı (3. gün)'],
  ['Eid al-Adha First', 'Kurban Bayramı (1. gün)'], ['Eid al-Adha Second', 'Kurban Bayramı (2. gün)'], ['Eid al-Adha Third', 'Kurban Bayramı (3. gün)'], ['Eid al-Adha Fourth', 'Kurban Bayramı (4. gün)'],
  ['National Independence', '23 Nisan Ulusal Egemenlik ve Çocuk Bayramı'], ['Labour', '1 Mayıs Emek ve Dayanışma Günü'], ['Atatürk Commemoration', "19 Mayıs Atatürk'ü Anma, Gençlik ve Spor Bayramı"],
  ['Democracy', '15 Temmuz Demokrasi ve Millî Birlik Günü'], ['Victory', '30 Ağustos Zafer Bayramı'], ['Republic', '29 Ekim Cumhuriyet Bayramı'],
];
const holidayName = (n) => HOLIDAY_TR.find(([en]) => n.startsWith(en))?.[1] || n;

const RUN = {
  ...canli.RUN,
  dizi: (p, io) => canli.RUN.dizi(p, io, RUN.viki),
  ...gunluk.RUN,
  ...dunya.RUN,
  deprem: (p, io) => gunluk.RUN.deprem(p, io, RUN.depremUsgs),

  async kur(p, io) {
    const { from, to, amount } = p;
    const codes = [...new Set([from.code, to.code])].filter((c) => c !== 'USD');
    const rows = await getJson(`https://api.frankfurter.dev/v2/rates?base=USD&quotes=${codes.join(',')}`, io);
    const rate = { USD: 1 };
    let date = '';
    for (const r of rows || []) { rate[r.quote] = r.rate; if (!date || r.date < date) date = r.date; }
    if (!rate[from.code] || !rate[to.code]) return { notFound: true };
    // Altın ve gümüş kaynakta ons olarak gelir, burada gram kullanılır
    const perUsd = (c) => (c === 'XAU' || c === 'XAG' ? rate[c] * OUNCE : rate[c]);
    const value = (amount / perUsd(from.code)) * perUsd(to.code);
    const metal = /^X/.test(from.code + to.code) || to.code === 'XAU' || to.code === 'XAG';
    return {
      text: `**${num(amount, 6)} ${from.name} ≈ ${money(value)} ${to.name}**\n\nBu, ${dayText(dateOnly(date), { year: 'numeric' })} tarihli ortalama kurdur. `
        + (metal ? 'Kuyumcu ve banka fiyatları (işçilik, alış-satış farkı) bundan farklı olur.' : 'Bankaların ve döviz bürolarının alış-satış fiyatı biraz farklı olabilir.'),
      sources: [source('frankfurter', 'https://frankfurter.dev/')],
    };
  },

  async hava(p, io) {
    const [name, lat, lon, where] = p.city;
    const d = await getJson(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`, io);
    const rows = d?.properties?.timeseries || [];
    if (!rows.length) return { notFound: true };
    const nowMs = Date.now();
    const cur = rows.filter((r) => Date.parse(r.time) <= nowMs).at(-1) || rows[0];
    const next = (r) => r.data.next_1_hours || r.data.next_6_hours || {};
    const dayKey = (x) => new Date(x).toDateString();
    const summary = (date) => {
      const day = rows.filter((r) => dayKey(r.time) === date.toDateString() && Date.parse(r.time) >= nowMs - 3600e3);
      if (!day.length) return null;
      const temps = day.map((r) => r.data.instant.details.air_temperature);
      let rain = 0;
      for (const r of day) rain += r.data.next_1_hours?.details?.precipitation_amount ?? 0;
      const noon = day.reduce((a, b) => (Math.abs(new Date(b.time).getHours() - 13) < Math.abs(new Date(a.time).getHours() - 13) ? b : a));
      const hourly = day.filter((r) => r.data.next_1_hours).length >= day.length / 2;
      return { min: Math.round(Math.min(...temps)), max: Math.round(Math.max(...temps)), rain: hourly ? rain : null, sky: weatherText(noon.data.next_6_hours?.summary?.symbol_code || next(noon).summary?.symbol_code) };
    };
    const line = (label, s) => s && `- **${label}:** ${s.min === s.max ? s.min : `${s.min} ile ${s.max}`} °C${s.sky ? `, ${s.sky}` : ''}${s.rain >= 0.2 ? `, beklenen yağış ${num(s.rain, 1)} mm` : p.rain && s.rain !== null ? ', yağış beklenmiyor' : ''}`;
    const at = new Date(nowMs);
    const day = (n) => new Date(at.getFullYear(), at.getMonth(), at.getDate() + n);
    const i = cur.data.instant.details;
    const place = `${name}${where && where !== 'Türkiye' ? ` (${where})` : ''}`;
    const nowLine = `- **Şu an:** ${Math.round(i.air_temperature)} °C, ${weatherText(next(cur).summary?.symbol_code)}, rüzgâr saatte ${Math.round(i.wind_speed * 3.6)} km`;
    const lines = p.tomorrow
      ? [line(`Yarın (${dayText(day(1), { weekday: 'long' })})`, summary(day(1))), line(cap(dayText(day(2), { weekday: 'long' })), summary(day(2)))]
      : [nowLine, line('Bugünün kalanı', summary(day(0))), line('Yarın', summary(day(1))), line(cap(dayText(day(2), { weekday: 'long' })), summary(day(2)))];
    return { text: `**${place} hava durumu**\n\n${lines.filter(Boolean).join('\n')}\n\nBu bir tahmindir, değişebilir.`, sources: [source('metno', 'https://www.met.no/en')] };
  },

  async gunes(p, io) {
    const [name, lat, lon, where] = p.city;
    const d = new Date(Date.now() + (p.tomorrow ? 864e5 : 0));
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const r = await getJson(`https://api.met.no/weatherapi/sunrise/3.0/sun?lat=${lat}&lon=${lon}&date=${iso}`, io);
    const clock = (x) => x && new Date(x).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const up = clock(r?.properties?.sunrise?.time);
    const down = clock(r?.properties?.sunset?.time);
    if (!up || !down) return { notFound: true };
    const abroad = Math.abs(lon - 35) > 11 || !(lat > 35 && lat < 43);
    return {
      text: `**${name}${where && where !== 'Türkiye' ? ` (${where})` : ''}, ${dayText(d)}**\n\n- 🌅 Gün doğumu: **${up}**\n- 🌇 Gün batımı: **${down}**${abroad ? '\n\nSaatler senin bilgisayarının saatine göredir, o şehrin yerel saati değildir.' : ''}`,
      sources: [source('metno', 'https://www.met.no/en')],
    };
  },

  async tatil(p, io) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const load = async (y) => (await getJson(`https://nagerholidays.com/api/v4/Holidays/TR/${y}`, io)) || [];
    const match = (h) => !p.holiday || h.name.startsWith(p.holiday);
    let list = (await load(now.getFullYear())).filter((h) => match(h) && dateOnly(h.date) >= today);
    if (list.length < (p.holiday ? 1 : 5)) list = [...list, ...(await load(now.getFullYear() + 1)).filter(match)];
    if (!list.length) return { notFound: true };
    list = list.slice(0, p.holiday ? (p.holiday.startsWith('Eid') ? 4 : 1) : 6);
    const days = Math.round((dateOnly(list[0].date) - today) / 864e5);
    const row = (h) => `- **${dayText(dateOnly(h.date), { year: 'numeric', weekday: 'long' })}:** ${holidayName(h.name)}`;
    const when = days === 0 ? 'Bugün!' : days === 1 ? 'Yarın!' : `${days} gün kaldı.`;
    const tentative = list.some((h) => /tentative/i.test(h.name));
    return {
      text: `${p.holiday ? '' : 'Türkiye\'deki sıradaki resmî tatiller:\n\n'}${list.map(row).join('\n')}\n\n${p.holiday ? when : `İlkine ${days === 0 ? 'ulaştık, bugün!' : when}`}${tentative ? ' Dinî bayram tarihleri kaynakta "kesinleşmemiş" diye geçiyor; resmî takvime de bak.' : ''}`,
      sources: [source('nager', 'https://nagerholidays.com/')],
    };
  },

  async depremUsgs(_p, io) {
    const start = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const d = await getJson(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minlatitude=35.5&maxlatitude=42.5&minlongitude=25.5&maxlongitude=45&limit=6&orderby=time&starttime=${start}`, io);
    const list = (d?.features || []).filter((f) => f.properties.type === 'earthquake');
    const rows = list.map(({ properties: q }) => {
      const at = new Date(q.time);
      const m = /^(\d+) km (\w+) of (.+)$/.exec(q.place || '');
      const place = (m ? `${m[3]} yakını (${m[1]} km uzağı)` : q.place || '').replace(/, (Turkey|Türkiye)/, '');
      return `- **${num(q.mag, 1)}** büyüklüğünde, ${place}, ${dayText(at)} ${at.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
    });
    return {
      text: `${rows.length ? `Türkiye ve çevresinde son 7 günde kaydedilen depremler (en yenisi üstte):\n\n${rows.join('\n')}` : 'Bu kaynakta Türkiye ve çevresinde son 7 günde kaydedilmiş deprem yok.'}\n\n`
        + 'Bu kaynak küçük depremlerin çoğunu göstermez ve yeni bir deprem birkaç dakika geç görünebilir. Kesin ve güncel bilgi için AFAD\'a bak. Sarsıntı hissettiysen ve tehlike varsa 112\'yi ara.',
      sources: [source('usgs', 'https://earthquake.usgs.gov/earthquakes/map/')],
    };
  },

  async paket(p, io) {
    if (p.source === 'npm') {
      const d = await getJson(`https://registry.npmjs.org/${p.query.replace('/', '%2F')}/latest`, io);
      if (!d?.version) return { notFound: true };
      return { text: `**${d.name}** paketinin son sürümü: **${d.version}**\n\nKurmak için:\n\`\`\`bash\nnpm install ${d.name}\n\`\`\``, sources: [source('npm', `https://www.npmjs.com/package/${d.name}`)] };
    }
    const d = await getJson(`https://pypi.org/pypi/${encodeURIComponent(p.query)}/json`, io);
    if (!d?.info?.version) return { notFound: true };
    const at = d.urls?.[0]?.upload_time_iso_8601;
    return {
      text: `**${d.info.name}** paketinin son sürümü: **${d.info.version}**${at ? ` (${dayText(new Date(at), { year: 'numeric' })})` : ''}${d.info.requires_python ? `\n\nGereken Python sürümü: \`${d.info.requires_python}\`` : ''}\n\nKurmak için:\n\`\`\`bash\npip install ${d.info.name}\n\`\`\``,
      sources: [source('pypi', `https://pypi.org/project/${encodeURIComponent(d.info.name)}/`)],
    };
  },

  async istatistik(p, io) {
    const d = await getJson(`https://api.worldbank.org/v2/country/${p.country.code}/indicator/${p.indicator}?format=json&mrnev=1`, io);
    const row = d?.[1]?.[0];
    if (row?.value == null) return { notFound: true };
    return {
      text: `**${p.country.name}, ${p.label}:** ${p.format(row.value)}\n\nBu, Dünya Bankası'nın yayımladığı en yeni yıllık veri (${row.date}). Ülkenin kendi resmî rakamı biraz farklı olabilir.`,
      sources: [source('worldbank', `https://data.worldbank.org/indicator/${p.indicator}?locations=${p.country.code}`)],
    };
  },

  async sozluk(p, io) {
    const host = 'tr.wiktionary.org';
    const d = await getJson(wikiUrl(host, { titles: p.query, prop: 'extracts', explaintext: '1', redirects: '1' }), io);
    const page = d?.query?.pages?.[0];
    const defs = parseDictionary(page?.extract || '');
    if (!defs.length) return { notFound: true };
    const blocks = defs.slice(0, 2).map((l) => `**${page.title}** (${l.lang})\n${l.items.slice(0, 4).map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
    return { text: blocks.join('\n\n'), sources: [source('vikisozluk', pageUrl(host, page.title), page.title)] };
  },

  async soz(p, io) {
    const host = 'tr.wikiquote.org';
    const d = await getJson(wikiUrl(host, { generator: 'search', gsrsearch: p.query, gsrlimit: '1', prop: 'extracts', explaintext: '1' }), io);
    const page = d?.query?.pages?.[0];
    if (!page || !overlaps(p.query, page.title)) return { notFound: true };
    const body = page.extract.split(/\n==+ *(?:Hakkında|Kaynak|Dış bağlantı|Yanlış|Şüpheli|Ona ait olma)/i)[0];
    const lines = body.split('\n').map((x) => x.replace(/^["“”]|["“”]$/g, '').trim())
      .filter((x) => x.length >= 25 && x.length <= 180 && !/^==|^<|kaynak|alfabetik|sıralan|^\d{4}|\(d\.|doğumlu|vikipedi|ISBN|s\. ?\d|sayfa/i.test(x) && /[.!?…]$/.test(x) && !NO_LOOKUP.test(norm(x)));
    if (lines.length < 1) return { notFound: true };
    const step = Math.max(1, Math.floor(lines.length / 5));
    const pick = lines.filter((_, i) => i % step === 0).slice(0, 5);
    return { text: `**${page.title}** adına Vikisöz'de yazan sözlerden birkaçı:\n\n${pick.map((x) => `- “${x}”`).join('\n')}\n\nİnternetteki sözlerin bir kısmı yanlış kişiye yazılır; ödevde kullanacaksan kaynağını kontrol et.`, sources: [source('vikisoz', pageUrl(host, page.title), page.title)] };
  },

  async gezi(p, io) {
    const host = 'tr.wikivoyage.org';
    const d = await getJson(wikiUrl(host, { titles: p.query, prop: 'extracts', explaintext: '1', redirects: '1' }), io);
    const page = d?.query?.pages?.[0];
    const m = /\n== *(?:Gör|Görün|Gezin|Görülecek yerler|Gezilecek yerler)[^=]*==+\n([\s\S]*?)(?=\n== [^=]|$)/i.exec(page?.extract || '');
    const body = (m?.[1] || '').replace(/^=+.*=+$/gm, '').replace(/\n{2,}/g, '\n').trim();
    if (body.length < 60) {
      // Gezi sayfası yok ya da boş: Vikipedi'deki gezi/turizm bilgisine bakılır (aynı yer adı gönderilir)
      return RUN.viki({ query: `${p.query} turizm`, question: `${p.query} gezilecek yerler müze cami kale plaj`, host: 'tr.wikipedia.org' }, io);
    }
    return { context: `Vikigezgin, ${page.title}, görülecek yerler:\n${cutAtSentence(body, 1400)}`, title: page.title, sources: [source('vikigezgin', pageUrl(host, page.title), page.title)] };
  },

  async yazar(p, io) {
    const d = await getJson(`https://openlibrary.org/search.json?${new URLSearchParams({ author: p.query, limit: '25', sort: 'editions', fields: 'title,first_publish_year,author_name,author_key' })}`, io);
    const seen = new Set();
    const list = (d?.docs || []).filter((b) => {
      const k = norm(b.title);
      if (!k || / seti?$|\bset\b/.test(k) || seen.has(k) || [...seen].some((x) => x.includes(k) || k.includes(x))) return false;
      seen.add(k);
      return true;
    }).slice(0, 8);
    if (!list.length) return { notFound: true };
    return {
      text: `Open Library'de **${p.query}** adına kayıtlı kitaplardan bazıları:\n\n${list.map((b) => `- ${b.title}`).join('\n')}\n\nBu liste eksik olabilir; bazı kitaplar başka dildeki adıyla kayıtlı.`,
      sources: [source('openlibrary', `https://openlibrary.org/search?author=${encodeURIComponent(p.query)}`)],
    };
  },

  async sayfa(p, io) {
    const d = await getJson(`https://openlibrary.org/search.json?${new URLSearchParams({ q: p.query, limit: '5', fields: 'key,title,author_name,number_of_pages_median' })}`, io);
    const b = (d?.docs || []).find((x) => x.number_of_pages_median && overlaps(p.query, x.title));
    if (!b) return { notFound: true };
    return {
      text: `**${b.title}**${b.author_name?.[0] ? ` (${b.author_name[0]})` : ''} yaklaşık **${b.number_of_pages_median} sayfa**.\n\nSayfa sayısı yayınevine ve baskıya göre değişir.`,
      sources: [source('openlibrary', `https://openlibrary.org${b.key}`, b.title)],
    };
  },

  async bugun(p, io) {
    const d = await getJson(`https://tr.wikipedia.org/api/rest_v1/feed/onthisday/events/${p.md}`, io);
    const list = (d?.events || []).filter((e) => e.year && e.text && e.text.length < 220 && !NO_LOOKUP.test(norm(e.text)));
    if (!list.length) return { notFound: true };
    const step = Math.max(1, Math.floor(list.length / 6));
    const pick = list.filter((_, i) => i % step === 0).slice(0, 6).sort((a, b) => a.year - b.year);
    const title = dayText(new Date());
    return { text: `**Tarihte bugün (${title})**\n\n${pick.map((e) => `- **${e.year < 0 ? `MÖ ${-e.year}` : e.year}:** ${e.text.trim()}`).join('\n')}`, sources: [source('vikipedi', pageUrl('tr.wikipedia.org', title), title)] };
  },

  async viki(p, io) {
    const { host } = p;
    const words = p.query.split(' ');
    const isList = (x) => x.pageprops?.disambiguation !== undefined || /anlamlara gelebilir|şu anlamlara gelir|may refer to/.test((x.extract || '').slice(0, 300));
    const load = async (title) => (await getJson(wikiUrl(host, { titles: title, prop: 'extracts|pageprops', explaintext: '1', ppprop: 'disambiguation', redirects: '1' }), io))?.query?.pages?.[0];

    // 1) Tam bu adda bir sayfa (ya da yönlendirme) var mı? "Fatih Sultan Mehmet" → II. Mehmed.
    //    Arama, aynı soruda Fatih Sultan Mehmet Köprüsü'nü buluyordu.
    let top = null;
    if (p.page) top = await load(p.page);
    else {
      let names = norm(p.query) === 'cumhurbaskani' ? ['Türkiye cumhurbaşkanı'] : titleCandidates(p.question, p.query);
      // Filmler: "Avengers Doomsday" → "Avengers: Doomsday"; küçük harfle yazılmış "interstellar" Vikipedi'de "İnterstellar" olur → "Interstellar"
      if (p.film) {
        const w = p.query.split(' ');
        const extra = [p.query, ...(w.length > 1 ? [`${w[0]}: ${w.slice(1).join(' ')}`] : [])];
        names = [...new Set([...extra, ...names].flatMap((x) => (/^i/.test(x) ? ['I' + x.slice(1), x] : [x])))].slice(0, 10);
      }
      const q = (await getJson(wikiUrl(host, { titles: names.join('|'), prop: 'pageprops|info', ppprop: 'disambiguation', redirects: '1' }), io))?.query;
      for (const name of names) {
        let t = q?.normalized?.find((x) => x.from === name)?.to || name;
        t = q?.redirects?.find((x) => x.from === t)?.to || t;
        const hit = q?.pages?.find((x) => x.title === t && !x.missing && !x.invalid && x.pageprops?.disambiguation === undefined);
        if (!hit) continue;
        const page = await load(hit.title);
        const type = workType(p.question);
        if (type && !norm(page?.extract || '').slice(0, 600).includes(norm(type))) continue; // aynı adlı başka bir şey
        if (page?.extract && !isList(page)) { top = page; break; }
      }
    }
    let others = [];
    const exact = !!top?.extract;
    if (!exact) {
      // 2) Yoksa ara. Bütün kelimeler bir arada geçmiyorsa herhangi birinin geçmesi yetsin.
      const search = async (q) => ((await getJson(wikiUrl(host, { generator: 'search', gsrsearch: q, gsrlimit: '6', prop: 'extracts|pageprops', exintro: '1', explaintext: '1', exlimit: 'max', ppprop: 'disambiguation' }), io))?.query?.pages || [])
        .filter((x) => x.extract && !isList(x)).sort((x, y) => x.index - y.index);
      let pages = await search(p.query);
      const loose = !pages.length && words.length > 1;
      if (loose) pages = await search(words.join(' OR '));
      pages = pages.filter((x) => !NO_LOOKUP.test(norm(x.title)));
      // Konunun kelimelerinin çoğu sayfanın başında geçmiyorsa bu başka bir konudur (uydurma roman adı gibi)
      const cover = (x, list) => list.filter((w) => overlaps(w, x.title + ' ' + x.extract)).length / (list.length || 1);
      const names = words.filter((w) => /^\p{Lu}/u.test(w));
      pages = pages.filter((x) => cover(x, words) >= (loose ? 0.6 : 0.5) && (!loose || !names.length || cover(x, names) >= 0.6));
      // Filmler: adı sayfa başlığında tam geçen sayfa öne ("Avengers Doomsday" araması Cyclops'u öne çıkarıyordu)
      if (p.film) pages = pages.filter((x) => words.every((w) => overlaps(w, x.title))).concat(pages.filter((x) => !words.every((w) => overlaps(w, x.title))));
      // Özel bir ad soruluyorsa ve hiçbir sayfa yoksa model uydurmasın; genel bir soruysa model kendi bildiğini söylesin
      if (!pages.length) return words.slice(1).some((w) => /^\p{Lu}/u.test(w)) ? { notFound: true, text: 'Vikipedi\'de bununla ilgili bir sayfa bulamadım (aradığım: "' + p.query + '"), bir şey uydurmak da istemiyorum. Adı doğru yazdığından emin misin? Biraz daha bilgi verirsen yardım etmeye çalışırım.' } : { notFound: true, weak: true };
      top = (await load(pages[0].title)) || pages[0];
      others = pages.slice(1);
    }
    if (NO_LOOKUP.test(norm(top.title))) return { notFound: true };
    const meta = { title: top.title, page: top.title, host, sources: [source('vikipedi', pageUrl(host, top.title), top.title)] };

    // "X kimdir / nedir": Vikipedi'nin giriş yazısı zaten cevaptır, modele bozdurmayalım
    const intro = top.extract.split(/\n==/)[0].trim();
    const pure = /^[^'’]+ (kimdir|nedir|kimdi|hakkında (kısa )?bilgi( ver(ir misin)?)?)\s*[?.!]*$|^(who|what) (is|was|are|were) [^'’]+$/iu.test(p.question);
    if (pure && !p.page && (exact || words.every((w) => overlaps(w, top.title))) && intro.length > 60) {
      return { ...meta, text: cutAtSentence(intro, 650) };
    }
    // Filmin kendi sayfası bulunduysa başka sayfalar karışmaz ("kötü karakter kim" sorusuna Cyclops sayfası geliyordu).
    // Konu ve karakter sorularında sayfanın "Konu özeti" ve "Oyuncu kadrosu" bölümleri verilir (2026-12-21).
    if (p.film && words.every((w) => overlaps(w, top.title))) {
      const ctx = filmContext(top.extract, intro, p.question);
      if (ctx) return { ...meta, context: ctx, film: /\bson(u|unu|unda)\b/.test(norm(p.question)) ? 'sonu' : 'konu' };
      others = [];
    }
    // En ilgili cümleler bütün bulunan sayfalardan birlikte seçilir: cevap çoğu zaman ilk sayfada değildi
    // ("Türkiye'nin en yüksek dağı" aramasında ilk sonuç Cilo Dağı, ikinci sonuç Ağrı Dağı)
    // "Neden çıktı?" sorusunda cevap sayfanın "Nedenleri" bölümündedir; cümlelerde "neden" kelimesi geçmeyebilir
    if (p.topic && /\bneden\b/.test(norm(p.question))) {
      const m = /\n==+ *[^\n=]*(?:Neden|Sebep)[^\n=]*==+\n([\s\S]*?)(?=\n==[^=]|$)/i.exec(top.extract);
      const part = m && m[1].replace(/\n==+[^\n]*==+\n/g, '\n').trim();
      if (part && part.length > 150) return { ...meta, context: `${cutAtSentence(intro, 300)}\nNedenleri: ${cutAtSentence(part, 1200)}`, asked: p.asked };
    }
    const { text, best, weak } = bestPassages(p.topic ? [top] : [top, ...others], p.question, p.topic ? 1600 : 900);
    // Soruyla yeterince ilgili cümle yoksa modele hiç verme: alakasız yazı, bildiği şeyi de yanlış söyletiyordu
    if (!exact && weak) return { notFound: true, weak: true };
    const used = best || top;
    return { ...meta, title: used.title, page: used.title, sources: [source('vikipedi', pageUrl(host, used.title), used.title)], context: text, ...(p.topic && { asked: p.asked }) };
  },
};

// Film sorusu için sayfanın ilgili bölümleri; başka tür soruda (yönetmen, tarih) boş döner, cümle seçimi çalışır
function filmContext(extract, intro, question) {
  const t = norm(question);
  const section = (re) => { const m = new RegExp(`\\n==+ *(?:${re})[^\\n=]*==+\\n([\\s\\S]*?)(?=\\n==[^=]|$)`, 'i').exec(extract); return m ? m[1].replace(/\n==+[^\n]*==+\n/g, '\n').trim() : ''; };
  const people = /\b(karakter\w*|oyuncu\w*|basrol\w*|kotu adam\w*|kim(ler)? oyn\w*)\b/.test(t);
  if (!people && !/\b(konu\w*|anlat\w*|hakkinda|nedir|neydi|son(u|unu|unda))\b/.test(t)) return '';
  const plot = section('Konu|Özet|Olay örgüsü|Hikâye|Hikaye');
  const cast = people ? section('Oyuncu|Karakter|Kadro').split('\n').map((x) => x.split(/:|(?<=rolünde)/)[0].trim()).filter((x) => x.length > 5 && x.length < 90).slice(0, 12).join('; ') : '';
  if (!plot && !cast) return '';
  const ending = /\bson(u|unu|unda)\b/.test(t) && plot.length > 900;
  return [cutAtSentence(intro, 400), plot && `Konusu: ${ending ? `… ${plot.slice(-700).replace(/^\S*\s/, '')}` : cutAtSentence(plot, people ? 450 : 800)}`, cast && `Oyuncular ve karakterler: ${cast}`].filter(Boolean).join('\n');
}

// İki yazıda ortak kelime var mı (Türkçe ekler yüzünden kelimelerin başına bakılır)
const stem = (w) => w.slice(0, w.length > 6 ? 5 : Math.max(3, w.length - 1));
function overlaps(a, b) {
  const words = norm(b).split(' ');
  return norm(a).split(' ').some((x) => x.length >= 2 && words.some((y) => (x.length < 4 ? y === x : y.startsWith(stem(x)))));
}

// Sayfalardan soruyla en ilgili cümleleri seç (en ilgilisi önde). Az ve isabetli cümle hem daha hızlı okunur
// hem de küçük modeli şaşırtmaz ("Ay'a ilk ayak basan" sorusunda araya giren "ilk insansız görev" cümlesini seçmişti).
function splitSentences(body) {
  return body.split(/\n==+ *(?:Kaynakça|Ayrıca bakınız|Dış bağlantılar|Notlar|Galeri|References|See also|External links)/i)[0]
    .replace(/^=+ .* =+$/gm, '').replace(/\{\\displaystyle[^\n]*\}/g, ' ')
    .split(/\n+|(?<=[a-zçğıöşü0-9)"”][.!?]) +(?=[A-ZÇĞİÖŞÜ"“])/)
    .map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.length > 25 && x.length < 600);
}
const ASK_WORDS = /^(hangi|hangisidir|nedir|kimdir|kac|kactir|kim|nasil|neden|icin|olan|olarak|hakkinda|zaman|peki|bir|bilinen|vardir|yil|yili|yilda|who|what|when|the|was|did)$/;
function bestPassages(pages, question, max) {
  const q = norm(question);
  const keys = [...new Set(q.split(' ').filter((w) => w.length >= 2 && !ASK_WORDS.test(w) && !/^(nin|nun|in|un|yi|yu|da|de|ta|te|ya|ye)$/.test(w)).map((w) => (w.length < 4 ? w : stem(w))))];
  const wantsNumber = /\bkac|ne zaman|hangi yil|ne kadar|how many|when\b/.test(q);
  const superlative = /\ben (\w+) (?:\w+ )??(\w+) (?:hangisi|nere|kim|nedir)/.exec(q);
  const has = (words, k) => words.some((w) => (k.length < 3 ? w === k : w.startsWith(k)));
  const list = pages.flatMap((page, pi) => {
    const title = norm(page.title).split(' ');
    return splitSentences(page.extract || '').map((text, i) => {
      const words = norm(text).split(' ');
      // Cümlede geçen soru kelimeleri + sayfanın başlığında geçenler (biraz daha az değerli)
      let score = keys.reduce((n, k) => n + (has(words, k) ? 1 : has(title, k) ? 0.6 : 0), 0);
      // Soruda yan yana duran kelimeler cümlede de yan yanaysa: "en yüksek dağı"
      for (let j = 1; j < keys.length; j++) if (words.some((w, x) => w.startsWith(keys[j - 1]) && words[x + 1]?.startsWith(keys[j]))) score += 0.4;
      // "en büyük gezegen": aynı sıfat ve ad yakın durmalı; "2. en yüksek" cevap değildir
      let top1 = !superlative;
      if (superlative) {
        const x = words.findIndex((w, n) => w === 'en' && words[n + 1]?.startsWith(stem(superlative[1])));
        const noun = x < 0 ? -1 : words.slice(x + 2, x + 6).findIndex((w) => w.startsWith(stem(superlative[2])));
        if (noun >= 0 && !/^(\d+|ikinci|ucuncu|dorduncu|besinci)$/.test(words[x - 1] || '')) { score += noun === 0 ? 1.5 : 0.8; top1 = true; } else score -= 0.5;
      }
      const covered = keys.filter((k) => has(words, k) || has(title, k)).length / (keys.length || 1);
      if (wantsNumber && /\d/.test(text)) score += 0.8;
      return { text, page, ok: top1 && covered >= 0.5, score: score + (i === 0 ? 0.5 : 0) - Math.min(i, 200) * 0.002 - pi * 0.05 - (text.length > 350 ? 0.4 : 0) };
    });
  }).sort((x, y) => y.score - x.score);
  // Her sayfanın ilk cümlesi (konunun ne olduğu) ana sayfada her zaman bulunsun
  const first = list.find((x) => x.page === pages[0] && (pages[0].extract || '').replace(/\s+/g, ' ').trim().startsWith(x.text.slice(0, 40)));
  const picked = [];
  let size = 0;
  for (const x of [...list.slice(0, 2), ...(first ? [first] : []), ...list.slice(2, 7)]) {
    if (picked.includes(x) || (picked.length && (size + x.text.length > max || x.score < list[0].score - 2.5))) continue;
    picked.push(x);
    size += x.text.length;
  }
  return { text: picked.map((x) => '- (' + x.page.title + ') ' + x.text).join('\n'), best: list[0]?.page, weak: !list[0]?.ok };
}

// Vikisözlük sayfasından anlamları çıkar: [{ lang, items }]
function parseDictionary(extract) {
  const out = [];
  const KIND = /^(ad|isim|özel ad|eylem|fiil|ön ad|sıfat|belirteç|zarf|ünlem|bağlaç|ilgeç|edat|adıl|zamir|deyim|atasözü|kısaltma|söz öbeği)( \d+)?$/i;
  for (const part of `\n${extract}`.split(/\n== (?=[^=])/).slice(1)) {
    const lang = part.split(' ==')[0].trim();
    if (!/^(Türkçe|İngilizce|Almanca|Fransızca|İspanyolca)$/.test(lang)) continue;
    const items = [];
    for (const sec of part.split(/\n(?===)/).slice(1)) {
      const head = /^=+ *([^=]+?) *=+/.exec(sec);
      if (!head || !KIND.test(head[1].trim())) continue;
      // İlk satır çekim bilgisidir: "kalem (belirtme hâli kalemi, …)". Anlamlardan sonra gelen örnek cümleler atlanır.
      const lines = sec.slice(head[0].length).split('\n').map((x) => x.trim()).filter(Boolean)
        .filter((x) => !/belirtme hâli|çoğulu|geniş zaman|üçüncü tekil|karşılaştırma|üstünlük|third-person|^(Eş|Zıt) anlam/i.test(x) && !/ [-–—] [A-ZÇĞİÖŞÜ][^ ]+( [A-ZÇĞİÖŞÜ].*)?$/.test(x));
      const hasLower = lines.some((x) => /^[(a-zçğıöşü]/.test(x));
      for (const x of lines) if (!(hasLower && /^[A-ZÇĞİÖŞÜ].*[.!?]$/.test(x)) && x.length < 220 && !NO_LOOKUP.test(norm(x))) items.push(x);
    }
    if (items.length) out.push({ lang, items });
  }
  return out.sort((a, b) => (b.lang === 'Türkçe') - (a.lang === 'Türkçe'));
}

// Plana göre kaynağa git. Hata olursa { error } döner, uygulama internetsiz cevaplamaya devam eder.
async function runLookup(p, { fetch = globalThis.fetch, signal, retryMs = 1500 } = {}) {
  try {
    const r = await RUN[p.kind](p, { fetch, signal });
    // Kaynaktan gelen yazı da uygunsuz kelime kontrolünden geçer
    if (r.text && p.source.startsWith('viki') && NO_LOOKUP.test(norm(r.text))) return p.film ? { notFound: true, text: FILM_NOT_FOUND } : { notFound: true };
    if (p.film && r.notFound && !r.text) return { notFound: true, text: FILM_NOT_FOUND };
    return r;
  } catch (err) {
    if (signal?.aborted) throw err;
    // "Çok yoğun" çoğu zaman bir iki saniyede geçer: bir kere daha denenir
    if (retryMs && err instanceof LookupError && /yoğun/.test(err.message)) {
      await new Promise((r) => setTimeout(r, retryMs));
      signal?.throwIfAborted?.();
      return runLookup(p, { fetch, signal, retryMs: 0 });
    }
    return { error: err instanceof LookupError ? err.message : 'internete ulaşılamadı' };
  }
}

// İnternete bakılamadığında (kapalı, izin yok, bağlantı yok) ne olacak?
// Her gün değişen bilgiyi model bilemez ("1 euro = 9,54 TL" diye uyduruyordu) → sabit cevap.
// Diğer bilgi sorularını model cevaplar, altına yanılabileceği yazılır.
const LIVE = { kur: 'Güncel kurları', hava: 'Hava durumunu', gunes: 'Gün doğumu ve batımı saatlerini', deprem: 'Son depremleri', paket: 'Paketlerin son sürümünü', puan: 'Güncel puan durumunu', dizi: 'Dizilerin bölüm ve yayın tarihlerini', yer: 'Bu yerin adresini', urun: 'Bu ürünün besin değerlerini', oyun: 'Şu an hangi oyunların bedava olduğunu', yol: 'İki yer arasındaki yolu', otopark: 'Otoparklardaki boş yerleri', trafik: 'Trafiğin şu anki durumunu', yakin: 'Bir yerdeki müze, hastane gibi yerleri', coin: 'Kripto para fiyatlarını', alan: 'Bir sitenin adresinin ne zaman alındığını', cevre: 'Ülkelerin güncel elektrik ve karbon verilerini' };
// Kullanıcı internete izin vermediyse ya da internet kapalıysa: model kendi hafızasından cevaplar (bkz. main.js MEMORY_NOTE)
const OFFLINE_NOTE = '⚠️ Bunu kendi hafızamdan yazdım (internete bakılmadı), yanlış olabilir. Önemli bilgileri güvenilir bir kaynaktan kontrol et.';
const FILM_NOT_FOUND = 'Vikipedi\'de bu film ya da dizi hakkında net bir sayfa bulamadım, konusunu ya da oyuncularını uydurmak da istemiyorum. Adını tam yazarsan (örneğin "Avengers: Doomsday") tekrar bakarım.';
function offlineReply(plan, { off = false, error = '' } = {}) {
  const kind = plan.ask ? 'hava' : plan.kind;
  const movable = kind === 'tatil' && (!plan.holiday || /^Eid/.test(plan.holiday));
  // Filmler ve diziler: küçük model konuyu, oyuncuları, tarihleri uyduruyor → internetsiz cevap yok
  const what = plan.film ? 'Filmler ve diziler hakkındaki bilgileri' : LIVE[kind] || (movable ? 'Bu tarihi' : '');
  // Kaynağa bakılmak istendi ama ulaşılamadı: model en büyük volkanı uyduruyordu → uydurma, söyle (Safa'nın onayı, 2026-12-22).
  // Altta "Yapay zekâ cevaplasın" düğmesi çıkar; internetsiz kullanan yine cevap alabilir.
  if (!what && error && plan.kind === 'viki') return { text: `Bunu doğru söyleyebilmek için ${plan.sourceName} sitesine bakacaktım ama şu an ulaşamadım (${error}). Uydurmak istemiyorum; biraz sonra tekrar sorar mısın?` };
  if (!what) return { note: error ? `${plan.sourceName} kullanılamadı (${error}). ${OFFLINE_NOTE}` : OFFLINE_NOTE };
  const how = error ? `Ama ${plan.sourceName} sitesine şu an ulaşamadım (${error}). Biraz sonra tekrar dener misin?`
    : off ? 'İstersen yukarıdaki "İnternet" düğmesinden izin ver, sonra tekrar sor.'
      : 'Fikrin değişirse tekrar sor, "Bu sefer bak" düğmesine bas.';
  // Bakılamadıysa hiç olmazsa kullanıcı kendisi bakabilsin: altta arama düğmesi çıkar (bkz. main.js)
  const dugme = kind === 'yer' ? { harita: plan.query } : kind === 'yol' ? { harita: `${plan.a[0]} ${plan.b[0]} yol tarifi` } : kind === 'otopark' ? { harita: `${plan.ilce} otopark`.trim() } : kind === 'trafik' ? { harita: 'İstanbul trafik' } : kind === 'yakin' ? { harita: `${plan.sehir[0]} ${plan.ad}` } : ['puan', 'dizi', 'urun', 'oyun', 'deprem', 'coin', 'cevre'].includes(kind) ? { ara: true } : {};
  return { text: `${what} internete bakmadan bilemem, uydurmak da istemiyorum. ${how}`, ...dugme };
}

module.exports = { norm, overlaps, NO_LOOKUP, PERSONAL_DATA, offlineReply, planLookup, runLookup, isAllowedUrl, SOURCES, ASK_CITY, findCity, topicOf, parseDictionary, bestPassages };
