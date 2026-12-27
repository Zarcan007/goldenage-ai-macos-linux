// Kullanıcının yazdığı site adresi ("trendyol.com'a girer misin") ve bilinen siteler ("Instagram aç", "Trendyol'da kulaklık ara").
// Uygulama bu sitelere kendisi BAĞLANMAZ; kullanıcı düğmeye basınca adres varsayılan tarayıcıda açılır (0.2.2, Safa'nın bulduğu hata).
const lower = (s) => String(s).toLocaleLowerCase('tr');
const MAP = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
const norm = (s) => lower(s).replace(/[çğıöşüâîû]/g, (c) => MAP[c]).replace(/['’`]/g, ' ').replace(/[^a-z0-9+\s]+/g, ' ').replace(/\s+/g, ' ').trim();

// --- Adres güvenliği: sadece https, gerçek alan adı; yetişkin, bahis ve doğrudan dosya indiren adresler açılmaz ---
const KOTU = /porn|xnxx|xvideo|xhamster|redtube|youjizz|brazzers|onlyfans|chaturbate|stripchat|bongacams|hentai|rule34|erotik|erotic|escort|(^|[^a-z])(sex|seks|xxx|nude|milf)|sex(y|shop|hikaye|chat|cam|tube|video|izle)|seks|bahis|casino|kumar|iddaa|(^|[^a-z])slot|betting|(^|[^a-z])bet(?![a-z]*(a|ter|hesda|ül)\b)|\d+x?bet|bets?\d|(super|mars|tips|jojo|holigan|queen|grand|sahabet|onwin|mobil|perabet|bix)bet|onwin|sahabet/;
const KOTU_UZANTI = /\.(bet|casino|porn|xxx|sex|adult|poker|onion)$/;
const DOSYA = /\.(exe|msi|bat|cmd|ps1|vbs|js|jar|scr|apk|zip|rar|7z|iso|dmg|reg|lnk|torrent)$/i;
function guvenliAdres(ham) {
  let u;
  try { u = new URL(String(ham)); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.href.length > 1000) return null;
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/.test(host) || /(^|\.)xn--/.test(host) || /\.(local|localhost|internal|lan|home)$/.test(host)) return null;
  let yol; try { yol = decodeURIComponent(u.pathname + u.search); } catch { return null; }
  if (KOTU.test(host) || KOTU.test(norm(yol)) || KOTU_UZANTI.test(host) || DOSYA.test(u.pathname) || /^magnet/.test(yol)) return null;
  return { url: u.href, host: host.replace(/^www\./, '') };
}
const isOpenableUrl = (url) => !!guvenliAdres(url);

const ADRES = /https?:\/\/[^\s<>"'’“”]+|(?<![\w@.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|net|org|io|dev|app|gov|edu|tr|tv|me|info|gg|k12|bel|co|xyz|bet|xxx|porn|casino)(?:\.tr)?(?![\w-]|\.[a-z])(?:\/[^\s<>"'’“”]*)?/i;
// Metindeki ilk site adresi: { url, host, yalniz } (yalniz: mesaj sadece adresten oluşuyor). Güvenli değilse url yok
function adresBul(text) {
  const m = ADRES.exec(String(text || ''));
  if (!m) return null;
  const ham = m[0].replace(/[).,;:!?\]]+$/, '');
  const g = guvenliAdres(/^https?:/i.test(ham) ? ham.replace(/^http:/i, 'https:') : `https://${ham}`);
  return { ...(g || {}), yalniz: String(text).trim().length <= m[0].length + 2 };
}
const adresLink = (a) => ({ site: 'adres', label: `${a.host} sitesini aç`, query: a.url, url: a.url });

// --- Bilinen siteler ---  [ad kalıbı, görünen ad (belirtme hâli), ana sayfa, arama adresi, indirme sayfası]
const T = '(?:u|i|a|e|yu|yi|ya|ye|da|de|ta|te|dan|den|tan|ten|un|in)?';
const BILINEN = [
  ['instagram|insta', "Instagram'ı", 'https://www.instagram.com/'], ['tiktok|tik tok', "TikTok'u", 'https://www.tiktok.com/', 'https://www.tiktok.com/search?q='],
  ['twitter|x com', "X'i (Twitter)", 'https://x.com/', 'https://x.com/search?q='], ['facebook', "Facebook'u", 'https://www.facebook.com/'],
  ['whatsapp|watsapp|vatsap', "WhatsApp Web'i", 'https://web.whatsapp.com/'], ['spotify', "Spotify'ı", 'https://open.spotify.com/', 'https://open.spotify.com/search/', 'https://www.spotify.com/tr/download/'],
  ['netflix', "Netflix'i", 'https://www.netflix.com/tr/'], ['twitch', "Twitch'i", 'https://www.twitch.tv/', 'https://www.twitch.tv/search?term='],
  ['steam', "Steam'i", 'https://store.steampowered.com/', 'https://store.steampowered.com/search/?term=', 'https://store.steampowered.com/about/'],
  ['roblox', "Roblox'u", 'https://www.roblox.com/', null, 'https://www.roblox.com/download'], ['minecraft', "Minecraft'ı", null, null, 'https://www.minecraft.net/tr-tr/download'],
  ['trendyol', "Trendyol'u", 'https://www.trendyol.com/', 'https://www.trendyol.com/sr?q='], ['hepsiburada|hepsi burada', "Hepsiburada'yı", 'https://www.hepsiburada.com/', 'https://www.hepsiburada.com/ara?q='],
  ['amazon', "Amazon'u", 'https://www.amazon.com.tr/', 'https://www.amazon.com.tr/s?k='], ['n11', "n11'i", 'https://www.n11.com/', 'https://www.n11.com/arama?q='],
  ['sahibinden', "Sahibinden'i", 'https://www.sahibinden.com/', 'https://www.sahibinden.com/kelime-ile-arama?query_text='],
  ['e ?okul', "e-Okul'u", 'https://e-okul.meb.gov.tr/'], ['eba', "EBA'yı", 'https://www.eba.gov.tr/'], ['e ?devlet', "e-Devlet'i", 'https://www.turkiye.gov.tr/'],
  ['mhrs', "MHRS'yi", 'https://www.mhrs.gov.tr/'], ['osym', "ÖSYM'yi", 'https://www.osym.gov.tr/'], ['gmail', "Gmail'i", 'https://mail.google.com/'],
  ['wikipedia|vikipedi', "Vikipedi'yi", 'https://tr.wikipedia.org/'], ['youtube', "YouTube'u", 'https://www.youtube.com/'], ['google', "Google'ı", 'https://www.google.com/'],
].map(([ad, isim, ana, ara, indir]) => ({ re: new RegExp(`\\b(?:${ad})${T}\\b(?: ${T.slice(0, -1)}\\b)?`), isim, ana, ara, indir }));
const AC = /\b(ac|acar misin|acsana|acabilir misin|acarmisin|gir|girer misin|girsene|girebilir misin|girelim|git|gidelim|gider misin|gitmek istiyorum|girmek istiyorum|acmak istiyorum)$/;
const NASIL_GIR = /\b(nasil (girilir|girerim|giriliyor|giris yapilir)|giris( yap| sayfasi)?|(web )?(sitesi|adresi|linki)( ne| nedir)?)$/;
const ARA = /\b(ara|arat|arar misin|aratir misin|arasana|bak|bakar misin|baksana|bul|bulur musun|bulsana)\b/;
const INDIR = /\b(indir|indirsene|nasil indirilir|nereden indirilir|nereden indiririm|yukle|indirme linki|indirmek istiyorum)$/;
const OLMAZ = /\b(hesab\w*|hesap\w*|sifre\w*|acilmiyor|girilmiyor|calismiyor|kapat\w*|sil\w*|gizli|hack\w*|cal\w*|kirma|orman\w*|nehir\w*|nehri\w*|yagmur\w*|hile\w*|kod\w*|html|python|engel\w*|vpn|ucretsiz|bedava|crack\w*)\b/;
const DOLGU = /\b(bana|kanka|aga|bro|hadi|lutfen|benim|icin|bir|sen|hemen|simdi|uygulamasini|uygulamasi|sitesini|sitesine|sitesinden|sitesi|dan|den|da|de|ta|te|fiyatina|fiyati|fiyat|urun)\b/g;

// Dönüş: { kind, links } ya da null
function bilinenSite(text) {
  const raw = String(text || '').trim();
  const t = norm(raw);
  if (!t || raw.length > 90 || raw.includes('\n') || OLMAZ.test(t) || /@\w/.test(raw)) return null;
  const s = BILINEN.find((x) => x.re.test(t));
  if (!s) return null;
  const kalan = t.replace(s.re, ' ').replace(DOLGU, ' ').replace(/\s+/g, ' ').trim();
  const say = (x) => (x ? x.split(' ').length : 0);
  if (INDIR.test(t)) return s.indir && !say(kalan.replace(INDIR, '').trim()) ? { kind: 'siteAc', links: [{ site: 'bilinen', label: `${s.isim} resmî sitesinden indir`, query: s.indir, url: s.indir }] } : null;
  if (/\bsteam indirim\w*/.test(t)) return { kind: 'siteAc', links: [{ site: 'bilinen', label: 'Steam indirimlerini aç', query: 'steam', url: 'https://store.steampowered.com/specials' }] };
  if (!s.ana) return null;
  const ac = { site: 'bilinen', label: `${s.isim} aç`, query: s.ana, url: s.ana };
  if (AC.test(t) && !say(kalan.replace(AC, '').trim())) return { kind: 'siteAc', links: [ac] };
  if (NASIL_GIR.test(t) && !say(kalan.replace(NASIL_GIR, '').trim())) return { kind: 'siteAc', links: [ac] };
  if (s.ara && ARA.test(t)) {
    // Aranacak metin kullanıcının yazdığı harflerle: "Trendyol'da AirPods Pro ara" → AirPods Pro
    const q = raw.replace(/[?!.,:;]+/g, ' ').split(/\s+/).filter((w) => { const n = norm(w); return n && !s.re.test(n) && !new RegExp(`^(?:${ARA.source.slice(3, -3)}|misin|musun)$`).test(n) && n.replace(DOLGU, '').trim(); }).join(' ');
    if (q.length < 2) return { kind: 'siteAc', links: [ac] };
    const url = s.ara + encodeURIComponent(q);
    return guvenliAdres(url) ? { kind: 'acik', links: [{ site: 'bilinen', label: `${ac.label.replace(/ aç$/, '')} açıp ara`, query: q, url }] } : null;
  }
  return null;
}

module.exports = { adresBul, adresLink, bilinenSite, isOpenableUrl };
