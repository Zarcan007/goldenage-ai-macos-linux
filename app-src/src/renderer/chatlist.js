// Sohbet listesi yardımcıları: sohbetin adı, konu simgesi, tarih grubu.
// Ad ilk gerçek sorudan çıkar: "Merhaba," "selam naber" gibi selamlaşmalar atlanır
// (Safa'nın listesinde bütün sohbetlerin adı "Merhaba," olmuştu).
(function (root) {
  const low = (s) => String(s || '').toLocaleLowerCase('tr');
  // Mesajın tamamı bu kelimelerden oluşuyorsa selamlaşmadır
  const GREETING = new Set(('merhaba merhabalar selam selamlar sa slm mrb meraba hey hi hello hola naber nbr napıyorsun napiyon nasılsın nasilsin iyi misin '
    + 'günaydın gunaydin iyi günler akşamlar geceler dostum kanka knk aga abi abla hocam ya bro canım tamam ok okey peki teşekkürler teşekkür ederim sağ ol sağol '
    + 'benim bir sorum var soru sorabilir miyim sorum yardım eder misin yardımcı olur musun bana').split(' '));
  const isGreeting = (text) => {
    const words = low(text).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    return words.length > 0 && words.length <= 8 && words.every((w) => GREETING.has(w));
  };

  const short = (text, max = 42) => {
    const t = String(text).replace(/\s+/g, ' ').trim();
    return t.length > max ? t.slice(0, max).replace(/\s+\S*$/, '') + '…' : t;
  };

  // Sohbetin adı: ilk selamlaşma olmayan mesaj; hepsi selamsa ilk mesaj
  function titleFor(messages) {
    const users = (messages || []).filter((m) => m.role === 'user' && String(m.content || '').trim());
    const real = users.find((m) => !isGreeting(m.content)) || users[0];
    return real ? short(real.content) : 'Yeni sohbet';
  }

  // Konu simgesi (sadece bir ipucu; yanlış çıkarsa zararı yok). Dönüş: icons.js simge adı (eskiden emoji).
  // Desenler Türkçe harfsiz yazıldı, metin de önce Türkçe harfsiz hâle getirilir (\b "ü, ş, ç" ile çalışmıyor).
  const FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
  const ascii = (s) => low(s).replace(/[çğıöşüâîû]/g, (c) => FOLD[c]);
  const TOPICS = [
    ['brush', (t, m) => m.mode === 'image'], // fotoğraf
    ['code', (t) => /\b(python|kod\w*|javascript|html|css|c\+\+|java|program\w*|algoritma|fonksiyon yaz|dongu|degisken|hata ayikla)/.test(t)], // kod
    ['ruler', (t) => /\b(turev\w*|integral\w*|denklem\w*|matematik\w*|fonksiyon\w*|limit|olasilik\w*|geometri\w*|ucgen\w*|karekok\w*|carp\w*|bol\w*|topla\w*|hesapla\w*|kesir\w*|asal)\b|\d+\s*[-+*/x^=]\s*\d+|[a-z]\^\d/.test(t)], // matematik
    ['lang', (t) => /\b(ingilizce\w*|ne demek|anlami|cevir\w*|kelime\w*|fiil\w*|v2|v3|grammar|tense|present|past|dil bilgisi|unlu uyumu)\b/.test(t)], // dil
    ['feather', (t) => /\b(hikaye\w*|siir\w*|masal\w*|kompozisyon\w*|deneme yaz|makale\w*|mektup\w*|paragraf\w*|ozetle\w*)/.test(t)], // yazı
    ['flask', (t) => /\b(fizik\w*|kimya\w*|biyoloji\w*|element\w*|hucre\w*|atom\w*|molekul\w*|kuvvet\w*|enerji\w*|fotosentez\w*|dna|gezegen\w*|uzay\w*)/.test(t)], // fen
    ['column', (t) => /\b(tarih\w*|savas\w*|osmanli\w*|padisah\w*|sultan\w*|imparator\w*|kac yilinda|cumhuriyet\w*|ataturk\w*|kimdir|kimdi)/.test(t)], // tarih
    ['globe', (t) => /\b(baskent\w*|nufus\w*|ulke\w*|sehir\w*|kita\w*|okyanus\w*|nehir\w*|dag|daglar\w*|cografya\w*|hava durumu|harita\w*)/.test(t)], // coğrafya
  ];
  function iconFor(messages) {
    const users = (messages || []).filter((m) => m.role === 'user' && !isGreeting(m.content));
    for (const m of users.slice(0, 3)) {
      const t = ascii(m.content);
      const hit = TOPICS.find(([, test]) => test(t, m));
      if (hit) return hit[0];
    }
    return 'chat'; // sohbet balonu
  }

  // Tarih grubu (en yeni sohbet en üstte)
  function groupOf(time, now = Date.now()) {
    const day = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const diff = Math.round((day(now) - day(time)) / 86400000);
    if (diff <= 0) return 'Bugün';
    if (diff === 1) return 'Dün';
    if (diff < 7) return 'Bu hafta';
    if (diff < 31) return 'Bu ay';
    return 'Daha eski';
  }

  const api = { isGreeting, titleFor, iconFor, groupOf, short };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.chatlist = api;
})(typeof window !== 'undefined' ? window : globalThis);
