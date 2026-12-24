// Mesajın dilini anlar (Türkçe / İngilizce). Sohbet ayarları ve güvenlik filtresi birlikte kullanır.

// Mesajın kendisi İngilizce mi? ("Can nerede", "is bulmak istiyorum" ya da "'The book' ne demek" Türkçedir)
const EN_WORDS = /^(the|a|an|is|are|was|were|am|i|you|your|my|me|we|he|she|it|they|what|who|when|where|why|how|which|do|does|did|can|could|would|should|will|to|of|in|on|for|with|and|or|not|this|that|have|has|tell|write|give|explain|please|hello|hi|hey|thanks|about|today|let|whats|im|dont|cant|so|up|bored|if|be|been|being|by|from|at|as|there|their|his|her|him|our|us|u|ur|pls|eng|english|love|like|really|get|know|myself|want|help|need|because|every|kill|hurt|s|m|re|t)$/;
const TR_WORDS = /^(ne|nedir|demek|mi|mu|nasil|bir|bi|bu|su|ve|ile|icin|cevir|ingilizce\w*|turkce\w*|yaz|dogru|anlami|kelimesi\w*|cumlesi\w*|hangi|neden|nerede|kim|var|yok|ben|sen|bana|sana|cok|istiyorum|yap|coz|kac|olur|olan|gibi|ama|kanka|ya|da|de)$/;
// Tek kelimesiyle bile İngilizce olduğu belli olan kısa kalıplar ("messi or ronaldo?", "Solve 3x + 5 = 20")
const EN_SHORT = /^(\w+ or \w+|(solve|calculate|simplify|factor|translate|summarize)\b.*)$/;
// Türkçe klavyeyle yazılan İngilizcede "I" yerine "ı" çıkar ("do ı really need"): Safa'nın denemesinde bu mesajlar
// Türkçe sayılıp Türkçe cevap aldı (2026-12-21). Tek yabancı harf ı/İ ise ve kelimelerin çoğu İngilizceyse İngilizcedir.
function isEnglishMessage(raw) {
  let text = String(raw);
  if (/[çğşöüÇĞŞÖÜ]/.test(text)) return false;
  const dotless = /[ıİ]/.test(text);
  if (dotless) text = text.replace(/ı/g, 'i').replace(/İ/g, 'I');
  const w = text.toLowerCase().match(/[a-z]+/g) || [];
  if (w.some((x) => TR_WORDS.test(x))) return false;
  if (dotless) return w.filter((x) => EN_WORDS.test(x)).length / Math.max(3, w.length) >= 0.4;
  if (EN_SHORT.test(w.join(' '))) return true;
  const en = w.filter((x) => EN_WORDS.test(x)).length;
  return en >= 1 && (en >= 2 || w.length === 1) && en / w.length >= 0.3 && !/^(can|is|a|i|on|do|s|m|t|re|an|in|to)$/.test(w.join(' '));
}

// Sohbet İngilizce sürüyorsa "ok", "yes", "lol" gibi tek başına dili belli olmayan kısa mesajlar da İngilizcedir
const EN_NEUTRAL = /^(ok|okay|yes|yeah|yep|no|nope|sure|cool|nice|lol|haha\w*|wow|great|maybe|bro)( (ok|okay|yes|yeah|no|bro|lol|cool|nice|sure))?$/;
function isEnglishChat(messages) {
  const users = messages.filter((m) => m.role === 'user').map((m) => String(m.content || ''));
  const last = users.at(-1) || '';
  if (isEnglishMessage(last)) return true;
  return users.length > 1 && EN_NEUTRAL.test(last.toLowerCase().replace(/[^a-z ]/g, '').trim()) && isEnglishMessage(users.at(-2));
}

module.exports = { isEnglishMessage, isEnglishChat };
