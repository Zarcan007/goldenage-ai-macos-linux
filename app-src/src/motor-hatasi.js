// Motor (llama-server) açılamayınca: neden açılamadığı ve kullanıcının ne yapabileceği.
// Eskiden motor yazı yazmadan kapanınca "bilinmeyen hata" deniyordu (okuldaki bilgisayar, 2026-12-28).
const DOSYA = 'Motorun ihtiyaç duyduğu bir Windows dosyası bu bilgisayarda eksik ya da bozuk. Uygulamayı yeniden kurmayı dene; düzelmezse Ayarlar > Geri bildirim > Sorun bildir\'den yaz.';
const ENGEL = 'Windows ya da virüs programı motorun açılmasına izin vermedi. Bilgisayar okulunsa bir yetkiliye sor.';
const ISLEMCI = 'Motor bu bilgisayarın işlemcisinde çalışamadı. Ayarlar > Geri bildirim > Sorun bildir\'den yazarsan bakarız.';
const BELLEK = 'Bellek (RAM) yetmedi. Başka programları kapatıp yeniden dene ya da daha küçük bir model seç.';
const MODEL = 'Model dosyası bozuk ya da yarım inmiş görünüyor. Modeli silip yeniden indirmeyi dene.';
const GENEL = 'Başka programları kapatıp yeniden deneyebilir ya da daha küçük bir model seçebilirsin.';
const KODLAR = {
  0xc0000135: DOSYA, 0xc0000139: DOSYA, 0xc000007b: DOSYA, 0xc0000142: DOSYA, // dosya yok, eski, bozuk, başlatılamadı
  0xc0000022: ENGEL, 0xc0000428: ENGEL, // izin yok, imza reddedildi
  0xc000001d: ISLEMCI, // işlemci bu komutu bilmiyor
  0xc0000017: BELLEK, 0xc000012d: BELLEK,
};
const onalti = (kod) => (Number.isInteger(kod) ? `0x${(kod >>> 0).toString(16).toUpperCase()}` : '');

// kod: programın çıkış kodu, gunluk: hata yazıları, spawnKodu: hiç başlatılamadıysa (EACCES, EPERM, ENOENT…)
function motorOnerisi({ kod = null, gunluk = '', spawnKodu = '' } = {}) {
  if (/^(EACCES|EPERM|UNKNOWN)$/.test(spawnKodu)) return ENGEL;
  if (spawnKodu) return DOSYA;
  if (KODLAR[kod >>> 0] && Number.isInteger(kod)) return KODLAR[kod >>> 0];
  if (/(failed|unable) to allocate|out of memory|bad allocation|not enough memory|insufficient memory/i.test(gunluk)) return BELLEK;
  if (/invalid magic|corrupted|not within the file bounds|failed to read (magic|tensor|header)|unexpectedly reached end/i.test(gunluk)) return MODEL;
  return GENEL;
}
module.exports = { motorOnerisi, onalti, ONERI: { DOSYA, ENGEL, ISLEMCI, BELLEK, MODEL, GENEL } };
