// Cevabın ne kadar uzun olacağını soruya göre seçer (sadece Gemma; Qwen'e kısa cevap iyi geliyor).
// Ölçüm (2026-12-22, 18 soru, E2B): "kısa yaz" kuralı ders sorularını 1-2 cümleye indiriyordu; "tam anlat" kuralı ise
// 60-170 sn süren cevaplar yazdı ve uzadıkça uydurdu ("Fransız İhtilali'nin nedeni İspanyol mirası"). O yüzden boyu model değil uygulama seçer.
const fold = (s) => String(s || '').toLocaleLowerCase('tr').replace(/[çğıöşüâî]/g, (c) => 'cgiosuai'['çğıöşüâî'.indexOf(c)]);

const KISA_ISTE = /\b(kisa|kisaca|ozet\w*|tek (cumle|kelime)\w*|(bir|iki|uc|\d+) (cumle|kelime|madde)\w*|briefly|short|in one sentence|summar\w*)\b/;
const UZUN = /\b(kompozisyon\w*|hikaye\w*|masal\w*|makale\w*|mektup\w*|(bir )?deneme yaz\w*|detayli\w*|ayrintili\w*|uzun\w*|derinlemesine|essay|story|detailed|in detail)\b/;
// "Trigonometriyi en baştan anlat": üç cümle geliyordu (geri bildirim, 2026-12-24)
const BASTAN = /\b(en bastan|sifirdan|bastan sona|basindan sonuna|from scratch|from the (very )?beginning)\b/;
// Film, kişi ve eser sorularında uzun yazdıkça uyduruyor: onlar kısa kalır
const UYDURUR = /\b(film\w*|dizi\w*|roman\w*|kitab\w*|kitap\w*|sarki\w*|kimdir|kimdi|kim|biyografi\w*|hayatini|movie|book|song|who)\b/;
const ANLAT = /\b(nasil|neden\w*|niye|nicin|nedir|ne demek|ne ise yarar|fark\w*|acikla\w*|anlat\w*|ogret\w*|karsilastir\w*|sebep\w*|ozellik\w*|ogren\w*|devam( et)?|how|why|what (is|are|does)|explain|difference|compare|continue)\b/;
// Matematik ve kodda kısa kural zaten iyiydi: uzun anlatım istenince kod bloğu yerine düz yazı geliyordu
const ISLEM = /```|\d\s*[-+*\/x×÷^=]\s*\d|\d[a-z]?\s*[-+=]\s*\d|\b(coz\w*|hesapla\w*|denklem\w*|kod\w*|fonksiyon\w*|python\w*|javascript\w*|html|css|dongu\w*|solve|calculate|equation|code|function|loop)\b/;
// "X nedir" sorusunda 5-8 cümle istenince boşluğu yanlışla doldurdu ("enflasyon arzın talebi aşmasıdır"): tanım 3-4 cümle
const TANIM = /\b(nedir|ne demek|ne ise yarar|what (is|are|does))\b/;
const NASIL = /\b(nasil|neden\w*|niye|nicin|fark\w*|acikla\w*|anlat\w*|ogret\w*|karsilastir\w*|sebep\w*|how|why|explain|difference|compare)\b/;

function cevapBoyu(text) {
  const t = fold(text);
  if (KISA_ISTE.test(t)) return 'kisa';
  if (ISLEM.test(t)) return 'islem';
  if (/\bnasil (yazilir|yazarim|yazmaliyim|hazirlan\w*)\b/.test(t)) return 'orta'; // "kompozisyon girişi nasıl yazılır" kompozisyon isteği değil
  if (UZUN.test(t) && !/\bfilm\w*|\bdizi\w*/.test(t)) return 'uzun';
  if (UYDURUR.test(t)) return 'kisa';
  if (BASTAN.test(t) && /\b(anlat|acikla|ogret|explain|teach)\w*/.test(t)) return 'uzun';
  if (!ANLAT.test(t)) return 'kisa';
  return TANIM.test(t) && !NASIL.test(t) ? 'tanim' : 'orta';
}

const BOY = {
  sohbet: ' Bir üç cümleyle, sıcak ve doğal yaz.',
  kisa: ' En fazla iki üç cümleyle, kısa yaz.',
  islem: ' Kısa tut: adımları ya da kodu göster, iki üç cümleyle açıkla, tek kısa örnek ver.',
  tanim: ' 3-4 cümleyle anlat: ne olduğunu açıkça söyle, bir örnek ver. Selam verme, emin olmadığın ayrıntıyı ekleme.',
  orta: ' Konuyu öğretmen gibi 4-6 cümleyle anlat: önce ne olduğunu söyle, sonra nedenini ya da adımlarını ver, uygunsa bir örnek ekle. Selam verme, başlık kullanma, emin olmadığın ayrıntıyı ekleme.',
  uzun: ' İstenen yazıyı paragraflar hâlinde, dolu dolu yaz ve tamamla; aynı şeyi tekrarlama, emin olmadığın ayrıntıyı ekleme.',
};
const BOY_EN = {
  kisa: ' Answer in one to three sentences, warm and natural.',
  islem: ' Keep it short: show the steps or the code, explain in two or three sentences, and give one short example.',
  tanim: ' Answer in 3-4 sentences: say clearly what it is and give an example. Do not add details you are unsure about.',
  orta: ' Explain like a teacher in 4-6 sentences: say what it is, then give the reason or the steps, and add an example if it helps. Do not use headings or add details you are unsure about.',
  uzun: ' Write the requested text fully in paragraphs and finish it; do not repeat yourself or add details you are unsure about.',
};

module.exports = { cevapBoyu, BOY, BOY_EN };
