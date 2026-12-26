// "Kullanıcı tam olarak neyi öğrenmek istiyor?" Aramadan önce modele sorulur (Safa'nın fikri, 2026-12-21).
// Eskiden konu kelime listeleriyle ayıklanıyordu; günlük dille yazılmış uzun mesajda mesajın neredeyse tamamı Vikipedi'de aranıyordu.
// Kısa ve net sorularda ("Malazgirt Savaşı ne zaman oldu") eski, anında çalışan yol kullanılır.
const { norm, overlaps, planLookup, bestPassages, SOURCES, NO_LOOKUP, PERSONAL_DATA } = require('./web-lookup');
const { bilgiCevap } = require('./bilgi');
const { modelFamily } = require('./models-catalog');

const SYSTEM = 'Kullanıcının son mesajına cevap vermek için ansiklopedide hangi sayfaya bakılacağını bul. '
  + 'Sadece o sayfanın adını yaz: bir kişi, yer, film, oyun, olay ya da kavram adı. Cümle kurma, soruyu cevaplama. '
  + 'Mesajda anlatılan günlük olayları, kişileri ve duyguları atla. Son mesaj önceki bir konuya bağlıysa o konunun adını yaz. '
  + 'Kullanıcı ansiklopedide bulunacak bir bilgi istemiyorsa (sohbet, dert, fikir, yazı ya da kod isteği) YOK yaz.';
const ORNEK = [
  ['Kuzenimle dün akşam konuşuyorduk da o bana Everest dedi ben başka bir şey dedim, dünyanın en yüksek dağı kaç metreydi ya', 'Everest Dağı'],
  ['Bugün çok yoruldum ya, hoca bir sürü ödev verdi hiç bitmeyecek gibi', 'YOK'],
  ['Önceki mesaj: Titanik filmini izledik çok güzeldi\nSon mesaj: peki yönetmeni kimdi onun', 'Titanik (film)'],
  ['Ablamla iddiaya girdik, telefonu ilk bulan kişi kimdi sence hangimiz haklıyız', 'Telefon'],
  ['Arkadaşıma doğum günü için güzel bir mesaj yazar mısın', 'YOK'],
].flatMap(([u, a]) => [{ role: 'user', content: u }, { role: 'assistant', content: a }]);

// messages: sohbetin son hâli. Sadece kullanıcının son iki mesajı verilir (kısa istek = hızlı cevap)
function buildTopicRequest(messages) {
  const users = messages.filter((m) => m.role === 'user').map((m) => String(m.content || '').replace(/\s+/g, ' ').trim());
  const last = users.at(-1) || '';
  const prev = users.at(-2);
  return {
    messages: [{ role: 'system', content: SYSTEM }, ...ORNEK, { role: 'user', content: prev ? `Önceki mesaj: ${prev.slice(0, 250)}\nSon mesaj: ${last.slice(0, 500)}` : last.slice(0, 500) }],
    stream: false, max_tokens: 20, temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
    cache_prompt: true,
  };
}

// Dönüş: aranacak ad; '' = aranacak bir şey yok; null = model işe yarar bir şey yazmadı (eski yol kullanılır)
function parseTopic(raw) {
  const s = String(raw || '').split('\n')[0].replace(/^(sayfa( adı)?|konu|cevap)\s*:\s*/i, '').replace(/["“”*`]/g, '').replace(/[.!?]+$/, '').trim();
  if (/^yok\b/i.test(s)) return '';
  if (!s || s.length > 60 || s.split(/\s+/).length > 7 || norm(s).length < 2) return null;
  return s;
}

// --- Ne zaman sorulur? Karar kodda: model dertleşme mesajında bile bir "konu" buluyordu (ölçüm: 8 mesajın 6'sı) ---
// Mesajın bir cümlesi bilgi sormalı, o cümle kullanıcıyla ya da botla ilgili olmamalı.
const ASK = /\b(kim\w*|kac\w*|hangi\w*|ney(den|e|i|le)|ne zaman|nerede\w*|neresi\w*|nedir|neydi|neymis|ne demek|neden|niye|nicin|nasil (ol|kurul|calis|yap[ıi]l|ortaya|cik|bit)\w*|ne (yapiyor|ise yar\w*|anlatiyor|oldu|olmus)|ne oldugunu|anlat\w*|konusu\w*|bilgi ver|hakkinda)\b/;
const PERSONAL = /\b(ben|bana gore|benim|beni|bende|sen|senin|seni|sence|bence|hangimiz|yapmali\w*|yapayim|napayim|yapsam|yapacagim\w*|edeyim|alayim|alsam|izin|sevgilim\w*|askim|canim)\b|\w{2,}(iyorsun|uyorsun|misin|musun|meliyim|maliyim|acagimi|ecegimi)\b/;
const REQUEST = /\b(hikaye\w*|siir\w*|kompozisyon\w*|mektup\w*|masal\w*|fikra\w*|kod\w*|python\w*|javascript\w*|html|fonksiyon\w*|program\w*|cevir\w*|ozetle\w*|duzelt\w*|hesapla\w*|coz(er)?|oner\w*|tavsiye\w*|sakinles\w*|(?<!(gecen|bu|her|gelecek) )yaz|yazar mi\w*|yazsana)\b/;
const POLITE = /\b(bana |bize )?(\w+ )?(anlatir|soyler|aciklar|verir|biliyor|hatirliyor|soyleyebilir|anlatabilir) (misin|musun)\b/g;
// Hayali, şakalı ya da öğüt isteyen sorular: cevabı ansiklopedide yok ("hangi hayvanı seçerdin", "nereden başlamalı")
const IMAGINE = /\b\w+(sayd[iı]|seyd[iı]|sald[iı]|seld[iı])\w*\b|\b\w+(ard[iı]n|erd[iı]n|urdun|irdin|irdiniz|urdunuz)\b|\b(uydur\w*|hayali|hayal et\w*|tahmin et\w*|sakaci\w*|bulmaca\w*|tarif\w*|pratik|kolayca|evde|baslamali|baslayabilir\w*|yeni baslayan\w*|kontrol ed\w*|basar\w*im|acabilirim|yapabilir\w*|yapsa\w*|onemli\w*|alternatif\w*)\b/;
const CURIOUS = /\b(ben de |bende )?(cok )?merak (ettim|ediyorum|ettik|ediyoruz)( da)?\b/g;
function askingPart(text) {
  const parts = String(text).split(/[.?!\n]+|,\s+/).map((x) => x.trim()).filter(Boolean);
  const ok = parts.filter((x) => { const t = norm(x).replace(POLITE, ' anlat ').replace(CURIOUS, ' '); return ASK.test(t) && !PERSONAL.test(t); });
  return ok.join(', ');
}
// Cümle seçerken aranmayacak dolgu kelimeler ("bu adam", "acaba", "tam olarak")
const FILLER = /(?<!\p{L})(acaba|ya|yaa|ki|bi|şu|bu|onu|onun|onlar|onların|bunu|bunun|bunlar|bunların|adam|kişi|tam olarak|sence|peki|kısaca|basitçe|biliyor (musun|mısın)|söyler misin|anlatsana|anlatır mısın|merak ettim|ben de)(?!\p{L})/giu;
// Günlük fiilleri ansiklopedinin kullandığı köke çevirir: "kim kurmuş" ↔ "kuruldu", "nasıl oluşuyor" ↔ "oluşur", "yapan adam" ↔ "geliştiren"
const ES_KOK = [[/\bkur(mus|du|ulmus|uldu|an|ucusu)\w*/g, 'kurul kurucu'], [/\bolus\w*/g, 'olus'], [/\byok ol\w*/g, 'yok olus'], [/\b(niye|neden|nicin)\b/g, 'neden sebep'],
  [/\b(oyunu|uygulamayi|programi) yap(an|ti|mis)\w*/g, 'gelistir tasarla yarat'], [/\bcikmis\b/g, 'cik'], [/\balmis\b/g, 'al'], [/\byasamis\b/g, 'yasa'], [/\bsavasmis\b/g, 'savas arasinda']];
const kokler = (soru) => ES_KOK.reduce((t, [a, b]) => t.replace(a, b), norm(soru.replace(FILLER, ' '))).replace(/\s+/g, ' ').trim();
// Dönüş: modele konu sorulacaksa soru cümlesi, yoksa ''. Yalnızca Gemma: Qwen 1.7B konuyu 22 mesajın 10'unda bulabildi.
function needsTopic(messages, model) {
  const text = String(messages.at(-1)?.content || '').trim();
  const t = norm(text);
  if (modelFamily(model) !== 'gemma' || !t || text.length > 500 || text.includes('```') || NO_LOOKUP.test(t) || PERSONAL_DATA.test(text) || REQUEST.test(t) || IMAGINE.test(t)) return '';
  if (/\bingilizce\w*/.test(t) && /\w(iyorsun|uyorsun|iyosun|uyosun|misin|musun)\b/.test(t)) return ''; // yapay zekânın kendi İngilizcesi soruluyor
  const plan = planLookup(messages);
  if (plan && (plan.film || plan.kind !== 'viki' || plan.page)) return '';
  const users = messages.filter((m) => m.role === 'user').length;
  const follow = users > 1 && text.length < 70 && (/^(peki|ya|ee|bir de)\b/.test(t) || (plan && !/\p{Lu}/u.test(text.slice(1))));
  if (text.length <= 60 && !follow && !(plan && plan.query.split(/\s+/).length > 3)) return '';
  return askingPart(text);
}

// Bulunan ad gerçekten konuşulmuş mu? (model "Avengers Doomsday" yerine "Avengers: Endgame", "yönetmeni kim" için "Nolan" yazdı)
function groundedTopic(topic, messages) {
  const text = messages.filter((m) => m.role === 'user').slice(-2).map((m) => m.content).join(' ');
  const words = norm(topic.replace(/\((film|dizi|oyun|roman|kitap)[^)]*\)/gi, '')).split(' ').filter((w) => w.length > 1);
  return words.length > 0 && words.filter((w) => overlaps(w, text)).length / words.length >= 0.7;
}

// Konuyu bulur. complete(body) → modelin yazısı. Dönüş: { konu, soru, plan } ya da null (eski yol çalışır)
async function findTopic(messages, model, complete) {
  const soru = needsTopic(messages, model);
  if (!soru) return null;
  let raw = '';
  try { raw = await complete(buildTopicRequest(messages)); } catch { return null; }
  const topic = parseTopic(raw);
  if (!topic || NO_LOOKUP.test(norm(topic)) || !groundedTopic(topic, messages)) return null;
  const film = /\((film|dizi)[^)]*\)/i.test(topic) || /\b(film|dizi)\w*\b/.test(norm(soru));
  const konu = topic.replace(/\s*\([^)]*\)/g, '').trim();
  return { konu, soru, plan: { source: 'vikipedi', sourceName: SOURCES.vikipedi.name, kind: 'viki', query: konu, question: `${konu} ${kokler(soru)}`, host: 'tr.wikipedia.org', topic: true, asked: soru, ...(film && { film: true }) } };
}

// Konu bilgi paketinde varsa soruyla ilgili cümleleri (internetsiz). Paket başka bir konuyu getirdiyse null.
function packForTopic({ konu, soru }) {
  const b = bilgiCevap(`${konu} nedir`);
  const m = b?.madde;
  if (!m?.bolumler || !m.baslik || !norm(konu).split(' ').every((w) => overlaps(w, m.baslik))) return null;
  const extract = m.bolumler.map((x) => (x.paragraflar || []).join('\n')).join('\n');
  const { text, weak } = bestPassages([{ title: m.baslik, extract }], `${konu} ${kokler(soru)}`, 1600);
  return !text || weak ? null : { context: text, asked: soru, offline: true, sources: b.web?.sources || [], note: b.web?.note || '' };
}

// "Kendi Türkiye paketinden baksana", "Peki Vikipedi'den bakamaz mısın?", "Neden siteden bakmıyorsun da uyduruyorsun?":
// konu önceki sorudadır. Model "paketim yok, internete bakamam" diyordu (Safa'nın sesli denemesi, 2026-12-22).
// Dönüş: { question, web } ya da null. web: özellikle internet/Vikipedi istendi
const SOURCE_ASK_EN = /^(please |pls |can you |could you |just )*(have a look|take a look|look|search|check|look it up|google)( it| that)?( (on|at|in|from))?( the)? (internet|web|online|wikipedia|google|it)( please| pls)?$/;
const SOURCE_ASK = /\b(paket\w*|vikipedi\w*|wikipedi\w*|internet\w*|google\w*|site\w*|kaynak\w*)\b.{0,30}\b(bak\w*|ara|arasana|arar|arat\w*|arastir\w*|kontrol)\b/;
const SOURCE_WORDS = /^(paket\w*|vikipedi\w*|wikipedi\w*|internet\w*|google\w*|site\w*|kaynak\w*|bak\w*|ara\w*|kontrol|et|eder|etsene|misin|musun|mi|mu|sin|kendi|kendin\w*|turkiye|bilgi|oyun|sen|senin|ben|bana|bunlar\w*|bunu\w*|buna|bu|su|onu|ona|onlar\w*|orada\w*|boyle|oyle|tahmin\w*|yurut\w*|urut\w*|uydur\w*|yerine|neden|niye|niçin|nicin|ne|da|de|den|dan|ten|tan|nin|ki|ya|peki|dostum|kanka|abi|hadi|tamam|hayir|o|zaman|bir|kere|daha|tekrar|simdi|once|git|gir|lutfen|olarak|dogru|cevap\w*|soru\w*|az|onceki)$/;
function sourceFollow(messages) {
  const { isKnowledgeQuestion } = require('./chat-settings');
  const { turkiyeCevap } = require('./turkiye');
  const { siteSearch } = require('./site-search');
  let text = String(messages.at(-1)?.content || '').trim();
  // "No, he plays for Real Madrid, pls have a look on internet": düzeltme + istek; istek kısmına bakılır
  if (text.length <= 160 && /^(no|nope|wrong|hayir|yanlis)\b/.test(norm(text))) text = text.split(/[,.;!?]+/).filter((x) => x.trim()).at(-1)?.trim() || text;
  const t = norm(text);
  if (text.length > 110 || (!SOURCE_ASK.test(t) && !SOURCE_ASK_EN.test(t)) || NO_LOOKUP.test(t) || PERSONAL_DATA.test(text) || !SOURCE_ASK_EN.test(t) && t.split(' ').filter((w) => !SOURCE_WORDS.test(w)).length > 1) return null;
  for (let i = messages.length - 2, kac = 0; i >= 0 && kac < 4; i--) {
    if (messages[i].role !== 'user') continue;
    kac++;
    const q = String(messages[i].content || '').trim();
    const n = norm(q);
    if (!q || q.length > 220 || SOURCE_ASK.test(n) || SOURCE_ASK_EN.test(n) || NO_LOOKUP.test(n) || PERSONAL_DATA.test(q)) continue;
    const plan = planLookup(messages.slice(0, i + 1)); // öncesiyle birlikte: "yarın nasıl?" sorusunun şehri kaybolmasın
    if (!plan && !turkiyeCevap(q) && !isKnowledgeQuestion(q) && !siteSearch(q)) continue;
    return { question: q, history: messages.slice(0, i), web: !!plan && !/\bpaket/.test(t) };
  }
  return null;
}

module.exports = { sourceFollow, buildTopicRequest, parseTopic, needsTopic, groundedTopic, findTopic, packForTopic };
