// Uygulamadaki hataların kaydı (hata-kaydi.log). Sadece bu bilgisayarda durur; kullanıcı "Sorun bildir"e basıp
// göndermedikçe hiçbir yere gitmez. Sohbet yazılmaz; yollardaki kullanıcı adı silinir.
const fs = require('fs');
const os = require('os');
const path = require('path');
const EN_BUYUK = 200 * 1024;
let dosya = null;
let sonuncu = { metin: '', zaman: 0 };

const ozel = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function gizle(s, ev = os.homedir(), ad = os.userInfo().username) {
  let t = String(s ?? '');
  for (const y of [ev, ev.replace(/\\/g, '/'), encodeURI(ev.replace(/\\/g, '/'))]) t = t.replace(new RegExp(ozel(y), 'gi'), '<kullanıcı>');
  t = t.replace(/([\\/](?:Users|home)[\\/])[^\\/\s:"']+/gi, '$1<kullanıcı>');
  if (ad && ad.length > 2) t = t.replace(new RegExp(`(^|[^\\p{L}\\d])${ozel(ad)}(?=[^\\p{L}\\d]|$)`, 'giu'), '$1<kullanıcı>');
  return t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<e-posta>');
}
function bicimle(kaynak, hata) {
  // Motorun cevabı ve JSON hatası, işlenen metinden (sohbetten) parça taşıyabiliyor: o kısımlar atılır
  const mesaj = gizle(hata?.message ?? hata).replace(/\s+/g, ' ').replace(/(Motor hatası: \d+).*/, '$1')
    .replace(/Unexpected (token|non-whitespace|end|string|number).*JSON.*/i, 'JSON okunamadı').slice(0, 300);
  const yigin = gizle(hata?.stack || '').split('\n').filter((l) => /^\s*at /.test(l)).slice(0, 6).map((l) => `    ${l.trim().slice(0, 200)}`);
  return [`${kaynak}: ${mesaj}`, ...yigin].join('\n');
}
function kur(klasor) { dosya = path.join(klasor, 'hata-kaydi.log'); }
// Kayıt tutmak uygulamayı asla bozmamalı: her şey sessizce geçilir
function yaz(kaynak, hata, surum = '') {
  if (!dosya) return;
  try {
    const metin = bicimle(kaynak, hata);
    if (metin === sonuncu.metin && Date.now() - sonuncu.zaman < 60000) return; // aynı hata üst üste: dosya şişmesin
    sonuncu = { metin, zaman: Date.now() };
    let eski = '';
    try { if (fs.statSync(dosya).size > EN_BUYUK) eski = fs.readFileSync(dosya, 'utf8').slice(-EN_BUYUK / 2).replace(/^[^\n]*\n/, ''); } catch { /* dosya yok */ }
    if (eski) fs.writeFileSync(dosya, eski, 'utf8');
    fs.appendFileSync(dosya, `[${new Date().toISOString()}${surum && ` ${surum}`}] ${metin}\n`, 'utf8');
  } catch { /* disk dolu ya da izin yok */ }
}
// Son kayıtlar (en yenisi sonda), en fazla harf kadar; yarım satırla başlamaz
function son(harf = 2000) {
  try {
    const t = fs.readFileSync(dosya, 'utf8').trim();
    return t.length <= harf ? t : t.slice(-harf).replace(/^[^\n]*\n/, '');
  } catch { return ''; }
}
module.exports = { kur, yaz, son, gizle, bicimle };
