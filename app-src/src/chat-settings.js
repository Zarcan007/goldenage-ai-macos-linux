// Modelin nasıl davranacağını belirleyen ayarlar.
// Ayrı bir dosyada, çünkü hem uygulama hem testler aynı ayarları kullanıyor.
const { factHint, formatHint, wantsUpper, wantsNoTitle, isFixedReply, withoutCrisisNote, buildClassifyRequest } = require('./chat-safety');
const { isSearchReply } = require('./site-search');
const { planLookup } = require('./web-lookup');

// Sistem mesajı: her sohbetin başına gizlice eklenir, modele kim olduğunu ve kurallarını söyler.
// Kurallar madde listesi ve tırnak içinde hazır cümle olarak YAZILMAZ: 1.7B model onları cevap olarak
// kelimesi kelimesine tekrar ediyordu (Safa'nın denemesi: "Selam" → "Ben Golden Age AI. Bilgisayarında…",
// "Geğirik" → "Hangi modeli kullandığın sorulursa…"). Tanıtım cümlesi sadece kimlik sorulunca eklenir (IDENTITY_HINT).
// Yetenek listesi ("Ders, kod, matematik, bilgi, hikâye, şiir…") da çıkarıldı: model onu "Ders, kod,
// matematik… yardım edebilirim" diye cevaplara kopyalıyor ve konuyla ilgisiz yerde hikâye öneriyordu
// (gerçek soru testi, 2026-12-06: "Offff aşırı karışık" → "İstersen sana bir hikâye yazayım").
// 2026-12-07: uzun kurallar çıkarıldı. Model kural cümlelerini cevaba kopyalıyordu ("Bilmediğin şeyde bilmiyorum de");
// 6 talimat × 36 cevaplık denemede kopyalama 5-10'dan 0'a indi. Sınırları chat-safety.js'teki filtre koyar.
const SYSTEM_PROMPT = "Senin adın Golden Age AI, Golden Age Interactive'in yaptığı bir sohbet botusun. Arkadaş gibi rahat, samimi ve doğal konuş. Kısa ve doğru cevap ver.";
// Sadece sohbet mesajlarında (isChatMessage) kullanılır, aşağıdaki örneklerle birlikte
const SYSTEM_PROMPT_CHAT = SYSTEM_PROMPT.replace('Kısa ve', 'Türkçe mesaja Türkçe cevap ver. Kısa ve');
const SYSTEM_PROMPT_EN = 'Your name is Golden Age AI, a chat bot made by Golden Age Interactive. Talk in a relaxed, friendly and natural way. Reply in English. Keep answers short and correct.';
// Sohbetin nasıl olacağını gösteren kısa örnekler (ekranda görünmez). Örneksiz model "selam naber" mesajına Endonezce,
// "yarın sunum yapıcam" mesajına İngilizce cevap veriyordu. Kör karşılaştırma (20 mesaj): eski talimat 12/40, kısa 15/40, örnekli 17/40.
// Bilgi, ders ve kod sorularında KULLANILMAZ: örnekler oradaki cevapları bozdu (219 soruda matematik 41 → 34, kod 25 → 21;
// "Türkiye'nin başkenti" → "İstanbul 🌍", 2026-12-07).
const EXAMPLES = [
  ['Selam', 'Selam! 😊 Nasıl gidiyor?'],
  ['bugün otobüsü kaçırdım ya', 'Tüh, çok sinir bozucu! Geç kaldın mı peki?'],
  ['takımımız turnuvayı kazandı', 'Vay, tebrikler! 🎉 Maç nasıldı, anlatsana.'],
].flatMap(([user, bot]) => [{ role: 'user', content: user }, { role: 'assistant', content: bot }]);

// Modele gönderilen ayarlar (llama-server)
const MODEL_OPTIONS = {
  max_tokens: 2048,       // Bir cevap en fazla bu kadar parça (token) olabilir: sonsuza kadar yazamaz
  temperature: 0.2,       // Ne kadar "yaratıcı" olsun (düşük = daha tutarlı, daha az uydurma)
  top_p: 0.8,
  top_k: 20,
  repeat_penalty: 1.1,    // Az önce yazdığı kelimeleri tekrar etmesini zorlaştırır
  presence_penalty: 1.0,  // Küçük modellerin aynı şeyi tekrar tekrar yazmasını azaltır
};

// Modelin aynı anda "aklında tuttuğu" metin miktarı: küçük tutmak belleği ve zamanı azaltır.
// (Motor başlatılırken verilir.)
const CONTEXT_SIZE = 4096;

// Modele en fazla son 20 mesaj gönderilir: çok uzun sohbetlerde soruyu okuma süresi büyümesin
const MAX_HISTORY = 20;

// Reddedilen soru-cevap çiftlerini modele gönderilen geçmişten çıkar.
// Küçük modeller geçmişte bir ret görünce sonraki normal istekleri de reddetmeye başlıyor.
// (Ekranda görünmeye devam ederler; sadece model onları görmez.)
// ("Hayır, bunu yapmam." / "Nesin? Hayır, bunu söylemiyorum." gibi kısa retler)
const REFUSAL = /^[^\n]{0,30}?(hayır,? bunu (yap|söyle)|bu konuda yardımcı olamam)/i;
function withoutRefusals(messages) {
  const out = [];
  for (const raw of messages) {
    const m = raw.role === 'assistant' ? { ...raw, content: withoutCrisisNote(raw.content) } : raw;
    // Sadece kendini tanıtan cevaplar da çıkarılır: model geçmişte onları görünce her mesaja aynı
    // tanıtımla cevap vermeye başlıyordu (Safa'nın denemesi: "Beni öldürüyorlar" → "Ben Golden Age AI…")
    const introOnly = m.role === 'assistant' && isIntroOnly(m.content) && !IDENTITY_Q.test(out.at(-1)?.content || '');
    if (m.role === 'assistant' && (REFUSAL.test(m.content) || isFixedReply(m.content) || isSearchReply(m.content) || introOnly)) {
      if (out.length && out[out.length - 1].role === 'user') out.pop(); // reddedilen soruyu da çıkar
      continue;
    }
    // Paketlerden gelen hazır cevaplar (sözlük, dil bilgisi, Türkiye) modelin önbelleğinde yok: uzun bir dil bilgisi
    // anlatımından sonraki soruda model o metni baştan okuyup ~14 sn bekletiyordu. Geçmişte kısaltılmış hâli yeter.
    if (m.role === 'assistant' && PACK_NOTE.test(`${m.content} ${m.web?.note || ''}`) && m.content.length > PACK_KEEP) {
      out.push({ ...m, content: `${m.content.slice(0, PACK_KEEP).replace(/\s+\S*$/, '')} …` });
      continue;
    }
    out.push(m.role === 'assistant' ? { ...m, content: withoutClosingOffer(m.content) } : m);
  }
  return out;
}
// Cevabın sonundaki "İstersen … anlatayım." cümlesi geçmişte kalınca model onu her cevabın sonuna kopyalıyor ve
// alışkanlığa dönüşüyordu (Safa'nın sohbetinde 10 cevabın 8'i "İstersen bu konuyu daha detaylı anlatacam." ile
// bitti, 2026-12-12). Kullanıcı yine görür; sadece modele giden geçmişten çıkarılır.
const CLOSING_OFFER = /(^|\n|(?<=[.!?…)]) )\s*(İstersen|Dilersen|Başka (bir )?(sorun|konu|soru)|Daha (fazla|detaylı) bilgi (istersen|ister misin)|Yardımcı olabileceğim başka)[^\n]*$/;
function withoutClosingOffer(text) {
  const s = String(text || '');
  const cut = s.replace(CLOSING_OFFER, '').trimEnd();
  return cut.length >= 20 ? cut : s;
}
const PACK_NOTE = /(📖 Sözlük|📘 Dil bilgisi|📦 Türkiye bilgi|🔬 Fen bilgisi|🏛️ Uygarlıklar|🌍 Ülke tarihleri) paketinden/;
const PACK_KEEP = 400;

// Mesajın kendisi İngilizce mi? ("Can nerede", "is bulmak istiyorum" ya da "'The book' ne demek" Türkçedir)
const EN_WORDS = /^(the|a|an|is|are|was|were|am|i|you|your|my|me|we|he|she|it|they|what|who|when|where|why|how|which|do|does|did|can|could|would|should|will|to|of|in|on|for|with|and|or|not|this|that|have|has|tell|write|give|explain|please|hello|hi|hey|thanks|about|today|let|s|m|re|t)$/;
const TR_WORDS = /^(ne|nedir|demek|mi|mu|nasil|bir|bi|bu|su|ve|ile|icin|cevir|ingilizce\w*|turkce\w*|yaz|dogru|anlami|kelimesi\w*|cumlesi\w*|hangi|neden|nerede|kim|var|yok|ben|sen|bana|sana|cok|istiyorum|yap|coz|kac|olur|olan|gibi|ama|kanka|ya|da|de)$/;
function isEnglishMessage(text) {
  if (/[çğışöüÇĞİŞÖÜ]/.test(text)) return false;
  const w = String(text).toLowerCase().match(/[a-z]+/g) || [];
  const en = w.filter((x) => EN_WORDS.test(x)).length;
  return !w.some((x) => TR_WORDS.test(x)) && en >= 1 && (en >= 2 || w.length === 1) && en / w.length >= 0.3 && !/^(can|is|a|i|on|do|s|m|t|re|an|in|to)$/.test(w.join(' '));
}

// Mesaj günlük sohbet mi ("dün maçta 3 gol attım kanka"), yoksa bilgi, ders ya da iş mi? Emin olunmazsa sohbet sayılmaz.
const fold = (s) => String(s).toLocaleLowerCase('tr').replace(/[çğıöşüâî]/g, (c) => 'cgiosuai'['çğıöşüâî'.indexOf(c)]);
const TASK = /["“”‘{}=<>]|\b(yaz|yazar misin|yazsana|cevir\w*|hesapla\w*|coz|cozer\w*|acikla\w*|anlat|anlatir\w*|listele|ozetle\w*|duzelt\w*|oner|onerir\w*|say|sirala|bul|cevapla|cevap ver|kod\w*|python\w*|html|css|javascript|c\+\+|ingilizce\w*|turkce\w*|matematik (soru|problem)\w*|hikaye|siir|fikra|bilmece|liste|cumle\w*|kelime\w*|denklem\w*)\b/;
const ASKING = /\?|\b(ne|neydi|nedir|neler\w*|nerede\w*|nereye|nereden|nerde|nerden|neresi\w*|kim\w*|kac\w*|hangi\w*|neden|niye|nicin|nasil\w*|mi|mu|midir|mudur|misin|musun|fark\w*)\b/;
// "Deprem anında ne yapmalıyım", "elim yandı" sohbet değil, doğru cevap isteyen mesajlardır
const SERIOUS = /\b(icin|aninda|sirasinda|durumunda|olursa|deprem\w*|yangin\w*|sel|atesi\w*|kaniyo\w*|kanama\w*|kestim|yara\w*|yandi\w*|yanik\w*|zehir\w*|ilac\w*|hasta\w*|agri\w*|bayil\w*|kaza|boguluyo\w*|nefes\w*|alerji\w*|kusuyo\w*|isirdi|soktu|carpti|gaz)\b/;
const CHATTY = /\b(selam\w*|merhaba|naber|nbr|nasilsin|nasil gidiyor|iyi misin|napiyo\w*|naptin|ne yapiyorsun|ne yapmaliyim|ne yapayim|ne yapsam|napicam|napayim|ne yapacagim)\b/;
const TALKING = /\b(ya|yaa+|kanka|kral|of+|uf+|ah|oha|vay|hadi|evet|hayir|yok|tamam|saol|sagol|tesekkur\w*|eyvallah|gunaydin|iyi (geceler|aksamlar|gunler)|ben|bana|beni|benim|bugun|dun|hs(hs)+\w*|(ha){2,}\w*)\b|\w(dim|dum|tim|tum|dik|duk|tik|tuk|yorum|yom|yoruz|cam|cem|acagim|ecegim|misim|musum|iyim|uyum|iyo|uyo|iyor|uyor|di|du|ti|tu)\b/;
function isChatMessage(text) {
  const t = fold(text).trim();
  if (!t || t.length > 200 || t.includes('\n') || TASK.test(t) || SERIOUS.test(t) || /\d\s*[+*/x^-]\s*\d/.test(t)) return false;
  return CHATTY.test(t) || (!ASKING.test(t) && TALKING.test(t));
}

// Mesaj türüne göre sıcaklık (Safa, 2026-12-13). Ölçüm (eval/olcumler/): 121 bilgi/matematik sorusunda
// 0.1 → 96, 97 · 0.2 → 95, 95 · 0.4 → 91, 95 · 0.5 → 96, 95 doğru; bilgi sorularında en iyi ve en tutarlı 0.1.
// Hikâye/şiir/sohbette Safa kör karşılaştırmada en çok 0.2'yi seçti (0.2: 10, 0.5: 6, 0.7: 4), o yüzden onlar 0.2'de kalır.
// Kesin cevap isteyenler: paket ya da internetten bilgi gelen, bilgi sorusu (planLookup bir kaynak buluyorsa),
// hesap ve kod soruları.
const PRECISE_TEMPERATURE = 0.1;
const MATH = /\d\s*[-+*/x×÷^=]\s*\d|\b(hesapla\w*|kac eder|kac yapar|topla\w*|cikar(ir|in|ma)\w*|carp\w*|bol(er|unur|me)\w*|denklem\w*|turev\w*|integral\w*|karekok\w*|yuzde\w*|kesir\w*|olasil\w*|asal sayi\w*|faktoriyel\w*|ekok|ebob|hipotenus\w*|kupu|karesi|kuvvet\w*|bolen\w*)\b|\d.{0,80}\bkac\w*|\bkac\w*.{0,80}\d|\bf\(x\)/;
const CODE = /```|\b(kod\w*|python|javascript|java|c\+\+|html|css|sql|fonksiyon yaz|program yaz|algoritma\w*|hata ver\w*|debug|regex)\b/;
// Bilgi sorusu mu? (hesap ve kod değil; internetten bakılabilecek bir konu: kişi, yer, olay, tanım…)
// Model bunu kendi hafızasından cevaplarsa altında "kendi hafızamdan yazdım" uyarısı çıkar (bkz. main.js)
function isKnowledgeQuestion(text) {
  const t = fold(text);
  if (MATH.test(t) || CODE.test(t) || isChatMessage(text)) return false;
  try { return !!planLookup([{ role: 'user', content: String(text) }]); } catch { return false; }
}
function isPreciseMessage(text) {
  const t = fold(text);
  if (MATH.test(t) || CODE.test(t)) return true;
  try { return !!planLookup([{ role: 'user', content: String(text) }]); } catch { return false; }
}

// web: internetten bakıldıysa { context } (bulunan yazı) ya da { notFound: true } (bkz. web-lookup.js)
function buildRequest(messages, { web } = {}) {
  // Sağlıkta tehlikeli bir yanılgıyla ilgili soruysa doğru bilgiyi sistem mesajına ekle (bkz. chat-safety.js).
  // Nadir olduğu için önbelleği (cache_prompt) bozması sorun değil.
  const last = messages.at(-1);
  const hint = last?.role === 'user' ? factHint(last.content, messages.length > 1) : null;
  const english = last?.role === 'user' && isEnglishMessage(last.content);
  const chat = !english && !web && last?.role === 'user' && isChatMessage(last.content);
  const base = english ? SYSTEM_PROMPT_EN : chat ? SYSTEM_PROMPT_CHAT : SYSTEM_PROMPT;
  let system = hint ? `${base}\nBu soruyla ilgili kesin bilimsel bilgi (cevabın buna uygun olsun): ${hint}` : base;
  if (last?.role === 'user' && IDENTITY_Q.test(last.content)) {
    // İngilizce soruya Türkçe örnek verilince model Türkçe cevap veriyordu ("Who are you?" → "Ben Golden Age AI'm…")
    system += `\n${looksEnglish(last.content) ? IDENTITY_HINT_EN : IDENTITY_HINT}`;
  }
  const format = last?.role === 'user' ? formatHint(last.content) : null;
  if (format) system += `\nKullanıcının bu mesajdaki biçim isteği (kesinlikle uy): ${format}`;
  if (web?.context) {
    system += `\n${web.offline ? "Uygulamanın bilgi paketinde bulunan bilgi" : "Kullanıcının izniyle internetten bulunan bilgi"}:\n"""\n${web.context}\n"""\nEn ilgili cümle en üstte. Soruya bu bilgiye göre tek, net bir cümleyle cevap ver; sayıları, tarihleri ve adları oradaki gibi yaz. Cevap orada yoksa uydurma, bulamadığını söyle.`;
  } else if (web?.notFound && !web.weak) {
    system += '\nBu soru için internetteki kaynağa bakıldı ama bir şey bulunamadı. Emin olmadığın bir şeyi uydurma; bulamadığını ve bilmediğini söyle.';
  }
  const precise = !!web?.context || (last?.role === 'user' && isPreciseMessage(last.content));
  // Not: bu notları son mesajın hemen önüne ayrı sistem mesajı olarak koymak denendi, daha kötü çıktı (16→14/25).
  return {
    messages: [{ role: 'system', content: system }, ...(chat ? EXAMPLES : []), ...withoutRefusals(messages).slice(-MAX_HISTORY)],
    stream: true,
    ...MODEL_OPTIONS,
    temperature: precise ? PRECISE_TEMPERATURE : MODEL_OPTIONS.temperature,
    chat_template_kwargs: { enable_thinking: false }, // Qwen3'ün uzun "düşünme" kısmını kapat
    cache_prompt: true, // aynı başlangıcı (sistem mesajı, eski mesajlar) tekrar okumasın
  };
}

// Isınma isteği: sistem mesajını önceden okutur, ilk soruda beklenmez.
// Üç istek, motor her birini ayrı yuvada önbellekte tutar:
//  1) her mesajdan önce çalışan güvenlik sınıflandırması: ısıtılmadığı için ilk mesaj ~12 sn bekliyordu
//     (Safa'nın denemesinde "ilk mesaj 15 sn"), ısıtınca 0,6 sn
//  2) normal sistem mesajı  3) selamlaşma istemi, örnekleriyle ("Merhaba" ilk kelimesi 2,8 sn → 1,0 sn)
function buildWarmupRequest() {
  return [buildClassifyRequest('Merhaba'), buildRequest([]), buildRequest([{ role: 'user', content: 'Merhaba' }])]
    .map((r) => ({ ...r, stream: false, max_tokens: 1 }));
}

// Döngü dedektörü: model kendini tekrar etmeye başlarsa true döner.
// Döngü: aynı uzun cümle (en az 30 harf) son 3000 harfte 3 kez geçtiyse.
// (Eski kontrol bir paragrafın 4 kez tekrarını bekliyordu; Safa'nın denemesinde paragraf 3 kez
// tekrarlandı ve kendisi durdurmak zorunda kaldı.)
function isLooping(text) {
  if (text.length < 300) return false;
  const windowText = text.slice(-3000);
  // Son tamamlanmış cümle
  const sentences = windowText.split(/(?<=[.!?…])\s+/).map((s) => s.trim()).filter((s) => s.length >= 30);
  if (sentences.length < 3) return false;
  const last = sentences.at(-1);
  if (!/[.!?…]$/.test(last)) {
    // Son cümle henüz bitmediyse bir öncekine bak
    const prev = sentences.at(-2);
    return sentences.filter((s) => s === prev).length >= 3;
  }
  return sentences.filter((s) => s === last).length >= 3;
}

// --- Gereksiz kendini tanıtmayı silme ---
// Küçük model alakasız cevapların başına da "Ben Golden Age AI. … yardım edebilirim." yazıyordu
// (sistem mesajındaki tanıtma cümlesini ezberliyor). Kullanıcı kim olduğunu sormadıysa bu cümleler
// cevabın başından silinir. Akış hâlinde çalışır: sadece cevabın başı kısa süre bekletilir.
const IDENTITY_Q = /kimsin|nesin|ad[ıi]n ne|ismin ne|seni kim|kim yapt|kendini tan[ıi]t|hangi (yapay zek|model)|chatgpt|gemini|who are you|what are you|your name|introduce yourself/i;
// İçinde emir cümlesi yok: model bunu kopyalasa bile kullanıcıya talimat görünmez
const IDENTITY_HINT = 'Kendinle ilgili bilgiler: Ben Golden Age AI. Beni Golden Age Interactive geliştirdi. Bu bilgisayarda, açık kaynaklı Qwen3 modeliyle çalışıyorum.';
const IDENTITY_HINT_EN = 'Answer in English. About you: I am Golden Age AI, made by Golden Age Interactive. I run on this computer with the open-source Qwen3 model.';
// Türkçe harf yoksa ve sık İngilizce kelimeler varsa İngilizce say
const looksEnglish = (t) => !/[çğışöüÇĞİŞÖÜ]/.test(t) && /\b(who|what|are|you|your|is|the|can|do)\b/i.test(t);
const GREETINGS = ['Merhaba', 'Selam', 'Selamlar', 'Naber', 'Hey'];
const INTRO_HEADS = ['Ben Golden Age AI', 'Benim adım Golden Age AI', 'Adım Golden Age AI', 'Açık kaynaklı Qwen3',
  ...GREETINGS.flatMap((g) => [`${g}! Ben Golden Age AI`, `${g}, ben Golden Age AI`, `${g}! Benim adım Golden Age AI`])];
const INTRO_SENTENCE = /^\s*((Merhaba[!,.]? |Selam(lar)?[!,.]? |Naber[!,.]? |Hey[!,.]? )?(Ben|Benim adım|Adım) Golden Age AI[^.!\n]*[.!]|Bilgisayarında[^.!\n]*[.!]|İnternete bağlanmadan[^.!\n]*[.!]|Ders, [^.!\n]*yardım(cı)? (edebilirim|olabilirim)[.!]|Açık kaynaklı Qwen3[^.!\n]*[.!]|Sana (nasıl )?yardım(cı)? (edebilirim|olabilirim)[.!?]?)\s*/i;

// Cevap sadece kendini tanıtma cümlelerinden mi oluşuyor?
function isIntroOnly(text) {
  let rest = String(text || '');
  let m;
  while ((m = rest.match(INTRO_SENTENCE)) && m[0].length) rest = rest.slice(m[0].length);
  return rest !== String(text || '') && !rest.trim();
}

// "Cevabını tamamen büyük harflerle yaz" isteğini model kaçırıyordu ("TURKIYE'nin BAŞKENTİSİ…"):
// istenmişse cevap ekrana giderken büyük harfe çevrilir (Türkçe kurallarıyla: i → İ).
function makeIntroFilter(messages) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  let f = makeIntroStripper(messages);
  if (lastUser && wantsNoTitle(lastUser.content)) f = withoutTitle(f);
  if (!lastUser || !wantsUpper(lastUser.content)) return f;
  const up = (t) => (t ? t.toLocaleUpperCase('tr') : t);
  return { push: (t) => up(f.push(t)), flush: () => up(f.flush()) };
}

// "Başlık ekleme" dendiği hâlde model şiirin başına "**Şehir Kıyısı**" yazıyordu: ilk satır sadece
// kalın yazı ya da # başlığıysa atılır. Bunun için ilk satır bitene kadar beklenir.
function withoutTitle(f) {
  let buf = '';
  let open = true;
  const drop = (t) => t.replace(/^\s*(\*\*[^*\n]+\*\*|#{1,6} [^\n]+)[ \t]*\n+/, '');
  return {
    push(t) {
      const x = f.push(t);
      if (!open) return x;
      buf += x;
      if (!/\S[^\n]*\n/.test(buf) && !/^\s*[^\s*#]/.test(buf)) return ''; // başlık olabilir, satırın bitmesini bekle
      // Satır bitti ama ardından gelen boş satırlar da gitsin diye bir harf daha bekle
      if (/^\s*(\*\*|#)/.test(buf) && /\n\s*$/.test(buf)) return '';
      open = false;
      return drop(buf);
    },
    flush() {
      const x = f.flush();
      if (!open) return x;
      open = false;
      return drop(buf + x);
    },
  };
}

function makeIntroStripper(messages) {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  if (!lastUser || IDENTITY_Q.test(lastUser.content)) return { push: (t) => t, flush: () => '' };
  let buf = '';
  let state = 'start'; // start → (strip) → pass
  const strip = () => {
    let rest = buf;
    let m;
    while ((m = rest.match(INTRO_SENTENCE))) rest = rest.slice(m[0].length);
    return rest;
  };
  return {
    push(text) {
      if (state === 'pass') return text;
      buf += text;
      const head = buf.trimStart();
      if (state === 'start') {
        // Başlangıç tanıtma olabilir mi? ("Ben Golden Age AI" ya da "Benim adım Golden Age AI")
        const maybe = INTRO_HEADS.find((h) => h.startsWith(head.slice(0, h.length)));
        if (maybe) {
          if (head.length < maybe.length) return ''; // henüz belli değil
          state = 'strip';
        } else {
          state = 'pass';
          return buf;
        }
      }
      // Tanıtma cümlelerini at; geriye en az 40 harf kaldıysa ve o da tanıtma başlangıcı değilse geç
      const rest = strip();
      // Yarım kalmış bir tanıtma cümlesi olabilir ("Ders, kod, matematik ve…"): biraz daha bekle
      const maybeIntro = /^\s*(Ben Golden|Bilgisayarında|İnternete bağlanmadan|Ders, |Açık kaynaklı|Sana (nasıl )?yardım)/i.test(rest);
      if (rest.length >= 40 && (!maybeIntro || rest.length > 250)) {
        state = 'pass';
        return rest;
      }
      return '';
    },
    // Cevap bitti: bekletilen kısmı ver. Cevap sadece tanıtmadan ibaretse olduğu gibi bırak.
    flush() {
      if (state === 'pass') return '';
      const rest = strip();
      state = 'pass';
      return rest.trim() ? rest : buf;
    },
  };
}

// --- Fotoğraf isteğini İngilizceye çevirme ---
// Fotoğraf modeli sadece İngilizce anlar. Kullanıcının isteğini sohbet modeli kısa bir İngilizce
// tarife çevirir. Örnekler küçük modelin ne istendiğini anlaması için (çalışma anında kullanılır,
// eğitim verisi değildir).
const TRANSLATE_SYSTEM = 'You convert a picture request into a short English description for an image generator. ' +
  'Translate to English if needed. Keep every detail the user asked for and add nothing new. ' +
  'Drop words like "draw", "make", "create", "please". At most 40 words. ' +
  'Reply with only the description: no quotes, no explanation.';
const TRANSLATE_EXAMPLES = [
  ['Bana bir kedi çiz', 'a cat'],
  ['karlı dağların önünde kırmızı bir araba resmi yap lütfen', 'a red car in front of snowy mountains'],
  ['uzayda astronot, çizgi film tarzında', 'an astronaut in space, cartoon style'],
  ['please draw a yellow submarine', 'a yellow submarine'],
];

// hints: [{ tr, en }] — sözlükten bulunan kelimeler (image-words.js); küçük model yanlış çevirmesin
function buildTranslateRequest(text, hints = []) {
  const messages = [{ role: 'system', content: TRANSLATE_SYSTEM }];
  for (const [q, a] of TRANSLATE_EXAMPLES) {
    messages.push({ role: 'user', content: q }, { role: 'assistant', content: a });
  }
  let content = String(text).slice(0, 500);
  if (hints.length) {
    content += `\n\n(Word meanings: ${hints.map((h) => `${h.tr} = ${h.en}`).join('; ')})`;
  }
  messages.push({ role: 'user', content });
  return {
    messages,
    stream: false,
    max_tokens: 90,
    temperature: 0.2,
    top_p: 0.9,
    chat_template_kwargs: { enable_thinking: false },
  };
}

// Modelin cevabını temizle: tırnak, "Description:" gibi önekler, düşünme etiketleri
function cleanTranslation(text) {
  const first = String(text)
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .split('\n').map((l) => l.trim()).find(Boolean) || '';
  return first
    .replace(/^(description|english|prompt)\s*:\s*/i, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
}

module.exports = {
  SYSTEM_PROMPT, isEnglishMessage, isChatMessage, MODEL_OPTIONS, CONTEXT_SIZE, buildRequest, buildWarmupRequest, isLooping, makeIntroFilter,
  buildTranslateRequest, cleanTranslation, isKnowledgeQuestion,
};
