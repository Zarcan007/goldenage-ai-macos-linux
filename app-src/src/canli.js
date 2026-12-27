// Canlı kaynaklar (0.2.2): Süper Lig puan durumu, dizi bölümleri, "nerede" soruları, ürünlerin kalorisi.
// Cevap modele yazdırılmaz, doğrudan kaynaktaki veriden kurulur. web-lookup.js bunları kendi kaynaklarına ekler;
// izin kartı, adres denetimi, zaman aşımı ve önbellek oradaki kuralların aynısıdır.
module.exports = ({ norm, topicOf, overlaps, getJson, source, pageUrl, wikiUrl, num, NO_LOOKUP }) => {
  const duzYazi = (h) => String(h || '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&quot;/g, "'").replace(/\s+/g, ' ').trim();
  const gun = (d, opts = {}) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', ...opts });

  // ---------- Süper Lig puan durumu (Vikipedi) ----------
  const KISA = { gs: 'galatasaray', cimbom: 'galatasaray', fb: 'fenerbahce', fener: 'fenerbahce', bjk: 'besiktas', kartal: 'besiktas', ts: 'trabzonspor', trabzon: 'trabzonspor', basaksehir: 'istanbul basaksehir', rize: 'caykur rizespor', rizespor: 'caykur rizespor' };
  const TAKIM = /\b(galatasaray|gs|cimbom|fenerbahce|fener|fb|besiktas|bjk|trabzonspor|trabzon|ts|basaksehir|rizespor|\w{3,}spor|goztepe|kasimpasa|amed\w*|corum|genclerbirligi)(in|un|nin|nun|i|yi|a|ya)?\b/;
  const BASKA_LIG = /\b(sampiyonlar ligi|avrupa ligi|konferans ligi|premier|la liga|serie a|bundesliga|ligue|1 lig|2 lig|3 lig|birinci lig|tff|basketbol|voleybol|hentbol|amator|kadinlar|u ?1\d|turkiye kupasi|hazirlik|euroleague|espor|okul\w*|sinif\w*|mahalle)\b/;
  const GECMIS = /\b(1[89]|20)\d\d\b|\b(gecen|onceki|gecmis) (sezon|yil|sene)|\btarih\w*|\bilk\b|\btoplam\b|\bkac kez|\bkac kere|\bkac defa/;
  const SIRA = [['birinci|lider|kim onde|zirve\\w*', 1], ['ikinci', 2], ['ucuncu', 3], ['dorduncu', 4], ['besinci', 5]];
  function puanPlan(t) {
    if (BASKA_LIG.test(t) || GECMIS.test(t) || /\b(sence|tahmin\w*|olur mu|olacak|yaz|hikaye|siir|nasil hesaplanir|nedir$|ne demek)\b/.test(t)) return null;
    const lig = /\bsuper lig\w*/.test(t);
    const istek = lig ? /\b(puan (durumu|tablosu|cetveli)|siralama\w*|birinci|ikinci|ucuncu|dorduncu|besinci|sonuncu|lider\w*|kim onde|zirve\w*|kacinci|kac puan\w*|kume dusme|tablo\w*)\b/.test(t)
      : /\bpuan (durumu|tablosu|cetveli)\b/.test(t) || (TAKIM.test(t) && /\b(kacinci( sirada)?|kac puan(da|i var|i|la)?|ligde kacinci|siralamasi)\b/.test(t));
    if (!istek) return null;
    const d = new Date();
    const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
    return ['vikipedi', 'puan', `${y}-${String((y + 1) % 100).padStart(2, '0')} Süper Lig puan durumu`, { soru: t }];
  }
  function tabloOku(html) {
    const bas = html.search(/<table[^>]*wikitable/);
    const son = html.indexOf('</table>', bas);
    if (bas < 0 || son < 0) return null;
    const satirlar = [];
    for (const tr of html.slice(bas, son).split(/<tr[^>]*>/).slice(2)) {
      const h = [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)(?=<\/t[hd]>|<t[hd]|$)/g)].map((m) => duzYazi(m[1]).replace(/[−–]/g, '-'));
      const [sira, takim, o, g, b, m, ag, yg, gf, p] = h;
      const s = { sira: +sira, takim: String(takim || '').replace(/\s*\([^)]*\)$|\[.*$/g, '').trim(), o: +o, g: +g, b: +b, m: +m, ag: +ag, yg: +yg, gf, p: +String(p).replace(/\D.*$/, '') };
      // Tablo bozulmuşsa ya da sütunları değiştiyse yanlış puan söylemektense hiç söyleme
      if (!s.takim || [s.sira, s.o, s.g, s.b, s.m, s.p].some((x) => !Number.isInteger(x)) || s.g + s.b + s.m !== s.o) return null;
      satirlar.push(s);
    }
    const tarih = /(\d{1,2} [A-ZÇĞİÖŞÜa-zçğıöşü]+ \d{4}) tarihi/.exec(duzYazi(html.slice(son, son + 1500)))?.[1] || '';
    return satirlar.length >= 10 && satirlar.every((s, i) => s.sira === i + 1) ? { satirlar, tarih } : null;
  }
  async function puan(p, io) {
    const sayfa = `Şablon:${p.query}`;
    const d = await getJson(`https://tr.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'parse', page: sayfa, prop: 'text', format: 'json', formatversion: '2' })}`, io);
    const tablo = d?.parse?.text && tabloOku(d.parse.text);
    if (!tablo) return { notFound: true, ara: true, text: 'Süper Lig\'in güncel puan durumunu kaynakta okuyamadım, uydurmak da istemiyorum. Buradan bakabilirsin: ⚽' };
    const { satirlar: s, tarih } = tablo;
    const t = p.soru;
    const satir = (x) => `| ${x.sira} | ${x.takim} | ${x.o} | ${x.g} | ${x.b} | ${x.m} | ${x.gf} | **${x.p}** |`;
    const cizelge = (liste) => `| Sıra | Takım | O | G | B | M | Av | Puan |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n${liste.map(satir).join('\n')}`;
    const kelimeler = t.split(' ').map((w) => KISA[w] || w);
    const takim = s.find((x) => { const n = norm(x.takim); return kelimeler.some((w) => w === n || (n.length > 4 && w.startsWith(n)) || n.split(' ').some((y) => y.length > 4 && w.startsWith(y))); });
    const sira = /\bsonuncu\b/.test(t) ? s.length : SIRA.find(([re]) => new RegExp(`\\b(${re})\\b`).test(t))?.[1];
    let metin;
    if (takim) {
      metin = `**${takim.takim} ${takim.sira}. sırada, ${takim.p} puanı var.**\n\n${takim.o} maçta ${takim.g} galibiyet, ${takim.b} beraberlik, ${takim.m} mağlubiyet.`
        + (takim.sira > 1 ? ` Lider ${s[0].takim} ile arasında ${s[0].p - takim.p} puan var.` : ` En yakın rakibi ${s[1].takim} (${s[1].p} puan).`);
    } else if (sira) {
      const x = s[sira - 1];
      const yakin = sira === s.length ? s.slice(-5) : s.slice(0, 5);
      metin = `**Süper Lig'de ${sira === s.length ? 'son' : `${sira}.`} sırada ${x.takim} var (${x.p} puan).**\n\n${cizelge(yakin)}`;
    } else metin = `**Süper Lig puan durumu**\n\n${cizelge(s)}`;
    return {
      text: `${metin}\n\n${tarih ? `Tablo ${tarih} tarihine kadar oynanan maçları içeriyor` : 'Tabloyu Vikipedi gönüllüleri güncelliyor'}; yeni biten maçlar henüz eklenmemiş olabilir.`,
      ara: true,
      sources: [source('vikipedi', pageUrl('tr.wikipedia.org', sayfa), p.query)],
    };
  }

  // ---------- Diziler: bölüm, sezon, yeni bölüm tarihi (TVmaze) ----------
  const DIZI_SOR = /\b((yeni|son|sonraki|gelecek|siradaki) (bolum|sezon)\w*|(kac|\d+) (bolum|sezon)\w*|(bolum|sezon)\w* ne zaman)\b/;
  const DIZI_DURUM = /\bdizi\w*\b.{0,30}\b(bitti mi|devam ediyor mu|final yapti mi|hangi (gun|kanal\w*)|ne zaman (basladi|bitti|final))\b/;
  const DIZI_DEGIL = /\b(kitap\w*|kitab\w*|roman\w*|oyun\w*|universite\w*|fakulte\w*|hastane\w*|okul\w*|lise\w*|ders\w*|test\w*|unite\w*|sinav\w*|futbol\w*|mac\w*|lig\w*|sure\w*|kuran|konu\w*|anlat\w*|ozet\w*|oyuncu\w*|kim|yaz|oner\w*|sence|izledim|izleyelim|izliyorum|benim|bana|bizim|spotify|podcast\w*|fortnite|valorant|pubg|manga|film\w*|yonetmen\w*|para|maas\w*|mevsim\w*|indirim\w*|turizm)\b/;
  const DIZI_AT = /^(dizi\w*|bolum\w*|sezon\w*|kac|tane|yeni|son|sonraki|gelecek|siradaki|ne|zaman|hangi|gun|gunu|kanal\w*|bitti|bitecek|bitiyor|mi|mu|var|cikti|cikacak|cikiyor|cikar|geliyor|gelecek|geldi|yayin\w*|yayinda|surdu|suruyor|surer|toplam|toplamda|devam|ediyor|edecek|final|yapti|yapacak|basladi|baslayacak|basliyor|olacak|oldu|oynuyor|\d+|anime\w*|adli|peki|acaba|kanka|aga|bro|nin|nun|in|un|si|su)$/;
  function diziPlan(text, t) {
    if (!(DIZI_SOR.test(t) || DIZI_DURUM.test(t)) || DIZI_DEGIL.test(t) || text.length > 90) return null;
    const ad = text.replace(/[?!.,;"“”]/g, ' ').split(/\s+/).map((w) => w.replace(/['’]\p{L}*$/u, '')).filter((w) => w && !DIZI_AT.test(norm(w))).join(' ').trim();
    if (norm(ad).length < 3 || ad.split(' ').length > 6) return null;
    const acik = /\b(dizi|anime)\w*/.test(t);
    return ['tvmaze', 'dizi', ad, { question: text, soru: t, host: 'tr.wikipedia.org', ...(acik && { film: true }) }];
  }
  const DURUM = { Running: 'devam ediyor', Ended: 'bitti', 'To Be Determined': 'yeni sezonu belli değil', 'In Development': 'hazırlanıyor' };
  const DIL = { English: 'İngilizce', Japanese: 'Japonca', Turkish: 'Türkçe', Korean: 'Korece', Spanish: 'İspanyolca', German: 'Almanca', French: 'Fransızca', Italian: 'İtalyanca', Chinese: 'Çince', Arabic: 'Arapça' };
  async function dizi(p, io, viki) {
    const liste = await getJson(`https://api.tvmaze.com/search/shows?${new URLSearchParams({ q: p.query })}`, io);
    const uygun = (Array.isArray(liste) ? liste : []).map((x) => x.show).filter((s) => s?.name && !(s.genres || []).includes('Adult') && !NO_LOOKUP.test(norm(s.name)));
    const ad = norm(p.query);
    let tam = uygun.filter((s) => norm(s.name) === ad);
    if (/\banime\b/.test(p.soru) && tam.some((s) => s.language === 'Japanese')) tam = tam.filter((s) => s.language === 'Japanese');
    // Tam ad tutmuyorsa başka bir diziyi anlatmaktansa eski yola (Vikipedi) dönülür
    if (!tam.length) return p.film ? viki({ ...p, source: 'vikipedi' }, io) : { notFound: true };
    const bloklar = [];
    const kaynaklar = [];
    for (const s of tam.slice(0, 2)) {
      const d = await getJson(`https://api.tvmaze.com/shows/${Number(s.id)}?embed[]=episodes&embed[]=nextepisode`, io);
      const simdi = Date.now();
      const bolumler = (d?._embedded?.episodes || []).filter((e) => e.type === 'regular');
      const cikan = bolumler.filter((e) => e.airstamp && Date.parse(e.airstamp) <= simdi);
      const son = cikan.at(-1);
      const sonraki = d?._embedded?.nextepisode;
      const yilli = bolumler.some((e) => e.season > 1900); // One Piece gibi dizilerde kaynak sezon yerine yıl yazıyor
      const kod = (e) => (yilli ? '' : ` (${e.season}. sezon ${e.number ? `${e.number}. bölüm` : 'özel bölüm'})`);
      const zaman = (e) => gun(new Date(e.airstamp), { weekday: 'long' });
      const sat = [`- **Durumu:** ${DURUM[s.status] || 'bilinmiyor'}${s.premiered ? ` (başlangıç: ${gun(new Date(`${s.premiered}T12:00:00`))}${s.ended ? `, bitiş: ${gun(new Date(`${s.ended}T12:00:00`))}` : ''})` : ''}`];
      if (cikan.length) sat.push(`- **Yayınlanan:** ${yilli ? '' : `${new Set(cikan.map((e) => e.season)).size} sezon, `}${num(cikan.length, 0)} bölüm`);
      if (sonraki?.airstamp) sat.push(`- **Sıradaki bölüm:** ${zaman(sonraki)}${kod(sonraki)}`);
      else if (s.status !== 'Ended') sat.push('- **Sıradaki bölüm:** Kaynakta tarihi yok');
      if (son) sat.push(`- **Son çıkan bölüm:** ${zaman(son)}${kod(son)}`);
      const kanal = (s.webChannel || s.network)?.name;
      if (kanal) sat.push(`- **Kanal:** ${kanal}`);
      bloklar.push(`**${s.name}**${tam.length > 1 ? ` (${[s.premiered?.slice(0, 4), DIL[s.language]].filter(Boolean).join(', ')})` : ''}\n\n${sat.join('\n')}`);
      if (/^https:\/\/www\.tvmaze\.com\//.test(s.url)) kaynaklar.push(source('tvmaze', s.url, s.name));
    }
    return { text: `${bloklar.join('\n\n')}\n\nTarihler kanalın son kararıyla değişebilir, bölüm sayısı da kaynakta eksik kalmış olabilir.`, sources: kaynaklar };
  }

  // ---------- "X nerede" (OpenStreetMap, Nominatim) ----------
  const YER_TURU = /\b(lise|okul|ilkokul|ortaokul|universite|kampus|fakulte|kolej|hastane|avm|alisveris merkezi|park|muze|cami|camii|kilise|kule|stadyum|stadi|stat|arena|istasyon|metro|otogar|havalimani|havaalani|kutuphane|meydan|cadde|caddesi|sokagi|bulvari|mahalle|otel|iskele|kopru|saray|sarayi|kalesi|plaj|carsi|carsisi|pazari|tiyatro|sahne|sinemasi|adliye|belediye|kaymakamlig|muhtarlig|anitkabir|aniti|turbe|hamam|hani|bedesten|luna ?park|hayvanat bahcesi|akvaryum|marina|spor salonu|saglik ocagi|ptt)\w*\b/;
  const YER_SOR = /^(.{3,70}?) (tam olarak |simdi |acaba )?(nerede|nerde|neresi|nerededir|neredeydi|nerde kaliyor|nerede kaliyor|hangi (semtte|ilcede|mahallede|sehirde|ilde|semt|ilce)|adresi( ne| nedir)?|nerede bulun(ur|uyor)|konumu( ne| nedir)?)$/;
  const YER_DEGIL = /\b(en yakin\w*|yakin\w*|benim|bizim|evim\w*|okulum\w*|okulumuz\w*|lisem\w*|kaldi\w*|kayip|unuttum|cekildi|yasadi|dogdu|savasi\w*|imparatorlu\w*|oynuyor|satil\w*|bulabilirim|e ?posta|mail|web|site\w*|ip|oyun\w*|minecraft|gta|film\w*|dizi\w*|harry potter|ilk|en (buyuk|eski|uzun|yuksek|kucuk|iyi|guzel|kalabalik))\b/;
  const YER_AT = /^(tam|olarak|acaba|simdi|nerede(dir|ydi)?|nerde|neresi|kaliyor|bulunur|bulunuyor|hangi|semtte|ilcede|mahallede|sehirde|ilde|semt|ilce|adresi|konumu|nedir|ne)$/;
  function yerPlan(text, t) {
    if (!YER_SOR.test(t) || YER_DEGIL.test(t)) return null;
    // Soru kelimeleri atılır, yer türü kalan adda aranır ("alanya hangi ilde" içindeki "han" han sanılıyordu)
    const ad = topicOf(text.replace(/[?!.,;"“”]/g, ' ').split(/\s+/).filter((w) => w && !YER_AT.test(norm(w))).join(' '));
    if (!YER_TURU.test(norm(ad))) return null;
    return norm(ad).length >= 4 && ad.split(' ').length <= 7 ? ['osm', 'yer', ad] : null;
  }
  async function yer(p, io) {
    const d = await getJson(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: p.query, format: 'jsonv2', limit: '8', addressdetails: '1', 'accept-language': 'tr' })}`, io);
    const bulunan = [];
    for (const x of Array.isArray(d) ? d : []) {
      const ad = x.name || String(x.display_name || '').split(',')[0];
      // Aranan adın bütün kelimeleri bulunan yerde geçmeli ("Vefa Lisesi" ararken başka lise gelmesin)
      if (!ad || !p.query.split(' ').every((w) => overlaps(w, x.display_name)) || !p.query.split(' ').some((w) => overlaps(w, ad))) continue;
      const a = x.address || {};
      const il = a.province || a.state || a.city || '';
      const ilce = [a.town, a.city_district, a.county, a.city, a.village].find((y) => y && norm(y) !== norm(il)) || '';
      const mah = a.suburb || a.neighbourhood || a.quarter || '';
      const bolge = [mah, ilce, il, a.country_code !== 'tr' ? a.country : ''].filter((y, i, l) => y && l.findIndex((z) => norm(z) === norm(y)) === i);
      const ayni = bulunan.find((y) => norm(y.ad) === norm(ad) && y.il === il && y.ilce === ilce);
      if (ayni || !bolge.length) continue;
      bulunan.push({ ad, il, ilce, bolge, yol: a.road ? `${a.road}${a.house_number ? ` No: ${a.house_number}` : ''}` : '', url: /^(node|way|relation)$/.test(x.osm_type) ? `https://www.openstreetmap.org/${x.osm_type}/${Number(x.osm_id)}` : '' });
    }
    if (!bulunan.length) return { notFound: true, harita: p.query, text: `Haritada "${p.query}" adında bir yer bulamadım, tahmin de etmek istemiyorum. Google Haritalar'dan bakabilirsin: 🗺️` };
    const [ilk] = bulunan;
    const ayniAd = bulunan.filter((x) => norm(x.ad) === norm(ilk.ad));
    const kaynaklar = [source('osm', ilk.url || 'https://www.openstreetmap.org/copyright', ilk.ad)];
    if (ayniAd.length > 1) {
      return { text: `Bu adda birden fazla yer var:\n\n${ayniAd.slice(0, 4).map((x) => `- **${x.ad}:** ${x.bolge.join(', ')}`).join('\n')}\n\nŞehrini ya da ilçesini de yazarsan tam yerini söyleyebilirim. 🗺️`, harita: p.query, sources: kaynaklar };
    }
    return { text: `**${ilk.ad}**\n\n- **Yeri:** ${ilk.bolge.join(', ')}${ilk.yol ? `\n- **Adresi:** ${ilk.yol}` : ''}`, harita: [ilk.ad, ilk.ilce, ilk.il].filter(Boolean).join(' '), sources: kaynaklar };
  }

  // ---------- Paketli ürünün kalorisi ve içindekiler (Open Food Facts) ----------
  const URUN_SOR = /\b(kac kalori(dir)?|kalorisi( ne| nedir| kac| ne kadar)?|kac kcal|besin deger\w*|icindekiler\w*|kac gram (seker|yag|protein)|ne kadar seker|sekeri ne kadar)\b/;
  const URUN_DEGIL = /\b(yak\w*|gunde|gunluk|almali\w*|aliyorum|harca\w*|egzersiz\w*|kos\w*|yuru\w*|yuzm\w*|sinav|mekik|uyku\w*|uyurken|kilo\w*|zayif\w*|diyet\w*|insan\w*|vucut|vucud\w*|joule|jul|nedir$|hesapla\w*|ihtiyac\w*|1 gram|bir gram|ben|benim|bana|yedim|yesem|ictim|en az|en cok|kitab\w*|kitap\w*|kac cal)\b/;
  const GENEL = new RegExp('^(elma|armut|muz|portakal|mandalina|karpuz|kavun|cilek|uzum|incir|kiraz|kayisi|seftali|limon|ananas|avokado|domates|salatalik|patates|sogan|havuc|marul|ispanak|brokoli|yumurta|ekmek|simit|pogaca|borek|pilav|pirinc|bulgur|makarna|corba|mercimek|nohut|fasulye|kuru|tavuk|et|balik|kofte|kebap|doner|lahmacun|pide|pizza|hamburger|burger|tost|sandvic|patso|salata|sut|yogurt|ayran|peynir|kasar|tereyagi|zeytin|zeytinyagi|bal|recel|pekmez|seker|cay|kahve|su|cikolata|biskuvi|gofret|cips|dondurma|baklava|kunefe|sutlac|kek|kurabiye|findik|fistik|ceviz|badem|cekirdek|misir|protein|yag|karbonhidrat|alkol|haslanmis|izgara|kizarmis|firinda|sade|sekerli|sekersiz|dilim|tabak|bardak|kase|porsiyon|adet|tane|kasik|paket|ince|tam|bugday|beyaz|yesil|kirmizi|buyuk|kucuk|orta|boy)(si|i|u|li|lu|nin|in|un|unun|inin)?$');
  const URUN_AT = /^(kac|kalori\w*|kcal|kadar|ne|nedir|besin|deger\w*|icindekiler\w*|gram|seker\w*|yag|yagi|protein|var|icinde|bir|1|100|tane|adet|paket\w*|kutu|sise|bardak|peki|acaba|kanka|\d+|gr|ml|g|nin|nun|in|un|da|de)$/;
  function urunPlan(text, t) {
    if (!URUN_SOR.test(t) || URUN_DEGIL.test(t) || text.length > 90) return null;
    const ad = text.replace(/[?!.,;%"“”]/g, ' ').split(/\s+/).map((w) => w.replace(/['’]\p{L}*$/u, '')).filter((w) => w && !URUN_AT.test(norm(w))).join(' ').trim();
    const k = norm(ad).split(' ').filter(Boolean);
    // "elma kaç kalori", "bir dilim ekmek" paketli ürün değildir; veri tabanı elma suyu getirir
    if (!k.length || k.length > 6 || norm(ad).length < 3 || k.every((w) => GENEL.test(w))) return null;
    return ['off', 'urun', ad];
  }
  const sayi = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : typeof x === 'string' && x.trim() && Number.isFinite(Number(x)) ? Number(x) : null);
  async function urun(p, io) {
    const alan = 'code,product_name,product_name_tr,brands,quantity,nutriments,ingredients_text_tr,countries_tags,unique_scans_n';
    const d = await getJson(`https://search.openfoodfacts.org/search?${new URLSearchParams({ q: p.query.replace(/["():*?\\/[\]{}^~+-]/g, ' '), page_size: '40', langs: 'tr,en', fields: alan })}`, io);
    const kel = norm(p.query).split(' ');
    const aday = [];
    for (const x of d?.hits || []) {
      const marka = [].concat(x.brands || []).map((b) => String(b).replace(/^\w\w:/, '')).join(', ');
      const ad = String(x.product_name_tr || x.product_name || '').trim();
      const n = x.nutriments || {};
      const kcal = sayi(n['energy-kcal_100g']);
      const adKel = norm(`${ad} ${marka}`).split(' ');
      if (!ad || ad.length > 90 || !/^\d{6,14}$/.test(String(x.code)) || NO_LOOKUP.test(norm(`${ad} ${marka}`))) continue;
      // Her kelime üründe geçmeli; değerler olabilecek sınırlar içinde olmalı (kullanıcılar elle giriyor)
      if (!kel.every((w) => adKel.some((y) => y === w || (w.length > 4 && y.startsWith(w.slice(0, -1))))) || kcal === null || kcal < 0 || kcal > 930) continue;
      const fazla = new Set(norm(ad).split(' ').filter((y) => !kel.some((w) => y.startsWith(w.slice(0, Math.max(3, w.length - 1)))) && y.length > 2 && !/^\d/.test(y))).size;
      aday.push({ x, ad, marka, kcal, n, puan: Math.log2((x.unique_scans_n || 0) + 1) + ((x.countries_tags || []).includes('en:turkey') ? 2 : 0) + (x.ingredients_text_tr ? 1 : 0) - fazla * 2.5 });
    }
    if (!aday.length) return { notFound: true, ara: true, text: `"${p.query}" ürününün besin değerlerini kaynakta bulamadım, uydurmak da istemiyorum. Paketin arkasında yazar; istersen buradan da bakabilirsin:` };
    aday.sort((a, b) => b.puan - a.puan);
    const { x, ad, marka, kcal, n } = aday[0];
    const g = (k) => sayi(n[`${k}_100g`]);
    const sivi = /\d\s*(ml|cl|l|lt)\b/i.test(x.quantity || '');
    const sat = [['Şeker', g('sugars')], ['Yağ', g('fat')], ['Protein', g('proteins')], ['Tuz', g('salt')]].filter(([, v]) => v !== null && v >= 0 && v <= 100).map(([k, v]) => `- **${k}:** ${num(v, 1)} g`);
    const m = /^\s*(\d+(?:[.,]\d+)?)\s*(g|gr|ml)\s*$/i.exec(x.quantity || '');
    const miktar = m ? Number(m[1].replace(',', '.')) : 0;
    const paket = miktar >= 5 && miktar <= 1500 && miktar !== 100 ? ` ${num(miktar, 0)} ${sivi ? 'mililitrelik' : 'gramlık'} paketi yaklaşık **${num((kcal * miktar) / 100, 0)} kalori**.` : '';
    const icerik = String(x.ingredients_text_tr || '').replace(/[_*]/g, '').replace(/\s+/g, ' ').trim();
    return {
      text: `**${ad}${marka && !norm(ad).includes(norm(marka.split(',')[0])) ? ` (${marka.split(',')[0]})` : ''}:** 100 ${sivi ? 'mililitresi' : 'gramı'} **${num(kcal, 0)} kalori**.${paket}\n\n${sat.length ? `100 ${sivi ? 'ml' : 'gram'} içinde:\n${sat.join('\n')}` : ''}${icerik.length > 15 ? `\n\n**İçindekiler:** ${icerik.length > 350 ? `${icerik.slice(0, 350).replace(/\s+\S*$/, '')}…` : icerik}` : ''}\n\nBu bilgileri gönüllüler giriyor, çeşide göre de değişir. Alerjin varsa mutlaka paketin üstünü oku.`,
      sources: [source('off', `https://world.openfoodfacts.org/product/${x.code}`, ad)],
    };
  }

  // Döner: [kaynak, tür, dışarı gönderilen yazı, ek bilgiler] ya da null
  const planla = (text, t) => puanPlan(t) || diziPlan(text, t) || urunPlan(text, t) || yerPlan(text, t);
  return { planla, RUN: { puan, dizi, yer, urun }, tabloOku };
};
