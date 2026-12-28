// "Sitede ara" düğmeleri: botun bilemeyeceği güncel konularda kullanıcının tarayıcısında arama açar.
// Uygulama bu sitelere kendisi BAĞLANMAZ ve sayfaları okumaz (çoğunun şartları programla okumayı yasaklıyor);
// sadece kullanıcı düğmeye basınca arama adresi varsayılan tarayıcıda açılır.
const { topicOf, norm, NO_LOOKUP, PERSONAL_DATA } = require('./web-lookup');
const { bilinenSite } = require('./site-adres');

const SITES = {
  transfermarkt: { label: 'Transfermarkt\'ta ara', url: 'https://www.transfermarkt.com.tr/schnellsuche/ergebnis/schnellsuche?query=' },
  google: { label: 'Google\'da ara', url: 'https://www.google.com/search?q=' },
  haber: { label: 'Google Haberler\'de ara', url: 'https://news.google.com/search?hl=tr&gl=TR&ceid=TR:tr&q=' },
  akakce: { label: 'Akakçe\'de ara', url: 'https://www.akakce.com/arama/?q=' },
  harita: { label: 'Google Haritalar\'da ara', url: 'https://www.google.com/maps/search/?api=1&query=' },
  youtube: { label: 'YouTube\'da ara', url: 'https://www.youtube.com/results?search_query=' },
};
const link = (site, query) => ({ site, label: SITES[site].label, query, url: SITES[site].url + encodeURIComponent(query) });

// Arayüzden gelen adres gerçekten bizim arama adreslerimizden biri mi?
const isSearchUrl = (url) => Object.values(SITES).some((s) => String(url).startsWith(s.url) && String(url).length > s.url.length && String(url).length < 1500);

const TEXTS = {
  transfer: 'Transferleri ve piyasa değerlerini bilemem, sürekli değişiyor. Uydurmak yerine seni doğru yere göndereyim: ⚽',
  mac: 'Maç sonuçlarını, fikstürü ve puan durumunu göremiyorum, uydurmak da istemiyorum. Buradan bakabilirsin: ⚽',
  haber: 'Güncel haberleri göremiyorum. Buradan bakabilirsin: 📰',
  fiyat: 'Güncel fiyatları bilemem, sürekli değişiyor. Buradan karşılaştırabilirsin: 🛒',
  harita: 'Nerede olduğunu bilmiyorum, o yüzden yakınındaki yerleri göremem. Haritadan bakabilirsin: 🗺️',
  video: 'Video ya da şarkı açamam ama buradan bulabilirsin: ▶️',
  siteAc: 'Siteye kendim giremem ama düğmeye basınca tarayıcında açılır:',
  guncel: 'Bu bilgi sürekli değişiyor, güncelini bilemem; uydurmak da istemem. Buradan bakabilirsin: 🔎',
  acik: 'Aramayı senin için hazırladım, düğmeye basınca tarayıcında açılır:',
};

// Yazma, hesap ve hayal isteklerinde düğme çıkmaz
const CREATIVE = /\b(yaz|yazar misin|yazsana|hikaye\w*|siir\w*|masal\w*|cumle\w*|cevir\w*|ingilizce\w*|kod\w*|python|html|ozetle|kompozisyon|senaryo\w*|slogan\w*)\b/;
const HISTORIC = /\b(1[0-9]|20)\d\d\b|\btarihte\b|\bilk\b/;

// Aramaya yaramayan kelimeler (konu kelimeleri kalsın)
const drop = (text, re) => topicOf(text).split(' ').filter((w) => !re.test(norm(w))).join(' ').trim();

const EXPLICIT = [['transfermarkt', /\btransfermarkt\w*/], ['youtube', /\byoutube\w*/], ['akakce', /\bakakce\w*/], ['harita', /\b(google )?(harita|maps)\w*/], ['haber', /\bgoogle haber\w*/], ['google', /\bgoogle\w*/]];

// Dönüş: null ya da { text, links }
function siteSearch(text) {
  if (NO_LOOKUP.test(norm(text))) return null;
  // "Instagram aç", "e-Okul'a nasıl girilir", "Trendyol'da kulaklık ara" (bkz. site-adres.js)
  const bilinen = bilinenSite(text);
  if (bilinen) return { ...bilinen, text: TEXTS[bilinen.kind] };
  return aramaDugmesi(text);
}
function aramaDugmesi(text) {
  const raw = String(text || '').trim();
  const t = norm(raw);
  if (!t || raw.length > 160 || raw.includes('\n') || NO_LOOKUP.test(t) || PERSONAL_DATA.test(raw)) return null;
  const answer = (kind, ...links) => (links.every((l) => l.query.length >= 2) ? { kind, text: TEXTS[kind], links } : null);
  const full = raw.replace(/[?!.]+$/, '');

  // "YouTube'da kek tarifi ara", "Google'dan bak: ..."
  const site = EXPLICIT.find(([, re]) => re.test(t));
  if (site && /\b(ara|arat|aratir misin|arar misin|arasana|bak|bakar misin|ac|acar misin|acsana|bul|bulur musun)\b/.test(t)) {
    const q = drop(raw, /^(transfermarkt|youtube|akakce|google|harita|haritalar|maps|haber|haberler)\w*$|^(ara|arat|arar|aratir|arasana|bak|bakar|ac|acar|acsana|bul|bulur|musun|misin|bana|kanka|aga|videosu|videosunu)$/);
    if (q) return answer('acik', link(site[0], q));
  }
  if (CREATIVE.test(t)) return null;

  // Futbol: transfer ve değer
  if (!HISTORIC.test(t) && (/\bpiyasa deger\w*|\bbonservis\w*|\btransfer (haber|donem|dedikodu|soylenti|ucret|liste)\w*|\btransfer(i|ler|leri|lerini)?\b.{0,25}(kim|ne|neler|var mi|oldu mu|yapti|acikla)/.test(t)
    || /\b(yeni|son) transfer(i|ler|leri|lerini)?$|\bhangi takimda$|\b(galatasaray|gs|fenerbahce|fb|besiktas|bjk|trabzonspor|ts|real madrid|barcelona)\w*( bu sezon| bu yil)? (kimi|kimleri|kim) (aldi|alacak|aliyor|geldi)\b/.test(t)
    || /\b(hangi takimda|(simdi |su an )?(nerede|nerde)) (oynuyor|oynar|top kosturuyor)\b/.test(t) && !/\b(film|dizi|rol|cocuk\w*|kedi\w*)\b/.test(t)
    || /\b(kimi|kimleri) (transfer|renklerine|kadrosuna)\b|\btransfer (etti|edildi|olacak|oldu|ediyor)\b/.test(t)) && !/\b(para|dosya|veri|banka|havale|eft|isi|embriyo)\b/.test(t)) {
    const q = drop(raw, /^(piyasa|deger\w*|bonservis\w*|transfer\w*|kimi|kimleri|etti|edildi|olacak|oldu|ediyor|nerde|nerede|takimda|oynuyor|oynar|simdi|son|haber\w*|ucret\w*|donem\w*|milyon|euro|aciklandi|yapti|neler|yeni|hangi|kim|aldi|alacak|aliyor|geldi|bu|sezon|yil)$/);
    return q ? answer('transfer', link('transfermarkt', q), link('google', full)) : answer('transfer', link('google', full));
  }
  // İngilizce: "what's the trade value of Bellingham" (geri bildirim, 2026-12-21: model onu kasaba sandı)
  const deger = /\b(?:market|trade|transfer) (?:value|fee) of (.{3,40})$/.exec(t) || /\b(?:is|s|whats) (.{3,40}?)(?: s)? (?:market|trade|transfer) (?:value|fee)$/.exec(t);
  if (deger && !HISTORIC.test(t) && !/\b(gold|silver|bitcoin|crypto\w*|stock\w*|share\w*|company|house|car|land|oil|dollar|euro|goods|product\w*|apple|tesla|google|microsoft|nvidia|amazon)\b/.test(t)) {
    return { ...answer('transfer', link('transfermarkt', deger[1]), link('google', full)), text: "I can't know transfers and market values, they change all the time. Instead of guessing, here is where to look: ⚽" };
  }
  // Maç, puan durumu, fikstür
  if (!HISTORIC.test(t) && /\b(gs|fb|bjk|ts|galatasaray|fenerbahce|fener|besiktas|trabzon\w*|milli takim|real madrid|barcelona)\w* (maci )?(kac kac|yendi mi|kazandi mi)\b|\bpuan durumu\b|\bfikstur\w*|\bmac\w* (skor\w*|sonuc\w*|kac kac|ne zaman|saat kacta|kacta|hangi kanalda)|\b(bugun|yarin|bu aksam|bu hafta) (hangi |kimin )mac\w* (var|kimin)|\b(super lig|sampiyonlar ligi)\w*.{0,20}\b(lider|kim onde)/.test(t)) {
    return answer('mac', link('google', full));
  }
  // Maçla ilgili öbür sorular: "bugün maç var mı", "süper ligde kim birinci", "fenerbahçe bugün kiminle oynuyor"
  if (!HISTORIC.test(t) && !/\b(benim|bizim|okul\w*|sinif\w*|macim|macimiz)\b/.test(t) && (/\b(bugun|yarin|bu aksam|bu hafta|hafta sonu)\b.{0,25}\bmac\w* var( mi)?\b|\b(super lig|sampiyonlar ligi|avrupa ligi|premier lig|la liga|1 lig)\w*\b.{0,25}\b(birinci|lider|siralama\w*|puan\w*|mac\w*|kim onde)\b/.test(t)
    || /\b(galatasaray|gs|fenerbahce|fener|fb|besiktas|bjk|trabzon\w*|ts|milli takim|real madrid|barcelona)\w*\b.{0,20}\b(kiminle|kimle|kime karsi) (oynuyor|oynayacak|oynar|mac\w*)\b/.test(t))) {
    return answer('mac', link('google', full));
  }
  // Haber
  if (/\bson dakika\b|\bgundem(de|deki)? (ne|neler)|\b(bugun|bugunku|son|guncel) .{0,20}haber\w*|\bhaberler(de|i)? (ne|neler|soyle|oku|goster|anlat)|^haberler$|^(bugun|dunyada bugun|turkiyede bugun|bugun (dunyada|turkiyede)) (ne|neler) (oldu|oluyor)$|^(turkiye|dunya)(de|da)? son durum\b|\b(twitter|x|sosyal medya) gundem\w*$/.test(t)) {
    const q = drop(raw, /^(son|dakika|bugun|bugunku|guncel|haber\w*|gundem\w*|neler|oku|goster|oldu|oluyor|durum|ne|twitter|x|turkiyede|dunyada)$/);
    return answer('haber', link('haber', q || 'gündem'));
  }
  // Yakındaki yerler
  if (/\b(bana |buraya |eve )?en yakin .{2,40}|\byakinimda\w*|\b(yakindaki|yakinimdaki|cevredeki|cevremdeki) .{3,30}|\bburalarda .{2,30}\bvar mi|\byakinlarda .{2,30}\bvar mi|\byol tarifi\b|\bnobetci eczane/.test(t) && !/\b(yildiz|gezegen|gunes|galaksi|akraba|arkadas|onluga|onluk|yuzluk|tam sayi|sayi|anlam|bayram|tatil|dunya|uzay|evren|yasam|deprem)\w*/.test(t)) {
    const q = drop(raw, /^(bana|buraya|eve|en|yakin|yakinimda\w*|yakinlarda|yakindaki|cevredeki|cevremdeki|buralarda|tarifi?|yol|nerde)$/);
    return q ? answer('harita', link('harita', q)) : null;
  }
  // Ürün fiyatı (matematik sorularında sayı olur; "ekmek fiyatı nasıl hesaplanır" bilgi sorusudur)
  if (/\b(fiyati|fiyatlari|fiyat) (ne|nedir|ne kadar|kac|kac para|kac lira|kac tl)\b|\b(fiyati|fiyatlari)$|\bkac para$|^(ps ?[45]|playstation( \d)?|xbox|iphone( \d+)?|airpods|nintendo|switch|steam deck|rtx ?\d+|macbook|ipad|galaxy \w+)( \w+){0,3} (ne kadar|kac lira|kac tl|kaca)\b|\ben ucuz .{2,40}(nerede|nereden|hangisi)|^en ucuz .{3,30}$|\b(samsung|xiaomi|redmi|huawei|oppo|casper|monster|asus|lenovo|telefon|laptop|bilgisayar|tablet|kulaklik|klavye|mouse|monitor|ayakkabi|bisiklet|scooter)\w*( \w+){0,4} (ne kadar|kac lira|kac tl|kac para)$|^.{3,30} (almak istiyorum )?(nereden|nerden) (alayim|alabilirim|alinir|alsam)$/.test(t)
    && !/\b(silah\w*|tabanca\w*|bicak\w*|sigara\w*|vape|puff|elektronik sigara|alkol\w*|bira|raki|sarap|ilac\w*|hap\w*|vize|pasaport|ornek|rapor|randevu)\b/.test(t)
    && !/\b(19|20)\d\d\b|\bkilosu \d|\btanesi \d|\b\d+ (tl|lira)\b|\bhesapla\w*|\b(cebimde|param|kaldi|eder)\b/.test(t)) {
    const q = drop(raw, /^(fiyat\w*|para|lira|tl|en|ucuz|nereden|nerden|guncel|su|an|kaca|almak|istiyorum|alayim|alabilirim|alinir|alsam|kac)$/);
    return q ? answer('fiyat', link('akakce', q), link('google', full)) : null;
  }
  // Sürekli değişen öbür bilgiler: bilet, maaş, sınav ve okul tarihleri, vizyondaki filmler
  if (!HISTORIC.test(t) && (/\b(ucak|otobus|tren|konser|mac|sinema|yht)\w* bilet\w*( fiyat\w*)?\b.{0,25}(ne kadar|kac|fiyat\w*|nereden)?$|\bbilet fiyat\w*/.test(t)
    || /\b(ne kadar|kac (lira|para|tl)) (kazaniyor|kazanir|maas aliyor|aliyor)$|\bmaasi (ne kadar|kac)/.test(t)
    || /\b(lgs|yks|tyt|ayt|kpss|ales|dgs|yds|aof|bursluluk\w*|sinav sonuc\w*)\b.{0,25}\b(ne zaman|tarih\w*|kac gun kaldi|aciklandi mi|hangi gun)\b/.test(t)
    || /\bokul\w* (ne zaman (aciliyor|acilacak|kapaniyor|kapanacak|bitiyor|tatil)|(yarin |bugun )?tatil mi)|\bkar tatili\b|\bkarne\w* ne zaman|\b(yariyil|somestr|ara) tatili?\b.{0,12}ne zaman/.test(t)
    || /\bvizyon(da|daki|a)\b.{0,25}|\bsinema(da|larda) (hangi|ne|neler)\b/.test(t))) {
    return answer('guncel', link('google', full));
  }
  // Haftalık listeler: "netflixte bu hafta en çok izlenen dizi" (Qwen'ler dizi adı uyduruyordu, 2026-12-26)
  if (!HISTORIC.test(t) && !/\b(benim|bizim|tum zamanlar\w*|simdiye kadar)\b/.test(t) && /\b(en (cok|fazla) (izlenen|dinlenen|oynanan|satan|indirilen)|en populer|trend\w*|top ?10|ilk 10)\b/.test(t)
    && /\b(bu (hafta|ay|gun|aksam|yil|sezon)\w*|bugun\w*|su an\w*|suan\w*|simdi\w*|son gunlerde|gunun|haftanin|ayin|netflix\w*|disney\w*|prime video\w*|amazon prime\w*|exxen\w*|gain\w*|tabii\w*|spotify\w*|tiktok\w*|steam\w*)\b/.test(t)) {
    return answer('guncel', link('google', full));
  }
  // Video ve müzik
  if (/\b(video\w*|sarki\w*|klip\w*|fragman\w*|muzik) (ac|acar misin|acsana|izlet|goster|cal|calar misin|bul|oner ve ac)\b|\bfragmani$|\bklibi$|^\S+( \S+){0,3} videolari$/.test(t)) {
    const q = drop(raw, /^(ac|acar|acsana|izlet|goster|cal|calar|bul|misin|kanka|aga|sarkisini|videosunu)$/);
    return q ? answer('video', link('youtube', q)) : null;
  }
  return null;
}

// "Bana bir link atabilir misin?": konu önceki mesajlardadır. Model "link veremem" diyordu (Safa'nın denemesi, 2026-12-22)
const LINK_ASK = /\b(link\w*|baglanti(si|sini|lar\w*)?|site(si|sini|nin adresi\w*)?|web site\w*)\b.{0,12}\b(at|atar|atsana|atabilir|ver|verir|versene|verebilir|gonder\w*|paylas\w*|yolla\w*)\b/;
function linkFollow(messages) {
  const { isKnowledgeQuestion } = require('./chat-settings');
  const raw = String(messages.at(-1)?.content || '').trim();
  const t = norm(raw);
  if (raw.length > 90 || !LINK_ASK.test(t) || NO_LOOKUP.test(t) || /https?:|\b(html|kod\w*|css)\b/.test(t)) return null;
  const once = messages.slice(-11, -1);
  for (let i = once.length - 1; i >= 0; i--) {
    const m = once[i];
    const hava = m.role === 'assistant' && /^\*\*(.+?) hava durumu\*\*/.exec(m.content || '');
    const q = hava ? `${hava[1]} hava durumu` : m.role === 'user' && !LINK_ASK.test(norm(m.content)) && isKnowledgeQuestion(m.content) ? String(m.content).trim().replace(/[?!.]+$/, '').slice(0, 150) : '';
    if (q && !NO_LOOKUP.test(norm(q)) && !PERSONAL_DATA.test(q)) return { kind: 'acik', text: TEXTS.acik, links: [link('google', q)] };
  }
  return null;
}

// Model "internete erişemiyorum", "sayfaya giremem", "güncel bilgiye sahip değilim" dediyse: cevabın altına arama düğmesi
const BILEMEM = /(internet|web|site|sayfa|bağlantı|link|güncel|gerçek zamanlı|canlı|anlık)[^.!?\n]{0,70}(erişemi|erişemem|erişimim (yok|bulunm)|erişim(im)? sağlayam|giremi|giremem|göremi|göremem|açamı|açamam|bağlı değil|bağlanamı|bilemi|bilemem|bilmiyor|sahip değil|veremi|veremem|sunamı|sunamam|bulunmuyor|takip edemi)/i;
function modelBilemedi(soru, cevap) {
  const t = norm(soru);
  if (!BILEMEM.test(String(cevap || '')) || String(soru).length > 200 || t.split(' ').length < 2 || NO_LOOKUP.test(t) || PERSONAL_DATA.test(soru)) return null;
  if (/\b(internet\w* (var mi|bagli\w*|erisi\w*|girebil\w*|baglan\w*)|cevrimdisi|cevrimici|sen|sana|seni|senin|misin|musun|benim|adim|ismim|yasim)\b/.test(t) && !/\b(ac|bak|ara|bul|soyle|goster)\w* m[iu]s[iu]n\b/.test(t)) return null; // botun kendisi ya da kullanıcının kişisel sorusu
  return [link('google', String(soru).trim().replace(/[?!.]+$/, ''))];
}

// Hazır düğme yazısı mı? (model geçmişte görünce "Buradan bakabilirsin: 🗺️" diye taklit ediyordu)
const isSearchReply = (text) => Object.values(TEXTS).includes(String(text || '').trim());

module.exports = { isSearchReply, modelBilemedi, siteSearch, linkFollow, isSearchUrl, haritaLink: (text) => link('harita', String(text).trim().slice(0, 200)), googleLink: (text) => link('google', String(text).trim().replace(/[?!.]+$/, '').slice(0, 200)), SITES };
