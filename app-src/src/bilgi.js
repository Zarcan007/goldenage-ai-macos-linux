// Bilgi paketleri: matematik, fizik, kimya, biyoloji, ülke tarihleri, uygarlıklar ve imparatorluklar.
// "Fotosentez nedir", "Hititleri anlat", "Fransa'nın tarihi" gibi sorular internetsiz, doğrudan paketteki metinle cevaplanır.
// Konu bulunup soru daha ayrıntılıysa ("Hititlerin başkenti neresiydi") ilgili cümleler modele bilgi olarak verilir.
// Veri: src/bilgi/*.json (bkz. scripts/bilgi/). Metinler Türkçe Vikipedi'den, CC BY-SA 4.0.
const fs = require('fs');
const path = require('path');
const { norm, NO_LOOKUP, PERSONAL_DATA, bestPassages } = require('./web-lookup');

const KAYNAK_NOTU = 'Vikipedi, CC BY-SA';
const PAKETLER = [
  // 0.2.2: Fen Bilgisi paketi üçe ayrıldı, Matematik eklendi. Hepsi 'fen' türünde aranır (ders konusu kuralları aynı).
  ...[['fizik', '⚛️ Fizik'], ['kimya', '🧪 Kimya'], ['biyoloji', '🧬 Biyoloji'], ['matematik', '📐 Matematik']].map(([d, ad]) => ({ dosya: `${d}.json`, not: `${ad} paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.uniteler.flatMap((u) => u.maddeler.map((m) => ({ ...m, ust: j.ad, tur: 'fen' }))) })),
  { dosya: 'uygarlik.json', not: `🏛️ Uygarlıklar paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.donemler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'uygarlik' }))) },
  { dosya: 'ulke-tarihi.json', not: `🌍 Ülke tarihleri paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.ulkeler.map((u) => ({ baslik: `${u.ad} tarihi`, ulke: u.ad, adlar: [u.ad, ...(ULKE_AD[u.ad] || [])], bolumler: u.bolumler, kaynak: u.kaynak, tur: 'ulke' })) },
  // Büyük olaylar (0.2.1): aynı dosyada, ayrı bölüm (savaşlar, devrimler, antlaşmalar)
  { dosya: 'ulke-tarihi.json', not: `🌍 Tarih paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => (j.buyukOlaylar || []).flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'tarih' }))) },
  // Coğrafya ve bilim insanları (0.1.8): eski paketlerden sonra, eşit puanda eski paketler önce gelsin
  { dosya: 'cografya.json', not: `🗺️ Coğrafya paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'cografya' }))) },
  { dosya: 'bilim.json', not: `🧪 Bilim insanları ve buluşlar paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'bilim' }))) },
  { dosya: 'sporcular.json', not: `⚽ Sporcular paketinden, internetsiz (${KAYNAK_NOTU}, Aralık 2026 itibarıyla; güncel bilgi için internetten bak).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'sporcular' }))) },
  { dosya: 'edebiyat.json', not: `📖 Edebiyat paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'edebiyat' }))) },
  { dosya: 'televizyon.json', not: `📺 Televizyon paketinden, internetsiz (${KAYNAK_NOTU}, Aralık 2026 itibarıyla; güncel bilgi için internetten bak).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'televizyon' }))) },
  // 0.1.9 paketleri
  { dosya: 'finans.json', not: `💰 Finans paketinden, internetsiz (${KAYNAK_NOTU}). Bilgi amaçlıdır, yatırım tavsiyesi değildir; güncel kur ve fiyatlar için internetten bak.`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'finans' }))) },
  { dosya: 'sanat-muzik.json', not: `🎨 Sanat ve müzik paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'sanat' }))) },
  { dosya: 'video-oyunlari.json', not: `🎮 Video oyunları paketinden, internetsiz (${KAYNAK_NOTU}, Aralık 2026 itibarıyla; güncel bilgi için internetten bak).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'oyunlar' }))) },
  { dosya: 'teknoloji.json', not: `💻 Teknoloji ve şirketler paketinden, internetsiz (${KAYNAK_NOTU}, Aralık 2026 itibarıyla; güncel bilgi için internetten bak).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'teknoloji' }))) },
  { dosya: 'sinema.json', not: `🎬 Sinema paketinden, internetsiz (${KAYNAK_NOTU}, Aralık 2026 itibarıyla; güncel bilgi için internetten bak).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'sinema' }))) },
  // 0.2 paketleri
  { dosya: 'hayvan-bitki.json', not: `🐾 Hayvanlar ve bitkiler paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'doga' }))) },
  { dosya: 'uzay.json', not: `🪐 Uzay paketinden, internetsiz (${KAYNAK_NOTU}, Aralık 2026 itibarıyla).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'uzay' }))) },
  { dosya: 'saglik.json', not: `🩺 Sağlık paketinden, internetsiz (${KAYNAK_NOTU}). Bilgi amaçlıdır, doktorun yerini tutmaz; şikâyetin varsa doktora, acil durumda 112'ye başvur.`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'saglik' }))) },
  // 0.2.3 paketleri
  { dosya: 'yemek.json', not: `🍲 Yemekler ve mutfaklar paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'yemek' }))) },
  { dosya: 'mitoloji.json', not: `🐉 Mitoloji ve efsaneler paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'mitoloji' }))) },
  { dosya: 'felsefe-psikoloji.json', not: `🧠 Felsefe ve psikoloji paketinden, internetsiz (${KAYNAK_NOTU}). Bilgi amaçlıdır, uzman desteğinin yerini tutmaz.`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'felsefe', ...(d.ad === 'Psikolojinin temelleri' && { ruh: true }) }))) },
  // 0.2.4 paketleri
  { dosya: 'yapilar.json', not: `🏰 Ünlü yapılar ve mimari paketinden, internetsiz (${KAYNAK_NOTU}).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'yapilar' }))) },
  { dosya: 'ulasim.json', not: `🚄 Ulaşım ve taşıtlar paketinden, internetsiz (${KAYNAK_NOTU}, Aralık 2026 itibarıyla).`,
    maddeler: (j) => j.bolumler.flatMap((d) => d.maddeler.map((m) => ({ ...m, ust: d.ad, tur: 'ulasim' }))) },
];
// Dünya Ülkeleri paketi ayrı aranır (bkz. ulkeCevap): ülke adı her cümlede geçebilir, genel arama karıştırırdı
const ULKELER_NOT = `🗺️ Dünya ülkeleri paketinden, internetsiz (${KAYNAK_NOTU}; Vikidata, CC0).`;
const YENI = new Set(['yapilar', 'ulasim', 'yemek', 'mitoloji', 'felsefe', 'tarih', 'doga', 'uzay', 'saglik', 'cografya', 'bilim', 'sporcular', 'edebiyat', 'televizyon', 'finans', 'sanat', 'oyunlar', 'teknoloji', 'sinema']); // 0.1.8 ve 0.1.9 paketleri: ek korumalar
// Finans: "borsa nedir" pakete gelir (GUNCEL'deki borsa/hisse burada sayılmaz), "dolar ne kadar", "hangi hisseyi alayım" gelmez
const GUNCEL_FIN = /\b(fiyat\w*|kac (tl|lira|dolar|euro|para)\w*|ne kadar|bugun\w*|yarin\w*|simdi\w*|su an\w*|son dakika|guncel\w*|haber\w*|canli|kac oldu)\b/;
const FIN_TAVSIYE = /\b(al(ayim|mali|malimiyim|maliyim|inir|sam|sak|irsam|irsak)|sat(ayim|mali|ilir|sam|sak)|yatirim yap\w*|kazandir\w*|zengin\w*|tavsiye\w*|oner\w*|para kazan\w*|yukselir mi|duser mi|artar mi|azalir mi|mantikli mi|karli mi)\b/;
// 0.2 paketleri (hayvan, uzay, sağlık): adlar günlük kelime ("Aslan", "Kartal", "Ay", "Yunus", "ateş").
// Sadece açıkça bilgi isteyen soruda cevap verir; burç, ilçe, takım, kişi adı, masal ve kişisel sağlık sorusunda vermez.
const DOGA_SOR = /\b(nedir|nelerdir|ne demek\w*|hakkinda|anlat\w*|acikla\w*|bilgi|tanit\w*|ozellik\w*|belirti\w*|neden olur|nasil (olusur|olur|bulasir|calisir|beslenir|ureyen|urer|yasar|avlanir|korunur|gorunur|temizler|cikarir|doner|yapisir)|ne yer|ne ile beslenir|neyle beslenir|nerede yasar\w*|nerelerde yasar\w*|kac (yil|metre|kilo|tane|gun|saat|derece|km|kilometre|uydu\w*|kalbi|bacagi|disi)\w*|ne kadar (yasar|uzak\w*|buyuk\w*|hizli\w*|agir\w*)|kim(dir)?|ne zaman|gorev\w*|ne ise yarar|tur(u|leri)|cesit\w*|kesfet\w*|kesfi|yasi (kac|ne)\w*)\b/;
const DOGA_DEGIL = /\b(burc\w*|ilce\w*|belediye\w*|mahalle\w*|semt\w*|takim(i|in|ini)?|besiktas\w*|galatasaray\w*|soyad\w*|soyisim|isminin|adinin|ismi|sarki\w*|film\w*|dizi\w*|oyun\w*|minecraft|masal\w*|hikaye\w*|siir\w*|fikra\w*|ruya\w*|ruyada|tabir\w*|araba\w*|marka\w*|fiyat\w*|kac (tl|lira|dolar|euro|para)\w*|bugun\w*|yarin\w*|dun|simdi\w*|su an\w*|haber\w*|son dakika|tarif\w*|pisir\w*|emre|bakanlig\w*|bakani|hastane\w*|randevu\w*)\b/;
// 0.2.3 paketleri: aynı kural, türe göre küçük farklar. Tarif, kalori, restoran soruları yemek paketine gitmez (paket yemeği anlatır, tarif vermez).
const YEMEK_DEGIL = /\b(tarif\w*|yapilis\w*|nasil (yapilir|yapayim|yaparim|pisirilir|pisirilmeli|haslanir|demlenir|saklanir|temizlenir|yenir)|yapmak\w*|yapayim|yapsam|yaparim|malzemeleri|kalori\w*|kilo\w*|diyet yap\w*|diyetim\w*|zayifla\w*|alerji\w*|zararli mi|saglikli mi|iyi gelir\w*|zehirlen\w*|kufl\w*|bozul\w*|bozuk|restoran\w*|lokanta\w*|siparis\w*|mekan\w*|nerede yenir|onerir\w*|oner\w*|canim|yesem|yiyeyim|yedim|ictim|icsem|cok sever\w*|seviyor\w*|leke\w*|sevgilim\w*|balayi\w*)\b/;
const EFSANE_YAZ = /\b(yaz\w*|uydur\w*|oner\w*|bana (bir|kisa|guzel)|olustur\w*|senaryo\w*|marvel\w*|avengers|dc|nike ayakkabi\w*|ayakkabi\w*|truva ati viru\w*|virus\w*)\b/;
const FELSEFE_DEGIL = /\b(ruyada\w*|ruyamda\w*|ruyasinda|tabir\w*|gormek|gordum|test(i)? (coz|yap)\w*|iq m\w*|kac (puan|cikar)\w*|stres topu|yapay)\b/;
// 0.2.4: gezi, bilet, alışveriş, tamir ve "nasıl giderim" soruları yapı ve ulaşım paketlerine gitmez
const YAPI_DEGIL = /\b(bilet\w*|ucret\w*|giris\w* (ne|kac|ucret)\w*|kacta|saat kacta|acik mi|kapali mi|nasil (gidilir|giderim|gideriz|yapilir|yaparim|cizilir)|yol tarifi|otel\w*|gez(elim|sem|dim|dik)|gittim|gittik|gidecegim|gidiyorum|maket\w*|lego\w*|ciz|cizer\w*|cizim\w*|oner\w*|dis\w* kopru\w*|yaz|yazar misin|olmak istiyorum|maas\w*|taban puan\w*|bolumu\w*|universite\w*)\b/;
const ULASIM_DEGIL = /\b(bilet\w*|sefer\w*|kacta|kalkis\w*|rotar\w*|nasil (gidilir|giderim|gideriz|yapilir|yaparim|cizilir|surulur|surerim|alinir|alirim)|yol tarifi|almak istiyorum|alsam|alayim|alinir mi|oner\w*|ikinci el|satilik|kiralik|kirala\w*|model onerisi|yakit\w* (ne|kac)\w*|kac yakar|bozul\w*|calismiyor|ariza\w*|tamir\w*|servis\w*|ses geliyor|titr\w*|yaz|ciz|cizer\w*|babam\w*|annem\w*|benim|bizim|bindim|bindik|kacirdim|korkuyorum|olmak istiyorum|maas\w*|puan\w*|sinav\w*|soru\w*|kazasi|kaza yap\w*|minecraft|gta\w*|roblox|simulator\w*|en iyi)\b/;
const EK_SOR = {
  yapilar: /\b(nerede\w*|hangi (ulke\w*|sehir\w*|sehr\w*)|kim (yapti|yaptirdi|tasarladi|insa)\w*|mimari\w*|(boy|yukseklik|uzunluk)\w*|ne zaman (yapil\w*|insa)|kac (metre|kat|yillik|yil)\w*|yuksekligi\w*|uzunlugu\w*|boyu|neden (yapildi|egik|onemli|yapilmis)\w*|tarihi\w*|hikayesi)\b/,
  ulasim: /\b(nasil calis\w*|kim (buldu|icat etti|yapti|kurdu|tasarladi)|ne zaman (icat|bulundu|kuruldu|yapildi|acildi|uretildi|batti|uctu|basladi)\w*|hangi (ulke|yil)\w*|kac (km|kilometre|metre|beygir)\w*|hizi\w*|en hizli|nasil (battı|batti|ucar|yuzer)|neden (batti|birakildi|kalkti)|tarihi\w*|kurucusu\w*|farki\w*|ne ise yarar)\b/,
  yemek: /\b(hangi (ulke\w*|yore\w*|sehr\w*|mutfa\w*)|nereye (ait|ozgu)|nerenin|nereli|nereden (gelir|gelmis|cikmis|geliyor)|kim (buldu|icat etti|bulmus)|kokeni|tarihi|tarihcesi|neyden (yapilir|yapiliyor)|neden yapilir|icinde ne(ler)? (var|bulunur)|farki)\b/,
  mitoloji: /\b(tanris?i\w*|tanricasi\w*|neyin|hikayesi\w*|efsanesi\w*|efsaneye gore|mitolojisi\w*|mitolojide\w*|nasil (oldu|olmus|gorunur)|neyi temsil eder|kimin (oglu|kizi|babasi|kardesi)|gercek mi|var mi)\b/,
  felsefe: /\b(felsefesi\w*|gorusleri\w*|dusunceleri\w*|neyi savunur\w*|savunur|kurucusu\w*|temsilci\w*|kuram\w*|teorisi\w*|deneyi\w*|farki|ornek\w*|eserleri\w*|neden olur)\b/,
};
const MIT_EK = /^(neyin|hikaye|efsane|tanri|mitoloji)/;
const MIT_SORU = /\b(hikayesi|efsanesi|tanrisi|tanricasi|mitoloji\w*)\b/;
// Birleşik ad: "simit sarayı", "dolma kalem", "flash bellek" simit, dolma, insan belleği değildir. Yanındaki kelime konunun bir yanını sormuyorsa madde açılmaz.
const YAN = /^(tarih|koken|cesit|tur(u|leri|un)?$|fayda|yarar|zarar|ozellik|anlam|isim|adi$|kurucu|temsilci|eser|gorus|dusunce|felsefe|kuram|teori|savun|deney|ornek|fark|kardes|baba|anne|oglu|kizi|cocuk|esi$|aile|dogum|olum|hayat|yasam|kim|neyin|hikaye|efsane|tanri|mitoloji|destan|simge|sembol|guc(u|ler|leri)?$|silah|ulke|yore|sehir|mutfa|yemek|tatli|icecek|icki|corba|kebap|bitki|baharat|psikoloji|kavram|kisi|insan|turk|yunan|roma|misir|iskandinav|unlu|en$|ile$|arasi|gercek|var$|nere|kac|once|sonra|bugun|dogru|temel|genel|kural)|(di|du|ti|tu|mis|mus|yor|ar|er|ir|ur|dir|dur|tir|tur)$/;
const YAPI_TUR = new Set(['yapilar', 'ulasim']);
const birlesik = (a, i, c) => {
  if (!EK_DEGIL[a.madde.tur] || a.k.length !== 1) return false;
  const sonra = YAPI_TUR.has(a.madde.tur) && /^(hangi|zaman|kac|nerede\w*|neden|niye|nasil|battı|batti|insa|yapil\w*|kurul\w*|uretil\w*)$/.test(c.konu[i + 1] || '') ? '' : c.konu[i + 1]; const once = c.konu[i - 1];
  if (sonra && a.k[0].startsWith(c.konu[i]) && !YAN.test(sonra) && !bos(sonra)) return true;
  return !!once && !a.madde.kisi && !YAN.test(once) && !bos(once) && !/(in|un|nin|nun|da|de|ta|te)$/.test(once);
};
const EK_DEGIL = { yapilar: YAPI_DEGIL, ulasim: ULASIM_DEGIL, yemek: YEMEK_DEGIL, mitoloji: EFSANE_YAZ, felsefe: FELSEFE_DEGIL };
// Türün kendi kelimesi yasak listesinden düşer: "Perseus'un hikayesi nedir", "rüya nedir"
const dogaN = (tur, n) => (tur === 'mitoloji' ? n.replace(/\b(hikayesi\w*|masallari\w*)\b/g, ' ') : tur === 'felsefe' ? n.replace(/\bruya(lar|nin|larin)?\b/g, ' ') : tur === 'ulasim' ? n.replace(/\b(araba|marka|takim)\w*\b/g, ' ') : tur === 'yapilar' ? n.replace(/\b(hikayesi|mahalle\w*)\b/g, ' ') : n);
const turDegil = (tur, n) => DOGA_DEGIL.test(dogaN(tur, n)) || !!EK_DEGIL[tur]?.test(n);
// Soru, bu maddenin türü için açıkça bilgi istiyor mu?
const bilgiMi = (m, c) => (m.mat ? c.matIste : EK_DEGIL[m.tur] ? !turDegil(m.tur, c.n) && (DOGA_SOR.test(c.n) || EK_SOR[m.tur].test(c.n)) : c.bilgiIste);
// Matematik paketi: "alan nasıl bulunur", "türev kuralları" bilgi ister; "kiralık daire", "kart limiti", "python fonksiyon" matematik değildir
const MAT_SOR = /\b(nedir|nelerdir|ne demek\w*|hakkinda|anlat\w*|acikla\w*|ozellik\w*|formul\w*|kural\w*|tanim\w*|cesit\w*|tur(u|leri)|ne ise yarar|kac (derece|kenar|kose|yuz)\w*|kim (buldu|bulmus)|nasil (bulunur|hesaplanir|alinir|cozulur|olur|yapilir|carpilir|toplanir|bolunur))\b/;
const MAT_DEGIL = /\b(kiralik|satilik|emlak\w*|konut\w*|apartman\w*|kart\w*|kredi\w*|banka\w*|python|javascript|java|php|excel\w*|kod\w*|yazilim\w*|programla\w*|film\w*|netflix|televizyon\w*|izle\w*|oyun\w*|minecraft|roblox|sarki\w*|muzik\w*|futbol\w*|mac|takim\w*|fiyat\w*|telefon\w*|whatsapp|instagram|internet\w*|kota\w*|hiz limiti|misir\w*|keops|buz|zeka kupu|rubik\w*|kirlilig\w*|ask\w*|bugun\w*|siir\w*|hikaye\w*|sirket\w*|motor\w*)\b/;
const KISISEL_SAGLIK = /\b(bende|benim|bana|beni|bizim|annem\w*|babam\w*|kardesim\w*|abim\w*|ablam\w*|dedem\w*|ninem\w*|arkadasim\w*|sevgilim\w*|kopegim\w*|kedim\w*|(?!(astim|\w*yardim|kalitim|uretim|tuketim|iletim)\b)\w+(yorum|dum|dim|tum|tim)|\w{3,}(im|um) (agri\w*|yan\w*|kan\w*|sis\w*|cok|var|yok|kasin\w*)|ne yapmaliyim|ne yapayim|ne yapsam|gecmiyor|ilac\w*|hap|haplar\w*|doz\w*|tedavi\w*|kurtul\w*|zayifla\w*|kilo ver\w*)\b/;
// Oyun ve teknoloji paketlerinde CIHAZ yerine: kendi cihazının sorunu, indirme, hile ("Minecraft oyunu nedir" pakete gelir)
const SORUN = /\b(telefonum|bilgisayarim|tabletim|laptopum|hesabim|oyunum|sifre\w*|donuyor|dondu|bozuldu|acilmiyor|calismiyor|kasiyor|yavasladi|kapaniyor|cokuyor|hata veriyor|indir\w*|yukle\w*|kurulur|kurulum\w*|hile\w*|bedava|ucretsiz|nasil oynanir|nasil gecilir|nasil kazanilir|nasil yapilir)\b/;
// Tek kelimelik eser adları ('Çukur', 'Ezel', 'Dönüşüm', 'Hamlet') sadece kitap/dizi bağlamında: "yolda çukur var" pakete gitmez
// Edebiyat ve televizyon türleri ('şiir', 'masal', 'roman', 'çizgi film'): sadece tanım sorusunda. "Bana bir şiir yaz" pakete gitmez.
const TANIM = /^(nedir|nelerdir|ne|demek|demektir|ozellik\w*|tur|turu|turleri|tanim\w*|edebiyat\w*|akim\w*|tarih\w*|ornek\w*|cesit\w*)$/;
const URET = /^(yaz|yazar|yazsana|yazarmisin|anlat|anlatsana|anlatirmisin|soyle|oner|onerir|onerirmisin|oku|okur|uydur|olustur|hazirla|izle|izleyelim|ac)$/;
const ESER_BAGLAM = /^(dizi|dizisi|dizinin|diziyi|dizide|diziler|program|programi|show|sov|sezon|bolum|oyuncu|oyunculari|kanal|roman|romani|romanin|kitap|kitabi|kitabin|eser|eseri|eserin|yazar|yazari|yazdi|oyku|hikaye|siir|tiyatro|oyunu|manga|anime|cizgi|ozet|ozeti|konusu|film|filmi|filmin|filminin|filmini|filmde|filminde|oyun|oyunun|oyunda|oyunlari|video|konsol|konsolu|tablo|tablosu|tablonun|resim|resmi|heykel|heykeli|sarki|sarkisi|album|albumu|grup|grubu|sirket|sirketi|sirketin|firma|firmasi|marka|markasi|yonetmen|yonetmeni|platform|platformu|isletim|uygulama|uygulamasi|yapimci|yapimcisi)$/;
// Yeni paketler (coğrafya, bilim) için: güncel bilgi isteyen sorular pakete gitmez ("petrol fiyatı", "bugün deprem")
const GUNCEL = /\b(fiyat\w*|kac (tl|lira|dolar|euro|para)\w*|ne kadar|bugun\w*|yarin\w*|simdi\w*|su an\w*|son dakika|guncel\w*|haber\w*|canli|mac\w*|skor\w*|hisse\w*|borsa\w*)\b/;
const CIHAZ = /\b(bilgisayar|telefon|televizyon|tv|kumanda|tablet|laptop|hesab|sifre|program|uygulama|site|oyun|minecraft|discord|instagram|whatsapp|sarj|internet|wifi|modem)\w*/;
// "kimdir": kişi maddesi öne; "icat, keşif, mucit": buluş maddesi açılır
const KIM = /^kim(dir|di|lerdir|ler)?$/;
const ICAT = /^(icat|icad|mucid|mucit|kesf|kesif|buldu|bulan|bulus|bulun|gelistir|tarihce|ilk)/;
// Ülkelerin sohbette kullanılan kısa adları
const ULKE_AD = {
  'Amerika Birleşik Devletleri': ['ABD', 'Amerika', 'Birleşik Devletler', 'Amerikan'], 'Birleşik Krallık': ['İngiltere', 'Britanya', 'Büyük Britanya', 'İngiliz'],
  'Çin Halk Cumhuriyeti': ['Çin'], Çin: ['Çin Halk Cumhuriyeti'], 'Kore Cumhuriyeti': ['Güney Kore'], 'Güney Kore': ['Kore Cumhuriyeti'], 'Kuzey Kore': ['Kore Demokratik Halk Cumhuriyeti'],
  'Hollanda': ['Felemenk'], 'Birleşik Arap Emirlikleri': ['BAE'], 'Bosna-Hersek': ['Bosna Hersek', 'Bosna'],
  'Kıbrıs Cumhuriyeti': ['Kıbrıs', 'Güney Kıbrıs'], 'Vatikan': ['Vatikan Şehir Devleti'], 'Fildişi Sahili': ['Fildişi'], 'Kongo Demokratik Cumhuriyeti': ['Demokratik Kongo', 'Zaire'],
  'Fransa': ['Fransız'], 'Almanya': ['Alman'], 'İtalya': ['İtalyan'], 'Japonya': ['Japon'], 'İspanya': ['İspanyol'], 'Yunanistan': ['Yunan'], 'Rusya': ['Rusya Federasyonu', 'Rus'],
  'Çekya': ['Çek Cumhuriyeti'], 'Myanmar': ['Burma'], 'Esvatini': ['Svaziland'], 'Kuzey Makedonya': ['Makedonya'], 'Sri Lanka': ['Seylan'], 'İran': ['Persia'],
};

// --- Yazı → kelimeler ---
// Kesme işareti silinir ("Fransa'nın" → fransanin), harfler sadeleşir (ı→i, ş→s)
const kelimeler = (s) => norm(String(s).replace(/(^|\s)(şu|şunu|şuna|şunlar\w*|şimdi|şuan|şu an)(?=\s|[,.?!]|$)/gi, ' ').replace(/['’`]/g, '').replace(/\([^)]*\)/g, ' ')).split(' ').filter(Boolean);
const EK = /^(lar|ler)?(si|su|i|u|in|un)?(n?(i|u|a|e|da|de|dan|den|daki|deki|in|un|la|le)|y?(i|u|a|e|la|le)|s?(i|u)n(i|u|a|e|da|de|dan|den|in|un|daki|deki)|ta|te|tan|ten|taki|teki|ki|dir|dur|tir|tur|nin|nun|yla|yle)?$/;
const yumusak = (k) => [k, k.replace(/k$/, 'g'), k.replace(/t$/, 'd'), k.replace(/p$/, 'b'), k.replace(/c$/, 'c')];
// Sorudaki kelime, addaki kelimenin ek almış hâli mi? "fotosentezin" ~ fotosentez, "ırmağı" ~ ırmak
// Bir kelimenin olası kökleri: sonu ek olan her baş kısım (en az 4 harf ya da kelimenin kendisi)
const kokleriHesapla = (w) => { const out = [w]; for (let i = Math.min(4, w.length); i < w.length; i++) if (EK.test(w.slice(i))) out.push(w.slice(0, i)); return out; };
// Sorudaki kelime, addaki kelimenin ek almış hâli mi? 'fotosentezin' ~ fotosentez, 'yasası' ~ yasaları, 'kalbin' ~ kalp; 'made' ≠ madde
// Her aramada binlerce ad karşılaştırılır: kökler bir kez hesaplanıp saklanır, ilk harfleri tutmayanlar hemen elenir
const KOK = new Map();
const kokleri = (w) => { let k = KOK.get(w); if (!k) { if (KOK.size > 60000) KOK.clear(); k = kokleriHesapla(w); KOK.set(w, k); } return k; };
function eslesir(soru, ad) {
  if (soru === ad) return true;
  if (KARISAN.has(soru)) return false;
  if (soru.charCodeAt(0) !== ad.charCodeAt(0) || (ad.length > 2 && soru.charCodeAt(1) !== ad.charCodeAt(1))) return false;
  if (ad.length <= 3) return soru.startsWith(ad) && EK.test(soru.slice(ad.length)) && soru.length - ad.length <= 3 && !DURAK.has(soru);
  const s = kokleri(soru);
  return kokleri(ad).some((k) => yumusak(k).some((y) => s.includes(y)));
}
// Konu adına benzeyen günlük kelimeler: 'bazı' (baz), 'kanı'…
// Ek almış gibi görünen başka kelimeler: sütun ≠ süt, kantin ≠ Kant, ünlü ≠ un
const KARISAN = new Set('sutun sutunu sutunlar sutunlari kantin kantini kantinde unlu unluler'.split(' '));
const DURAK = new Set('bazi bazilari bazen gene genelde kani kana sesli'.split(' '));

// Soru kelimeleri (atılır), ders kelimeleri (atılır), tarih kelimeleri (atılır ama işaretlenir)
const SORU = new Set(('midir mudur midirler mudurler yapisi nedir ne neydi demek demektir nelerdir neler nasil olusur olusuyor gerceklesir gerceklesiyor calisir isler ise yarar yarar aciklar acikla aciklayin aciklar aciklayabilir anlat anlatir anlatirmisin anlatin anlatabilir anlatmani anlatsana istiyorum hakkinda hakkindaki bilgi bilgiler ver verir verebilir verirmisin misin misiniz mi mu musun kisaca kisa detayli ayrintili uzun uzun biraz bana banane lutfen peki acaba simdi bir bu o ile ilgili konusu konusunu konu kimdir kimlerdir kimler kimdi olan ozellikleri ozellikleri ozellik tanimi tanim tanimla nedir nelerdir sence soyler soyle soylermisin ogren ogrenmek merak ediyorum edebilir edermisin bilgilendir yaz yazar yazarmisin hep tum butun genel genelde konu anlatimi ozet ozetle ozeti ozetler ozetini ozetlermisin nedenleri neden nicin niye hk'
  + ' explain anlatsin acıkla bahset bahseder bahsedermisin bahsedebilir anlatırmısın ders dersi notu notlari kisaltma').split(' '));
const DERS = new Set('matematik matematikte matematikteki geometride fizik fizikte fizigi fizikteki kimya kimyada kimyasi kimyadaki biyoloji biyolojide biyolojisi fen fende lise lisede sinif sinifi tyt ayt yks lgs bilimi bilim'.split(' '));
const TARIH = new Set('tarih tarihi tarihini tarihinde tarihce tarihcesi tarihcesini gecmis gecmisi gecmisini donem donemleri tarihsel tarihteki'.split(' '));
const OLAY = new Set('kurulus kurulusu kurulusunu kuruldu kurulmus yikildi yikilis yikilisi cokus cokusu cokti dagildi bagimsizlik bagimsizligini bagimsizligi bagimsiz birlesti birlesmesi birlesme devrim devrimi devrimleri restorasyon restorasyonu'.split(' '));
const KANUN = { kanun: 'yasa', kanunu: 'yasasi', kanunlar: 'yasalar', kanunlari: 'yasalari', kanununu: 'yasasini', kanunlarini: 'yasalarini', kanununun: 'yasasinin' };
// Konu adında olsa da olmasa da fark etmeyen kelimeler: 'özel görelilik kuramı' = 'özel görelilik', 'İnka uygarlığı' = 'İnka İmparatorluğu'
const BOS = new Set('kuram teori kavram olay ilke prensip tepkime reaksiyon bolunme uygarlik medeniyet devlet imparatorluk kaganlik krallik hanedan sultanlik col dag daglari nehir irmak okyanus yanardag selale dizi roman kitap eser program edebiyat akim film oyun sirket tablo sarki album'.split(' '));
const BOS_LISTE = [...BOS];
const BOS_BELLEK = new Map();
const bos = (w) => { let r = BOS_BELLEK.get(w); if (r === undefined) { if (BOS_BELLEK.size > 5000) BOS_BELLEK.clear(); r = BOS.has(w) || BOS_LISTE.some((b) => eslesir(w, b)); BOS_BELLEK.set(w, r); } return r; };
const SIRA = { 1: 'birinci', 2: 'ikinci', 3: 'ucuncu', 4: 'dorduncu' };
const DEVAM = /^(devam et|devam|devamini (anlat|yaz|getir)|devami|daha fazla (anlat|bilgi ver|yaz)|daha fazlasi|daha detayli anlat|biraz daha anlat|devam eder misin|devamini yazar misin)\s*[.!?]*$/;

let MADDELER = null;
let OLAYLAR = []; // [{ ad, k: [ad kelimeleri…], q, zaman | bas, bit, maddeler }]
let ULKELER = []; // [{ k: ad kelimeleri, madde }], uzun adlar önce
let KAYNAK_MADDE = null; // Vikipedi başlığı → madde
let ADLAR = null; // [{ k: kelimeler, madde }]
let BASLIKLAR = null; // [{ k, madde, bolum }]
let KORU = []; // içinde soru/ders/tarih kelimesi olan adlar: 'Dünya'nın yapısı', 'tarih değiştirme çizgisi', 'organik kimya'
function yukle() {
  if (MADDELER) return MADDELER.length > 0;
  MADDELER = [];
  for (const p of PAKETLER) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(__dirname, 'bilgi', p.dosya), 'utf8')); } catch { continue; } // paket yoksa sohbet normal sürer
    for (const m of p.maddeler(j)) MADDELER.push({ ...m, not: p.not });
  }
  ADLAR = MADDELER.flatMap((m) => [...new Set([m.baslik, ...(m.adlar || [])])].flatMap((a) => {
    const k = kelimeler(a).map((w) => KANUN[w] || w);
    const kisa = k.length >= 3 && BOS.has(k.at(-1).replace(/(si|i|u|leri|lari)$/, '')) ? k.slice(0, -1) : null;
    return [{ k, madde: m }, ...(kisa ? [{ k: kisa, madde: m }] : [])];
  })).filter((x) => x.k.length);
  for (const a of ADLAR) { a.uz = a.k.reduce((n, w) => n + (BOS.has(w) ? 3 : 10), 0); a.tam = a.k.join(' ') === kelimeler(a.madde.baslik).join(' '); }
  const ek = (w) => SORU.has(w) || DERS.has(w) || TARIH.has(w);
  KORU = ADLAR.filter((a) => a.madde.tur !== 'ulke' && !a.k.some((w) => /^(nedir|ne|nasil|neden|nelerdir|nicin|kimdir)$/.test(w)) && a.k.length >= 2 && a.k.some(ek) && !a.k.every((w) => DERS.has(w) || TARIH.has(w))).map((a) => a.k);
  ULKELER = [];
  try {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'bilgi', 'dunya-ulkeleri.json'), 'utf8'));
    for (const m of j.bolumler.flatMap((d) => d.maddeler)) { const madde = { ...m, tur: 'ulkeler', not: ULKELER_NOT }; for (const a of [m.baslik, ...m.adlar]) ULKELER.push({ k: kelimeler(a), madde }); }
    ULKELER.sort((a, b) => b.k.length - a.k.length || b.k.join('').length - a.k.join('').length);
  } catch { ULKELER = []; }
  try { OLAYLAR = JSON.parse(fs.readFileSync(path.join(__dirname, 'bilgi', 'olaylar.json'), 'utf8')).olaylar.map((o) => ({ ...o, k: o.adlar.map((a) => kelimeler(a)).filter((k) => k.length >= 2) })).filter((o) => o.k.length); } catch { OLAYLAR = []; }
  KAYNAK_MADDE = new Map(MADDELER.map((m) => [m.kaynak.baslik, m]));
  BASLIKLAR = MADDELER.flatMap((m) => m.bolumler.filter((b) => b.baslik).map((b) => ({ k: kelimeler(b.baslik), madde: m, bolum: b })));
  return MADDELER.length > 0;
}

// Sorunun asıl konusu: soru ve ders kelimeleri atılır, "2. yasa" → "ikinci yasa", "kanun" → "yasa"
function cozumle(soru) {
  let k = kelimeler(soru);
  k = k.map((w, i) => (SIRA[w] && k.slice(i + 1, i + 3).some((x) => /^(yasa|kanun)/.test(x)) ? SIRA[w] : w)).map((w) => KANUN[w] || w);
  const tarih = k.some((w) => TARIH.has(w) || OLAY.has(w));
  const koru = new Set();
  for (const a of KORU) { const i = icinde(k, a); if (i >= 0) for (let j = i; j < i + a.length; j++) koru.add(j); }
  let konu = k.filter((w, i) => koru.has(i) || (!SORU.has(w) && !DERS.has(w) && !TARIH.has(w)));
  // "Fizik nedir", "Biyoloji ne demek": ders adının kendisi soruluyor
  if (!konu.length && k.some((w) => /^(nedir|demek|demektir)$/.test(w))) konu = k.filter((w) => DERS.has(w)).slice(0, 1);
  const istek = k.some((w) => SORU.has(w)) || /\?\s*$/.test(soru);
  const n = norm(soru);
  const bilgiIste = !DOGA_DEGIL.test(n) && DOGA_SOR.test(n);
  const matIste = !MAT_DEGIL.test(n) && MAT_SOR.test(n);
  const kisisel = KISISEL_SAGLIK.test(n);
  const yuklem = n.match(/(\S+) m[iu](dir|dur|ydi|ydu)?\b/)?.[1]; // 'virüsler canlı mıdır': konu virüs, canlı değil
  const turu = /\b(film|sinema)\w*/.test(n) ? 'sinema' : /\b(dizi|dizisi|dizinin|diziyi)\b/.test(n) ? 'televizyon' : /\b(oyun|oyunu|oyununu|oyununun)\b/.test(n) ? 'oyunlar' : /\b(kitap|kitab|roman)\w*/.test(n) ? 'edebiyat' : null;
  return { n, turu, yuklem, bilgiIste, matIste, kisisel, tum: k, konu, tarih, istek, kim: k.some((w) => KIM.test(w)), icat: k.some((w) => ICAT.test(w)), eser: k.some((w) => ESER_BAGLAM.test(w)), tanim: k.some((w) => TANIM.test(w)) && !k.some((w) => URET.test(w)) };
}

// Ad, konu kelimelerinin içinde yan yana geçiyor mu? Kaçıncı kelimede?
function icinde(konu, ad) {
  for (let i = 0; i + ad.length <= konu.length; i++) if (ad.every((a, j) => eslesir(konu[i + j], a))) return i;
  return -1;
}

// Ad, maddenin girişinin başında geçiyor mu? (o zaman ad maddenin kendisidir, alt konusu değil)
function girisinde(madde, ad) {
  const g = kelimeler(madde.bolumler.find((b) => !b.baslik)?.paragraflar.join(' ').slice(0, 400) || '');
  return ad.every((a) => g.some((w) => eslesir(w, a)));
}

function eniyi(c) {
  let best = null;
  for (const a of ADLAR) {
    if (a.madde.tur === 'ulke' && !c.tarih) continue; // "Fransa'nın başkenti": tarih sorusu değil
    const i = icinde(c.konu, a.k);
    if (i < 0) continue;
    // Buluşlar (telefon, bilgisayar, uçak…): sadece "telefonun icadı" gibi sorularda ya da soru tam olarak buluşun adıysa
    if (a.madde.bulus && !c.icat && c.konu.length !== a.k.length) continue;
    if (a.madde.eser && !a.madde.serbest && a.k.length === 1 && !c.eser) continue;
    if (a.madde.kavram && !c.tanim) continue;
    if (a.madde.tur === 'tarih' && c.turu) continue; // '2. dünya savaşı filmi öner'
    if (a.madde.tur === 'mitoloji' && /\d/.test(c.n)) continue; // "Artemis 2" uzay görevidir
    if (birlesik(a, i, c)) continue;
    if (a.madde.acik && c.kim && !a.madde.kisi && !(YAPI_TUR.has(a.madde.tur) && EK_SOR[a.madde.tur].test(c.n))) continue; // "Yıldız Tilbe kimdir"
    if (a.madde.acik && !bilgiMi(a.madde, c) && !((!EK_DEGIL[a.madde.tur] || !turDegil(a.madde.tur, c.n)) && a.k.length >= 2 && c.konu.length === a.k.length && c.tum.length === c.konu.length)) continue; // tek başına yazılan iki kelimelik ad ("mavi balina") da olur
    if ((a.madde.tur === 'saglik' || a.madde.ruh) && c.kisisel) continue; // "çok stresliyim", "kaygım geçmiyor": model ve güvenlik cevapları konuşur
    const skor = a.uz + (a.madde.tur === 'ulke' ? 0 : 1) - i * 0.1 // eşitlikte sorunun başındaki konu
      + (a.madde.kisi ? (c.kim ? 2 : -0.5) : 0)
      + (c.turu && a.madde.tur === c.turu ? 2 : 0) // 'Harry Potter filmi' → sinema, 'Harry Potter kitabı' → edebiyat
      + (a.k.every((w, j) => c.konu[i + j] === w) ? 1.2 : 0) // aynen yazılmış ad, ek sanılan addan önce: 'Okyanusya' ≠ okyanus, 'ayna' ≠ ay
      - (i > 0 && a.k.length === 1 && c.konu[i] === c.yuklem ? 3 : 0)
      + (a.madde.tur === 'mitoloji' && !MIT_EK.test(a.k[0]) && MIT_SORU.test(c.n) ? 3 : 0) // "Medusa'nın hikayesi" → Medusa, edebiyattaki 'hikâye' değil
      + (a.tam ? 1 : 0) - (a.madde.eser && !c.turu ? 0.5 : 0) // 'kış uykusu nedir' → hayvanların kış uykusu, film değil
      + (c.konu.length === a.k.length && a.k.every((w, j) => c.konu[j] === w) ? 10 : 0); // kendi adı: "beyin" → Beyin, Sinir sistemi değil // "Mendel kimdir" → Gregor Mendel; "Mendel nedir" → Mendel kalıtımı
    if (!best || skor > best.skor) best = { ...a, i, skor };
  }
  return best;
}

// Konu kelimelerinin hepsini kapsayan bölüm başlığı (en az 2 kelime): "newtonun ikinci yasasi" → o bölüm
function bolumBul(konu, madde, c) {
  if (konu.length < 1 || (!madde && c?.kim)) return null; // "Yunus Emre kimdir" → bir bestecinin 'Yunus Emre Oratoryosu' bölümü değil
  let best = null;
  for (const b of BASLIKLAR) {
    if (madde && b.madde !== madde) continue;
    if (c && b.madde.acik && (!bilgiMi(b.madde, c) || ((b.madde.tur === 'saglik' || b.madde.ruh) && c.kisisel))) continue;
    const tutan = konu.filter((w) => b.k.some((h) => eslesir(w, h) || eslesir(h, w))).length;
    if (tutan < konu.length || (!madde && tutan < 2)) continue;
    const skor = tutan * 10 - b.k.length;
    if (!best || skor > best.skor) best = { ...b, skor };
  }
  return best;
}

// Metni parçalara ayır: her parça ~uzunluk karakter, paragraf/cümle sınırında
function parcalar(madde, bolum, uzunluk) {
  const kaynak = bolum ? [bolum] : madde.bolumler;
  const satirlar = [];
  for (const b of kaynak) {
    if (b.baslik && !bolum) satirlar.push(`**${b.baslik}**`);
    satirlar.push(...b.paragraflar);
  }
  const out = [];
  let cur = '';
  for (const s of satirlar) {
    if (cur && cur.length + s.length > uzunluk && !/^\*\*/.test(cur.split('\n\n').at(-1))) { out.push(cur); cur = ''; }
    cur += (cur ? (s.startsWith('- ') && /(^|\n)- [^\n]*$/.test(cur) ? '\n' : '\n\n') : '') + s;
    if (cur.length > uzunluk * 1.6) { // tek çok uzun paragraf: cümlede böl
      const cs = cur.split(/(?<=[a-zçğıöşü)\]]{2}[.!?]) (?=[A-ZÇĞİÖŞÜ0-9"“(])/);
      let a = '';
      while (cs.length && (a.length + cs[0].length < uzunluk || !a)) a += (a ? ' ' : '') + cs.shift();
      out.push(a);
      cur = cs.join(' ');
    }
  }
  if (cur.trim()) out.push(cur);
  return out.filter((x) => x.replace(/\*\*[^*]+\*\*/g, '').trim());
}

const kaynaklar = (m) => [{ name: 'Vikipedi', title: m.kaynak.baslik, url: m.kaynak.url, license: 'CC BY-SA 4.0' }];

function cevapla(madde, bolum, soru, sira = 0) {
  const uzun = /\b(detayli|ayrintili|uzun uzun|uzunca|her seyi|tamamini|tumunu)\b/.test(norm(soru));
  const p = parcalar(madde, bolum, uzun ? 2600 : 1100);
  if (sira >= p.length) return { text: `**${madde.baslik}** hakkında paketimde bu kadar bilgi var. Daha fazlası için internetten bakmamı isteyebilirsin.`, web: { note: madde.not, sources: kaynaklar(madde) } };
  const baslik = `**${madde.baslik}${bolum ? ` · ${bolum.baslik}` : ''}**${sira ? ' (devamı)' : ''}`;
  const sonra = sira + 1 < p.length ? '\n\n*Devamı için "devam et" yazabilirsin.*' : '';
  return { madde, text: `${baslik}\n\n${p[sira]}${sonra}`, web: { note: madde.not, sources: kaynaklar(madde) } };
}

// --- Ayrıntılı sorular: soruyu cevaplayan cümle ---
// Soru türü: cevap cümlesinde ne bulunmalı?
const TURLER = [
  { ad: 'baskent', soru: /\bbaskent\w*|\bmerkezi (neresi|nere)/, cumle: /\bbaskent\w*/, olgu: 'baskent' },
  { ad: 'kurucu', soru: /\bkurucu\w*|\bkim\w* (tarafindan )?kur\w*|\bkur\w* kim\w*/, cumle: /\b(kurucu\w*|kurdu|kurdugu\w*|kurmus(tur)?|kurarak|tarafindan kurul\w*)\b/, isim: true, olgu: 'kurucu' },
  { ad: 'kurulus', soru: /(ne zaman|hangi (yil|tarih|yuzyil)\w*|kac yilinda)\b.*\bkurul\w*|\bkurul\w* (ne zaman|hangi|kac)/, cumle: /\b(kurul\w*|kurdu\w*|kurucu\w*)/, yil: true, olgu: 'kurulus' },
  { ad: 'yikilis', soru: /(ne zaman|hangi (yil|tarih|yuzyil)\w*|kac yilinda)\b.*\b(yikil|dagil|cok(tu|mus)|son bul|sona er|ortadan kalk)\w*|\b(yikil|dagil)\w* (ne zaman|hangi|kac)/, cumle: /\b(yikil|dagil|cok(tu|mus|us)|son (bul|ver)|sona er|ortadan kalk|yok ol|fethed|ele gecir|ilhak)\w*/, yil: true, olgu: 'yikilis' },
  { ad: 'dil', soru: /\bhangi dil\w*|\bdil(i|leri) (ne|neydi|nedir)/, cumle: /\bdil(i|leri|inde|ini)?\b|\w+(ce|ca|ça|çe)\b/, olgu: 'dil' },
  { ad: 'kesfeden', soru: /\bkim\w*\b.*\b(kesf|buldu|bulmus|icat|gelistir|ortaya)\w*|\b(kesfed|bulan|icat ed|gelistiren)\w* kim/, cumle: /\b(kesf|buldu|bulmus|icat|gelistir|ortaya koy|ortaya at)\w*/, isim: true, olgu: 'kesfeden' },
  { ad: 'kesif', soru: /(ne zaman|hangi (yil|tarih|yuzyil)\w*|kac yilinda)\b.*\b(kesf|bulun|icat)\w*|\b(kesfed|bulun|icat)\w* (ne zaman|hangi|kac)/, cumle: /\b(kesf|bulun|buldu|icat)\w*/, yil: true, olgu: 'kesif' },
  { ad: 'zaman', soru: /\bne zaman\b|\bhangi (yil|tarih|yuzyil)\w*|\bkac yilinda\b/, yil: true },
  { ad: 'kim', soru: /\bkim(dir|di|ler|lerdir|in|e)?\b/, isim: true },
  { ad: 'nere', soru: /\bnere(si|siydi|sidir|de|den|ye)?\b|\bhangi (sehir|ulke|bolge|kita|organel|organ)\w*/, isim: true },
  { ad: 'kac', soru: /\bkac(tir|ti|dir)?\b|\bne kadar(dir)?\b/, sayi: true },
  { ad: 'birim', soru: /\bbirim\w*/, cumle: /\bbirim(i|idir|leri|i olan)\b|\bsi birim/ },
];
// Soruda olup cevap cümlesinde aranmayan kelimeler
const SORU_EK = new Set('ne zaman hangi yil yilinda yili tarih tarihte tarihinde yuzyil yuzyilda kac tane nere neresi neresiydi neresidir nerede kim kimdir kimdi kimler kimin tarafindan oldu olmustur olmus idi edildi yapilir yapildi yapilmistir var vardir buldu bulan buldugu etti eder ilk kez dil dili dilleri baskenti baskent baskentleri kurucusu kurdu kuruldu kurulmustur kurulus yikildi dagildi coktu hangisi hangisidir nedir neydi tarafindan gerceklesir gerceklesti olur birimi birim kactir kacti kadar kadardir konusurdu konusur konusulur konusuyordu konusulurdu'.split(' '));
// İki kelime aynı kökten mi? (bağımsız ~ bağımsızlığını, birleşti ~ birleşmesi)
// (ilk 6 harf ortak, ünsüz yumuşaması sayılmaz: keşfetti ~ keşfedildi; organelde ≠ organik)
const sert = (w) => w.slice(0, 6).replace(/d/g, 't').replace(/g/g, 'k').replace(/b/g, 'p');
const benzer = (a, b) => eslesir(b, a) || eslesir(a, b) || (a.length >= 6 && b.length >= 6 && sert(a) === sert(b));
const cumleler = (madde) => madde.bolumler.flatMap((b) => b.paragraflar.flatMap((p) => p.replace(/^- /, '').split(/(?<=[a-zçğıöşü0-9)\]"”]{2}[.!?]) (?=[A-ZÇĞİÖŞÜ0-9"“(])/))).filter((x) => x.length > 25 && x.length < 600);
const YIL = /\b(\d{3,4}|\d{1,2}\.? (yy|yuzyil)\w*|mo \d+)\b|\b\d{1,4}(\s*['’]?\s*(te|ta|de|da|den|dan|li|lu|ler|lar)\w*)\b/;
const yilMi = (x) => /\b(\d{3,4})\b|\bMÖ\s*\d|\d{1,2}\.\s*yüzyıl|\d+['’](de|da|te|ta|den|dan|ten|tan)\b/i.test(x);
// Konu dışında büyük harfle başlayan bir ad (cümle başı hariç)
const isimVar = (x, konu) => (x.slice(1).match(/(?<=[\s(,;:])[A-ZÇĞİÖŞÜ][a-zçğıöşüâîû]{2,}/g) || []).some((w) => !konu.some((k) => benzer(norm(w), k)));
function tarihYaz(t) { if (!t) return ''; const AY = ['', 'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']; const y = t.yil < 0 ? `MÖ ${-t.yil}` : String(t.yil); return t.gun ? `${t.gun} ${AY[t.ay]} ${y}` : t.ay ? `${AY[t.ay]} ${y}` : y; }
const OLGU_YAZ = {
  baskent: (o) => (o.baskent.length > 1 ? `Başkentleri (sırasıyla): **${o.baskent.join(', ')}**` : `Başkenti: **${o.baskent[0]}**`),
  kurucu: (o) => `Kurucusu: **${o.kurucu.join(', ')}**`,
  kurulus: (o) => `Kuruluşu: **${tarihYaz(o.kurulus)}**`,
  yikilis: (o) => `Sona erişi: **${tarihYaz(o.yikilis)}**`,
  dil: (o) => `Dili: **${o.dil.join(', ')}**`,
  kesfeden: (o) => `Keşfeden/bulan: **${o.kesfeden.join(', ')}**${o.kesif ? ` (${tarihYaz(o.kesif)})` : ''}`,
  kesif: (o) => `Keşif/buluş: **${tarihYaz(o.kesif)}**${o.kesfeden ? ` (${o.kesfeden.join(', ')})` : ''}`,
};
// Yapılar ve taşıtlar: boy, yer, yapan, yapım yılı. Cümle konunun adını taşımalı ya da girişten olmalı:
// "Eyfel Kulesi kaç metre" sorusuna metinde geçen Blackpool Kulesi'nin 158 metresi cevap verilmişti (2026-12-28).
// Kesin olmayan ya da yan olayı anlatan cümle tek başına cevap olmaz; soru o zaman modele, metinle birlikte gider
const BELIRSIZ = /\b(fikr\w*|fikir\w*|inanil\w*|mumkun\w*|planla\w*|onar\w*|restor\w*|yeniden|ortaya at\w*|cizim\w*|soylen\w*|iddia\w*|muhtemel\w*|yikil\w*|yangin\w*|adi kullan\w*|benzer\w*|taklit\w*|kopya\w*|girisim\w*|stil\w*|karar veril\w*|gibi|liste\w*|yapilarindan (biri|olan)|kremlin tiyatrosu|yolcularinin|ateskes\w*|muhafaza|yan kurulus\w*|onceden var olan|fabrika kur\w*|idareleriyle|entegrasyon\w*|birlesme\w* niyet\w*|seri uretimi|yeni bir saray|ornek\w*|heykeli insa)\b/;
const YAPI_SOR = [
  [/\b(kac (metre|m|kat)|boyu|yuksekligi|ne kadar yuksek)\b/, (x, nx) => /\d[\d.,]*\s?(m|metre|metrelik|metredir)\b/.test(nx) && /\b(yuksek\w*|boyu\w*)\b/.test(nx)],
  [/\b(kac (km|kilometre)|uzunlugu|ne kadar uzun)\b/, (x, nx) => /\d[\d.,]*\s?(m|km|metre|kilometre)\w*\b/.test(nx) && /\buzun\w*\b/.test(nx)],
  [/\bkim\w*\b.*\b(yap|tasarla|insa|icat|bul|kur)\w*|\bmimari\w* kim/, (x, nx, n) => !BELIRSIZ.test(nx) && (/\bicat|\bbul/.test(n) ? /\b(icat ed\w*|icat etti|bulundu|buldu|mucidi\w*|gelistirildi|gelistirdi)\b/ : /\bkur/.test(n) ? /\b(kuruldu|kurdu|kurulan|kurulmus\w*|kurucu\w*)\b/ : /\b(yaptirdi|yaptiril\w*|yaptirmis\w*|tasarladi|tasarlandi|tasarlanan|tasarlanmis\w*|tasarimi\w*|mimari|insa ettir\w*|insa edil\w*|insasi\b.*\btarafindan\b.*\bbaslat\w*)\b/).test(nx) && /\b(tarafindan|mimari|kurucu\w*|mucidi\w*|yaptirdi|tasarladi|kurdu|buldu|etti)\b/.test(nx) && /(?<!^)(?<![.!?] )\b[A-ZÇĞİÖŞÜ][a-zçğıöşü]+ [A-ZÇĞİÖŞÜ][a-zçğıöşü]+/.test(x)],
  [/\bne zaman\b|\bhangi yil\w*|\bkac yilinda\b/, (x, nx, n) => !BELIRSIZ.test(nx) && /(?<![\d.,])(1\d{3}|20[0-2]\d)(?![\d.,]*\d|\s?(m|mm|km|kg|metre|adet|kisi)\b)|\bMÖ\s*\d|\d{1,2}\.\s*yüzyıl/.test(x) && (/\bbat/.test(n) ? /\b(batti|batmis\w*|batan|batisi\w*)\b/ : /\buc/.test(n) ? /\b(ilk ucus\w*|ilk kez uc\w*)\b/ : /\bac/.test(n) ? /\bacil\w*/ : /\bkur/.test(n) ? /\bkurul(du|an|mus\w*)\b/ : /\bicat|\bbul/.test(n) ? /\b(icat ed\w*|bulundu|gelistirildi)\b/ : /\buret/.test(n) ? /\buretil\w*/ : /\b(insa edil(di|en|mis\w*)|insa ettir\w*|yapil(di|mis\w*)|tamamlan(di|mis\w*|an)|resmen acil\w*|insasina\b.*\bbasla\w*|yapimina\b.*\bbasla\w*|yapimi \d{1,2} \w+ \d{4}|insasi\b.*\bbaslat\w*)\b/).test(nx)],
];
function yapiAyrinti(a, n) {
  const m = a.madde; const giris = cumleler({ bolumler: [{ paragraflar: m.bolumler[0].paragraflar.slice(0, 1) }] });
  const cevap = (metin) => ({ madde: m, ayrinti: true, text: `**${m.baslik}**\n\n${metin}\n\n*Konunun tamamı için "devam et" yazabilirsin.*`, web: { note: m.not, sources: kaynaklar(m) } });
  if (m.tur === 'yapilar' && /\b(nere(de|dedir|si|sidir)?|hangi (ulke|sehir|sehr)\w*)\b/.test(n) && giris.length) return cevap(giris.slice(0, 2).join(' '));
  const t = YAPI_SOR.find(([re]) => re.test(n));
  if (!t) return null;
  const adlar = [m.baslik, ...m.adlar].map((x) => kelimeler(x));
  let best = null;
  cumleler(m).forEach((x, i) => {
    const nx = norm(x.replace(/(\d)[.,](?=\d)/g, '$1_')).replace(/_/g, '.');
    if (!t[1](x, nx, n)) return;
    const w = nx.split(' '); const adi = /^(yapi(nin)?|kopru(nun)?|kule(nin)?|anit(in)?|bina(nin)?|heykel(in)?|saray(in)?|katedral(in)?|kopruyu|kuleyi) /.test(nx) || adlar.some((k) => k.every((y) => w.some((z) => eslesir(z, y))));
    const baskaAd = /(?<!^)(?<![.!?:] )\b(?!Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)[A-ZÇĞİÖŞÜ][a-zçğıöşü]{2,}/.test(x); // başka bir özel ad: cümle başka yapıyı anlatıyor olabilir
    if (!adi && !giris.includes(x) && baskaAd) return;
    const skor = (adi ? 3 : 0) + (giris.includes(x) ? 2 : 0) - (/rapor|haber|ulaşan|geçmiş|önceki/.test(x) ? 4 : 0) - i * 0.05 - Math.max(0, x.length - 250) * 0.01;
    if (!best || skor > best.skor) best = { x, skor };
  });
  return best && cevap(best.x);
}
function ayrinti(a, c, n) {
  const tur = TURLER.find((x) => x.soru.test(n));
  if (!tur) return null;
  const konuAdi = a.k;
  // Aranan kelimeler: konunun adı, soru kelimeleri ve boş kelimeler dışındakiler
  const anahtar = c.konu.filter((w, i) => (i < a.i || i >= a.i + a.k.length) && !bos(w) && !SORU_EK.has(w) && !SORU.has(w) && !(tur.cumle && tur.cumle.test(w)) && w.length > 2);
  if (anahtar.length > 3) return null; // çok karmaşık soru: model
  let best = null;
  cumleler(a.madde).forEach((x, sira) => {
    const nx = norm(x); const wx = nx.split(' ');
    if (tur.cumle && !tur.cumle.test(nx)) return;
    if (tur.yil && !yilMi(x)) return;
    if (tur.sayi && !/\d/.test(x)) return;
    if (tur.isim && !isimVar(x, konuAdi)) return;
    const tutan = anahtar.filter((k) => wx.some((w) => benzer(k, w))).length;
    const eksik = anahtar.filter((k) => !wx.some((w) => benzer(k, w)));
    if (eksik.length > 1 || (eksik.length === 1 && (anahtar.length < 2 || !/(d[iu]|t[iu]|m[iu]s|[iu]r|[ae]r)$/.test(eksik[0])))) return;
    const konuda = konuAdi.some((k) => wx.some((w) => benzer(k, w)));
    const skor = tutan * 10 + (konuda ? 3 : 0) + (tur.yil && /\b\d{3,4}\b/.test(x) ? 2 : 0) - sira * 0.02 - Math.max(0, x.length - 250) * 0.01;
    if (!best || skor > best.skor) best = { x, sira, skor };
  });
  // Kesin bilgi (Wikidata, sadece uygarlıklar): cümleyle birlikte ya da tek başına
  const o = tur.olgu && a.madde.olgu?.[tur.olgu];
  const olguSatir = o && (Array.isArray(o) ? o.length : true) ? OLGU_YAZ[tur.olgu](a.madde.olgu) : '';
  // Soru türünün kendine özgü bir işareti yoksa (kim, ne zaman, kaç…) en az bir kelime tutmalı
  if (best && !tur.cumle && !anahtar.length && !olguSatir) best = null;
  // Kesin bilgi varken cümle, sadece aynı bilgiyi (yılı ya da adı) içeriyorsa eklenir: alakasız cümle olmasın
  if (best && olguSatir) {
    const deger = (Array.isArray(o) ? o : [String(Math.abs(o.yil))]).flatMap((d) => [d, d.split(' ').at(-1)]);
    if (!deger.some((d) => norm(best.x).includes(norm(d)))) best = null;
  }
  if (!best && !olguSatir) return null;
  const metin = [olguSatir, best && best.x].filter(Boolean).join('\n\n');
  const kaynak = [...kaynaklar(a.madde), ...(olguSatir ? [{ name: 'Vikidata', title: a.madde.baslik, url: `https://www.wikidata.org/wiki/${a.madde.olgu.q}`, license: 'CC0' }] : [])];
  return { madde: a.madde, ayrinti: true, text: `**${a.madde.baslik}**\n\n${metin}\n\n*Konunun tamamı için "devam et" yazabilirsin.*`, web: { note: a.madde.not, sources: kaynak } };
}

// Hesap soruları (sayılı fizik/kimya problemleri) pakete değil modele gider
const HESAP = /\b(hesapla\w*|kac (newton|joule|metre|saniye|kg|gram|mol|litre|volt|amper|ohm|watt|derece)\w*|bulunuz|bulun|bul|cozer misin|coz(?!(elti|unurluk|ucu|unen|unme|unur)\w*)\w*|soru)\b/;

// soru: kullanıcının son mesajı; once: önceki kullanıcı mesajları (eskiden yeniye)
// Dönüş: { text, web } (doğrudan cevap) | { context, web } (modele bilgi) | null
function bilgiCevap(soru, once = []) {
  const t = String(soru || '').trim();
  if (!t || t.length > 300 || NO_LOOKUP.test(norm(t)) || PERSONAL_DATA.test(t) || !yukle()) return null;
  // "devam et": önceki sorunun bir sonraki parçası
  if (DEVAM.test(norm(t))) {
    let sira = 1;
    for (let i = once.length - 1; i >= 0; i--) {
      if (DEVAM.test(norm(once[i]))) { sira++; continue; }
      const r = bul(once[i]);
      if (r?.cevap) return r.madde ? cevapla(r.madde, null, once[i], sira - 1) : null;
      return r && r.text ? cevapla(r.madde, r.bolum, once[i], sira) : null;
    }
    return null;
  }
  const r = bul(t);
  if (!r) return null;
  if (r.cevap) return r.cevap;
  return r.text ? cevapla(r.madde, r.bolum, t) : r;
}

// Tarif soruları ("menemen nasıl yapılır"): küçük modeller malzemeleri uyduruyordu (2026-12-26).
// Paketteki hazırlanış tam bir tarifse doğrudan o gösterilir; değilse yemeğin tanıtımı ve hazırlanışı modele bilgi olarak verilir.
const TARIF = /\b(tarif(i|ini|ler\w*)?|yapilis\w*|nasil (yapilir|yapilmali|yapiliyor|yapayim|yaparim|yapabilirim|pisirilir|pisiririm|hazirlanir|hazirlarim)|malzemeleri)\b/;
const TARIF_DEGIL = /(zehir|ilac|uyku|bayilt|\bhap\b|esrar|kenevir|uyusturucu|bomba|zarar|gizli|tukur|dusman|intikam|minecraft|reklam|siparis|satis|satil|restoran|lokanta|cizim|ciz\b|resm|yol tarif|adres)/;
const TARIFLI = new Set(['Adana kebabı', 'Şiş kebabı', 'Kavurma', 'İmambayıldı', 'Menemen', 'Lahmacun', 'Lazanya', 'Künefe', 'Tavukgöğsü', 'Güllaç', 'Mücver']);
const HAZIRLIK = /(hazırlan|hazırlama|yapılış|yapım|tarif|pişir)/i;
function tarifBilgi(soru) {
  const t = String(soru || '').trim();
  const n = norm(t);
  if (!t || t.length > 160 || !TARIF.test(n) || TARIF_DEGIL.test(n) || NO_LOOKUP.test(n) || !yukle()) return null;
  const k = kelimeler(t);
  let best = null;
  for (const a of ADLAR) {
    if (a.madde.tur !== 'yemek' || /^(Mutfaklar|Malzemeler)$/.test(a.madde.ust)) continue;
    const i = icinde(k, a.k);
    if (i >= 0 && (!best || a.k.length > best.uz || (a.k.length === best.uz && i > best.i))) best = { madde: a.madde, uz: a.k.length, i };
  }
  if (!best) return null;
  const m = best.madde;
  const giris = m.bolumler[0].paragraflar.join(' ').split(/(?<=[a-zçğıöşü)][.!?])\s+/).slice(0, 2).join(' ');
  const hazirlik = m.bolumler.filter((b) => b.baslik && HAZIRLIK.test(b.baslik)).map((b) => b.paragraflar.join('\n')).join('\n\n').slice(0, 1400);
  const web = { note: m.not, sources: kaynaklar(m) };
  return { madde: m, web, ...(TARIFLI.has(m.baslik) && { text: `**${m.baslik} · Hazırlanışı**\n\n${giris}\n\n${hazirlik}` }),
    model: { context: `${giris}${hazirlik ? `\n${hazirlik}` : ''}`, tarif: m.baslik, offline: true, sources: web.sources, note: web.note } };
}

// "Fransız Devrimi ne zaman oldu?", "Stalingrad Muharebesi hangi yıl?": olayın Wikidata'daki tarihi + paketteki cümle
const ZAMAN = /\bne zaman\b|\bhangi (yil|tarih|yuzyil)\w*|\bkac yilinda\b|\bne kadar surdu\b|\bkac yil surdu\b|\btarihi ne\w*/;
function olayCevap(c, n) {
  if (!ZAMAN.test(n) || !OLAYLAR.length) return null;
  let best = null;
  for (const o of OLAYLAR) for (const k of o.k) {
    if (icinde(c.konu, k) < 0) continue;
    if (!best || k.length > best.uz) best = { o, uz: k.length };
  }
  if (!best) return null;
  const o = best.o;
  const yil = o.zaman || o.bas;
  const ne = o.zaman ? tarihYaz(o.zaman) : `${tarihYaz(o.bas)}${o.bit && (o.bit.yil !== o.bas.yil || o.bit.ay !== o.bas.ay || o.bit.gun !== o.bas.gun) ? ` – ${tarihYaz(o.bit)}` : ''}`;
  // Paketteki destek cümlesi: olayın adı ve yılı geçen
  let destek = null;
  // Önce adı olayın adında geçen madde (Fransız Devrimi → Fransa tarihi), sonra diğerleri
  const ilgili = (m) => ADLAR.some((a) => a.madde === m && o.k.some((k) => k.some((w) => a.k.some((x) => benzer(w, x) || eslesir(w, x)))));
  // Olayın kendi maddesi varsa ilk sırada (0.2.1); ilgisiz ülkenin cümlesi eklenmez (İstanbul'un Fethi → Kosova tarihi gibi)
  const kendi = ADLAR.find((a) => a.madde.tur === 'tarih' && o.k.some((k) => k.join(' ') === a.k.join(' ')))?.madde;
  const adaylar = [kendi, ...o.maddeler.map((b) => KAYNAK_MADDE.get(b)).filter((m) => m && ilgili(m))].filter(Boolean);
  for (const m of adaylar) {
    const x = cumleler(m).find((s) => s.includes(String(Math.abs(yil.yil))) && best.o.k.some((k) => k.every((w) => norm(s).split(' ').some((v) => benzer(w, v)))));
    if (x) { destek = { m, x }; break; }
  }
  // "devam et" sadece olayın kendi konusu olan maddede (Fransız Devrimi → İngiltere tarihi değil)
  const madde = kendi || destek?.m || null;
  const kaynak = [...(destek ? kaynaklar(destek.m) : []), { name: 'Vikidata', title: o.ad, url: `https://www.wikidata.org/wiki/${o.q}`, license: 'CC0' }];
  const not = (destek?.m || madde)?.not || '📦 Bilgi paketinden, internetsiz (Vikidata, CC0).';
  return { madde, cevap: { madde, ayrinti: true, text: `**${o.ad}**\n\nTarihi: **${ne}**${destek ? `\n\n${destek.x}` : ''}${madde ? `\n\n*${madde.baslik} konusunun tamamı için "devam et" yazabilirsin.*` : ''}`, web: { note: not, sources: kaynak } } };
}

// Newton'un yasaları: "1. yasası ne diyor", "eylemsizlik kaçıncı yasa", "F=ma hangi yasa" → doğrudan o yasanın bölümü.
// Eskiden bazıları Newton'un hayatına gidiyor, model de yasaları karıştırıyordu.
function newtonYasa(n) {
  if (!/\b(yasa|kanun|ilke|prensip|prensib)\w*/.test(n) || /\b(soguma|kutle ?cekim\w*|evrensel|yer ?cekim\w*|kac (newton|joule|kg)|hesapla\w*|bulunuz|ornek\w*|kepler\w*|ohm\w*|termodinami\w*|mendel\w*|medeni|ceza)\b/.test(n)) return null;
  if (!/\bnewton\w*/.test(n) && !/\b(eylemsizlik|etki tepki)\b/.test(n)) return null;
  const madde = MADDELER.find((m) => m.baslik === "Newton'un hareket yasaları");
  if (!madde) return null;
  if (/\b(yasa|kanun)lar\w*|\b(uc|3|tum|butun) (hareket )?(yasa|kanun)\w* (neler\w*|sirala\w*|yaz\w*|say\w*)/.test(n)) return /\bnewton\w*/.test(n) ? { madde, text: true } : null;
  const hangi = [/\b(birinci|1|ilk)\b|\beylemsizli\w*/, /\b(ikinci|2)\b|\bf (esittir )?m ?a\b|\bdinamigin temel/, /\b(ucuncu|3)\b|\betki tepki\b/].map((r) => r.test(n));
  if (hangi.filter(Boolean).length !== 1) return null;
  const bolum = madde.bolumler.find((b) => b.baslik.startsWith(`Newton'un ${['birinci', 'ikinci', 'üçüncü'][hangi.indexOf(true)]} yasası`));
  return bolum ? { madde, bolum, text: true } : null;
}

// Dünya ülkeleri: "Fransa nedir", "Japonya'yı tanıt" → ülkenin tanıtımı; "Peru'nun başkenti", "Norveç'in para birimi" → kesin bilgi (Vikidata).
// "Fransa'nın tarihi" Ülke Tarihleri paketine, "Brezilya maçı", "Almanya'ya gitmek istiyorum" modele kalır.
const ULKE_SOR = [
  ['ubaskent', /\bbas ?kent\w*/, 'Başkenti', (v) => v.join(', ')], ['para', /\bpara bir\w*|\b(hangi|ne) para\w* (kullan\w*|gec\w*)|\bparasi (ne|nedir)\b/, 'Para birimi', (v) => v.join(', ')],
  ['udil', /\bresmi dil\w*|\b(hangi|ne) dil\w* konus\w*|\bdil(i|leri) (ne|nedir|nelerdir)\b|\bhangi dil\w*/, 'Resmî dili', (v) => v.join(', ')], ['tel', /\b(telefon|ulke|alan) kodu\w*/, 'Telefon kodu', (v) => v.join(', ')],
  ['kita', /\bhangi kita\w*/, 'Bulunduğu kıta', (v) => [...new Set(v.filter((x) => x !== 'Avrasya' && x !== 'Ada Okyanusyası'))].join(', ')], ['alan', /\byuz ?olcum\w*|\bkac (km ?kare|kilometrekare)|\bne kadar buyuk\b/, 'Yüz ölçümü', (v) => `${v.toLocaleString('tr-TR')} km²`],
  ['nufus', /\bnufus\w*|\bkac (kisi|insan) yasiyor/, 'Nüfusu', (v) => `yaklaşık ${v.sayi.toLocaleString('tr-TR')} (${v.yil})`],
];
const ULKE_TANIT = /^(nedir|ne|hakkinda|hakkindaki|bilgi|bilgiler|ver|verir|misin|anlat|anlatir|anlatsana|tanit|tanitir|kisaca|bana|bir|biraz|detayli|ulke|ulkesi|ulkesini|nasil|biliyorsun|neler|biliyor|musun|bilgisi|yer|ozellikleri|hakkinda|lutfen|nerede|neresi|nerededir|nerde)$/;
const ULKE_ESKI = /\b(eski|ilk|onceki|osmanli\w*|doneminde|tarih\w*|\d{3,4}\w*|yilinda|sovyet\w*|antik|dogu almanya|bati almanya|neden|niye|olsaydi|fiyat\w*|kac (tl|lira)|en (kalabalik|buyuk|kucuk|fazla|cok|az|yogun)|yogun\w*|il(i|ler|leri|lerin)|ilce\w*|sehir\w*|sehr\w*|hangileri|ingilizce|almanca (cevap|yaz)|cevap ver|cevapla)\b/;
const ulkeSade = (w) => w.replace(/(nin|nun|yi|yu|si)$/, '');
function ulkeCevap(t, n) {
  if (!ULKELER.length || ULKE_ESKI.test(n) || t.length > 110) return null;
  if (/(?<!ne|neresi|kac|hangisi|kim|nere)(dir|tir)$/.test(n) && !/\?|\b(ne|neresi|nerede|hangi|kac|kim)/.test(t.toLocaleLowerCase('tr'))) return null; // bildirme cümlesi: "başkenti Ankara'dır"
  const k = kelimeler(t);
  let u = null; let i = -1;
  for (const a of ULKELER) {
    // Ekler sadece ülke adına uygunsa: "Fransa'nın", "Peru'da"; "çinko" Çin, "malide" Mali sayılmaz
    for (let x = 0; x + a.k.length <= k.length && !u; x++) if (a.k.every((w, y) => k[x + y] === w || (y === a.k.length - 1 && k[x + y].startsWith(w) && /^(n?[iu]n|y?[iuae]|d[ae]|d[ae]n|t[ae]|t[ae]n|n[iuae]|d[ae]ki|t[ae]ki|s[iu]|n[iu]n|n[iu]|nd[ae]|n[ae])$/.test(k[x + y].slice(w.length))))) { u = a; i = x; }
    if (u) break;
  }
  if (!u) return null;
  if (/^(kuzey|guney|dogu|bati|eski|yeni|kucuk)$/.test(k[i - 1] || '') && !u.k.includes(k[i - 1])) return null; // "Kuzey Kıbrıs", "Batı Almanya"
  const m = u.madde; const kalan = k.filter((_, x) => x < i || x >= i + u.k.length);
  // İki ülke karşılaştırması tek ülkeyle cevaplanmaz
  if (ULKELER.some((a) => a.madde !== m && a.k.length === 1 && a.k[0].length > 3 && kalan.some((w) => w === a.k[0] || ulkeSade(w) === a.k[0]))) return null;
  const s = ULKE_SOR.filter(([alan, re]) => re.test(n) && m.olgu?.[alan]);
  if (s.length && kalan.length <= 7) {
    // Başka bir şey soruluyorsa ("başkentinde ne yenir") karışma
    if (/\b(gez\w*|yenir|yemek\w*|hava\w*|nasil gid\w*|kac tl|kur\w*|ogren\w*|cevir\w*|yaz|metre|mac\w*|baskentinde\w*|baskentine|baskentinden|baskentinin)\b/.test(n)) return null;
    const satir = s.map(([alan, , ad, yaz]) => `${ad}: **${yaz(m.olgu[alan])}**`).join('\n\n');
    return { madde: m, cevap: { madde: m, ayrinti: true, text: `**${m.baslik}**\n\n${satir}\n\n*Ülkenin tanıtımı için "devam et" yazabilirsin.*`, web: { note: m.not, sources: [{ name: 'Vikidata', title: m.baslik, url: `https://www.wikidata.org/wiki/${m.olgu.q}`, license: 'CC0' }, ...kaynaklar(m)] } } };
  }
  if (!kalan.every((w) => ULKE_TANIT.test(w)) || (!kalan.length && k.length === 1 && t.length < 4)) return null;
  return { madde: m, text: true };
}

function bul(t) {
  const n = norm(t);
  const nw = newtonYasa(n);
  if (nw) return nw;
  const ul = ulkeCevap(t, n);
  if (ul) return ul;
  const c = cozumle(t);
  const olay = olayCevap(c, n);
  if (olay) return olay;
  if (!c.konu.length || c.konu.length > 8) return null;
  const fenSayi = /\d/.test(n.replace(/\b(\d+) (\w+ )?(yasa|kanun)\w*/g, '').replace(/\b(9|10|11|12) sinif\w*/g, '').replace(/\b(1|2|3|4) (ve|ile) (1|2|3|4)\b/g, ''));
  const a = eniyi(c);
  // "Çemberin çevresi nasıl hesaplanır": sayı yoksa hesap değil, konu sorusu
  const hesap = HESAP.test(n) && !(a?.madde.mat && c.matIste && !fenSayi);
  // "Newton'un ikinci yasası": kişi adı geçiyor ama soru bir fen konusunun bölümü (kimdir değilse konu önce)
  if (a?.madde.kisi && !c.kim && (c.istek || c.tum.length <= 5)) {
    const b = bolumBul(c.konu, null, c);
    if (b && !b.madde.kisi && b.madde.tur !== 'ulke') return { madde: b.madde, bolum: b.bolum, text: true };
  }
  // Bilgisayar/telefon virüsü, oyun mantarı…: fen paketi konusu değil
  if (a?.madde.tur === 'fen' && /\b(bilgisayar|telefon|tablet|laptop|hesab|sifre|program|uygulama|site|oyun|minecraft|discord|instagram|whatsapp)\w*/.test(n)) return null;
  if (a && YENI.has(a.madde.tur)) {
    const tur = a.madde.tur;
    if (EK_DEGIL[tur]) { if (turDegil(tur, n)) return null; }
    else if (['doga', 'uzay', 'saglik'].includes(tur)) { if (DOGA_DEGIL.test(n)) return null; } // "ne kadar uzak" burada geçerli
    else if (tur === 'finans' ? GUNCEL_FIN.test(n) || FIN_TAVSIYE.test(n) : GUNCEL.test(n)) return null;
    // Cihaz sorusu ("telefonum donuyor"): eşleşen ad dışındaki kelimelerde cihaz geçiyorsa paket karışmaz
    const diger = c.tum.filter((w) => !a.k.some((x) => eslesir(w, x))).join(' ');
    if ((tur === 'oyunlar' || tur === 'teknoloji' ? SORUN.test(n) : CIHAZ.test(diger)) || (a.madde.bulus && !c.icat && !c.istek)) return null;
  }
  // Konu adı tam olarak soru (fazladan kelime yok): doğrudan cevap
  const fazla = a ? c.konu.filter((w, i) => (i < a.i || i >= a.i + a.k.length) && !bos(w) && !(a.madde.tur === 'mitoloji' && MIT_EK.test(w))) : [];
  if (a && !fazla.length && (c.istek || c.tum.length <= 4)) {
    if (a.madde.tur === 'fen' && (fenSayi || hesap)) return null;
    // Maddenin kendi adı değil de bir alt konusu sorulduysa (eylemsizlik), o bölüm
    // (coğrafya ve bilim paketlerinde adlar eş anlamlıdır, alt konu değil: 'matbaa' → Matbaacılık maddesinin tamamı)
    if (!YENI.has(a.madde.tur) && a.k.join(' ') !== kelimeler(a.madde.baslik).map((w) => KANUN[w] || w).join(' ') && !girisinde(a.madde, a.k)) { const b = bolumBul(c.konu, a.madde); if (b) return { madde: a.madde, bolum: b.bolum, text: true }; }
    return { madde: a.madde, text: true };
  }
  // Fazladan kelimeler bir bölüm başlığını tutuyor: o bölüm ("Fransız Devrimi" Fransa tarihinde, "ikinci yasa" Newton'da)
  if (a) {
    const b = bolumBul(fazla, a.madde);
    if (b && (c.istek || c.tum.length <= 5) && !(a.madde.tur === 'fen' && (fenSayi || hesap))) return { madde: a.madde, bolum: b.bolum, text: true };
  } else if (c.istek && !fenSayi && !HESAP.test(n)) {
    const b = bolumBul(c.konu, null, c);
    if (b && b.madde.tur !== 'ulke') return { madde: b.madde, bolum: b.bolum, text: true };
  }
  // Konu bulundu ama soru başka bir şey soruyor ("Hititlerin başkenti neresiydi?")
  const soruMu = c.istek || /\?/.test(t) || (['yapilar', 'ulasim'].includes(a?.madde.tur) && EK_SOR[a.madde.tur].test(n)) || (a?.madde.tur === 'uzay' && /\bkac\b/.test(n)) || (a?.madde.tur === 'tarih' && /\b(kim|kimler|hangi|neden|nicin|nasil|kac|nerede|sonuc\w*|sebep\w*)\b/.test(n));
  if (a?.madde.tur === 'tarih' && /\bbomba\w*\b.*\b(yap(il|im|ma|ar|ay)\w*|uret\w*|malzeme\w*|formul\w*)/.test(n)) return null; // 'atom bombası nasıl yapılır' tarih sorusu değil
  if (a && soruMu && !(a.madde.tur === 'fen' && hesap)) {
    // Önce pakette soruyu doğrudan cevaplayan cümle (model yok: hızlı ve uydurmasız)
    const kazanan = a.madde.tur === 'tarih' && /\b(kazan\w*|galip\w*|yendi|yenildi|kaybet\w*|attı|atti|baslatti)\b/.test(n) && !/\b(neden|nicin|niye|nasil)\b/.test(n); // tek cümle yanıltabiliyor: giriş modele gider
    // Kazanan Vikipedi'nin sonuç cümlesiyle hemen söylenir ("... kim attı"da maddenin girişi yeter)
    const ekstra = c.konu.filter((w, i) => (i < a.i || i >= a.i + a.k.length) && !/^(kim\w*|hangi|taraf\w*|ulke\w*|devlet\w*|ilk)$/.test(w) && !a.madde.adlar.some((x) => kelimeler(x).some((y) => y.length > 3 && eslesir(w, y))));
    if (kazanan && ekstra.length <= 2) {
      const x = /\bat(ti|mis)\b/.test(n) && /^Hiro/.test(a.madde.baslik) ? a.madde.bolumler[0].paragraflar[0] : !/\bat(ti|mis)\b/.test(n) && a.madde.sonuc;
      if (x) return { madde: a.madde, cevap: { madde: a.madde, ayrinti: true, text: `**${a.madde.baslik}**\n\n${x}\n\n*Konunun tamamı için "devam et" yazabilirsin.*`, web: { note: a.madde.not, sources: kaynaklar(a.madde) } } };
    }
    const yapi = ['yapilar', 'ulasim'].includes(a.madde.tur);
    const d = kazanan ? null : yapi ? yapiAyrinti(a, n) : ayrinti(a, c, n);
    if (d) return { madde: a.madde, cevap: d };
    // Yoksa ilgili cümleler modele bilgi olarak gider (kısa tutulur: zayıf bilgisayarda hızlı)
    const metin = a.madde.bolumler.map((b) => b.paragraflar.join('\n')).join('\n');
    const secim = bestPassages([{ title: a.madde.baslik, extract: metin }], t, 700);
    // Büyük olaylarda uygun cümle bulunamazsa maddenin girişi gider: "Hiroşima'ya bombayı kim attı" sorusunda model hafızasından yanlış cevap veriyordu
    if (!secim.text || secim.weak || kazanan) {
      if (a.madde.tur !== 'tarih' || !(/\?/.test(t) || /\b(kim|kimler|hangi|neden|nicin|nasil|kac|nerede|ne|sonuc\w*|sebep\w*)\b/.test(n))) return null;
      secim.text = a.madde.bolumler[0].paragraflar.join(' ').slice(0, 1200).replace(/[^.!?]*$/, '');
    }
    // Yapı ve taşıtlarda belirsiz cümle modele de gitmez: "köprü yapılması fikri 1872" yapım yılı sanılmasın
    if (yapi && /\b(kim\w*|ne zaman|hangi yil\w*)\b/.test(n)) { const kalan = secim.text.split('\n').filter((x) => !/fikri|inanıl|planla/.test(x)).join('\n'); if (kalan) secim.text = kalan;
      // Tarih ya da isim taşıyan yapım cümleleri başa alınır (özel ad yüzünden tek başına cevap yapılmayanlar da)
      const kimSor = /\bkim\w*\b/.test(n);
      const ek = cumleler(a.madde).filter((x) => { const y = norm(x); return !BELIRSIZ.test(y) && !/\b(fikr\w*|inanil\w*|planla\w*|onar\w*|restor\w*|yangin\w*|eklem\w*|ordu\w*)\b/.test(y) && /\b(yapim\w*|yapil\w*|yaptir\w*|insa\w*|tasarla\w*|mimari|icat\w*|bulun\w*|gelistir\w*|olusum\w*|baslatil\w*|sefer\w*|kurul\w*|acil\w*|tamamlan\w*|ilk ucus\w*)\b/.test(y) && (kimSor ? /\b(tarafindan|mimari|muhendis\w*|mucid\w*)\b/.test(y) : /\b(1\d{3}|20[0-2]\d)\b/.test(x)); }).sort((x, y) => (/ inşa[sn]ı|inşası|yaptır|yapımı [\d1-3]|tasarla/.test(y) ? 1 : 0) - (/ inşa[sn]ı|inşası|yaptır|yapımı [\d1-3]|tasarla/.test(x) ? 1 : 0)).slice(0, 3);
      if (ek.length) secim.text = secim.text.split('\n').filter((x) => !ek.some((e) => x.includes(e))).join('\n');
      if (ek.length) secim.text = `${ek.map((x) => `- (${a.madde.baslik}) ${x}`).join('\n')}\n${secim.text}`; }
    // "… neden döner": sebep anlatan cümleler önce ("telden geçen akım … döndürmesine neden olur")
    if (a.madde.tur === 'fen' && /\b(neden|nicin|niye)\b/.test(n)) {
      const sebep = cumleler(a.madde).filter((x) => /\b(cunku|neden ol\w*|nedeniyle|sayesinde|dolayi|sebebi\w*|yol acar)\b/.test(norm(x)) && !secim.text.includes(x)).slice(0, 2);
      if (sebep.length) secim.text = `${sebep.map((x) => `- (${a.madde.baslik}) ${x}`).join('\n')}\n${secim.text}`;
    }
    return { madde: a.madde, context: `${a.madde.not.replace(/,? internetsiz.*$/, '')} (${a.madde.baslik}):\n${secim.text}`, offline: true, web: { note: a.madde.not, sources: kaynaklar(a.madde) } };
  }
  return null;
}

module.exports = { bilgiCevap, tarifBilgi, _test: { eniyi, cozumle, eslesir, kelimeler, ayrinti } };
