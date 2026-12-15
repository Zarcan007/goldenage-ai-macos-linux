// Dil bilgisi paketi: "büyük ünlü uyumu nedir", "present perfect nasıl yapılır", "fiilimsiler" gibi konu sorularına
// sözlük PDF'indeki dil bilgisi bölümünden internetsiz ve doğru cevap verir. Model bu sorularda 10'da 3 doğru yapıyordu.
// Belirli bir cümleyi inceleme ya da düzeltme istekleri ("şu cümlenin öznesi ne", "doğru mu") modele kalır.
// Veri: gramer.json (bkz. scripts/sozluk/gramer-paket.js, kaynağı scripts/sozluk/gramer/*.txt).
const fs = require('fs');
const path = require('path');
const { NO_LOOKUP, PERSONAL_DATA, norm } = require('./web-lookup');

const NOT = '📘 Dil bilgisi paketinden, internetsiz (Golden Age Interactive). Ayrıntısı sözlük PDF\'inde.';
const SINIR = 3200; // daha uzun konular parça parça verilir

// [eşleşme (norm edilmiş metinde), dil: en | tr | her, konu başlığının başı, alt başlığın başı (yoksa bütün konu), 'ing']
// 'ing': Türkçe dil bilgisinde de geçebilen sözler (zamanlar, saat, paragraf...) ancak mesajda "İngilizce" geçerse
// Sıra önemli: özel olan önce ("present perfect continuous", "present perfect"ten önce)
const KONULAR = [
  // --- İngilizce ---
  [/\bpresent perfect (continuous|progressive)\b/, 'en', 'Diğer geçmiş', 'Present perfect continuous'],
  [/\bpast perfect (continuous|progressive)\b/, 'en', 'Diğer geçmiş', 'Past perfect continuous'],
  [/\bpast perfect\b/, 'en', 'Diğer geçmiş', 'Past perfect'],
  [/\bpresent perfect\b/, 'en', 'Yakın geçmiş'],
  [/\b(present simple|simple present)\b/, 'en', 'Geniş zaman'],
  [/\b(present continuous|present progressive)\b/, 'en', 'Şimdiki zaman'],
  [/\b(past simple|simple past)\b/, 'en', 'Geçmiş zaman'],
  [/\b(past continuous|past progressive)\b/, 'en', 'Geçmişte süreklilik'],
  [/\bused to\b/, 'en', 'Geçmiş zaman', 'used to'],
  [/\b(future (simple|tense)|will (ile|ve) (be )?going to|(be )?going to (ile|ve) will|be going to)\b/, 'en', 'Gelecek zaman'],
  [/\b(ingilizce\w* )?(zamanlar|tenses)\b|\bbutun zamanlar\b/, 'en', 'Diğer geçmiş', 'Bütün zamanlar', 'ing'],
  [/\b(modal( verb)?s?|must (ile|ve) have to|have to (ile|ve) must|mustn t)\b/, 'en', 'Yardımcı fiiller'],
  [/\b(articles?|a an (ve )?the|tanimlik\w*)\b/, 'en', 'Tanımlıklar'],
  [/\b(some (ve |ile )?any|much (ve |ile )?many|a few (ve |ile )?a little)\b/, 'en', 'İsimler', 'some, any'],
  [/\b(countable|uncountable)\b/, 'en', 'İsimler', 'Sayılabilen'],
  [/\b(sayilabilen|sayilamayan)\b/, 'en', 'İsimler', 'Sayılabilen', 'ing'],
  [/\b(cogul (yapma|eki|kural\w*)|plural rules?|cogullar)\b/, 'en', 'İsimler', 'Çoğul yapma', 'ing'],
  [/\b(comparatives?|superlatives?)\b/, 'en', 'Sıfatlar ve karşılaştırma'],
  [/\b(karsilastirma sifat\w*|sifatlarin karsilastir\w*)\b/, 'en', 'Sıfatlar ve karşılaştırma', null, 'ing'],
  [/\b(frequency adverbs?|adverbs? of frequency)\b/, 'en', 'Geniş zaman', 'Sıklık zarfları'],
  [/\bsiklik zarf\w*\b/, 'en', 'Geniş zaman', 'Sıklık zarfları', 'ing'],
  [/\badverbs?\b/, 'en', 'Zarflar (adverbs)'],
  [/\b(prepositions? of time|in on at)\b/, 'en', 'Edatlar', 'Zaman edatları'],
  [/\b(prepositions? of place)\b/, 'en', 'Edatlar', 'Yer edatları'],
  [/\bprepositions?\b/, 'en', 'Edatlar'],
  [/\b(i wish|if only)\b/, 'en', 'Şart cümleleri', 'I wish'],
  [/\b(conditionals?|if clauses?|type [0-3] (if|conditional))\b/, 'en', 'Şart cümleleri'],
  [/\bpassive( voice)?\b/, 'en', 'Edilgen yapı'],
  [/\b(reported|indirect) speech\b/, 'en', 'Dolaylı anlatım'],
  [/\brelative (clauses?|pronouns?)\b/, 'en', 'Sıfat cümlecikleri'],
  [/\b(gerunds?|infinitives?)\b/, 'en', 'Fiilimsi yapılar'],
  [/\b(question tags?|tag questions?)\b/, 'en', 'Soru cümleleri', 'Question tags'],
  [/\bwh questions?\b/, 'en', 'Soru cümleleri', 'Soru kelimeleri'],
  [/\bsoru kelimeleri\b/, 'en', 'Soru cümleleri', 'Soru kelimeleri', 'ing'],
  [/\bphrasal verbs?\b/, 'en', 'Sık kullanılan deyimsel fiiller'],
  [/\b(make (ile|ve) do|do (ile|ve) make|say (ile|ve) tell|tell (ile|ve) say|borrow (ile|ve) lend|bring (ile|ve) take)\b/, 'en', 'Türklerin sık yaptığı hatalar', 'Karıştırılan kelimeler'],
  [/\b(turklerin|sik yapilan) (ingilizce )?hatalar\w*\b/, 'en', 'Türklerin sık yaptığı hatalar', null, 'ing'],
  [/\bthere (is|are)\b/, 'en', '"be" fiili', 'there is'],
  [/\bhave got\b/, 'en', '"be" fiili', 'have got'],
  [/\b(verb )?to be\b|\bam is are\b/, 'en', '"be" fiili'],
  [/\b(pronouns?|possessive|reflexive)\b/, 'en', 'Zamirler (pronouns)'],
  [/\bsaat(ler|leri|lerin)? (nasil|soyle\w*|okun\w*|yaz\w*|sor\w*)|\bsaatler\w*\b/, 'en', 'Sayılar, tarih ve saat', 'Saat', 'ing'],
  [/\b(sira sayi\w*|ordinal numbers?|sayilar)\b/, 'en', 'Sayılar, tarih ve saat', 'Sayılar', 'ing'],
  [/\b(aylar|gunler|mevsimler)\b/, 'en', 'Sayılar, tarih ve saat', 'Aylar', 'ing'],
  [/\b(sessiz harf\w*|silent letters?|okunmayan harf\w*)\b/, 'en', 'Okunuş', 'Okunmayan', 'ing'],
  [/\b(ingiliz ve amerikan|amerikan ve ingiliz|british (and|vs) american)\b/, 'en', 'Okunuş', 'İngiliz ve Amerikan'],
  [/\b(resmi|formal) (e ?posta|mektup|email)\b/, 'en', 'Kısa yazılar', 'Resmî e-posta', 'ing'],
  [/\b(e ?posta|mektup|email)\b/, 'en', 'Kısa yazılar', 'Arkadaşa e-posta', 'ing'],
  [/\bparagraf\b/, 'en', 'Kısa yazılar', 'Paragraf yazma', 'ing'],
  [/\bkendi(mi|ni)? (nasil )?tanit\w*/, 'en', 'Kısa yazılar', 'Kendini tanıtma', 'ing'],
  [/\b(selamlasma|tanisma) (kalip\w*|cumle\w*)\b/, 'en', 'Günlük konuşma', 'Selamlaşma', 'ing'],
  [/\byol (sorma|tarif)\b/, 'en', 'Günlük konuşma', 'Yol sorma', 'ing'],
  [/\b(gunluk konusma|konusma kalip\w*)\b/, 'en', 'Günlük konuşma', null, 'ing'],
  // --- Türkçe ---
  [/\bbuyuk unlu uyum\w*\b/, 'tr', 'Ünlü uyumları', 'Büyük ünlü uyumu'],
  [/\bkucuk unlu uyum\w*\b/, 'tr', 'Ünlü uyumları', 'Küçük ünlü uyumu'],
  [/\bunlu uyum\w*\b/, 'tr', 'Ünlü uyumları'],
  [/\b(kalin|ince|duz|yuvarlak|genis|dar) unlu\w*\b|\bunlulerin siniflandir\w*/, 'tr', 'Ses bilgisi', 'Ünlülerin'],
  [/\b(sert|yumusak|sert ve yumusak) unsuz\w*\b|\bfistikci sahap\b|\bunsuzlerin siniflandir\w*/, 'tr', 'Ses bilgisi', 'Ünsüzlerin'],
  [/\b(unsuz benzesme\w*|sertlesme\w*)\b/, 'tr', 'Ses olayları', 'Ünsüz benzeşmesi'],
  [/\bunsuz (yumusama\w*|degisim\w*)\b/, 'tr', 'Ses olayları', 'Ünsüz yumuşaması'],
  [/\bunlu dusme\w*\b/, 'tr', 'Ses olayları', 'Ünlü düşmesi'],
  [/\bunlu daralma\w*\b/, 'tr', 'Ses olayları', 'Ünlü daralması'],
  [/\bkaynastirma (unsuz\w*|harf\w*)\b/, 'tr', 'Ses olayları', 'Kaynaştırma'],
  [/\b(unsuz tureme\w*|unsuz dusme\w*|ulama)\b/, 'tr', 'Ses olayları', 'Ünsüz türemesi'],
  [/\bses olay\w*\b/, 'tr', 'Ses olayları'],
  [/\bhece (bilgisi|kural\w*)\b|\bhece nedir\b/, 'tr', 'Hece bilgisi'],
  [/\b(yapim eki|cekim eki|yapim ve cekim|yapim ekleri|cekim ekleri)\b/, 'tr', 'Yapı bilgisi', ['Ekler', 'Başlıca çekim ekleri']],
  [/\b(kok (ve|ile) govde|govde nedir|kok nedir|isim koku|fiil koku)\b/, 'tr', 'Yapı bilgisi', 'Kök'],
  [/\b(basit turemis (ve )?birlesik|yapisina gore kelime\w*|kelimenin yapisi)\b/, 'tr', 'Yapı bilgisi', 'Kelimenin yapısına göre'],
  [/\b(hal|durum) ekleri\b/, 'tr', 'İsimler', 'Hal'],
  [/\b(isim tamlama\w*|tamlama turleri|belirtili isim tamlama\w*|belirtisiz isim tamlama\w*|zincirleme isim tamlama\w*)\b/, 'tr', 'İsimler', 'İsim tamlamaları'],
  [/\b(isimler|isim turleri|isim cesitleri|ozel isim\w*|cins isim\w*|soyut isim\w*|somut isim\w*|topluluk ismi\w*)\b|\bisim nedir\b/, 'tr', 'İsimler'],
  [/\bsifat tamlama\w*\b/, 'tr', 'Sıfatlar', 'Sıfat tamlaması'],
  [/\b(belirtme|isaret|sayi|belgisiz|soru) sifat\w*\b/, 'tr', 'Sıfatlar', 'Belirtme sıfatları'],
  [/\bniteleme sifat\w*\b/, 'tr', 'Sıfatlar', 'Niteleme'],
  [/\b(sifatlar|sifat turleri|sifat cesitleri|pekistirme sifat\w*)\b|\bsifat nedir\b/, 'tr', 'Sıfatlar'],
  [/\b(zamirler|zamir turleri|zamir cesitleri|sahis zamir\w*|kisi zamir\w*|isaret zamir\w*|belgisiz zamir\w*|donusluluk zamir\w*|ilgi zamir\w*|soru zamir\w*|adil\w*)\b|\bzamir nedir\b/, 'tr', 'Zamirler'],
  [/\b(zarflar|zarf turleri|zarf cesitleri|durum zarf\w*|hal zarf\w*|zaman zarf\w*|yer yon zarf\w*|miktar zarf\w*|soru zarf\w*|belirtec\w*)\b|\bzarf nedir\b/, 'tr', 'Zarflar'],
  [/\b(edatlar|edat nedir|ilgec\w*)\b/, 'tr', 'Edatlar, bağlaçlar', 'Edatlar'],
  [/\b(baglaclar|baglac nedir|baglac turleri)\b/, 'tr', 'Edatlar, bağlaçlar', 'Bağlaçlar'],
  [/\b(unlemler|unlem nedir)\b/, 'tr', 'Edatlar, bağlaçlar', 'Ünlemler'],
  [/\b(haber|bildirme) kip\w*\b/, 'tr', 'Fiiller', 'Haber'],
  [/\b(dilek|tasarlama) kip\w*\b|\b(gereklilik|istek|emir|dilek sart|sart) kipi\b/, 'tr', 'Fiiller', 'Dilek'],
  [/\bkisi ekleri\b/, 'tr', 'Fiiller', 'Kişi ekleri'],
  [/\b(anlam|zaman) kaymasi\b/, 'tr', 'Fiiller', 'Anlam kayması'],
  [/\b(kipler|fiil kipleri|gorulen gecmis zaman|ogrenilen gecmis zaman|simdiki zaman|gelecek zaman|genis zaman|gecmis zaman)\b/, 'tr', 'Fiiller', ['Haber', 'Dilek']],
  [/\b(ek fiil|ek eylem)\w*\b/, 'tr', 'Ek fiil', 'Ek fiil'],
  [/\b(birlesik zaman\w*|hikaye birlesik\w*|rivayet birlesik\w*|sart birlesik\w*)\b/, 'tr', 'Ek fiil', 'Birleşik zamanlı'],
  [/\b(birlesik fiil\w*|yeterlilik fiil\w*|tezlik fiil\w*|surerlik fiil\w*|yaklasma fiil\w*|kuralli birlesik\w*)\b/, 'tr', 'Fiillerde yapı', 'Birleşik fiil türleri'],
  [/\b(etken|edilgen|donuslu|istes) (cati|fiil)\w*\b|\boznesine gore cati\b/, 'tr', 'Fiilde çatı', 'Öznesine'],
  [/\b(gecisli|gecissiz|oldurgan|ettirgen) (cati|fiil)\w*\b|\bnesnesine gore cati\b/, 'tr', 'Fiilde çatı', 'Nesnesine'],
  [/\b(fiilde cati|fiil cati\w*|cati)\b/, 'tr', 'Fiilde çatı'],
  [/\b(isim fiil\w*|adeylem\w*)\b/, 'tr', 'Fiilimsiler', 'İsim-fiiller'],
  [/\b(sifat fiil\w*|ortac\w*)\b/, 'tr', 'Fiilimsiler', 'Sıfat-fiiller'],
  [/\b(zarf fiil\w*|ulac\w*)\b/, 'tr', 'Fiilimsiler', 'Zarf-fiiller'],
  [/\b(fiilimsi\w*|eylemsi(ler|leri|nin|ler nelerdir)?)\b/, 'tr', 'Fiilimsiler'],
  [/\b(ogeler\w*|cumlenin ogeleri|yuklem nedir|ozne nedir|nesne nedir|belirtili nesne|belirtisiz nesne|dolayli tumlec\w*|zarf tumlec\w*|yer tamlayici\w*|cumle disi unsur\w*|ozne turleri|gizli ozne|sozde ozne)\b/, 'tr', 'Cümlenin ögeleri'],
  [/\b(cumle turleri|devrik cumle|kuralli cumle|eksiltili cumle|isim cumlesi|fiil cumlesi|basit cumle|birlesik cumle|sirali cumle|bagli cumle)\b/, 'tr', 'Cümle türleri'],
  [/\bbuyuk harf\w*\b/, 'tr', 'Yazım kuralları', 'Büyük harflerin'],
  [/\b(baglac olan de|ek olan de|de da\w*|da de\w*)\b/, 'tr', 'Yazım kuralları', '"de, da"'],
  [/\b(baglac olan ki|ki nin yazimi|ki yazimi|ki ayri|ki bitisik)\b/, 'tr', 'Yazım kuralları', '"ki"'],
  [/\b(soru eki|mi nin yazimi|mi ayri)\b/, 'tr', 'Yazım kuralları', 'Soru eki'],
  [/\bsayilarin yazimi\b/, 'tr', 'Yazım kuralları', 'Sayıların yazımı'],
  [/\bbirlesik kelime\w*\b/, 'tr', 'Yazım kuralları', 'Birleşik kelimelerin'],
  [/\b(sik yapilan yazim|yazim yanlis\w*|karistirilan yazim\w*)\b/, 'tr', 'Yazım kuralları', 'Sık karıştırılan'],
  [/\byazim kural\w*\b/, 'tr', 'Yazım kuralları'],
  [/\b(noktalama\w*|virgul\w*|noktali virgul\w*|iki nokta|kesme isaret\w*|tirnak isaret\w*|unlem isaret\w*|soru isaret\w*|uc nokta)\b/, 'tr', 'Noktalama'],
  [/\banlatim bozuklu\w*\b/, 'tr', 'Anlam bilgisi', 'Anlatım bozuklukları'],
  [/\b(soz sanat\w*|tesbih|benzetme sanat\w*|kisilestirme|teshis|intak|konusturma sanat\w*|mubalaga|abartma sanat\w*|tezat)\b/, 'tr', 'Anlam bilgisi', 'Söz sanatları'],
  [/\b(es anlamli|zit anlamli|es sesli|sestes|gercek anlam|mecaz anlam|terim anlam)\w*\b/, 'tr', 'Anlam bilgisi', 'Kelimede anlam'],
  [/\b(giris cumlesi|sonuc cumlesi|gelisme bolumu|paragrafin bolumleri|paragraf yapisi)\b/, 'tr', 'Paragraf bilgisi', 'Paragrafın bölümleri'],
  [/\b(ana dusunce|ana fikir|yardimci dusunce|yardimci fikir)\w*\b/, 'tr', 'Paragraf bilgisi', 'Konu, ana düşünce'],
  [/\b(anlatim bicim\w*|aciklayici anlatim|tartismaci anlatim|oykuleyici anlatim|betimleyici anlatim)\b/, 'tr', 'Paragraf bilgisi', 'Anlatım biçimleri'],
  [/\bdusunceyi gelistirme\w*\b/, 'tr', 'Paragraf bilgisi', 'Düşünceyi geliştirme'],
  [/\bparagraf bilgisi\b/, 'tr', 'Paragraf bilgisi'],
  // --- İki dil ---
  [/\bdeyimler\w*\b/, 'her', 'Deyimler'],
  [/\batasoz\w*\b/, 'her', 'Atasözleri'],
  [/\b(turkce (ile|ve) ingilizce|ingilizce (ile|ve) turkce)\b.*\b(fark\w*|karsilastir\w*)\b/, 'her', 'Türkçe ve İngilizce'],
];

// Konu anlatımı istendiğini gösteren sözler; kısa mesajlarda ("fiilimsiler") gerekmez
const ISTEK = /\b(nedir|ne demek\w*|nelerdir|hangileri\w*|nasil\w*|anlat\w*|acikla\w*|ogret\w*|kural\w*|ornek\w*|konu\w*|ozet\w*|bilgi\w*|turleri\w*|cesitleri\w*|fark\w*|ne zaman kullan\w*|ne ise yarar|neydi|neler|kullanim\w*|ne|neyi|yapilir|kullanilir|calis\w*|tekrar|soyler misin|ister\w*|lazim|ders\w*|yazilir|ayri mi|bitisik mi|nerede)\b/;
// Belirli bir cümle ya da kelime üzerinde iş istenirse model yapsın (dil bilgisi konusu anlatılmaz)
const ODEV = /\b(dogru mu|yanlis mi|dogru mudur|duzelt\w*|cevir\w*|ceviri\w*|bul\w*|cumle\w* kur|cumlesi\w*|cumlede\w*|cumlenin \w+ (ne|nedir|hangisi)|kelimesi\w*|kelimede\w*|hecele\w*|hecelere\w*|yaz(ar misin|sana|\b)|yazar mi\w*|olustur\w*|cozer misin|coz\b|cevapla\w*|kontrol et\w*|analiz\w*|ayir\w*|isaretle|isaretler misin|paragrafin|metnin|siirin|hikayenin|metindeki|paragraftaki|adim|ismim|fiilinin|kelimesinin)\b/;
const INGILIZCE = /\b(ingilizce\w*|english|ingilizcede\w*)\b/;

let G = null;
const yukle = () => { if (G) return true; try { G = JSON.parse(fs.readFileSync(path.join(__dirname, 'gramer.json'), 'utf8')); return true; } catch { return false; } };
const bul = (dil, k) => G.find((x) => x.dil === dil && x.baslik.startsWith(k));
const altBul = (konu, a) => konu.alt.find((x) => x.baslik.startsWith(a));

function konuMetni(konu) {
  const parca = [`### ${konu.baslik}`];
  if (konu.md) parca.push(konu.md);
  const kalan = [];
  for (const a of konu.alt) {
    const ek = `#### ${a.baslik}\n\n${a.md}`;
    if (parca.join('\n\n').length + ek.length > SINIR && parca.length > 1) kalan.push(a.baslik); else parca.push(ek);
  }
  if (kalan.length) parca.push(`Bu konunun devamı: **${kalan.join('**, **')}**. Bunlardan birini sorarsan onu da anlatırım.`);
  return parca.join('\n\n');
}

function gramerCevap(text) {
  const raw = String(text || '').trim();
  if (!raw || raw.length > 120 || raw.includes('\n') || PERSONAL_DATA.test(raw)) return null;
  const t = norm(raw);
  if (t.split(' ').length > 14) return null; // uzun mesajlar konu sorusu değildir
  if (NO_LOOKUP.test(t) || ODEV.test(t)) return null;
  if (/["“”«»]|'[^']{4,}'/.test(raw) || /:\s*\S+(\s+\S+){2,}/.test(raw)) return null; // tırnak içinde bir cümle verilmiş: o cümle üzerine soru
  const ing = INGILIZCE.test(t);
  for (const [re, dil, k, a, sadeceIng] of KONULAR) {
    if (!re.test(t)) continue;
    if (dil === 'tr' && ing) continue;
    // İngilizceye özgü olmayan genel sözler (zamanlar, saat, aylar, paragraf, e-posta...) için "İngilizce" geçmeli
    if (sadeceIng && !ing) continue;
    // Konu sözü dışında fazla şey varsa (uzun ve konu sorusu gibi değilse) karışma
    if (t.split(' ').length > 4 && !ISTEK.test(t.replace(re, ' '))) continue;
    if (!yukle()) return null;
    const dl = dil === 'her' ? 'tr' : dil;
    const konu = bul(dl, k);
    if (!konu) return null;
    const altlar = a ? [].concat(a).map((x) => altBul(konu, x)).filter(Boolean) : [];
    const md = altlar.length ? altlar.map((x) => `### ${x.baslik}\n\n${x.md}`).join('\n\n') : konuMetni(konu);
    return { text: md, web: { note: NOT, sources: [] } };
  }
  return null;
}

module.exports = { gramerCevap, KONULAR };
