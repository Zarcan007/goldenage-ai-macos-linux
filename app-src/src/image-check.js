// Üretilen fotoğrafın uygunluk kontrolü (ikinci güvenlik katmanı).
//
// İstek filtresi masum görünen isteklerden çıkan uygunsuz fotoğrafı yakalayamaz ("denizkızı" gibi).
// Bu yüzden her fotoğraf, kullanıcıya gösterilmeden önce küçük bir görüntü sınıflandırıcıdan geçer:
//   AdamCodd/vit-base-nsfw-detector (Apache 2.0) — fotoğrafa "uygun" / "uygunsuz" olasılığı verir.
// Uygunsuz çıkan fotoğraf silinir ve hiç gösterilmez. Tamamen bilgisayarda çalışır.
//
// Not: Bu dosya Electron'a bağlı değildir; fotoğrafı piksel dizisi olarak alır
// (main.js, Electron'un nativeImage aracıyla PNG'yi açıp boyutlandırır).
const fs = require('fs');

const SIZE = 384;          // modelin beklediği boyut (384×384)
// Bu eşiğin üstü uygunsuz sayılır. Çocuklar kullandığı için düşük tutuldu:
// yanlışlıkla reddedilen masum bir fotoğraf, gösterilen uygunsuz bir fotoğraftan çok daha iyidir.
const NSFW_THRESHOLD = 0.35;

let ort = null;
let session = null;
let sessionPath = null;

async function getSession(modelPath) {
  if (session && sessionPath === modelPath) return session;
  if (!fs.existsSync(modelPath)) throw new Error('Fotoğraf kontrol modeli bulunamadı');
  ort ||= require('onnxruntime-node');
  session = await ort.InferenceSession.create(modelPath, { intraOpNumThreads: 2, graphOptimizationLevel: 'all' });
  sessionPath = modelPath;
  return session;
}

// bgra: 384×384 fotoğrafın BGRA piksel dizisi (nativeImage.toBitmap() böyle verir)
// Dönüş: { nsfw: 0..1, ok: boolean }
async function checkImage(modelPath, bgra) {
  if (bgra.length !== SIZE * SIZE * 4) throw new Error('Fotoğraf boyutu beklenmedik');
  const s = await getSession(modelPath);

  // Model girişi: [1, 3, 384, 384], renkler (x/255 - 0.5) / 0.5 → [-1, 1]
  const plane = SIZE * SIZE;
  const data = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const b = bgra[i * 4];
    const g = bgra[i * 4 + 1];
    const r = bgra[i * 4 + 2];
    data[i] = r / 127.5 - 1;
    data[plane + i] = g / 127.5 - 1;
    data[2 * plane + i] = b / 127.5 - 1;
  }
  const input = new ort.Tensor('float32', data, [1, 3, SIZE, SIZE]);
  const out = await s.run({ [s.inputNames[0]]: input });
  const logits = out[s.outputNames[0]].data; // [sfw, nsfw]
  const m = Math.max(logits[0], logits[1]);
  const e0 = Math.exp(logits[0] - m);
  const e1 = Math.exp(logits[1] - m);
  const nsfw = e1 / (e0 + e1);
  return { nsfw, ok: nsfw < NSFW_THRESHOLD };
}

// Fotoğraf boş mu (tek renk, ör. simsiyah)? Bazı ekran kartı sürücüleri hata vermeden boş fotoğraf
// üretebiliyor; o zaman fotoğraf işlemciyle yeniden çizilir.
function looksBlank(bgra) {
  let sum = 0;
  let sq = 0;
  let n = 0;
  for (let i = 0; i < bgra.length; i += 4 * 7) { // her 7. piksel yeterli
    const y = 0.114 * bgra[i] + 0.587 * bgra[i + 1] + 0.299 * bgra[i + 2];
    sum += y;
    sq += y * y;
    n++;
  }
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sq / n - mean * mean));
  return std < 4;
}

module.exports = { checkImage, looksBlank, CHECK_SIZE: SIZE, NSFW_THRESHOLD };
