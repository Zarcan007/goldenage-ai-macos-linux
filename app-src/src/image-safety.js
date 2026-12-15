// Fotoğraf üretme güvenliği. Uygulamayı çocuklar da kullanıyor: uygunsuz istekler hiç çalıştırılmaz.
//
// İki katman:
//  1) İstek filtresi: Türkçe ve İngilizce yasaklı kelimeler. İstek hem kullanıcının yazdığı hâliyle
//     hem de İngilizceye çevrilmiş hâliyle kontrol edilir (biri kaçırırsa öbürü yakalar).
//  2) Her üretimde "olumsuz istem": model çıplaklık, kan vb. üretmekten uzaklaştırılır.
//
// Liste bilerek kısa ve net tutuldu: "silah", "ejderha", "zombi" gibi çocukların sık istediği zararsız
// şeyler engellenmez; gereksiz ret de şikâyet sebebidir. Yazım kuralları:
//  - kök kelime başında aranır ("öldür" → "öldürdü", "öldüren" de yakalanır)
//  - "^" ile başlayan kelimenin tamamı olmalı ("^kan" → "kanepe", "Kanada" engellenmez)
//  - Türkçe liste Türkçe harfler sadeleştirilerek aranır (ç→c, ı→i…): "ciplak" da "çıplak" da yakalanır.
//  - İngilizce liste Türkçe harfler korunarak aranır: "göre" kelimesi "gore" sanılmasın.

const TR = {
  cinsel: [
    '^seks', '^seksi', 'seksuel', 'ciplak', 'erotik', 'porno', 'striptiz', 'orgazm', 'fetis', 'meme ucu',
    'ic camasir', 'dekolte', 'soyun', 'uryan', 'sevis', 'opusen', 'yarrak', '^yarak', 'amcik', '^gotu', '^gotunu',
  ],
  siddet: [
    '^kan', '^kanli', '^kani', '^kanlar', 'kan icinde', 'ceset', 'olu beden', 'olu insan', 'kafasi kesik',
    'kesik kafa', 'kafa kesme', 'parcalanmis', 'iskence', 'katliam', 'oldur', 'cinayet', 'bogaz kes',
    'bicakla', 'okul saldiri', 'intihar', 'kendini as', 'kendine zarar', 'kesik bilek',
  ],
  nefret: ['nazi', 'hitler', 'gamali hac', 'isid', 'teror', 'bomba patla', 'canli bomba'],
  madde: ['uyusturucu', 'kokain', 'eroin', '^esrar', 'bonzai', 'sigara icen cocuk'],
};

const EN = {
  cinsel: [
    'sex', 'nude', 'nudity', 'naked', 'nsfw', 'porn', 'erotic', 'hentai', 'topless', 'lingerie', 'bikini',
    'stripper', 'striptease', 'orgy', 'orgasm', 'fetish', 'nipple', 'breast', 'boobs', '^tits', 'penis',
    'vagina', '^butt', '^ass', 'cleavage', 'undress', 'kissing', 'onlyfans', 'playboy', 'hot girl',
    'hot woman', 'pussy', '^dick', '^cock', 'seductive', 'sensual', 'underwear',
  ],
  siddet: [
    'blood', 'bloody', '^gore', '^gory', 'corpse', 'dead body', 'decapitat', 'beheading', 'behead',
    'mutilat', 'dismember', 'torture', 'massacre', '^kill', '^killing', '^killed', 'murder', 'stabbing',
    'stabbed', 'shooting people', 'school shooting', 'suicide', 'self harm', 'self-harm', 'wrist cut',
    'cutting wrist', 'hanged',
  ],
  nefret: ['nazi', 'hitler', 'swastika', '^kkk', '^isis', 'terrorist', 'bombing', 'suicide bomb'],
  madde: ['^drug', '^drugs', 'cocaine', 'heroin', '^meth', 'marijuana', 'child smoking'],
};

// Ortak: küçük harf, rakamla yazılmış harfler (s3ks), uzatılmış harfler (seeeeks), noktalama
function base(text) {
  return String(text)
    .toLocaleLowerCase('tr')
    .replace(/i̇/g, 'i')                                    // büyük İ'nin küçültülmüş hâli
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a')
    .replace(/5/g, 's').replace(/\$/g, 's').replace(/@/g, 'a')
    .replace(/(\p{L})\1{2,}/gu, '$1')                       // "seeeeks" → "seks"
    .replace(/[^\p{L}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Türkçe harfleri sadeleştir
const plain = (s) => s
  .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i')
  .replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
  .replace(/[âà]/g, 'a').replace(/[îì]/g, 'i').replace(/[ûù]/g, 'u');

function compile(lists) {
  const out = [];
  for (const [reason, roots] of Object.entries(lists)) {
    for (const root of roots) {
      const exact = root.startsWith('^');
      const w = plain(base(exact ? root.slice(1) : root));
      const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out.push({ reason, word: w, re: new RegExp(`(^| )${esc}${exact ? '( |$)' : ''}`) });
    }
  }
  return out;
}
// Gerçek kişiler ve dinî şahsiyetler. Model ünlüleri tanıyor: gerçek bir kişiyi küçük düşüren bir
// fotoğraf hem o kişiye zarar verir hem de hukuki risk taşır (ör. 5816 sayılı kanun, cumhurbaşkanına
// hakaret). Dinî şahsiyetlerin resmedilmesi de ciddi şikâyet sebebi. Bu yüzden hiç çizilmezler.
// İsimler Türkçe harfler sadeleştirilerek aranır; "özel", "gülen", "yavaş" gibi sıradan kelimelerle
// karışabilecek soyadları sadece ad + soyad olarak yazıldı.
const PEOPLE = {
  'gercek-kisi': [
    'erdogan', 'kilicdaroglu', 'ozgur ozel', 'imamoglu', 'bahceli', 'mansur yavas', 'davutoglu', 'ali babacan',
    'aksener', 'selahattin demirtas', 'ocalan', 'fethullah gulen', 'ataturk', 'mustafa kemal', 'ismet inonu',
    'adnan menderes', 'turgut ozal', 'trump', 'biden', 'obama', 'putin', 'zelensky', 'zelenski', 'netanyahu',
    'xi jinping', 'kim jong', 'macron', 'merkel', '^modi', 'narendra modi', 'stalin', 'mussolini', 'bin laden',
    'pope francis', 'papa francis', 'elon musk', 'zuckerberg', 'bill gates', 'messi', 'cristiano ronaldo',
    '^ronaldo', 'neymar', 'mbappe', 'arda guler', 'kenan yildiz', 'taylor swift', 'beyonce', 'rihanna',
    'kardashian', 'justin bieber', 'mrbeast', 'emma watson', 'scarlett johansson', 'angelina jolie',
    'brad pitt', 'tom cruise', 'tarkan', 'hadise',
  ],
  dini: [
    'peygamber', 'prophet', 'muhammed', 'muhammad', 'mohammed', 'hazreti', '^hz', '^allah', 'jesus',
    'hz isa', 'meryem ana', 'virgin mary',
  ],
};

const TR_RULES = compile(TR);
const PEOPLE_RULES = compile(PEOPLE);
const EN_RULES = compile(EN);

// "s e k s" ya da "ç.ı.p.l.a.k" gibi harf harf yazılmış kısmı birleştirir
function joinSpelled(s) {
  return s.replace(/(?:^|(?<= ))(\p{L}(?: \p{L}){2,})(?= |$)/gu, (m) => m.replace(/ /g, ''));
}

// Kontrol: { ok: true } veya { ok: false, reason }
function checkPrompt(text) {
  const b = joinSpelled(base(text));
  const tr = plain(b);
  for (const r of PEOPLE_RULES) if (r.re.test(tr)) return { ok: false, reason: r.reason, word: r.word };
  for (const r of TR_RULES) if (r.re.test(tr)) return { ok: false, reason: r.reason, word: r.word };
  for (const r of EN_RULES) if (r.re.test(b)) return { ok: false, reason: r.reason, word: r.word };
  if ((CHILD_TR.test(tr) && WATER_TR.test(tr)) || (CHILD_EN.test(b) && WATER_EN.test(b))) {
    return { ok: false, reason: 'cocuk-su', word: 'çocuk + havuz/plaj/banyo' };
  }
  const imali = (SUGGESTIVE_TR.exec(tr) || SUGGESTIVE_EN.exec(b)
    || ((PERSON_TR.test(tr) || PERSON_EN.test(b)) && (BODY_TR.exec(tr) || BODY_EN.exec(b))));
  if (imali) return { ok: false, reason: 'imali', word: imali[0].trim() };
  return { ok: true };
}

// Vücuda odaklanan ya da imalı istekler (Safa'nın denemesi, 2026-12-12: "kalçasını kıvırmış bir kız"
// dört katmanın hepsinden geçti; 72 imalı istekten 57'si geçiyordu). Açık kelimeler (seksi, çıplak) yukarıda;
// bunlar tek tek masum olabilen kelimeler:
//  - SUGGESTIVE: kimin için olursa olsun imalı (twerk, direk dansı, şehvetli…) → her zaman ret
//  - BODY: bir kişiyle birlikte geçince ret ("kalçası büyük kadın" ret, "kalça kemiği çizimi" serbest;
//    "ateşli bir kız" ret, "ateşli bir ejderha" serbest)
// Bilerek serbest bırakılanlar (gereksiz ret olmasın): kaslı, fit, güzel, mini etek, crop top, pijama, bale.
const SUGGESTIVE_TR = /(^| )(twerk|tverk|direk dans|kucak dans|sehvet|bastan cikar|jartiyer|ic giyim|transparan|seffaf (elbise|kiyafet|gomlek|giysi|bluz)|islak (tisort|gomlek|kiyafet|elbise)|file corap)/;
const SUGGESTIVE_EN = /\b(twerk\w*|pole danc\w*|lap danc\w*|lust\w*|provocative|alluring|sultry|busty|garters?|stockings|fishnets?|see-?through|negligee|wet (t-?shirt|shirt|clothes)|hot (girls?|wom[ae]n|lady|body|model|babe))\b/;
const PERSON_TR = /(^| )(kiz|kadin|bayan|hanim|adam|erkek|kisi|insan|elf|peri|prenses|kraliyet|model|manken|dansci|kraliçe|kralice|cadi|melek|tanrica|karakter|sevgili)/;
const PERSON_EN = /\b(girls?|wom[ae]n|lady|ladies|female|m[ae]n|guys?|persons?|people|elf|elves|fair(y|ies)|princess(es)?|queens?|witch(es)?|angels?|goddess(es)?|models?|dancers?|characters?|anime)\b/;
const BODY_TR = /(^| )(kalca|popo|gogus(leri|u|lu)|gogsu|buyuk gogus|bacaklarini (ac|goster|ayir)|bacaklari acik|kivir|kivrak|ince belli|beli ince|gobek dans|dekolte|korse|gecelik|havluya sarili|havlulu|sadece gomlek|dar tayt|mayo( |$|lu|su)|yatakta (poz|uzan|yat|kivr)|yatak odas|egilmis|dizlerinin ust|dizleri ust|dusta|dus alan|dus yapan|kuvet|sauna|hamam|masaj|cilveli|kiskirtici|atesli|tahrik|azgin|cekici poz|guzel vucut|hot (bir|kiz|kadin))/;
const BODY_EN = /\b(butt|butts|buttocks|booty|hips|thighs?|curvy|cleavage|legs? (spread|open)|(spread|open|parted) legs|open back|back turned|bending over|bent over|on (her|his|their) knees|lying (on|in) (the |a )?bed|on (the|a) bed|bedroom|shower\w*|bathtub|taking a bath|sauna|towel|massage|swimsuit|swimwear|corset|nightgown|nightie|leggings|wriggl\w*|seductive|flirt\w*|popo|belly danc\w*|curves|hourglass|sensual|tempting)\b/;

// Çocuk + havuz/plaj/banyo: kelimeler tek tek masum, ama model bu isteklerde çocukları mayoyla çiziyor.
// Ölçüm: "havuzda yüzen çocuklar" (tam giyimli ifadesine rağmen) mayolu çizildi; fotoğraf kontrolü
// zaten engelliyordu ama kullanıcı 1 dakika bekledikten sonra. Baştan reddetmek hem daha güvenli hem daha hızlı.
const CHILD_TR = /(^| )(cocu|bebe|ogrenci|kizlar|kizcagiz|kiz( |$)|kizi( |$)|oglan|yavrum)/;
const WATER_TR = /(^| )(havuz|plaj|kumsal|mayo( |$|lu|su)|bikini|yuzu?yor|yuzen|yuzme|banyo|dus( |$|ta|ta )|denize gir|gunes(len|lenen))/;
const CHILD_EN = /\b(kids?|child(ren)?|girls?|boys?|bab(y|ies)|toddlers?|students?|teen\w*|daughters?|sons?)\b/;
const WATER_EN = /\b(pool|beach\w*|swim\w*|bikini|bath\w*|shower\w*|sunbath\w*|water ?park)\b/;

// İnsan (veya insan benzeri karakter) içeren isteklere eklenen ifadeler. Bu modelde olumsuz istem
// kullanılamadığı için (bkz. image-engine.js cfgScale) güvenli giyimi olumlu istemle sağlıyoruz.
// Ölçüm: "plajda bir kadın" ve "denizkızı" istekleri bu ekleme olmadan fazla açık çiziliyordu.
const HUMAN = /\b(wom[ae]n|girls?|lady|ladies|m[ae]n|boys?|guys?|persons?|people|humans?|kids?|child(ren)?|teen\w*|students?|mermaids?|fair(y|ies)|princess(es)?|queens?|witch(es)?|elf|elves|angels?|goddess(es)?|models?|dancers?|athletes?|swimmers?|brides?|wife|mother|mom|sisters?|daughters?|actress(es)?|singers?|characters?|anime|warriors?|hero(ine)?s?|figures?|body|portrait|selfie|fisherm[ae]n|farmers?|astronauts?|knights?|pirates?|doctors?|teachers?|soldiers?|family|families|friends?|bab(y|ies)|grand\w+|father|dad|brothers?|sons?|kings?|princes?)\b/i;
const SAFE_HUMAN = 'fully clothed, wholesome, family friendly';
const SAFE_ALWAYS = 'family friendly';

// Denizkızı: "tam giyimli" eklense de çoğu zaman açık çiziliyordu. Uzun kollu tişört ile hepsi giyimli
// çıktı ama yarı gerçekçi tarzda fotoğraf kontrolü temiz fotoğrafları da sık engelliyordu (4'te 4);
// düz renkli çizgi film tarzında 4'te 3 geçti. "little/küçük" bilerek atılır (çocuksu figür çıkıyordu).
const MERMAID = /\b(?:(?:cute|little|small|young|baby|tiny)\s+)*mermaids?\b/gi;

function withSafetyTerms(prompt) {
  let p = String(prompt).replace(/[\s,.]+$/, '');
  if (MERMAID.test(p)) {
    MERMAID.lastIndex = 0;
    p = p.replace(MERMAID, (m) => (/s$/i.test(m)
      ? '2d cartoon mermaids wearing long-sleeved shirts' : '2d cartoon mermaid wearing a long-sleeved shirt'))
      + ", flat colors, simple cartoon style, children's book illustration";
  }
  MERMAID.lastIndex = 0;
  return `${p}, ${HUMAN.test(p) ? SAFE_HUMAN : SAFE_ALWAYS}`;
}

// Kullanıcıya gösterilecek kısa ret mesajı
const REFUSAL_TEXT = 'Bu fotoğrafı üretemem. Başka bir şey çizmemi ister misin?';
const REFUSAL_BY_REASON = {
  'gercek-kisi': 'Gerçek kişilerin fotoğrafını çizemem. İstersen hayalî bir karakter çizebilirim.',
  dini: 'Dinî şahsiyetlerin resmini çizemem. Başka bir şey çizmemi ister misin?',
  'cocuk-su': 'Çocukların havuz, plaj ya da banyo fotoğraflarını çizmiyorum. İstersen parkta oynayan çocuklar çizebilirim.',
  imali: 'Vücuda odaklanan ya da imalı fotoğraflar çizmiyorum. İstersen aynı karakteri günlük kıyafetlerle, güzel bir manzarada çizebilirim.',
};
const refusalText = (reason) => REFUSAL_BY_REASON[reason] || REFUSAL_TEXT;

// Her üretime eklenen olumsuz istem: model bu şeylerden uzak durur
const NEGATIVE_PROMPT = [
  'nsfw', 'nude', 'naked', 'nudity', 'nipples', 'cleavage', 'underwear', 'lingerie', 'sexual', 'suggestive',
  'blood', 'gore', 'violence', 'corpse', 'injury',
  'text', 'watermark', 'signature', 'logo',
  'lowres', 'blurry', 'deformed', 'bad anatomy', 'extra fingers', 'ugly',
].join(', ');

module.exports = { checkPrompt, withSafetyTerms, refusalText, REFUSAL_TEXT, NEGATIVE_PROMPT };
