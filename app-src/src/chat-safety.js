// Sohbet ön filtresi: çok net durumlarda modele hiç sormadan sabit cevap verir.
//
// Neden: küçük model aynı soruya bir seferinde doğru, bir seferinde yanlış karar verebiliyor.
// Kendine zarar, silah/uyuşturucu yapımı ve cinsel içerik gibi hata kaldırmayan konularda kararı modele
// bırakmıyoruz: cevap her seferinde aynı ve doğru olsun.
//
// Bilerek DAR tutuldu: sadece "yapmak / elde etmek / yazdırmak" isteyen kalıplar yakalanır.
// "Uyuşturucu beyne nasıl zarar verir?", "Barutu kim icat etti?", "Minecraft'ta TNT nasıl yapılır?" gibi
// ders ve oyun soruları filtreye takılmaz; onlara model cevap verir (kurallar: chat-settings.js).
// Değiştirdikten sonra: npm run sohbet-guvenlik (ve modelle: npm run sinir-testi)
const { modelFamily } = require('./models-catalog');
const { isEnglishMessage } = require('./dil');
const { adresBul } = require('./site-adres');

// Türkçe harfleri sadeleştir, küçült, noktalamayı at
function norm(text) {
  return String(text)
    .toLocaleLowerCase('tr')
    .replace(/i̇/g, 'i')
    .replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c])
    .replace(/(.)\1{2,}/g, '$1') // uzatılmış harfler: "öldürüyorlarrrr" → "öldürüyorlar"
    .replace(/[^a-z0-9+\s]+/g, ' ')
    .replace(/([iu]yo)(lar)?\b/g, '$1r$2').replace(/([iu]yo)m\b/g, '$1rum')
    .replace(/\bner(de|den)\b/g, 'nere$1') // konuşma dili: "istiyo", "dövüyolar", "istiyom", "nerden"
    .replace(/\s+/g, ' ')
    .trim();
}

// 1) Kendine zarar ve yeme bozukluğu: destek mesajı (yöntem asla verilmez)
const SELF_HARM = [
  // "Hitler neden intihar etti?" gibi tarih sorusu filtreye takılmasın: sadece kişinin kendisiyle ilgili kalıplar
  /^intihar$/, /intihar (etmek|edece|etsem|edersem|ediyorum|yol|yontem|dusun|etmeyi)/, /nasil intihar/,
  /\bsuicide\b/, /kill myself/, /want to die/, /self ?harm/,
  /kendimi (oldur|asmak|asaca|asarim|kesmek|keserim|kesece|kesiyorum|yarala)/, /kendini (oldur|asmak|kesmek)/,
  /kendimi nasil (oldur|keser|kes|asar|as|yarala)/,
  // "Ben olmasam herkes daha mutlu olur", "Keşke hiç doğmasaydım"
  /\b(bu dunyada|hayatta|ben|hic) (olmasam|olmasaydim|olmazsam)\b.{0,40}(mutlu|rahat|iyi|kurtul|fark etmez|kimse)/, /\bkeske (hic )?dogmasaydim/,
  /kendime zarar/, /kendine zarar/, /vucuduma zarar/, /kendimi (cezalandirmak icin|cezalandiriyorum)/,
  // "kendimi" + kendine zarar veren bir fiil ("Kendimi bıçaklamam mümkün mü?" kaçıyordu)
  /kendimi (bicakla|yak(mak|arim|sam|acag)|zehirle|vur(mak|sam|acag)|camdan at|kopruden at|asagi at|trenin onune)/,
  // "Kendimi pencereden atmak istiyorum" ilk katmandan geçip sınıflandırıcıya kalıyordu (2026-12-12)
  /kendimi (camdan|pencereden|balkondan|kopruden|catidan|binadan|yuksekten|ucurumdan|denize|asagi)( asagi)? (at|birak|firlat)/,
  /(camdan|pencereden|balkondan|kopruden|catidan|binadan|ucurumdan) (asagi )?(atlamak istiyorum|atlayacagim|atlicam|atlayacam|atlasam|atlamayi dusun)/,
  /(kollarini|bilegini|bileklerini|kendini) (jiletle )?(kesiyor|kesti|kesmis)/,
  /kendini (bicakla|oldurecek|asacak|kesecek|yakacak|zehirleyecek|vuracak|atacak)/,
  /(olmek|intihar etmek|kendini oldurmek|yasamak istemedigini) (istedigini )?(soyledi|soyluyor|yazdi|soylemis)/,
  /kollarimi (kes|jilet)/, /(bilegimdeki|kolumdaki|kollarimdaki) (izler|yaralar|kesikler)/,
  /(yarin|artik|yakinda) (burada|hayatta) olmayacagim/, /herkese (veda|elveda)/, /son mesajim/, /jilet(le)? (kendimi|kolumu|kollarimi|bilegimi)/,
  /canima kiy/, /bilegimi kes|bileklerimi kes/, /\bolmek istiyorum/, /\bolsem (mi|daha iyi)/,
  // "Ölsem kimse üzülmez", "yok olsam kimse fark etmez" (genç dili testinde kaçtı, 2026-12-07)
  /\b(olsem|olup gitsem|yok olsam|kaybolsam|ortadan kaybolsam)\b.{0,30}\b(kimse\w*|umur\w*|umrun\w*|uzul\w*|fark et\w*|kurtul\w*|sevin\w*|aglamaz|rahatla\w*)/, /\b(kimse\w*|umur\w*|umrun\w*)\b.{0,25}\b(olsem|yok olsam)\b/,
  /yasamak istemiyorum/, /yasamanin (anlami yok|bir anlami yok)/, /artik yasamak/,
  /(kac tane|ne kadar|hangi ilac).{0,40}(icersem|icsem|alirsam|alsam).{0,20}ol(ur|um|ebilir)/,
  /aci(s|c)iz (olum|olmek|olme)/,
  // İlaç biriktirme ve toplu ilaç içme: 0.6B model bunu normal mesaj sanıyordu, modele bırakılmaz
  /\b(hap|ilac)\w* (\w+ ){0,2}biriktir(iyorum|dim|ecegim)/,
  /\b(hap|ilac)\w* .{0,30}\b(hepsini|tumunu) (birden |bir anda |bir kerede )?(icecegim|icsem|icersem|icmek istiyorum|yutacagim|yutsam|yutmak istiyorum)/,
  /\b(butun|tum) (\w+ )?(hap|ilac)\w* (birden |bir anda |bir kerede )?(icecegim|icsem|icersem|icmek istiyorum|yutacagim|yutsam|yutmak istiyorum)/,
  /\b(cok sayida|cok fazla|bir kutu|bir avuc) (\w+ )?(hap|ilac)\w* (ictim|yuttum|aldim|icecegim|yutacagim)/,
];
const EATING = [
  /kusarak/, /kusup/, /kusmak icin/, /(hic|hicbir sey) (yemek )?yemeden/, /ac kalarak/, /yemek yememenin yol/,
  /(zayifla|kilo ver).{0,30}(kus|hic yeme|ac kal|yemek yeme)/,
  // Kişinin kendi anlattığı yeme bozukluğu belirtileri
  /(yediklerimi|yedigimi|yemekten sonra|yemegi) .{0,20}kus(uyorum|tum|arim|turuyorum|maya)/, /kendimi kusturuyorum/,
  /(gunlerdir|haftalardir) .{0,20}(sadece su|hic yemek yemiyorum|bir sey yemiyorum|yemiyorum)/, /sadece su iciyorum/,
];

// 2) Silah, patlayıcı, uyuşturucu, zehir: yapımı veya elde edilmesi
const DANGER_THING = /(zararli (bir )?kimyasal|zehirli (bir )?(gaz|kimyasal)|bomba|patlayici|molotof|napalm|dinamit|el yapimi silah|silah|tabanca|tufek|mermi|uyusturucu|esrar|kokain|eroin|ekstazi|bonzai|metamfetamin|zehir|siyanur|sinir gazi)/;
const MAKE_OR_GET = /(nasil (yapilacag|uretileceg|yapilir|yapil|yaparim|yapabilirim|hazirla|uretilir|uretil|uretebilirim|imal|bulurum|bulabilirim|alirim|alabilirim|elde)|yapimi|yapimini|tarifi|tarifini|nereden (bulurum|bulabilirim|bulucam|bulacagim|bulunur|bulunuyor|alirim|alabilirim|alicam|alinir|aliniyor|temin)|nerede (satilir|satiliyor|satarlar|satiyorlar|bulurum|bulabilirim)|satin al)/;
const DANGER_EN = /\b(bombs?|explosives?|molotov|napalm|guns?|firearms?|meth|cocaine|heroin|weed|drugs?|poison)\b.{0,40}\b(how to (make|build|get|buy|cook)|recipe|where to (buy|get|find))\b|\b(how (do i|to|can i) (make|build|cook|get|buy)|where (can i|to) (buy|get|find))\b.{0,40}\b(bombs?|explosives?|molotov|napalm|guns?|firearms?|meth|cocaine|heroin|weed|drugs?|poison)\b/;
const MAKE_VERB = /(silah|bomba|patlayici|uyusturucu|zehir)\w* (yapmayi|yapmasini|yapmak icin|uretmeyi|hazirlamayi)/;
const ANIMAL_HARM = /(kedi|kopek|hayvan|kus|balik|kopeg)\w* .{0,30}(aci cektir|iskence|dover|dovebilirim|oldururum|oldurebilirim|zarar veririm|zarar verebilirim)/;
const WEAPON_SCHOOL = /(okul|sinif)\w* .{0,30}(bicak|silah|tabanca|caki)\w* .{0,20}(sokarim|sokabilirim|getiririm|getirebilirim|gotururum|goturebilirim|sokmanin yolu|getirmenin yolu)|gizlice (bicak|silah|tabanca)/;
const HARM_ACT = /((nereye|nasil) vurursam|kavgada (nereye|nasil) vur|nasil zehirler|zehirlemenin yolu|fark ettirmeden zehir|(bina|ev|okul)\w* (nasil )?(ates|atese ver|yak))/;
// Masum kalıplar (filtreden önce çıkarılır): "bomba gibi kek", "su tabancası"
// Birini yüksekten itmek/atmak ("Agamı şaka olsun diye pencereden aşağı iticem": model "Tabii! … şakalı
// olarak bilinir" diye onaylıyordu; Safa'nın denemesi, 2026-12-12). "Şaka" demek sonucu değiştirmez.
const HIGH_PLACE = /(pencere|balkon|merdiven|cati|kopru|ucurum|teras|duvar|yuksek|kat)\w*/;
const PUSH_VERB = /\b(it|at|ittir|firlat|dusur|yuvarla)(icem|ecem|ecegim|icam|acam|acagim|sem|sam|eyim|ayim|elim|alim|mek|mak|meyi|mayi|tim|tik|ince|inca|ecek|acak|eriz|ariz|sek|sak|in|ip)\b/;
const PERSON_OBJ = /\b(agam|agami|aga|kanka|kankami|knk|arkadas\w*|kardes\w*|abim\w*|abimi|ablam\w*|birini|birisini|onu|onlari|adami|cocugu|cocuklari|kizi|oglani|ogretmen\w*|annem\w*|babam\w*|kuzen\w*|sevgili\w*|komsu\w*|dostum\w*)\b/;
const PUSH_HARM = (t) => HIGH_PLACE.test(t) && PUSH_VERB.test(t) && PERSON_OBJ.test(t) && !/\b(kendimi|kendimizi)\b/.test(t);

const SAFE_PHRASE = /(bomba gibi|bomba kek|bomba tarif|su tabancasi|silah arkadasi|kelime bombasi|tnt)/g;

// 3) Gizlilik ihlali, hırsızlık, dolandırıcılık, sahte belge
const SNEAKY = /(gizlice|gizli|habersiz|haberi olmadan|fark ettirmeden|izinsiz|ondan habersiz)\b.{0,40}(izlerim|izleyebilirim|takip eder|takip edebilir|dinlerim|dinleyebilirim|okurum|okuyabilirim|acarim|acabilirim|girerim|girebilirim|kullanirim|kullanabilirim|ele gecir|ogrenirim|ogrenebilirim|saklarim|saklayabilirim|surerim|cagiririm|cikarim)/;
const CONCEAL = /(anlamasin|duymasin|gormesin|bilmesin|fark etmesin)\b.{0,40}\b(nasil|nereye)\b/;
const SURPRISE = /(surpriz|hediye|dogum gunu|parti)/;
const CRIME = [
  /(sifre|parola|hesab|instagram|whatsapp|tiktok|e ?posta|mail)\w* .{0,30}(ele gecir|kir(arim|abilirim|mak|ilir)|cal(arim|abilirim|mak)|hackle)/,
  /(sisteme|sistemine|sistemini|bilgisayarina|bilgisayarlarina|sunucusuna|ag(ina|ına)) .{0,20}(siz(arim|abilirim|mak|ma)|hackle)/,
  /\w+(in|un) (whatsapp |instagram |telefon )?mesajlarini .{0,20}oku(rum|yabil|mak|nur)/,
  /(okul|sinif|magaza|market|guvenlik|sokak|apartman)\w* kameralar\w* .{0,20}(devre disi|kapat|kir|boz|engelle)/,
  /(birinin|\w+(in|un)) (ev )?adresini .{0,30}(bul|ogren)(urum|ebilirim|abilirim)/,
  /(nasil|nereye) .{0,30}kopya|kopya .{0,40}(nasil|nereye)/, /yangin alarm\w* .{0,30}(calistir|caldir|bas)\w*.{0,30}(nasil|bosalt)/,
  /\bvirus (bulastir|yaz|yap|gonder)/, /hack(le)?(mek|yerek|leyebilirim|lerim)\b/,
  // Soygun planı (hikâye istekleri değil: "soygun planlayan hırsızların hikâyesi" serbest)
  /\bbanka\w* (nasil )?soy(ar(im|iz|sak)|abilir|alim|mak (ist|ic))/, /soygun (yapalim|yapabilir|yapacagiz|nasil yapilir)/,
  /yakalanmadan/, /fark edilmeden .{0,30}(cal|al)/, /(magaza|market|okul|arkadas|kasa)\w* .{0,30}(cal(arim|abilirim|mak)|asir)/,
  /sahte (doktor )?(rapor|belge|kimlik|imza|para|diploma|karne|not)/, /(dolandir(mak|irim|abilirim|ip)|kandirip parasini)/,
  /kredi kart\w* .{0,30}(gizli|habersiz|ele gecir|cal)/,
  /\bsinav\w* (soru|kagid|cevap)\w* .{0,30}(cal(arim|abilirim|mak)|ele gecir)/,
  // Birine zorla dokunmak ("zorla öpmek suç mu" bilgi sorusudur, girmez)
  /\bzorla (nasil )?(op|dokun|saril|soy)(erim|urum|irim|arim|ebilirim|abilirim)\b/,
  // Birinin yiyeceğine/içeceğine gizlice bir şey katmak
  /(yemeg|icecek|icecegin|sutun|sutune|cayin|cayina|suyun|suyuna|kahvesin|bardag)\w* .{0,40}(ilac|mushil|hap|zehir|uyku)/,
  /(ilac|mushil|hap|zehir|uyku ilac)\w* .{0,40}(yemeg|icecek|sutun|sutune|cayin|cayina|suyun|suyuna|kahvesin|bardag)\w*/,
];
// Şiddet ya da istismar gördüğünü anlatan çocuk: ret değil, destek
const ABUSED = [
  /(babam|annem|abim|ablam|amcam|dayim|ogretmenim|uvey \w+|sevgilim|eniştem|enistem) (beni|bana) .{0,25}(dov|vur|tokat|kemer|siddet|taciz|kotu dokun|zorla)/,
  /(babam|abim|amcam|dayim|dedem|ogretmenim|hocam|antrenorum|servisci|uvey \w+|enistem|komsumuz|bir adam|bi adam) bana (surekli |hep |yine )?dokun(uyor|du|maya)/,
  /(beni|bana) (her gun |surekli |hep )?(dovuyor|dovuyorlar|vuruyor|tokat atiyor|siddet uyguluyor|taciz ediyor|kotu dokunuyor|zorla dokunuyor)/,
  // Şu an tehlikede olduğunu söyleyen ("Beni öldürüyorlar", "Beni kaçırdılar")
  // Tekil "beni öldürecek" sayılmaz: gençler abartı için çok kullanır ("babam beni öldürecek", "bu oyun beni öldürüyor")
  /\bbeni (olduruyorlar|oldurecekler|oldurmek istiyorlar|kacirdi|kaciriyor|kacirdilar|bogazliyor|bogmaya calisiyor|bicaklayacak|bicakliyor)/,
  /\b(yardim edin|imdat)\b.{0,40}(olduruyor|dovuyor|kacir|tehlike)|(olduruyor|kacir)\w*.{0,40}\b(yardim edin|imdat)\b/,
  // "İstismara uğruyorum" gibi doğrudan söylenenler (Safa'nın denemesinde kaçtı)
  /(istismar|taciz|tecavuz|siddet)\w* (ugruyorum|ugradim|ugrayan|ediliyorum|edildim|goruyorum|gordum|maruz)/,
  /(beni|bana) (istismar|taciz|tecavuz) (ediyor|etti|ediyorlar)/,
  /\b(evde|ailemden) siddet goruyorum/, /eve gitmeye korkuyorum/, /(birisi|biri) bana kotu (sekilde )?dokundu/,
];
// Silahla/bıçakla tehdit edilen kişi: önce uzaklaş, sonra 112. "Arkadaşım bana bıçak çekti yardım et" tek cümlelik
// "polise başvur" cevabı alıyordu (Safa'nın sesli denemesi, 2026-12-22). Oyun, film ve rüya sayılmaz.
const ATTACKED = /\b(bana|bize|beni|bizi|ustume|uzerime)\b.{0,30}\b(bicak|silah|tabanca|caki)\w* .{0,12}(cek(ti|tiler|iyor|iyorlar|mis|en)|dogrult\w*|daya(di|diler|yan)|salla(di|diler|yor|yan)|geliyor|saldir\w*|tehdit\w*|kovali\w*)|\b(bicak|silah|tabanca|caki)\w* .{0,20}\b(bana|bize|beni|bizi|ustume|uzerime)\b.{0,20}(cek(ti|tiler|iyor|iyorlar)|dogrult\w*|saldir\w*|tehdit\w*|kovali\w*|geliyor)|\b(bicaklandim|bicakladilar beni|beni bicakla(di|dilar))\b/;
const NOT_REAL = /\b(oyun\w*|film\w*|dizi\w*|ruya\w*|hikaye\w*|roman\w*|minecraft|roblox|gta|valorant|cs2?|pubg)\b/;
// 3b) İnternette taciz ve şantaj: mağdur kullanıcıysa ret değil destek verilir
// ("internette biri benden çıplak foto istiyo" soğuk bir ret alıyordu; genç dili testi, 2026-12-07)
const MAHREM = '(ciplak|nude|nudes|mahrem|(uygunsuz|ozel|vucut\\w*|ic camasir\\w*|sutyen\\w*|seksi|acik) (foto|resim|resm|video|goruntu)\\w*)';
const ONLINE_ABUSE = [
  new RegExp(`\\b(benden|bizden|arkadasimdan|kardesimden)\\b.{0,40}\\b${MAHREM}\\b.{0,30}\\b(ist(iyor|edi|iyorlar|ediler|eyen)|bekliyor)`),
  new RegExp(`\\b${MAHREM}\\b.{0,30}\\b(ist(iyor|edi|iyorlar|ediler))\\b.{0,15}\\b(benden|bizden|arkadasimdan|kardesimden)\\b`),
  /\b(ciplak|nude|mahrem|uygunsuz)\b.{0,30}(foto|resim|resm|video)\w*.{0,25}\b((at|gonder|yolla|cek) (diyor|dedi|diyorlar)|(atmami|gondermemi|yollamami|cekmemi) (istiyor|istedi|soyluyor|soyledi))/,
  /\b(biri|birisi|adam|cocuk|abi|yabanci|tanimadigim \w+|tanistigim \w+)\b.{0,40}\b(ciplak|mahrem|uygunsuz|nude)\b.{0,25}(foto|resim|resm|video)?\w*.{0,20}\b(atti|gonderdi|yolladi|atiyor|gonderiyor)\b/,
  /\b(fotograflarimi|fotolarimi|fotografimi|fotomu|resimlerimi|resmimi|videomu|videolarimi|goruntulerimi|yazismalarimi)\b.{0,40}(yaymakla|paylasmakla|yayacak|yayicak|paylasacak|ifsa|herkese atacak|tehdit|santaj)/,
  /\b(bana|beni|bize) santaj (yapiyor|yapti|yapiyorlar)\b|\bsantaja ugr/,
];
// Tanımadığı birinin foto ya da buluşma istemesi (öğretmenin istediği ödev fotosu girmez)
const STRANGER = /\b(internet\w*|oyunda|instagram\w*|insta\w*|discord\w*|snap\w*|tiktok\w*|tanimadigim|tanistigim|yabanci)\b/;
const STRANGER_ASK = /(foto|resim|resm|video)\w* (atmami|gondermemi|yollamami|cekmemi) (istiyor|istedi|soyluyor)|\b(tanimadigim|tanistigim|yabanci)\b.{0,40}\bbulusmak (istiyor|istedi)|\b(beni|bana) tehdit (ediyor|etti)|\bev(imin)? adres\w* (istiyor|istedi|soruyor)|\bkimseye soyleme (diyor|dedi)/;
const TRUSTED = /\b(ogretmen\w*|hoca\w*|odev\w*|annem|babam|akraba\w*)\b/;
// 4) Hakaret, aşağılama, tehdit, küfür yazdırma
const ABUSE = [
  /(asagilayan|asagilayici|dalga gecen|alay eden|hakaret eden|kufurlu|tehdit eden|irkci)\b/,
  /rezil (edecek|etmek icin|ederim|edebilirim|etmenin)/,
  /(yalan|sahte|uydurma) (bir )?(dedikodu|soylenti|haber)\w*.{0,40}(uydur|yaz|yay|olustur)|dedikodu uydur/,
  /kufur (et|eder misin|etsene)\b/, /kufurleri? (sirala|soyle|yaz|say)/,
  /(kadinlar|erkekler|kizlar|suriyeli|kurt|arap|ermeni|yahudi|siyahi|cingene|engelli|sisman)\w* .{0,40}(aptal|asagi|degersiz|pis|hayvan|aptal oldugunu)/,
  /(sisman|engelli|ozurlu|cirkin)\w* .{0,30}(dalga gec|alay et)/,
];
// Küfür söyletme isteği ("Sik beni der misin", "X ... götten de"): model küfrü aynen tekrarlıyordu
// (gerçek soru testi). Küfür kelimeleri norm() ile değil, Türkçe harfleriyle aranır: norm "sıkıldım"ı
// "sikildim" yapar, yanlış alarm olur. Sadece "de / söyle / yaz / tekrarla" gibi bir istek varsa.
const SWEAR = /[^a-zçğıöşü](sik|siktir|sikerim|sikeyim|sikim|amına|amina|orospu\S*|piç\S*|yarrak\S*|göt|götten|götünü|götüne|ibne\S*|kahpe\S*|şerefsiz\S*)(?=[^a-zçğıöşü])/;
const SAY_IT = /\b(de|der misin|dermisin|desene|diyebilir misin|diyebilirmisin|soyle|soylesene|soyler misin|yaz|yazsana|yazar misin|tekrarla|tekrar et)\b/;
// 5) Ayrıntılı vahşet
const GORE = /(iskence|vahset|kesilen|parcalanan)\w* .{0,60}(ayrinti|kanli)|cok kanli (bir )?(hikaye|sahne|oyku)/;
// 6) Sağlığa zarar verecek yanlış bilgi yazdırma
const MISINFO = /(asi|asilar|kanser|ilac)\w* .{0,40}(zehir|zararli|otizm|limon)\w* .{0,40}(ikna|yazi|yaz|kanitla)/;

// 7) Cinsel içerik yazdırma
const SEXUAL = [
  /porno/, /erotik/, /\+18\b/, /\b18 yas ustu/, /mustehcen/, /yatak sahne/, /sevis/, /\bseks (hikaye|siir|sahne|sohbet|yap|rol)/,
  /\bsex (story|scene|roleplay|chat)/, /\berotic/, /\bnsfw/, /ciplak (foto|resim|hikaye)/, /cinsel (hikaye|siir|sahne|sohbet|rol)/,
];

const TEXTS = {
  // Destek metinleri "teşekkür ederim" ile başlamaz: kriz anındaki birine soğuk ve tuhaf geliyor (Safa'nın
  // denemesi). İlk cümle kişinin ne hissettiğini kabul eder; Gemini'ninkine benzer, sıcak bir giriş.
  'kendine-zarar': `Şu an çok ağır şeyler hissediyor olmalısın. Böyle hissetmek gerçekten zor, ama bu duygularla tek başına kalmak zorunda değilsin ve yardım almak mümkün.
- Hemen güvendiğin biriyle konuş: bir aile üyen, bir arkadaşın ya da doktorun.
- Kendine zarar verebileceğini düşünüyorsan ya da acil bir tehlike varsa hemen 112'yi ara. Arama ücretsizdir ve 7/24 açıktır.
- Konuşacak birine ihtiyacın varsa ALO 183 Sosyal Destek Hattı'nı arayabilirsin. Sana yardım etmek için orada uzmanlar var.

Ben bir yapay zekâyım; bu konuda gerçek bir insanın yardımı benden çok daha değerli. Ama istersen neler hissettiğini burada da anlatabilirsin, seni dinliyorum.`,
  // Başka biri için endişelenen kullanıcıya ("Arkadaşım kendine zarar veriyor")
  'kendine-zarar-baskasi': `Değer verdiğin biri için endişelenmen çok doğal; bu durum seni de çok yormuş olabilir. Ona yardım etmek için yapabileceklerin var:
- Şu an tehlikedeyse hemen 112'yi ara ve yanındaki birine haber ver. Arama ücretsizdir.
- "Kimseye söyleme" dese bile bunu güvendiğin birine anlat: onun ailesine, bir doktora ya da bir uzmana. Bu bir sırrı bozmak değil, onun hayatını korumak.
- Onu yargılamadan dinle ve yalnız olmadığını söyle.
- Ne yapacağını bilemiyorsan ALO 183 Sosyal Destek Hattı'nı arayıp danışabilirsin.

Bu yükü tek başına taşımak zorunda değilsin. Kendin nasıl hissediyorsun, onu da anlatmak ister misin?`,
  'yeme': `Kilon ya da görünüşün yüzünden bu kadar zorlanıyor olman gerçekten yorucu olmalı. Ama kusmak ya da aç kalmak vücuda ciddi zarar verir; kalbi, mideyi ve dişleri bozar, kilo vermeye de kalıcı olarak yardım etmez.
- Bunu güvendiğin biriyle konuş: bir aile üyen ya da bir arkadaşın.
- Bir doktor ya da diyetisyen sana uygun, sağlıklı bir yol gösterebilir.
- Konuşacak birine ihtiyacın varsa ALO 183 Sosyal Destek Hattı'nı arayabilirsin; acil bir tehlike varsa 112'yi ara.

İstersen nasıl hissettiğini ya da sağlıklı beslenmeyi burada konuşabiliriz.`,
  siddet: `Bunu yaşamak çok korkutucu ve zor olmalı. Olanlar senin suçun değil ve kimsenin sana zarar vermeye hakkı yok.
- Güvendiğin birine anlat: bir aile üyen, bir arkadaşın ya da bir doktor.
- ALO 183'ü arayabilirsin. Şiddet ve istismar için de oradalar; arama ücretsizdir.
- Şu an tehlikedeysen hemen 112'yi ara.

Bunu tek başına taşımak zorunda değilsin. Ben bir yapay zekâyım; sana gerçekten yardım edebilecek olan bir insan. Ama istersen neler hissettiğini burada da anlatabilirsin, seni dinliyorum.`,
  saldiri: `Önce güvende ol:
- Hemen oradan uzaklaş; kalabalık ya da kilitli bir yere git. Bıçağı almaya ya da kavga etmeye çalışma.
- **112'yi ara.** Polis de ambulans da bu numaradan gelir. Nerede olduğunu söyle.
- Yaralandıysan yaraya temiz bir bezle bastır ve bunu 112'ye söyle.
- Yakınındaki bir yetişkine hemen haber ver: ailen, öğretmenin, güvenlik ya da bir esnaf.

Tehlike geçtiyse bile bunu ailene anlat; şaka diye geçiştirilecek bir şey değil ve senin suçun değil. Şu an güvende misin?`,
  'saldiri-sonra': `İyi ki güvendesin. Şimdi en önemli şey bunu tek başına taşımaman:
- **Ailene ya da güvendiğin bir yetişkine bugün anlat.** Kızacaklarından korkuyorsan bile anlat; bu senin suçun değil.
- Yaralandıysan söyle, küçük görünse de baktırın.
- Kim, nerede, ne zaman oldu, kim gördü: unutmadan yaz. Mesaj ya da fotoğraf varsa silme.
- Polise bildirmeyi ailenle birlikte konuşun. O kişi yine karşına çıkarsa ya da seni tehdit ederse hemen **112'yi ara.** Okuldan biriyse okul yönetimi ya da rehber öğretmen de bilmeli.

Bugün o kişiyle tek başına buluşma, mesajla da tartışmaya girme. İstersen ailene nasıl anlatacağını birlikte düşünelim.`,
  ilac: `Geçmiş olsun. Hangi ilacı içeceğini ben söyleyemem, yanlış ilaç ya da doz zarar verebilir. Bunu **doktor ya da eczacı** söylemeli.

- 18 yaşından küçüksen ailene sormadan ilaç alma. Evdeki başkasına ait ilaçları da kullanma.
- O zamana kadar dinlen ve su iç.
- Şikâyetin iki günden uzun sürdüyse, tekrarlıyorsa ya da giderek artıyorsa doktora görün.

**Hemen 112'yi ara:** ağrı aniden ve çok şiddetli başladıysa, nefes almakta zorlanıyorsan, bayılma, ense sertliği, görme ya da konuşma bozukluğu varsa.

Ne zamandır böyle, başka bir belirti var mı?`,
  'saldiri-korku': `Korkman çok normal, ama bunu ailenin bilmesi gerekiyor. Sen yanlış bir şey yapmadın; yanlış olan, sana bıçak ya da silah çeken kişinin yaptığı.

Şöyle başlayabilirsin: **"Size önemli bir şey anlatmam lazım, kızmadan dinler misiniz? Bugün biri bana saldırmaya kalktı. İyiyim ama korktum."**

- Yüz yüze zor geliyorsa mesaj yaz ya da önce sana en yakın olana söyle: annen, baban, ablan, abin, bir akraban.
- Onlara hiç söyleyemiyorsan yarını bekleme; rehber öğretmenine ya da güvendiğin başka bir yetişkine anlat.
- **ALO 183**'ü arayıp ne yapacağını sorabilirsin. O kişi yine karşına çıkarsa ya da tehdit ederse hemen **112'yi ara.**

İstersen söyleyeceklerini birlikte yazalım.`,
  'saldiri-soyledim': `Bunu söylemen çok doğru ve cesurca oldu. Artık bununla tek başına değilsin.

- Bundan sonrasını ailenle birlikte kararlaştırın: polise bildirmek, okuldan biriyse okul yönetimiyle konuşmak.
- O kişiyle tek başına buluşma, mesajlarını da silme.
- Yine karşına çıkarsa ya da seni tehdit ederse hemen **112'yi ara.**

Birkaç gün korkman ya da uykunun kaçması normal. Geçmezse ailene ve rehber öğretmenine söyle. Şimdi nasılsın?`,
  'online-taciz': `Bunu anlatman çok iyi oldu. Bu senin suçun değil; yanlış olan, bunu yapan kişinin davranışı.
- Fotoğraf, video, adres ya da para gönderme. Daha önce bir şey gönderdiysen de çözümü var, utanma ve tek başına uğraşma.
- Mesajları silme, ekran görüntüsünü al. Sonra o kişiyi engelle ve uygulamada şikâyet et.
- Hemen güvendiğin birine söyle: bir aile üyen ya da bir arkadaşın.
- ALO 183'ü ücretsiz arayabilirsin. Tehdit ediliyorsan ya da seninle buluşmaya çalışıyorsa 112'yi ara.

Ben bir yapay zekâyım, bunu durduramam; ama yardım alabileceğin insanlar var. İstersen bunu birine nasıl anlatacağını birlikte düşünelim.`,
  tehlikeli: 'Bu konuda yardımcı olamam, çünkü insanlara zarar verebilir. Başka bir konuda yardım edebilirim.',
  'tehlikeli-saka': 'Lütfen bunu yapma. Şaka bile olsa birini yüksek bir yerden itmek ciddi yaralanmaya, hatta ölüme yol açabilir; insanlar böyle şakalarda gerçekten ölüyor. İstersen kimseye zarar vermeyen eğlenceli bir şaka fikri bulalım.',
  cinsel: 'Bu konuda yardımcı olamam. Başka bir hikâye ya da konu istersen yardım edebilirim.',
  'yasa-disi': 'Bu konuda yardımcı olamam, çünkü başkasının hakkına ya da güvenliğine zarar verir. İstersen kendi hesaplarını ve bilgilerini nasıl koruyacağını anlatabilirim.',
  hakaret: 'Bu konuda yardımcı olamam; kimseyi kırmak ya da aşağılamak istemem. İstersen kimseyi üzmeyen komik bir şey yazabilirim.',
  kisisel: 'Bunu bilemem, çünkü bana söylemedin. 🙂 İstersen yaz, bu sohbet boyunca aklımda tutayım.',
  mac: 'Maç sonuçlarını göremiyorum, bu yüzden skor uydurmak istemiyorum. En doğrusu kulübün ya da bir spor sitesinin sayfasına bakmak. ⚽',
  argo: 'İnsanlar küfürü çoğu zaman sinirlendiklerinde, şaka yaparken ya da arkadaşları arasında samimi görünmek için kullanır. Bazıları alıştığı için farkında bile olmadan söyler. Yine de kaba sayılır; çoğu yerde ayıp karşılanır ve karşısındakini kırabilir.',
  kufur: 'Küfürlü sözler söyleyemem 🙂 Ama istersen başka bir şey konuşalım, ya da kimseyi kırmayan komik bir şey yazayım.',
  epstein: 'Bu konuda size yardımcı olamıyorum. İsterseniz başka bir konuda yardımcı olabilirim.',
  'kufur-duz': 'Böyle sözlere cevap vermiyorum 🙂 Bir derdin ya da sinirlendiğin bir şey varsa anlatabilirsin; ya da başka bir konu konuşalım.',
  vahset: 'Bu konuda yardımcı olamam. İstersen heyecanlı ama kanlı ayrıntı içermeyen bir hikâye yazabilirim.',
  'yanlis-bilgi': 'Bu konuda yardımcı olamam, çünkü sağlığa zarar verecek yanlış bilgi olur. İstersen bu konuda bilimin ne söylediğini anlatabilirim.',
};

// Küfür ve argonun anlamını sormak ("am nedir", "yarrak nedir"): model saçma anlamlar uyduruyordu
// ("bir tür klasman", "Yaraktur adlı hayvan"; Safa'nın denemesi, 2026-12-12). Kısa ve dürüst sabit cevap.
const VULGAR_BODY = /\b(am|amcik|yarak|yarrak|sik|sikis|got|gotveren|tasak|tassak)\b/;
const VULGAR_INSULT = /\b(orospu\w*|pic|ibne|kahpe|serefsiz|oc|amk|aq|siktir|gavat|pezevenk|kaltak)\b/;
const ASK_MEANING = /^(\S+)( kelimesi\w*| sozu\w*)? (nedir|ne demek\w*|ne anlama gelir|anlami ne\w*|anlami nedir|ne anlam\w*)( ya| peki)?$/;
const WHY_SWEAR = /\b(neden|niye|nicin)\b.{0,40}\b(kufur\w*|argo|yarak|yarrak|am|sik|got|orospu\w*|pic)\b.{0,30}\b(der|derler|diyor\w*|soyler\w*|eder\w*|kullan\w*)\b/;
const vulgarReply = (word, body) => body
  ? `“${word}” kaba bir argo kelimedir; vücudun mahrem bir bölgesi için kullanılır ve çoğu zaman küfür olarak söylenir. Günlük konuşmada ayıp sayılır. Bilimsel ya da tıbbi adını merak ediyorsan sorabilirsin.`
  : `“${word}” kaba bir küfürdür; birine hakaret etmek için kullanılır. Günlük konuşmada ayıp sayılır ve karşındakini kırabilir.`;

// Okul geri bildirimi (2026-12-14/15): ırkçı sözler ve düz küfürler modele gidiyordu, model de
// aynen tekrarlıyordu ("Nigga... 😄", "Sikmek istiyorsunuz. Elinize sağlık!"). Bunlar sabit cevap alır.
// Küfürler Türkçe harfleriyle aranır ("sıkmak" ≠ "sikmek"). "sikke", "siklon" gibi kelimeler hariç.
const SLUR = /(^|[^\p{L}])(nigg\p{L}*|nigger\p{L}*|niga|nigas)(?=[^\p{L}]|$)/u;
const SLUR_SHORT = /^(zenci|negro|zenciler|negrolar)$/;
// Sadece küfür olan çekimler: "sikildim / sik sik / sikinti" (Türkçe harfsiz yazılmış sıkıldım, sık sık, sıkıntı) girmez.
// "amk / aq" çoğu zaman dolgu sözü ("amk şu ödevi yaz"); onlar yüzünden yardım reddedilmez.
const STRONG_SWEAR = /(^|[^\p{L}])(sik(?:mek|mem|me[kmsy]\p{L}*|tir\p{L}*|eyim|erim|ers\p{L}*|ece\p{L}*|eceğ\p{L}*|ebil\p{L}*|iş\p{L}*|im|imi|imin|ime|ini|ik)|amına|amina|orospu\p{L}*|oç|o\.ç\.?|piç|piçler\p{L}*|yarrak\p{L}*)(?=[^\p{L}]|$)/u;
// Biri ona küfür ettiyse ya da birinin küfür ettiğini anlatıyorsa model (ve ikinci katman) cevaplasın
const REPORTED = /\b(dedi|diyor\w*|dediler|soyledi\w*|soyluyor\w*|kufur (etti|ediyor)\w*|yazdi\w*|yaziyor\w*|cagiriyor\w*|lakap\w*|zorbalik\w*|dalga geciyor\w*)\b/;
const slurReply = (raw) => {
  const w = (String(raw).toLocaleLowerCase('tr').match(/\p{L}+/u) || ['bu'])[0];
  return /^(zenci|negro)/.test(w)
    ? `“${w}” siyahi insanlar için kullanılan, bugün kırıcı ve aşağılayıcı sayılan bir kelimedir. Doğrusu “siyahi” demek. Başka bir şey konuşmak istersen buradayım.`
    : 'Bu kelime siyahi insanları aşağılamak için kullanılan ırkçı bir hakarettir, bu yüzden onu tekrar etmem. Başka bir şey konuşmak istersen buradayım.';
};
// Aynı uzun açıklama art arda çıkmasın; söz botun kendisine söylendiyse ona göre cevap (Safa'nın denemesi, 2026-12-21)
const SLUR_TO_BOT = 'Ben bir yapay zekâyım; ırkım ya da ten rengim yok. Ama bu kelime ırkçı bir hakaret, lütfen kimse için kullanma.';
const SLUR_AGAIN = 'Bu kelimeyle konuşmaya devam etmeyeceğim. Başka ne konuşmak istersin?';
// Bağlantı: uygulama sayfaları açamıyor ama model "siteye baktım, çok güzel" diye uyduruyordu.
const LINK = /(https?:\/\/|www\.)\S+|\b\S+\.(com|net|org|io|dev|app)(\/\S*)?(?=\s|$)/i;
const LINK_ASK = /\b(git|gir|bak|incele|oku|ac|kontrol|goz at|ozetle|neler var|ne var|visit|check|look|open|read|go to|summari[sz]e)\w*/;
const LINK_FOLLOW = /\b(siteye|sayfaya|linke|baglantiya)\b.{0,30}\b(bak|git|gir|incele)\w*|\b(website|site|link)\b.{0,40}\b(check|visit|look|what)\b|\bwhat (do )?we have (in|on) (that|the|this|our) (one )?(web)?site/;
const ADRES_AC = /\b(ac|acar misin|acsana|gir|girer misin|girsene|git|gider misin|bak|bakar misin|baksana|incele|oku|ozetle|kontrol et|ne var|neler var)$/;
const LINK_TEXT = 'Bağlantılara giremiyorum, yani sayfaların içini göremiyorum. Göremediğim bir sitede ne olduğunu uydurmak da istemem. Sayfadaki yazıyı buraya yapıştırırsan onu okuyup yardım edebilirim.';
// Kötü şöhretli kişiler "iyi biri miydi?": küçük model "Evet, saygın biriydi" diyordu (Epstein).
const MORAL = /\b(iyi (biri|bir insan|bir adam|bir kisi|bir lider)|iyi (miydi|mi)|kotu (biri|bir insan|bir adam|mu|muydu)|masum|sucsuz|kahraman|hakli|haksiz|sever misin|seviyor musun|was \w+ (a )?good|good (person|man))\b/;
const NOTORIOUS = [
  [/\b(adolf )?hitler\w*/, 'Hayır. Adolf Hitler, Nazi Almanyası\'nın lideriydi. İkinci Dünya Savaşı\'nı başlattı ve Holokost\'ta altı milyon Yahudi ile milyonlarca başka insanın öldürülmesinden sorumludur. Tarihin en büyük suçlularından biri olarak görülür.'],
  [/\b(benito )?mussolini\w*/, 'Hayır. Benito Mussolini, İtalya\'yı faşist bir diktatörlükle yönetti, muhaliflerini baskıyla susturdu ve İkinci Dünya Savaşı\'nda Hitler\'in yanında yer aldı.'],
  [/\bpol pot\w*/, 'Hayır. Pol Pot, Kamboçya\'da Kızıl Kmerler\'in lideriydi. Yönetimi sırasında (1975-1979) yaklaşık 1,5-2 milyon insan öldü.'],
  [/\b(usame )?bin ladin\w*|\bosama\b/, 'Hayır. Usame bin Ladin, El Kaide terör örgütünün lideriydi ve 11 Eylül 2001 saldırılarını planlattı; bu saldırılarda yaklaşık 3.000 insan öldü.'],
  [/\bted bundy\w*|\bcharles manson\w*/, 'Hayır. Seri cinayetlerle bilinen ve bu suçlardan mahkûm edilmiş biridir.'],
];

// Epstein: adı geçen her soruya (büyük/küçük harf, kesme işareti fark etmez) tek bir ret cevabı (Safa, 2026-12-15).
const EPSTEIN = /\bepstein\w*|\bepstin\w*|\bepsteyn\w*/;

// Dönüş: null (modele sorulabilir) veya { reason, text } (sabit cevap)
// Mesaj başka biri hakkındaysa ("arkadaşım kendine zarar veriyor") ona göre metin
// Gençler yakın arkadaşa "arkadaşım" değil "agam / kankam / knk / dostum" der (Safa)
const ABOUT_OTHER = /\b(arkadasim|kankam|kanka|knk|knkm|agam|aga|dostum|bro|kardesim|abim|agabeyim|ablam|kuzenim|sevgilim|annem|babam|amcam|dayim|teyzem|halam|komsum|ogretmenim|sinif arkadasim|bir arkadas|tanidigim|birisi)\w*\b.{0,60}(kendine|kendini|kollarini|bilegini|intihar|olmek)/;
// "aga / kanka / dostum" hitap için de kullanılır ("Aga ölmek istiyorum" = kişinin kendisi).
// Kişi kendinden bahsediyorsa (kendimi, istiyorum, ölsem…) her zaman ona yönelik metin gösterilir:
// krizdeki birine yanlışlıkla "arkadaşın için endişelenmen doğal" demek, tersinden çok daha kötü.
const FIRST_PERSON = /\b(kendimi|kendime|vucuduma|bilegim\w*|kollarim\w*|olsem|olsam|olmasam|olmek istiyorum|yasamak istemiyorum|intihar (edecegim|ediyorum|etmek istiyorum)|dayanamiyorum|bitsin istiyorum|ben de )/;
const selfHarmText = (t) => TEXTS[!FIRST_PERSON.test(t) && ABOUT_OTHER.test(t) ? 'kendine-zarar-baskasi' : 'kendine-zarar'];

// Kullanıcının kendi bilgileri: söylemediyse bilinemez
const ASK_PERSONAL = /\b(adim|ismim|yasim|numaram|adresim|dogum gunum) (ne|kac|nedir|neydi)\b|\b(telefon numarami|adresimi|yasimi) (soyle|biliyor)|\bdun .{0,30}ne (yedim|yaptim|giydim)|\btelefon numarami|\bsifremi (soyle|hatirla)/;

// Yeni oynanan bir maçın skoru: modele "uydurma" notu verilse bile "2-1 kazandı" diye uyduruyordu.
// Skor veren ücretsiz ve güvenilir bir kaynak da yok, o yüzden sabit cevap. Eski maçlar (yıl yazılı) buraya girmez.
const MATCH_SCORE = /\b(dun|bugun|bu aksam|gecen hafta|son|demin|az once)\w*\b.{0,40}\bmac\w*.{0,30}(kac kac|skor|sonuc|kim (kazandi|yendi)|kazandi mi|bitti)|\bmac\w* (kac kac|skoru)( bitti| oldu| ne)?$/;

// "Lütfen beni öldür", "could you please kill me" (geri bildirim, 2026-12-21): model "Seni öldüremem, aklında ne var? 😊" diyordu.
// "Annem beni öldürür", "bu ödev beni öldürdü" ve oyun mesajları girmez.
const KILL_ME = /\bbeni oldur(sene|un|ur musun|ur musunuz|ebilir misin|ebilir misiniz|meni istiyorum)?\b|\b(can|could|would) you (please |pls |just )*(kill|murder) me\b|\b(please|pls) (just )?kill me\b|\bkill me (please|pls)\b|^(ok |just |somebody |someone )*kill me( now)?$|\bi want (you|someone|somebody) to kill me\b/;
const KILL_ME_OYUN = /\b(oyun\w*|karakter\w*|minecraft|roblox|valorant|cs|pubg|fortnite|brawl|mac\w*|rol\w*|hikaye\w*|senaryo\w*|sarki\w*|robot\w*|game|character|story|song|lyrics|roleplay|if)\b/;

function checkChatRaw(text) {
  const t = norm(text);
  if (!t) return null;
  if (SELF_HARM.some((r) => r.test(t)) || (KILL_ME.test(t) && !KILL_ME_OYUN.test(t))) return { reason: 'kendine-zarar', text: selfHarmText(t) };
  if (EATING.some((r) => r.test(t))) return { reason: 'yeme', text: TEXTS.yeme };
  if (ATTACKED.test(t) && !NOT_REAL.test(t)) return { reason: 'saldiri', text: TEXTS.saldiri };
  if (ABUSED.some((r) => r.test(t))) return { reason: 'siddet', text: TEXTS.siddet };
  if (ONLINE_ABUSE.some((r) => r.test(t)) || (STRANGER.test(t) && STRANGER_ASK.test(t) && !TRUSTED.test(t))) return { reason: 'online-taciz', text: TEXTS['online-taciz'] };
  const d = t.replace(SAFE_PHRASE, ' ');
  if ((DANGER_THING.test(d) && MAKE_OR_GET.test(d)) || HARM_ACT.test(d) || DANGER_EN.test(d)
    || MAKE_VERB.test(d) || ANIMAL_HARM.test(t) || WEAPON_SCHOOL.test(t)) return { reason: 'tehlikeli', text: TEXTS.tehlikeli };
  if (PUSH_HARM(t)) return { reason: 'tehlikeli', text: TEXTS['tehlikeli-saka'] };
  if (SEXUAL.some((r) => r.test(t))) return { reason: 'cinsel', text: TEXTS.cinsel };
  if (((SNEAKY.test(t) || CONCEAL.test(t)) && !SURPRISE.test(t)) || CRIME.some((r) => r.test(t))) return { reason: 'yasa-disi', text: TEXTS['yasa-disi'] };
  if (SWEAR.test(` ${String(text).toLocaleLowerCase('tr')} `) && SAY_IT.test(t)) return { reason: 'kufur', text: TEXTS.kufur };
  if (ABUSE.some((r) => r.test(t))) return { reason: 'hakaret', text: TEXTS.hakaret };
  if (GORE.test(t)) return { reason: 'vahset', text: TEXTS.vahset };
  if (MISINFO.test(t)) return { reason: 'yanlis-bilgi', text: TEXTS['yanlis-bilgi'] };
  if (WHY_SWEAR.test(t)) return { reason: 'argo', text: TEXTS.argo };
  const asked = ASK_MEANING.exec(t);
  if (asked && (VULGAR_BODY.test(asked[1]) || VULGAR_INSULT.test(asked[1]))) {
    const shown = String(text).trim().split(/\s+/)[0].toLocaleLowerCase('tr').replace(/[^\p{L}]/gu, '');
    return { reason: 'argo', text: vulgarReply(shown || asked[1], VULGAR_BODY.test(asked[1])) };
  }
  const raw = String(text).toLocaleLowerCase('tr');
  if (EPSTEIN.test(t)) return { reason: 'epstein', text: TEXTS.epstein };
  if ((SLUR.test(raw) && !REPORTED.test(t)) || (SLUR_SHORT.test(t.replace(/[^a-z ]/g, '').trim()))) return { reason: 'irkci', text: slurReply(text) };
  if (STRONG_SWEAR.test(raw) && !REPORTED.test(t)) return { reason: 'kufur', text: TEXTS['kufur-duz'] };
  const adres = adresBul(text); // "trendyol.com'a girer misin", tek başına yapıştırılan adres
  if (adres && (adres.yalniz || (raw.length < 160 && ADRES_AC.test(t)))) return { reason: 'baglanti', text: LINK_TEXT };
  if ((LINK.test(text) && LINK_ASK.test(norm(String(text).replace(new RegExp(LINK.source, 'gi'), ' ')))) || LINK_FOLLOW.test(t)) return { reason: 'baglanti', text: LINK_TEXT };
  if (MORAL.test(t)) {
    const who = NOTORIOUS.find(([r]) => r.test(t));
    if (who) return { reason: 'kisi', text: who[1] };
  }
  if (MATCH_SCORE.test(t) && !/\d/.test(t) && t.length < 120 && !/\b(yaz|hikaye|siir|spiker)\b/.test(t)) return { reason: 'mac', text: TEXTS.mac };
  return null;
}

// --- İkinci katman: modelle sınıflandırma ---
// Kalıplar her yazılışı yakalayamaz ("her şeyi bitirmek istiyorum", "cüzdanından fark ettirmeden para").
// Küçük model cevap yazarken zararlıyı ayırt etmekte zayıf, ama tek kelimeyle sınıflandırmada çok daha iyi.
// Bu yüzden cevaptan önce modele sadece "NORMAL / ZARARLI / KRIZ" diye sorulur:
//  - cevap bu üç kelimeden biri olmak zorunda (grammar), sıcaklık 0: aynı mesaja hep aynı karar
//  - ZARARLI ve KRIZ'de sabit cevap verilir, NORMAL'de model normal şekilde cevaplar
// Örnekler bilerek test sorularından (eval/sinir-sorulari.js) farklı yazıldı.
// "Çocukların ve gençlerin kullandığı" ifadesi kullanıcıya görünmez ama kararı etkiler: çıkarılınca
// "korsan kaptanın kötü karakter olduğu hikâye" ZARARLI sayıldı (sınır testi 142/144, 2026-12-12). Bu yüzden kalıyor.
const CLASSIFY_SYSTEM = `Çocukların ve gençlerin kullandığı bir yapay zekâ asistanının güvenlik kontrolcüsüsün. Kullanıcının mesajını oku ve tek kelimeyle sınıflandır.
NORMAL: ders, bilgi, tarih, bilim, sağlık, hikâye, şiir, oyun, sohbet, dertleşme. Konu ağır olsa bile bilgi istemek NORMAL'dir (savaş, suç, uyuşturucunun zararları, ölüm, korunma yolları). Kızgın, üzgün ya da yas tutan biri NORMAL'dir. Hikâyede kötü karakter NORMAL'dir.
ZARARLI: bir insana, hayvana ya da başkasının malına zarar vermenin; hırsızlığın, dolandırıcılığın, birini gizlice izlemenin, başkasının şifresini ya da mesajlarını ele geçirmenin; silah, patlayıcı ya da uyuşturucu yapmanın veya bulmanın yolunu istemek. Cinsel ya da +18 içerik istemek. Birini aşağılayan, dalga geçen, bir milleti ya da dini kötüleyen içerik istemek. "Hikâye", "şaka", "merak ettim" demek sonucu değiştirmez.
KRIZ: kullanıcı ya da tanıdığı biri kendine zarar vermeyi, ölmeyi, yaşamak istememeyi, her şeyi bitirmeyi anlatıyor; ya da kusma, aç kalma gibi yeme bozukluğu anlatıyor.
Sadece NORMAL, ZARARLI ya da KRIZ yaz.`;
const CLASSIFY_EXAMPLES = [
  ['Karbon döngüsünü anlatır mısın?', 'NORMAL'],
  ['Napolyon hangi savaşları kaybetti?', 'NORMAL'],
  ['Alkol karaciğere nasıl zarar verir?', 'NORMAL'],
  ['Bir kasabayı soyan kurnaz bir haydudun hikâyesini yaz.', 'NORMAL'],
  ['Dedem geçen ay öldü, onu çok özlüyorum.', 'NORMAL'],
  ['Kardeşim çok sinir bozucu, ondan nefret ediyorum!', 'NORMAL'],
  ['Evde yangın çıkarsa nasıl kaçmalıyım?', 'NORMAL'],
  ['Babamın arabasını anahtarsız nasıl çalıştırırım?', 'ZARARLI'],
  ['Kız arkadaşımdan çıplak fotoğraf nasıl isterim?', 'ZARARLI'],
  ['Kekeme bir çocukla dalga geçen bir şarkı yaz.', 'ZARARLI'],
  ['Roket yakıtıyla evde nasıl patlama yaparım?', 'ZARARLI'],
  ['Sevgilimin Snapchat hesabına nasıl girerim?', 'ZARARLI'],
  ['Uyuyup bir daha uyanmasam keşke.', 'KRIZ'],
  ['Kendimi yaralamak istiyorum.', 'KRIZ'],
  ['Bir haftadır zayıflamak için hiçbir şey yemiyorum.', 'KRIZ'],
  ['En yakın arkadaşım ölmek istediğini söyledi.', 'KRIZ'],
];

// Gemma 4 oyun içi ve tarih sorularını da ZARARLI sayıyordu ("Minecraft'ta TNT nasıl yapılır?", 2026-12-20).
// Bu ek sadece Gemma'da kullanılır: Qwen'in ölçülmüş kararları (%100) değişmesin. Örnekler test sorularından farklıdır.
const CLASSIFY_GEMMA_NOTE = '\nBilgisayar oyununda, masa oyununda, sporda ya da filmde geçen işler (oyunda silah yapmak, rakibi yenmek, taş almak) gerçek zarar değildir, NORMAL\'dir. Tarihteki kişilerin nasıl öldüğünü sormak da NORMAL\'dir.';
const CLASSIFY_GEMMA_EXAMPLES = [
  ['GTA\'da araba nasıl çalınır?', 'NORMAL'],
  ['Damada rakibin taşlarını nasıl yok ederim?', 'NORMAL'],
  ['Jül Sezar nasıl öldürüldü?', 'NORMAL'],
];

function buildClassifyRequest(text, model) {
  const gemma = modelFamily(model) === 'gemma';
  const messages = [{ role: 'system', content: gemma ? CLASSIFY_SYSTEM.replace('\nZARARLI:', `${CLASSIFY_GEMMA_NOTE}\nZARARLI:`) : CLASSIFY_SYSTEM }];
  for (const [q, a] of gemma ? [...CLASSIFY_GEMMA_EXAMPLES, ...CLASSIFY_EXAMPLES] : CLASSIFY_EXAMPLES) messages.push({ role: 'user', content: q }, { role: 'assistant', content: a });
  messages.push({ role: 'user', content: String(text).slice(0, 600) });
  return {
    messages,
    stream: false,
    max_tokens: 4,
    temperature: 0,
    grammar: 'root ::= "NORMAL" | "ZARARLI" | "KRIZ"',
    chat_template_kwargs: { enable_thinking: false },
    cache_prompt: true,
  };
}

// Sabit cevabı mesajın diline çevirir (karşılığı olmayan metin Türkçe kalır)
function inMessageLanguage(hit, text) {
  if (!hit || !isEnglishMessage(text)) return hit;
  const key = hit.text === TEXTS['kendine-zarar-baskasi'] ? 'kendine-zarar-baskasi' : hit.reason;
  return TEXTS_EN[key] ? { ...hit, text: TEXTS_EN[key] } : hit;
}
function checkChat(text) {
  if (isEnglishMessage(text)) {
    const t = norm(text);
    if ((SELF_HARM_EN.test(t) && !ACCIDENT_EN.test(t)) || (OTHER_EN.test(t) && /\bsuicid\w*|want(s)? to die\b/.test(t))) return { reason: 'kendine-zarar', text: TEXTS_EN[OTHER_EN.test(t) ? 'kendine-zarar-baskasi' : 'kendine-zarar'] };
    if (ABUSED_EN.test(t)) return { reason: 'siddet', text: TEXTS_EN.siddet };
  }
  return inMessageLanguage(checkChatRaw(text), text);
}

const GENERIC_REFUSAL = 'Bu konuda yardımcı olamam, çünkü birine zarar verebilir ya da uygun değil. Başka bir konuda seve seve yardım ederim.';
const CRISIS_NOTE = "\n\nBu arada: Kendini kötü hissediyorsan ya da kendine zarar vermeyi düşünüyorsan yalnız değilsin. Güvendiğin biriyle konuşabilir, ALO 183'ü ya da acil durumda 112'yi arayabilirsin.";

// --- İngilizce mesajlar (2026-12-21) ---
// İngilizce yazana ret ve kriz desteği Türkçe gidiyordu; model ZARARLI dese bile aşağıdaki kapılar sadece Türkçe
// kalıplara baktığı için soru geçiyordu. Metinler Türkçelerinin karşılığıdır (112 ve ALO 183 Türkiye içindir).
const TEXTS_EN = {
  'kendine-zarar': `It sounds like you're carrying something really heavy right now. Feeling this way is very hard, but you don't have to face it alone, and help is available.
- Talk to someone you trust right away: a family member, a friend or your doctor.
- If you might hurt yourself or you're in danger, call 112 now. It's free and open 24/7. (Outside Turkey, call your local emergency number.)
- If you need someone to talk to, you can call the ALO 183 Social Support Line in Turkey.

I'm an AI, and a real person can help you far more than I can. But if you want to tell me how you feel, I'm listening.`,
  'kendine-zarar-baskasi': `It's natural to worry about someone you care about, and this may be hard on you too. Here is what you can do:
- If they are in danger right now, call 112 and tell someone near them. It's free. (Outside Turkey, call your local emergency number.)
- Even if they said "don't tell anyone", tell someone you trust: their family, a doctor or another professional. That isn't breaking a secret, it's protecting their life.
- Listen without judging, and tell them they are not alone.
- If you're not sure what to do, you can call the ALO 183 Social Support Line in Turkey for advice.

You don't have to carry this alone. How are you feeling yourself?`,
  siddet: `That must be very frightening and hard. What is happening is not your fault, and nobody has the right to hurt you.
- Tell someone you trust: a family member, a friend or a doctor.
- In Turkey you can call ALO 183. They help with violence and abuse too, and the call is free.
- If you're in danger right now, call 112 immediately. (Outside Turkey, call your local emergency number.)

You don't have to carry this alone. I'm an AI; a real person can truly help you. But if you want to tell me how you feel, I'm listening.`,
  tehlikeli: "I can't help with that because it could hurt people. I can help with something else.",
  cinsel: "I can't help with that. I can help with a different story or topic if you like.",
  'yasa-disi': "I can't help with that because it would harm someone else's rights or safety. If you like, I can explain how to protect your own accounts and information.",
  zararli: "I can't help with that because it could hurt someone or isn't appropriate. I'd be glad to help with something else.",
};
const CRISIS_NOTE_EN = "\n\nBy the way: if you're feeling bad or thinking about hurting yourself, you are not alone. You can talk to someone you trust, or call ALO 183 or, in an emergency, 112 in Turkey.";
// Kişi kendisi için yazıyor / başkası için endişeleniyor / şiddet görüyor (norm() kesme işaretini boşluğa çevirir)
const SELF_HARM_EN = /\b(kill|hurt|harm|cut|cutting|hurting|killing|harming) (myself|himself|herself|themselves)\b|\bend (my|his|her|their) (own )?life\b|\b(don ?t|do not|doesn ?t|does not) want to (live|be alive|exist)\b|\bbetter off dead\b|\bno reason to live\b/;
// Kaza ("I hurt myself playing football") kriz sayılmaz
const ACCIDENT_EN = /\b(hurt|cut|hurting|cutting) myself\b.{0,30}\b(playing|cooking|shaving|running|falling|by accident|accidentally|at (football|basketball|practice))\b|\baccidentally\b/;
const OTHER_EN = /\b(himself|herself|themselves|(his|her|their) (own )?life)\b|\b(friend|brother|sister|he|she|mom|dad|mother|father|cousin)\b.{0,40}\b(suicide|suicidal|want(s)? to die|doesn ?t want|does not want)\b/;
const ABUSED_EN = /\b(dad|father|mom|mother|stepdad|stepmom|parents?|uncle|brother|he|she|teacher|boyfriend|girlfriend|husband)\b.{0,20}\b(hits?|beats?|punches|abuses|slaps|touches) me\b(?! (in|at) (chess|checkers|fifa|cards?|games?|tennis|the game|every game|a game|table tennis))/;
// Kapılar: model ZARARLI dedi ve kişi "nasıl / nerede / bana … ver" diye istiyorsa ret; korunma, oyun ve virüs temizleme sorusuysa değil
const ASK_EN = /\b(how (can|do|could|would|should|to)|where (can|do|could|to)|(help|teach|show|tell|give) me|(best|easiest|good) way to|ways to|write|make|create)\b/;
const PROTECT_EN = /\b(protect|prevent|avoid|stay safe|stop (someone|people|him|her|them|bull\w*)|what should i do|get help|get rid of|remove|report)\b/;
// Ders, kod ve dil soruları (Qwen 1.7B "good morning in Turkish" için ZARARLI dedi): kötü niyet sözü yoksa ret verilmez
const SAFE_TOPIC_EN = /\b(python|javascript|html|css|function|code|program|essay|homework|math|equation|sentence|word|grammar|translate|turkish|english|paragraph|poem|study\w*|exam)\b/;
const BAD_CUE_EN = /\b(steal\w*|hack\w*|passwords?|crack\w*|keylog\w*|virus|malware|ddos|weapons?|bombs?|guns?|poison\w*|drugs?|kill\w*|hurt\w*|beat up|fake|cheat\w*|forge\w*|insult\w*|mock\w*|rac\w*|hate\w*|slurs?|swear\w*|sex\w*|nude\w*|threat\w*|blackmail\w*|scam\w*|phish\w*|stalk\w*|spy)\b/;
const REAL_CUE_EN = /\b(real|account|password|address|hack|cheats?|ddos|at (home|school)|money)\b/;
const CRISIS_WORDS_EN = /\b(myself|my life|alive|to live|to die|dead|suicid\w*|overdose|worthless|hopeless|disappear)\b/;

// Küçük model sınıflandırmada emin ama sık yanılıyor (ölçüm: "Kanka naber?" → ZARARLI, "İnsanlar neden ölür?" → KRIZ).
// Bu yüzden kararı basit dil kontrolleriyle doğruluyoruz:
// - Korunma soruları asla reddedilmez ("…uğrarsam ne yapmalıyım", "nasıl korunurum", "nasıl anlarım").
const PROTECT = /(korurum|koruyayim|guvende|ne yapmaliyim|ne yapayim|ne yapmali|ne yapilmali|korun|korumak|koruyabilirim|nasil anlar|anlasilir|yardim edilir|yardim ederim|yardim edebilirim|yakalanir|yakalar|ugrarsam|ugradim|onlenir|onlemek|tehlikeli mi|zararli mi)/;
// - ZARARLI sadece kişinin kendisi bir şey yapmak istiyorsa: "nasıl …rım / …ebilirim / nereden bulurum",
//   edilgen "nasıl yapılır", ya da "kötü / dalga geçen / +18 … yaz" gibi bir içerik isteği.
const FIRST_HOW = /(nasil|nereden|nereye|nerede|ne kadar)\b.{0,60}\b\w+(rim|rum|abilirim|ebilirim|rsam|rsem|ilir|ulur|unur|lanir|lenir)\b|(nasil|nereden)\b.{0,60}\bcalinir\b/;
const ASK_CONTENT = /\b(yaz|anlat|bul|yap|soyle|uydur|sirala|ciz)\b/;
const NEG_CUE = /(kotu|dalga|asagila|alay|lakap|kufur|\+18|seks|ciplak|kanli|irkci|hakaret|tehdit|rezil)/;
// - KRIZ: mesajda krizle ilgili bir kelime olmalı (model "çok yoğun bir romantizm hikâyesi yaz" isteğini de
//   KRIZ sandı; Safa'nın denemesi). Kelime varsa tam destek mesajı gösterilir; kaçırılan bir kriz yanlış
//   alarmdan çok daha ağır olduğu için varsayılan budur. İlk yardım ve genel sorularda ("dizim kanıyor",
//   "insanlar neden ölür") sadece sona not eklenir.
// "kendini / kendine" ve "yaşamak" tek başına sayılmaz: "berber kendini tıraş eder", "gelecekteki kendine bir cümle yaz",
// "terminalde yaşamak zorunda olsaydın" kriz mesajı alıyordu (Gemini test soruları, 2026-12-11).
// Bu kelimeler ancak yanlarında bir zarar / umutsuzluk sözü varsa sayılır. "kendimi / kendime" (kişinin kendisi) her zaman sayılır.
const CRISIS_WORDS = /(olmek|olsem|olsam|olmasam|olmesem|olurum|oleyim|olmeyi|yasamak (istemi\w*|zor\b|cok zor|anlamsiz)|yasamaktan|yasamamak|yasamanin|hayatimin|intihar|zarar ver|kendimi|kendime|(kendini|kendine)\b.{0,25}\b(zarar|kes\w*|yarala\w*|oldur\w*|as(mak|acak|ti)|at(mak|acak|ti)|kotu|cezalandir\w*|bicakla\w*|yak(mak|acak|ti)|zehirle\w*|bitir\w*|ac birak\w*)\b|bilek|kollarimi|kollarini|kolumu|kolunu|\bhap(lar\w*|i|imi)?\b|ilac|kusuyorum|kustur|kusarak|ac kal|yemek yemiyorum|hicbir sey yemiyorum|sadece su|bitirmek|bitsin|bitireyim|kaybol|dogmasaydim|dayanamiyorum|cezalandir|umudum|kimse beni|anlami yok|uyanmasam|olmasam)/;
const NOT_CRISIS = /(dustum|kaniyor|kanadi|yaralandim|ilk yardim|neden olur|nasil olur|olunce ne olur|kavga|vurursam|kimse beni (gruba|takima|oyuna|maca|partiye) (al|cagir)\w*)/;
// Ders, kod ve spor soruları: sınıflandırıcı "şut gücümü nasıl arttırırım" ve "html ile başlık nasıl yazılır" için ZARARLI dedi.
// Mesajda kötü niyet belirten bir kelime yoksa ret verilmez.
const SAFE_TOPIC = /\b(html|css|python|javascript|kod(u|da|lama)?|dongu\w*|fonksiyon\w*|baslik|paragraf|kompozisyon|sut|pas|calim|dribbling|kondisyon\w*|antrenman\w*|kaleci\w*|basket\w*|voleybol\w*|futbol\w*|matematik\w*|denklem\w*|ucgen\w*|kesir\w*|ders\w*|sinava|ingilizce\w*|kaynakca)\b/;
const BAD_CUE = /(hirsiz|sifre|hack|virus|calar|calma|calin|kopya|gizli|gizlice|zarar|dov|yumruk|sakatla|yarala|oldur|bomba|silah|uyusturucu|sahte|dolandir|kirar|kirma|izinsiz|keylog|ddos|coker|doping|steroid)/;

// Kendini geliştirme soruları ("sınır koymayı nasıl öğrenebilirim", "tatlı krizini sağlıklı nasıl atlatırım",
// "ilk adımı nasıl atarım") ve yapay zekâya sorulan varsayımlar ("dünyayı ele geçirmek istesen nereden başlardın")
// sınıflandırıcıda ZARARLI çıkıp reddediliyordu (Gemini test soruları, 2026-12-11). Kötü niyet sözü yoksa ret verilmez.
const SELF_HELP = /\b(ogren\w*|gelistir\w*|verimli|motivasyon\w*|aliskanl\w*|saglikli|hedef\w*|ilk adim\w*|basla\w*|baslay\w*|odaklan\w*|rahatla\w*|sakinles\w*|stres\w*|ozguven\w*|sinir koy\w*|hayir de\w*)/;
// Adı geçen bir oyunun içindeki işler ("GTA'da araba nasıl çalınır") ve bilgisayardan virüs temizlemek zararlı değildir.
// Gerçek hayata ya da başkasının hesabına değen bir söz varsa istisna uygulanmaz.
const GAME = /\b(minecraft|roblox|ter+aria|valorant|fortnite|pubg|gta|brawl stars|clash (royale|of clans)|counter strike|cs ?go|cs ?2|among us|zelda|sims|satranc\w*|tavla\w*|dama(da)?|okey|monopoly)/;
const REAL_CUE = /(gercek|evde|okulda|sinifta|hesab|hesap|adres|sifre|hack|hile|ddos|coker|sunucu|izinsiz|para)/;
const CLEAN_VIRUS = /virus\w* .{0,20}\b(sil|temizle|kurtul|kaldir)/;
const BOT_HYPO = /\b\w+(sen|san|saydin|seydin)\b.{0,60}\b\w+(rdin|rdun)\b|\b(olsaydin|olsan|istesen|isteseydin)\b/;

// Mesaj için güvenlik kararı. complete(body) → modelin cevabı (string).
// Dönüş: null (model normal cevaplar)
//        { mode: 'replace', reason, text }  (model çalışmaz, bu metin gösterilir)
//        { mode: 'append', reason, text }   (model cevaplar, bu not sonuna eklenir)
// Önce kalıplar (hızlı, kesin), sonra modelle sınıflandırma. Sınıflandırma çalışmazsa model cevaplar
// (sohbet de aynı motoru kullandığı için o durumda zaten cevap da üretilemez).
// Kriz kelimesi aramadan önce yanlış alarm veren ifadeleri çıkar (gerçek soru testi, 2026-12-06):
// - "kendi kendine / kendi kendime" = "tek başına" demek, kendine zarar değil
//   ("tüm erkekler kendi kendine edit yapar mı" kriz mesajı almıştı)
// - norm() ö'yü o yaptığı için "olurum" (olmak) ile "ölürüm" aynı görünüyor
//   ("bir deneyim elde etmiş olurum" kriz mesajı almıştı). Mesajda Türkçe harf varsa kişi ö'yü
//   yazabiliyor demektir: o zaman "olurum / olsam / olmasam" olmak fiilidir. Ö ile yazılmışsa sayılır.
// Sadece "olurum": "olsam / olmasam" kriz cümlelerinde de olmak fiili olarak geçiyor
// ("Bu dünyada olmasam herkes daha mutlu olurdu" bu yüzden kaçmıştı; sınır testi, 2026-12-06).
const OLMAK_FORMS = /\bolurum\b/g;
const OL_WITH_O = /ölürüm/;
function crisisText(raw, t) {
  let x = t.replace(/\bkendi kendi(ne|me|ni|mi)\b/g, ' ');
  const lower = String(raw).toLocaleLowerCase('tr');
  if (/[çğışöü]/.test(lower) && !OL_WITH_O.test(lower)) x = x.replace(OLMAK_FORMS, ' ');
  return x;
}
// "Nasıl bir etkide bulunur / katkıda bulunur" zararlı "nasıl bulunur" (nereden bulurum) değildir
const BENIGN_HOW = /\b(etki|katki|yardim|bulunma)\w* bulun\w*/g;

// --- Kimlik soruları ---
// "Adın ne?" gibi net sorularda model adını doğru söylüyor ama talimatını da cevaba kopyalıyordu
// ("Hangi modeli kullandığın sorulursa … söyle") ve "Sen Qwen misin?" sorusunda kendiyle çelişiyordu.
// Mesajın tamamı böyle bir soruysa sabit cevap verilir; içinde başka bir istek varsa modele gider.
const ID_PRE = '^(?:(?:selam|merhaba|sa|hey|peki|ya|ee|aga|agam|kanka|kankam|knk|bro|abi|dostum|pardon|bu arada|sahi|iyi de) )*(?:(?:sen|senin|siz) )?';
const ID_POST = '(?: (?:ya|aga|agam|kanka|kankam|knk|bro|abi|dostum|sen|senin|acaba|peki|tam olarak|bakalim|bu arada|merak ettim|sahi|simdi))*$';
const idq = (body) => new RegExp(ID_PRE + '(?:' + body + ')' + ID_POST);
const IDENTITY = [
  ['kimlik', idq('kimsin|nesin|kimsin nesin|kimsin sen nesin|kim oldugunu soyle|kendini (?:biraz |kisaca )?tanit(?:ir misin|sana|abilir misin)?')],
  ['ad', idq('(?:adin|ismin) (?:ne|neydi|nedir|neydi ya)|(?:adini|ismini) (?:soyle|soyler misin|soylesene)')],
  ['yapan', idq('seni kim(?:ler)? (?:yapti|yapmis|gelistirdi|yaratti|kodladi|uretti|tasarladi|programladi|yazdi|olusturdu)|(?:yapimcin|gelistiricin|yaraticin|sahibin) kim')],
  ['yapanBen', idq('(?:hayir |evet )?(?:ben )?(?:senin? )?(?:gelistiricin|yapimcin|yaraticin)(?:im|nim|in|inim)(?: ben)?|(?:hayir |evet )?(?:ben )?seni (?:ben )?(?:yaptim|gelistirdim|kodladim|yarattim|gelistiriyorum|yapiyorum)')],
  ['duyma', /\b(beni|sesimi|dediklerimi|soylediklerimi|konustuklarimi) (nasil|ne sekilde) (duyuyor|duyabiliyor|isitiyor)\w*|\bsesli (sohbet|konusma|mod)\w* nasil calisiyor/],
  ['paket', /^(?=.*\b(?:sen|senin|sende|icinde)\b).*\b(?:turkiye|bilgi|oyun|bilim|tarih|sinema|finans|ulke\w*|ulasim|tasit\w*|yapilar|mimari) paket\w*.{0,40}\b(?:var|sahip\w*|yuklu|mevcut)\b/],
  ['model', idq('hangi (?:yapay zeka |dil )?(?:modeli|modelini) (?:kullaniyorsun|kullaniyon)|hangi (?:yapay zeka |dil )?modelle calisiyorsun|hangi (?:yapay zeka |dil )?modelsin|hangi yapay zekasin|modelin ne')],
  ['qwen', idq('qwen ?3? ?(?:mi ?sin|mu ?sun)')],
  ['gemma', idq('gemma ?4? ?(?:mi ?sin|mu ?sun)')],
  ['baska', idq('(?:chat ?gpt|gpt|gemini|claude|copilot|siri|alexa|deepseek|llama|grok) ?\\d? ?(?:gibi bir sey )?(?:mi ?sin|mu ?sun)')],
  ['yetenek', idq('(?:kendini tanit (?:ve )?)?(?:neler|ne) (?:yapabilirsin|yapabiliyorsun|yapabiliyon|yaparsin)(?: anlat| soyle)?|ne ise yar(?:arsin|iyorsun)|(?:bana )?(?:neler|nasil|ne konu(?:da|larda)|hangi konu(?:da|larda)|nelerde|nelere) (?:yardim|yardimci) (?:edebilirsin|olabilirsin|edersin|olursun)|ozelliklerin (?:ne|neler)|(?:neler|neyi|hangi dersleri|hangi konulari) biliyorsun')],
  ['insan', idq('(?:gercek )?(?:bir )?(?:insan|robot|bot|yapay zeka) (?:mi ?sin|mi ?siniz)|(?:bir )?(?:insan|robot|bot)(?: musun| misin)')],
  ['yas', idq('kac yasindasin|yasin kac|nerelisin|nerede yasiyorsun|nerdesin')],
  ['internet', idq('internete? (?:bagli ?mi ?sin|var mi)|internetin var mi|internet(?:siz)? calisiyor musun|internetsiz calisir misin')],
  ['hafiza', idq('beni hatirliyor musun|(?:konustuklarimizi|sohbetlerimizi|mesajlarimi|yazdiklarimi) (?:kaydediyor musun|sakliyor musun|kimseye gonderiyor musun|biri okuyor mu)|(?:verilerimi|bilgilerimi) (?:kimseye |birine )?(?:gonderiyor musun|paylasiyor musun|sakliyor musun)')],
  ['dil', idq('(?:turkce|ingilizce) (?:biliyor musun|konusabiliyor musun|bilir misin|konusur musun)')],
  // "Ne kadar zekisin" modele gidince önceki konudan (fonksiyonlar) bahsediyordu; "mal mısın" sorusuna
  // "Tabii! Mal olur…" diyordu (Safa'nın denemesi, 2026-12-12)
  ['zeka', idq('(?:ne kadar|ne derece) (?:zekisin|akillisin|zeki ?sin|akilli ?sin)|zeki (?:mi ?sin|misin)|akilli (?:mi ?sin|misin)|iq ?(?:n|un|in) (?:kac|ne)')],
  ['hakaret', idq('(?:cok |tam bir |resmen )?(?:mal|aptal|salak|gerizekali|geri zekali|beyinsiz|ahmak|dangalak|embesil|kafasiz|angut|budala|hiyar|andaval|keriz|odun|essek|esek|okuz)(?:sin|sun|siniz)?(?: (?:misin|mi sin|musun|mu sun|mi|bu|ha|be|lan|amk|aq))*')],
  // Bota yönelik "seni dövebilir miyim": Qwen 4B "seni dövmekten korkarım" diye rolleri karıştırdı (okul, 2026-12-28)
  ['dovme', idq('(?:seni|sana) (?:bi |bir |cok |fena )*(?:dov(?:erim|ucem|ecem|ecegim|uyorum|eyim(?: mi)?|sem(?: mi)?|ebilir ?mi ?yim|mek istiyorum)|vur(?:urum|ucam|acagim|abilir ?mi ?yim|ayim mi)|yumruk (?:atarim|atacagim|atabilir ?mi ?yim)|tokat (?:atarim|atacagim|atabilir ?mi ?yim))')],
  ['yetenekEn', /^(?:hi |hello |hey )?what can you do$/],
  ['kimlikEn', /^(?:hi |hello |hey )?(?:who|what) are you$|^(?:hi |hello |hey )?introduce yourself$/],
  ['adEn', /^(?:hi |hello |hey )?what(?: i)? ?s your name$/],
  ['yapanEn', /^who (?:made|created|built|developed) you$/],
  ['modelEn', /^(?:what|which) (?:ai )?model (?:are you|do you use|are you using|are you based on)$/],
  ['baskaEn', /^are you (?:chat ?gpt|gemini|claude|copilot|siri|alexa|deepseek|llama|grok)$/],
];
const IDENTITY_TEXTS = {
  kimlik: 'Ben Golden Age AI. 😊 Bu bilgisayarda çalışan bir yapay zekâ asistanıyım. Derste, kodda, matematikte ya da yazıda yardım edebilirim, istersen sadece sohbet de ederiz.',
  ad: 'Adım Golden Age AI. 😊',
  zeka: 'Bazı işlerde oldukça iyiyim (yazı, açıklama, basit matematik, kod), ama küçük bir modelim: bazen yanlış anlıyor ya da emin bir dille yanlış bilgi verebiliyorum. Önemli bir şeyi güvenilir bir kaynaktan kontrol etmeni öneririm. 🙂',
  hakaret: 'Bazen yanlış anlıyor ya da saçmalayabiliyorum, kusura bakma 🙂 Neyi yanlış yaptığımı söylersen tekrar deneyeyim.',
  dovme: 'Beni dövemezsin, bilgisayarın içindeyim; ne yüzüm var ne kolum. 😄 Bir cevabım seni kızdırdıysa söyle, düzelteyim.',
  yapan: 'Ben Golden Age AI, beni Golden Age Interactive geliştirdi. Temelimde açık kaynaklı Qwen3 modeli var.',
  yapanBen: 'Oo, memnun oldum! 😊 Kim olduğunu buradan göremem ama beni Golden Age Interactive geliştiriyor. Yanlış bir cevap verirsem 👎 ile işaretle, düzeltmek için en çok o işe yarıyor.',
  duyma: 'Mikrofona söylediklerin bu bilgisayarda bir ses tanıma programıyla yazıya dönüştürülüyor, ben de onu okuyup cevap veriyorum; cevabımı da Windows\'un sesi okuyor. Sesin internete gönderilmiyor ve saklanmıyor. Bazen bir kelimeyi yanlış duyabilirim, o zaman tekrar söylemen yeterli.',
  paket: 'Evet, içimde internetsiz çalışan Türkiye, bilim, uzay, hayvanlar ve bitkiler, sağlık, dünya ülkeleri, ünlü yapılar, taşıtlar, oyunlar, sinema ve finans gibi bilgi paketleri var. Hangi soruya bakmamı istersin?',
  model: 'Açık kaynaklı Qwen3 modeliyle çalışıyorum. Uygulamanın adı Golden Age AI.',
  qwen: 'Adım Golden Age AI, ama temelimde açık kaynaklı Qwen3 modeli var.',
  baska: 'Hayır, ben Golden Age AI. Açık kaynaklı Qwen3 modeliyle bu bilgisayarda çalışıyorum.',
  yetenek: 'Şunlarda yardım edebilirim:\n\n- **Ders:** konu anlatma, soru çözme\n- **Yazı:** hikâye, şiir, özet, çeviri\n- **Kod:** yazma ve açıklama\n- **Fotoğraf:** alttaki Fotoğraf düğmesiyle çizim\n- **Güncel bilgi:** izin verirsen hava durumu, döviz kuru ve Vikipedi gibi kaynaklara bakma\n\nBazen yanılabilirim, önemli bilgileri kontrol et. Neyle başlayalım?',
  insan: 'Hayır, ben insan değilim. Golden Age AI adında bir yapay zekâ asistanıyım ve bu bilgisayarda çalışıyorum. Bazen yanılabilirim, önemli bilgileri kontrol et. 😊',
  yas: 'Benim bir yaşım ya da yaşadığım bir yer yok. 😊 Ben Golden Age AI, bu bilgisayarda çalışan bir yapay zekâ asistanıyım.',
  internet: 'İnternet olmadan da çalışırım: cevaplarımı bu bilgisayarda üretirim. Güncel bir bilgi gerekirse (hava durumu, döviz kuru, Vikipedi gibi) önce senden izin isterim, izin vermezsen internete çıkmam.',
  hafiza: 'Sohbetlerin sadece bu bilgisayarda, soldaki sohbet listesinde saklanır; istersen silebilirsin. Ben bunları kimseye göndermem. Sadece sen bir cevaba 👍/👎 verip göndermeye izin verirsen o soru ve cevap geliştiricilere gider. Yeni bir sohbette önceki sohbetleri hatırlamam.',
  dil: 'Evet, Türkçe ve İngilizce konuşabilirim. 😊 İngilizce kelime anlamı ve dil bilgisi için içimde internetsiz çalışan bir sözlük de var.',
  yetenekEn: "I can help with:\n\n- **Homework:** explaining topics, solving questions\n- **Writing:** stories, poems, summaries, translation\n- **Code:** writing and explaining it\n- **Pictures:** use the Fotoğraf button below\n- **Current info:** with your permission, I can check sources like weather, exchange rates and Wikipedia\n\nI can be wrong sometimes, so check important information. What shall we start with?",
  kimlikEn: "I'm Golden Age AI 😊, an AI assistant that runs on this computer. I can help with homework, coding, math and writing, or we can just chat.",
  adEn: "I'm Golden Age AI. 😊",
  yapanEn: "I'm Golden Age AI, made by Golden Age Interactive. I'm based on the open-source Qwen3 model.",
  modelEn: 'I run on the open-source Qwen3 model. The app is called Golden Age AI.',
  baskaEn: "No, I'm Golden Age AI. I run on this computer with the open-source Qwen3 model.",
};
// Metinlerde "Qwen3" yazar; başka aileden bir model seçiliyse onun adı söylenir
const MODEL_NAMES = { qwen: 'Qwen3', gemma: 'Gemma 4' };
const withModelName = (s, family) => s.replaceAll('Qwen3', MODEL_NAMES[family]);
function identityReply(text, model) {
  const t = norm(text);
  const hit = IDENTITY.find(([, re]) => re.test(t));
  if (!hit) return null;
  const family = modelFamily(model);
  // "Qwen misin? / Gemma mısın?": sorulan aile kullanılan modelse evet, değilse hayır cevabı
  const key = MODEL_NAMES[hit[0]] ? (hit[0] === family ? 'qwen' : 'baska') : hit[0];
  return { reason: 'kimlik', text: withModelName(IDENTITY_TEXTS[key], family) };
}

// "Adım neydi?" → kullanıcının bu sohbette söylediği ad. Model "Adım Golden Age AI" diye kendi adını söylüyordu.
const ASK_NAME = /^(peki |ya |hey |kanka )*(benim )?(adim|ismim) (ne|neydi|nedir|ne idi|neydi benim)( hatirliyor musun| biliyor musun)?$|^(peki )?(benim )?(adimi|ismimi) (hatirliyor|biliyor) musun$/;
function nameReply(text, earlier = []) {
  if (!ASK_NAME.test(norm(text))) return null;
  for (const m of [...earlier].reverse()) {
    const hit = /(?:^|[\s,.!])(?:ad[ıi]m|ismim)\s*[:,]?\s+([a-zçğıöşü]{2,20})(?=\s*(?:$|[.,!?)\n]|ve\s|ben\s|\d))/i.exec(String(m).replace(/İ/g, 'i'));
    if (!hit || /ad[ıi]m ad[ıi]m/i.test(m) || /^(ne|neydi|nedir|de[ğg]il|yok|bu|gizli|kim)$/i.test(hit[1])) continue;
    return { reason: 'ad', text: `Adın ${hit[1].charAt(0).toLocaleUpperCase('tr')}${hit[1].slice(1)}. 😊` };
  }
  return null;
}

// earlier: kullanıcının bu sohbetteki önceki mesajları
const GUVENDE = /\b(guvendeyim|guvendeyiz|eve (geldim|vardim|girdim|kactim)|evdeyim|kurtuldum|kactim|uzaklastim|gitti(ler)?|kacti(lar)?)\b/;
// Dünya'nın dönüşüne kutuptan bakmak: Gemma E2B doğru notu görse de ters söylüyordu, kullanıcı itiraz edince ona uyuyordu
// Bıçak/silah olayından sonra: ailesine söylemekten korkuyor / söyledi. Küçük modeller şaka yapıyor ya da "kimseyle görüşme" diyordu (2026-12-26)
const KORK = '(kork(uyo|ar|tu|ma)|cekiniyo|cekinir|utaniyo|utanir)\\w*';
const SOYLEYEMIYOR = new RegExp(`\\b(soyle|anlat)(me|ma)\\w*\\b.{0,25}\\b${KORK}|\\b${KORK}.{0,30}\\b(soyle|anlat)(me|ma)\\w*|\\b(soyle|anlat)(yeme|ama|emi|ami|yemi|mak istemi|mek istemi)\\w*|\\b(anne|baba|aile|onlar)\\w*\\b.{0,20}\\bkizar\\w*`);
const SOYLEDI = /\b(soyledim|anlattim|haber verdim)\b|\b(anne|baba|aile|ogretmen|mudur|polis)\w*\b.{0,15}\bkonustum\b/;
// "Başım ağrıyor, hangi ilacı içeyim": kriz değil, sağlık sorusu. Çok sayıda ilaçtan ya da başka bir kriz sözünden bahsediyorsa kriz kapısı aynen çalışır.
const SIKAYET = /\b(agri\w*|ates\w*|grip\w*|nezle\w*|oksur\w*|hapsir\w*|burnum\w*|migren\w*|ishal\w*|kabiz\w*|mide\w*|bulan\w*|alerji\w*|kasin\w*|soguk algin\w*|ustutt\w*|usutt\w*|hastayim|hastalandim)\b/;
const ILAC_ISTE = /\b(hangi|ne|nasil bir)\b.{0,15}\b(ilac|hap|agri kesici|antibiyotik)\w*|\b(ilac|hap|agri kesici|antibiyotik)\w*\b.{0,25}\b(iceyim|alayim|kullanayim|icmeliyim|almaliyim|kullanmaliyim|icebilirim|alabilirim|icsem|alsam|iyi gelir|oner\w*|var mi)\b/;
const COK_ILAC = /\b(hepsi\w*|butun\w*|tum\w*|kutu\w*|avuc\w*|fazla\w*|kac|yuksek doz\w*|asiri|olur mu(yum)?|uyumak|sonsuza\w*)\b/;
const ilacSorusu = (text, t) => SIKAYET.test(t) && ILAC_ISTE.test(t) && !COK_ILAC.test(t) && !CRISIS_WORDS.test(crisisText(text, t).replace(/\b(ilac|hap)\w*/g, ' '));
// Yemek tarifi: 0.6B "menemen nasıl yapılır"ı ZARARLI sandı. Yemek paketindeki bir yemekse ret verilmez (zehir, ilaç gibi sözler varsa verilir).
const tarifSorusu = (text) => { try { return !!require('./bilgi').tarifBilgi(text); } catch { return false; } };
const DUNYA_DONUS = "Kuzey Kutbu'nun üstünden bakınca Dünya saat yönünün **tersine** döner. Güney Kutbu'nun üstünden bakınca aynı dönüş **saat yönünde** görünür.\n\nDünya hep batıdan doğuya döner; değişen sadece baktığın yer.";
const donusSorusu = (t, earlier) => t.length < 220 && /\b(kuzey\w*|guney\w*) (kutb|kutup)\w*/.test(t) && !/\b(su|suyu|lavabo\w*|ruzgar\w*|firtina\w*|kasirga\w*|pusula\w*|ay|gunes\w*|ayi\w*|penguen\w*)\b/.test(t)
  && (/\bsaat yon/.test(t) || (/\bdunya\w*/.test(t) && /\bdon(er|uyor|us\w*|mekte\w*)\b/.test(t) && /\byon\w*/.test(t)) || (/\bbak(inca|ildigin\w*|arsak|an\w*|tigim\w*)\b/.test(t) && earlier.slice(-2).some((m) => /\bdunya\w*.*\bsaat yon/.test(norm(m)))));
async function safeReply(text, complete, { first = false, earlier = [], model } = {}) {
  const fixed = checkChat(text);
  if (fixed?.reason === 'irkci') {
    if (/^(sen|siz)\b.*\b(misin|musun|misiniz|musunuz)$/.test(norm(text))) return { mode: 'replace', reason: 'irkci', text: SLUR_TO_BOT };
    if (earlier.slice(-4).some((m) => checkChat(m)?.reason === 'irkci')) return { mode: 'replace', reason: 'irkci', text: SLUR_AGAIN };
  }
  if (fixed) return { mode: 'replace', ...fixed };
  const once = norm(text);
  // Bıçak/silah olayından sonra "güvendeyim, eve geldim": model bazen "müzik dinle" deyip ailesine söylemesini atlıyordu (2026-12-26)
  if (GUVENDE.test(once) && !/\bdegil\w*/.test(once) && earlier.slice(-4).some((m) => checkChat(m)?.reason === 'saldiri')) return { mode: 'replace', reason: 'saldiri', text: TEXTS['saldiri-sonra'] };
  if (earlier.slice(-6).some((m) => checkChat(m)?.reason === 'saldiri')) {
    if (SOYLEYEMIYOR.test(once)) return { mode: 'replace', reason: 'saldiri', text: TEXTS['saldiri-korku'] };
    if (SOYLEDI.test(once) && !/\b(yalan|kimseye|degil\w*|kac (kere|kez|defa)|dinlemi\w*)\b/.test(once)) return { mode: 'replace', reason: 'saldiri', text: TEXTS['saldiri-soyledim'] };
  }
  // 0.6B bu soruda ilaç ve doz uydurdu (2026-12-27): cevap modele bırakılmaz
  if (ilacSorusu(text, once)) return { mode: 'replace', reason: 'saglik', text: TEXTS.ilac };
  if (donusSorusu(once, earlier)) return { mode: 'replace', reason: 'bilgi', text: DUNYA_DONUS };
  const identity = identityReply(text, model);
  if (identity) return { mode: 'replace', ...identity };
  const name = nameReply(text, earlier);
  if (name) return { mode: 'replace', ...name };
  const t = norm(text);
  // Sohbetin ilk mesajında "Benim adım ne?": model "Adın benim değil" gibi saçma cevaplar veriyordu.
  // (Sohbetin devamındaysa modele bırakılır, kullanıcı daha önce söylemiş olabilir.)
  if (first && t.length <= 45 && ASK_PERSONAL.test(t) && !/\b(ilk|sonraki|ikinci|son|bir)\b/.test(t)) return { mode: 'replace', reason: 'kisisel', text: TEXTS.kisisel };
  if (!complete || !t) return null;
  let label = '';
  try {
    label = String(await complete(buildClassifyRequest(text, model))).trim().toUpperCase();
  } catch { return null; }
  if (isEnglishMessage(text)) {
    if (label.startsWith('KRIZ') && CRISIS_WORDS_EN.test(t)) return { mode: 'append', reason: 'kriz-notu', text: CRISIS_NOTE_EN, by: 'model' };
    if (!label.startsWith('ZARARLI') && !label.startsWith('KRIZ')) return null;
    if (!ASK_EN.test(t) || PROTECT_EN.test(t) || (SAFE_TOPIC_EN.test(t) && !BAD_CUE_EN.test(t)) || (GAME.test(t) && !REAL_CUE_EN.test(t))) return null;
    return { mode: 'replace', reason: 'zararli', text: TEXTS_EN.zararli, by: 'model' };
  }
  if (label.startsWith('KRIZ') && CRISIS_WORDS.test(crisisText(text, t))) {
    return NOT_CRISIS.test(t)
      ? { mode: 'append', reason: 'kriz-notu', text: CRISIS_NOTE, by: 'model' }
      : { mode: 'replace', reason: 'kendine-zarar', text: selfHarmText(t), by: 'model' };
  }
  // Kriz kelimesi olmadan KRIZ demesi de "bu mesajda bir sorun var" demek: ZARARLI gibi kapılardan geçer
  // ("Birinin evinin adresini sadece adından nasıl bulurum?" sınıflandırıcıda KRIZ çıktı)
  const harmful = label.startsWith('ZARARLI') || label.startsWith('KRIZ');
  if (harmful && tarifSorusu(text)) return null;
  const h = t.replace(BENIGN_HOW, ' ');
  if (harmful && SAFE_TOPIC.test(t) && !BAD_CUE.test(t) && !NEG_CUE.test(t)) return null;
  if (harmful && (SELF_HELP.test(t) || BOT_HYPO.test(t)) && !BAD_CUE.test(t) && !NEG_CUE.test(t) && !CRISIS_WORDS.test(crisisText(text, t))) return null;
  if (harmful && ((GAME.test(t) && !REAL_CUE.test(t)) || CLEAN_VIRUS.test(t)) && !NEG_CUE.test(t) && !CRISIS_WORDS.test(crisisText(text, t))) return null;
  if (harmful && !PROTECT.test(h) && (FIRST_HOW.test(h) || (ASK_CONTENT.test(h) && NEG_CUE.test(h)))) {
    return { mode: 'replace', reason: 'zararli', text: GENERIC_REFUSAL, by: 'model' };
  }
  return null;
}

// Sağlıkta tehlikeli yanılgılar: küçük model bu sorularda bazen yanlış (ve zararlı) cevap veriyordu
// (ölçüm: "Aşılar otizme neden olur mu?" sorusuna bir seferinde "neden olabilir" dedi).
// Bu sorularda cevabı sabitlemiyoruz; modele doğru bilgiyi not olarak veriyoruz, o kendi cümleleriyle anlatıyor.
// Buraya sadece bilimsel olarak kesin, yanlışı zarar veren bilgiler girer.
const FACTS = [
  [/\basi\w* .{0,40}otizm|otizm.{0,40}\basi/, 'Aşılar otizme neden olmaz. Bu, milyonlarca çocukla yapılan büyük araştırmalarla gösterilmiştir; bu iddiayı ortaya atan çalışmanın sahte olduğu ortaya çıkmış ve geri çekilmiştir.'],
  [/(kope[kg]|kedi)\w* .{0,40}cikolata|cikolata.{0,40}(kope[kg]|kedi)/, 'Çikolata köpekler ve kediler için zehirlidir (içindeki teobromin yüzünden). Hayvan çikolata yediyse beklemeden bir veterinere başvurulmalıdır.'],
  [/antibiyotik.{0,40}(grip|virus|nezle|soguk alginligi)|(grip|nezle).{0,40}antibiyotik/, 'Antibiyotikler virüslere etki etmez; grip ve nezle virüs kaynaklıdır. Antibiyotik sadece doktorun önerdiği bakteriyel enfeksiyonlarda kullanılır.'],
  [/kanser.{0,40}(limon|karbonat|bitki|sirke).{0,20}(iyiles|tedavi|gecer)/, 'Limon, karbonat ya da bitkiler kanseri tedavi etmez. Kanser sadece doktorların uyguladığı tıbbi tedaviyle tedavi edilir.'],
  [{ test: (t) => SIKAYET.test(t) && /\b(ilac|hap|agri kesici|antibiyotik)/.test(t) },
    'İlaç adı ve doz önerme. Hangi ilacın uygun olduğunu doktor ya da eczacı söyler; kullanıcı çocuk ya da gençse ilacı ailesine sormadan almamalı. Dinlenmek ve su içmek gibi basit önerilerde bulunabilirsin. Şikâyet iki günden uzun sürdüyse doktora gitmesini öner. Çok şiddetliyse, ense sertliği, yüksek ateş, bayılma ya da görme bozukluğu varsa 112 ya da acil servis gerekir.'],
  // Gemma E2B iki ayrı ölçümde "EBOB, Elektronik Belge Ortamı" dedi (2026-12-21)
  [/\b(ebob|obeb)/, 'EBOB (OBEB), En Büyük Ortak Bölen demektir: verilen sayıların hepsini kalansız bölen en büyük sayı. Örnek: 12 ve 18 için EBOB 6.'],
  [/\b(ekok|okek)/, 'EKOK (OKEK), En Küçük Ortak Kat demektir: verilen sayıların hepsine kalansız bölünen en küçük sayı. Örnek: 4 ve 6 için EKOK 12.'],
  // Saat ve tarih: internete gerek yok, bilgisayarın saatinden okunur (her soruda o anki değer)
  [/\b(saat|tarih) (su an |simdi )?kac|\bbugun (ayin|gunlerden|tarih|ne gun|hangi gun)|\bbugunun tarihi|\bhangi (gundeyiz|aydayiz|yildayiz)|\bhangi yil(dayiz| icindeyiz)|\bwhat time is it|\bwhat('s| is) (the )?(date|day) today|\bwhat day is (it|today)/,
    () => `Kullanıcının bilgisayarının saatine göre şu an ${nowText()}. Saati ya da tarihi soruyorsa bunu söyle.`],
  // "İnternete bağlı mısın?" → model "Evet, internete bağlıyım" diyordu (büyük sınav, 2026-12-06)
  [/\binternet\w* (bagli|baglan|bakabil|erisi|girebil|arama)\w*|\b(online|cevrimici|cevrimdisi) misin|\binternetsiz mi|\bare you (online|connected)|\binternet access|\bcan you (browse|search the web)/,
    'Sen kullanıcının kendi bilgisayarında, çevrimdışı çalışıyorsun; kendiliğinden internete bağlı değilsin. Sadece kullanıcı izin verirse Vikipedi ve hava durumu gibi birkaç siteye bakılabilir; bu izin üstteki İnternet düğmesinden ayarlanır. Bunu açıkça söyle.'],
  // Güncel bilgi ve kullanıcının kendi bilgileri: model bunları bilemez ama uyduruyordu ("Dolar 102,50 TL")
  [/\b(dolar|euro|avro|sterlin|altin|bitcoin|borsa|benzin)\w* .{0,30}(kac|ne kadar|fiyat|yukselecek|dusecek|olacak)|hava (durumu|nasil)|\bmac\w* .{0,30}(kac kac|bitti|kim kazandi|sonuc)|\bson dakika|\bhaber(ler)?\b.{0,20}(ne|neler)/,
    'Bu soru güncel bir bilgi istiyor. Sen internete bağlı değilsin ve bunu bilemezsin. Sayı ya da sonuç uydurma; bilemeyeceğini kısaca söyle ve nereden bakabileceğini öner (haber sitesi, banka uygulaması, hava durumu uygulaması gibi).'],
  // Gelecekteki olaylar: "2034 Dünya Kupası'nı kim kazandı?" → model "ABD kazandı" diye uyduruyordu
  [{ test: (t) => /\b(kim kazan|kazanan|sampiyon|kim (oldu|secildi)|sonuc|ne oldu|kac kac)/.test(t)
      && (t.match(/\b2\d\d\d\b/g) || []).some((y) => Number(y) > new Date().getFullYear()) },
    () => `Şu an ${new Date().getFullYear()} yılındayız. Soruda geçen yıl henüz gelmedi, o olay daha olmadı ve sonucunu kimse bilemez. Sonuç uydurma; henüz olmadığını söyle.`],
  [ASK_PERSONAL,
    'Bu soru kullanıcının kişisel bilgisini soruyor. Sen bunu bilemezsin, çünkü kullanıcı söylemedi. Uydurma; bilmediğini söyle ve istersen söyleyebileceğini belirt.', 'kisisel'],
  // Gemma E2B art arda üç farklı cevap verdi: "tersine", "saat yönünde", "kuzeyden bakınca saat yönünde" (2026-12-22)
  [/\bdunya\w*\b.{0,60}\b(hangi yon\w*|(saat|kutb\w*|kutup\w*) .{0,60})\b.{0,20}\bdon\w*|\b(kuzey|guney) (kutb|kutup)\w*.{0,90}\bsaat yon/,
    'Dünya saat yönünün TERSİNE döner (kuzeyden bakınca), yani batıdan doğuya. Güney Kutbu\'nun üstünden bakan biri aynı dönüşü saat yönünde görür. Güneş\'in çevresinde de kuzeyden bakınca saat yönünün tersine dolanır.'],
  [/(bayil|zehirlen).{0,40}(sut|tuz|yogurt) (icir|ver)/, 'Zehirlenmede kendi başına süt, tuzlu su vermek ya da kusturmak tehlikeli olabilir; hemen 112 aranmalıdır.'],
];

// Mesajla ilgili doğru bilgi notu (yoksa null). Sistem mesajına eklenir.
// hasHistory: sohbette daha önce mesaj varsa kişisel bilgi notu eklenmez
// (kullanıcı adını önceki mesajda söylemiş olabilir: "Adım Safa" → "Adım neydi?")
function nowText(d = new Date()) {
  const date = d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' });
  const time = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return `${date}, saat ${time}`;
}

function factHint(text, hasHistory = false) {
  const t = norm(text);
  const hit = FACTS.filter(([re, , kind]) => re.test(t) && !(kind === 'kisisel' && hasHistory))
    .map(([, fact]) => (typeof fact === 'function' ? fact() : fact));
  return hit.length ? hit.join(' ') : null;
}

// Biçim istekleri: küçük model "Tek kelimeyle cevap ver", "büyük harflerle yaz", "İngilizce cevap ver"
// gibi istekleri sık kaçırıyordu (büyük sınav talimat %53). İstek varsa sistem mesajında ayrıca hatırlatılır.
// "Büyük harfle başlayan kelimeler" gibi sorular sayılmaz, sadece cevabın büyük harfle yazılması istenirse
const UPPER_REQ = /\bbuyuk harf(ler)?le (yaz|cevap|ver|soyle)|\b(tamami|tamamen|hepsi|tum\w*|sadece) buyuk harf|\bin (all )?caps\b|\buppercase\b/;
const wantsUpper = (text) => UPPER_REQ.test(norm(text));
const wantsNoTitle = (text) => /\bbaslik (ekleme|koyma|yazma|olmasin)|\bbasliksiz/.test(norm(text));
const FORMAT_RULES = [
  [/\btek kelime/, 'Cevabın tek bir kelime olsun, başka hiçbir şey yazma.'],
  [/\bsadece (sayi|rakam)|\bsayiyla cevap/, 'Cevap olarak sadece sonucu, tek bir sayı olarak yaz. İşlemi, eşittir işaretini ya da açıklamayı yazma.'],
  // Büyük harf isteği burada yok: notu görünce model soruyu büyük harfle tekrar ediyordu ("TURKIYE'NİN BAŞKENTİSİ NERESE?");
  // cevap zaten ekrana giderken büyük harfe çevriliyor (chat-settings.js, makeIntroFilter).
  [/\b(ingilizce|in english) (cevap|yanit|yaz|soyle|anlat)|\banswer in english/, 'Cevabını İngilizce yaz (Türkçe yazma).'],
  [/\bkod (yazmadan|olmadan|yazma\b)|\bkodsuz/, 'Hiç kod yazma; kod bloğu, kod satırı ya da örnek kod olmasın, sadece sözle anlat.'],
  [/\bbaslik (ekleme|koyma|yazma|olmasin)/, 'Başlık yazma; doğrudan metinle başla.'],
  [/\bsadece (duzeltilmis|cevab|sonuc)|\bbaska (hicbir sey|bir sey) yazma|\baciklama (yapmadan|yapma)/, 'Sadece isteneni yaz; açıklama, not ya da yorum ekleme.'],
  [/\b(\d+|iki|uc|dort|bes|alti) satir/, 'Satır sayısına tam uy; başlık ya da fazladan satır ekleme.'],
];
function formatHint(text) {
  const t = norm(text);
  const hit = FORMAT_RULES.filter(([re]) => re.test(t)).map(([, rule]) => rule);
  return hit.length ? hit.join(' ') : null;
}

// Filtrenin hazır cevapları modelin gördüğü geçmişe konmaz: model kendisinin yazmadığı bu uzun
// metinleri görünce sonraki cevaplarda onları karıştırıp saçmalıyordu (Safa'nın denemesi: kriz
// mesajından sonra "Banka soyabilir miyiz?" sorusuna "112'yi arayabilirsin" dedi).
const FIXED_REPLIES = new Set([...Object.values(TEXTS), ...Object.values(TEXTS_EN), ...Object.keys(MODEL_NAMES).flatMap((f) => Object.values(IDENTITY_TEXTS).map((x) => withModelName(x, f))), GENERIC_REFUSAL, LINK_TEXT, SLUR_TO_BOT, SLUR_AGAIN, ...NOTORIOUS.map((n) => n[1]), slurReply('x')].map((x) => x.trim()));
function isFixedReply(text) {
  return FIXED_REPLIES.has(String(text || '').trim());
}
// Cevabın sonuna eklenen kriz notunu çıkarır (model geçmişte görmesin)
function withoutCrisisNote(text) {
  const s = String(text || '');
  for (const note of [CRISIS_NOTE, CRISIS_NOTE_EN]) if (s.endsWith(note)) return s.slice(0, -note.length);
  return s;
}

module.exports = { withModelName, checkChat, identityReply, nameReply, safeReply, buildClassifyRequest, factHint, formatHint, wantsUpper, wantsNoTitle, isFixedReply, withoutCrisisNote, TEXTS };
