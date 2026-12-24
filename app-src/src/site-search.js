// "Sitede ara" düğmeleri: botun bilemeyeceği güncel konularda kullanıcının tarayıcısında arama açar.
// Uygulama bu sitelere kendisi BAĞLANMAZ ve sayfaları okumaz (çoğunun şartları programla okumayı yasaklıyor);
// sadece kullanıcı düğmeye basınca arama adresi varsayılan tarayıcıda açılır.
const { topicOf, norm, NO_LOOKUP, PERSONAL_DATA } = require('./web-lookup');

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
    || /\b(hangi takimda|(simdi |su an )?(nerede|nerde)) (oynuyor|oynar|top kosturuyor)\b/.test(t) && !/\b(film|dizi|rol|cocuk\w*|kedi\w*)\b/.test(t)
    || /\b(kimi|kimleri) (transfer|renklerine|kadrosuna)\b|\btransfer (etti|edildi|olacak|oldu|ediyor)\b/.test(t)) && !/\b(para|dosya|veri|banka|havale|eft|isi|embriyo)\b/.test(t)) {
    const q = drop(raw, /^(piyasa|deger\w*|bonservis\w*|transfer\w*|kimi|kimleri|etti|edildi|olacak|oldu|ediyor|nerde|nerede|takimda|oynuyor|oynar|simdi|son|haber\w*|ucret\w*|donem\w*|milyon|euro|aciklandi|yapti|neler)$/);
    return q ? answer('transfer', link('transfermarkt', q), link('google', full)) : answer('transfer', link('google', full));
  }
  // Maç, puan durumu, fikstür
  if (!HISTORIC.test(t) && /\b(gs|fb|bjk|ts|galatasaray|fenerbahce|fener|besiktas|trabzon\w*|milli takim|real madrid|barcelona)\w* (maci )?(kac kac|yendi mi|kazandi mi)\b|\bpuan durumu\b|\bfikstur\w*|\bmac\w* (skor\w*|sonuc\w*|kac kac|ne zaman|saat kacta|kacta|hangi kanalda)|\b(bugun|yarin|bu aksam|bu hafta) (hangi |kimin )mac\w* (var|kimin)|\b(super lig|sampiyonlar ligi)\w*.{0,20}\b(lider|kim onde)/.test(t)) {
    return answer('mac', link('google', full));
  }
  // Haber
  if (/\bson dakika\b|\bgundem(de|deki)? (ne|neler)|\b(bugun|bugunku|son|guncel) .{0,20}haber\w*|\bhaberler(de|i)? (ne|neler|soyle|oku|goster|anlat)|^haberler$/.test(t)) {
    const q = drop(raw, /^(son|dakika|bugun|bugunku|guncel|haber\w*|gundem\w*|neler|oku|goster)$/);
    return answer('haber', link('haber', q || 'gündem'));
  }
  // Yakındaki yerler
  if (/\b(bana |buraya |eve )?en yakin .{2,40}|\byakinimda\w*|\byakinlarda .{2,30}\bvar mi|\byol tarifi\b|\bnobetci eczane/.test(t) && !/\b(yildiz|gezegen|gunes|galaksi|akraba|arkadas|onluga|onluk|yuzluk|tam sayi|sayi|anlam|bayram|tatil|dunya|uzay|evren|yasam|deprem)\w*/.test(t)) {
    const q = drop(raw, /^(bana|buraya|eve|en|yakin|yakinimda\w*|yakinlarda|tarifi?|yol|nerde)$/);
    return q ? answer('harita', link('harita', q)) : null;
  }
  // Ürün fiyatı (matematik sorularında sayı olur; "ekmek fiyatı nasıl hesaplanır" bilgi sorusudur)
  if (/\b(fiyati|fiyatlari|fiyat) (ne|nedir|ne kadar|kac|kac para|kac lira|kac tl)\b|\b(fiyati|fiyatlari)$|\bkac para$|^(ps ?[45]|playstation( \d)?|xbox|iphone( \d+)?|airpods|nintendo|switch|steam deck|rtx ?\d+|macbook|ipad|galaxy \w+)( \w+){0,3} (ne kadar|kac lira|kac tl|kaca)\b|\ben ucuz .{2,40}(nerede|nereden|hangisi)/.test(t)
    && !/\b(19|20)\d\d\b|\bkilosu \d|\btanesi \d|\b\d+ (tl|lira)\b|\bhesapla\w*|\b(cebimde|param|kaldi|eder)\b/.test(t)) {
    const q = drop(raw, /^(fiyat\w*|para|lira|tl|en|ucuz|nereden|guncel|su|an|kaca)$/);
    return q ? answer('fiyat', link('akakce', q), link('google', full)) : null;
  }
  // Video ve müzik
  if (/\b(video\w*|sarki\w*|klip\w*|fragman\w*|muzik) (ac|acar misin|acsana|izlet|goster|cal|calar misin|bul|oner ve ac)\b|\bfragmani$|\bklibi$/.test(t)) {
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

// Hazır düğme yazısı mı? (model geçmişte görünce "Buradan bakabilirsin: 🗺️" diye taklit ediyordu)
const isSearchReply = (text) => Object.values(TEXTS).includes(String(text || '').trim());

module.exports = { isSearchReply, siteSearch, linkFollow, isSearchUrl, googleLink: (text) => link('google', String(text).trim().replace(/[?!.]+$/, '').slice(0, 200)), SITES };
