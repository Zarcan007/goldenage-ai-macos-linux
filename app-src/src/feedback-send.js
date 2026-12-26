// 👍/👎 verilen cevabı geliştiriciye gönderme (sadece kullanıcı izin verirse).
// Alıcı: geliştiricinin Google Formu. Form adresi boşsa bu özellik uygulamada hiç görünmez.
// Gönderilen: soru, cevap, 👍/👎, model adı, uygulama sürümü. Sohbetin geri kalanı ve kimlik bilgisi gönderilmez.
const { checkChat, isFixedReply, withoutCrisisNote } = require('./chat-safety');
const { norm, NO_LOOKUP, PERSONAL_DATA } = require('./web-lookup');

// Formun kimliği (…/forms/d/e/KİMLİK/viewform) ve soruların numaraları (entry.123…)
const FORM = {
  id: '1FAIpQLSdCMPeqYkPXX4oh0cS9sfbBS1yqyqBC39qg5o4AIF2D0w94Ag',
  fields: { rating: 'entry.1439940347', question: 'entry.1602695023', answer: 'entry.1002012172', model: 'entry.2048886736', version: 'entry.1628829893' },
};

const MODES = ['sor', 'acik', 'kapali'];
const MAX = { question: 1000, answer: 3000, model: 40, version: 20 };

const formReady = (form = FORM) => /^[\w-]{20,}$/.test(form.id) && Object.values(form.fields).every((x) => /^entry\.\d+$/.test(x));

// Özel olabilecek mesajlar hiç gönderilmez, gönderilmesi de teklif edilmez:
// zor bir durum anlatanlar ve filtreye takılanlar, e-posta ya da telefon, ad ve adres söyleyenler.
const ABOUT_ME = /\b(adim|ismim|soyadim|adin|adresim|evim|okulum|telefonum|numaram|sifrem|tc kimlik\w*|kimlik numaram)\b/;
function canSend({ question, answer } = {}) {
  if (typeof question !== 'string' || typeof answer !== 'string' || !question.trim() || !answer.trim()) return false;
  if (checkChat(question) || isFixedReply(answer) || withoutCrisisNote(answer) !== answer) return false;
  return ![question, answer].some((x) => PERSONAL_DATA.test(x) || NO_LOOKUP.test(norm(x)))
    && !ABOUT_ME.test(norm(question));
}

function buildBody(item, form = FORM) {
  const body = new URLSearchParams();
  body.set(form.fields.rating, item.rating === 'up' ? '👍 İyi' : '👎 Kötü');
  for (const k of Object.keys(MAX)) body.set(form.fields[k], String(item[k] || '-').slice(0, MAX[k]));
  return body;
}

// Google, form kapalıyken ya da çöp kutusundayken de 200 döndürüyor (2026-12-25): "kaydedildi" sayfası mı diye bakılır.
// Yazıya değil sayfanın işaretlerine bakılır, çünkü yazı kullanıcının diline göre değişir.
const ONAY = /vHW8K|freebirdFormviewerViewResponseConfirmationMessage|usp=form_confirm/;
async function kaydedildi(r) {
  return !!r.ok && !/\/closedform/.test(r.url || '') && ONAY.test(await r.text());
}

// Sonuç: true = ulaştı. İnternet yoksa ya da form kapalıysa false; uygulama çalışmaya devam eder.
async function sendFeedback(item, { form = FORM, fetch: get = fetch, base = 'https://docs.google.com' } = {}) {
  if (!formReady(form) || !['up', 'down'].includes(item?.rating) || !canSend(item)) return false;
  try {
    const r = await get(`${base}/forms/d/e/${form.id}/formResponse`, {
      method: 'POST', body: buildBody(item, form), credentials: 'omit', signal: AbortSignal.timeout(10000),
    });
    return await kaydedildi(r);
  } catch { return false; }
}

// "Sorun bildir": aynı forma, sorunun başında [SORUN] yazarak gider (yeni form gerekmez).
// Kullanıcı ne gideceğini görür ve Gönder'e kendisi basar. yazi: kullanıcının anlattığı, ek: sistem bilgisi ve hata kaydı.
const kisiselMi = (t) => PERSONAL_DATA.test(String(t || ''));
async function sendProblem({ yazi, ek, model, version }, { form = FORM, fetch: get = fetch, base = 'https://docs.google.com' } = {}) {
  if (!formReady(form) || typeof yazi !== 'string' || yazi.trim().length < 5 || kisiselMi(yazi)) return false;
  try {
    const r = await get(`${base}/forms/d/e/${form.id}/formResponse`, {
      method: 'POST', body: buildBody({ rating: 'down', question: `[SORUN] ${yazi.trim()}`, answer: ek, model, version }, form), credentials: 'omit', signal: AbortSignal.timeout(10000),
    });
    return await kaydedildi(r);
  } catch { return false; }
}

module.exports = { sendProblem, kisiselMi, FORM, MODES, formReady, canSend, buildBody, sendFeedback };
