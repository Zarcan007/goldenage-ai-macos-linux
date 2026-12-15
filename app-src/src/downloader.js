// Hugging Face'ten dosya indirme (sohbet ve fotoğraf modelleri ortak kullanır).
// - Yarıda kalırsa kaldığı yerden devam eder (.part dosyası).
// - Bittiğinde SHA-256 özeti Hugging Face'in verdiği özetle karşılaştırılır; tutmazsa dosya silinir.
// - Bağlantı koparsa kendiliğinden birkaç kez yeniden dener.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Dosyanın gerçek boyutunu ve özetini sorar (yönlendirmeyi takip etmeden: bilgi başlıklarda)
async function fileInfo({ repo, file }, signal) {
  const url = `https://huggingface.co/${repo}/resolve/main/${file}`;
  const head = await fetch(url, { method: 'HEAD', redirect: 'manual', signal });
  const sha = (head.headers.get('x-linked-etag') || '').replace(/"/g, '').toLowerCase();
  const size = Number(head.headers.get('x-linked-size')) || 0;
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error('Dosya bilgisi alınamadı, lütfen tekrar deneyin');
  return { url, sha, size };
}

// Tek dosya indirir. onBytes(completedBytes, totalBytes) ilerlemede çağrılır.
async function downloadOnce(src, dest, signal, onBytes) {
  const part = dest + '.part';
  const { url, sha: expectedSha, size: total } = await fileInfo(src, signal);

  // Daha önce yarım kalan kısmı özete ekle
  const hash = crypto.createHash('sha256');
  let have = 0;
  if (fs.existsSync(part)) {
    have = fs.statSync(part).size;
    if (total && have > total) { await fsp.rm(part); have = 0; }
    else {
      for await (const chunk of fs.createReadStream(part)) hash.update(chunk);
    }
  }

  if (!total || have < total) {
    const res = await fetch(url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal });
    if (!res.ok) throw new Error(`İndirme hatası: ${res.status}`);
    if (have && res.status !== 206) {
      // Sunucu kaldığı yerden devam etmeyi kabul etmedi: yarım dosyayı silip baştan dene
      await fsp.rm(part, { force: true });
      throw new Error('Kaldığı yerden devam edilemedi');
    }
    const out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
    let lastSent = 0;
    try {
      for await (const chunk of res.body) {
        hash.update(chunk);
        have += chunk.length;
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
        if (Date.now() - lastSent > 250) {
          lastSent = Date.now();
          onBytes(have, total);
        }
      }
    } finally {
      await new Promise((r) => out.end(r));
    }
    onBytes(have, total);
  }

  const actual = hash.digest('hex');
  if (actual !== expectedSha) {
    await fsp.rm(part, { force: true });
    throw Object.assign(new Error('İndirilen dosya bozuk çıktı, lütfen tekrar deneyin'), { permanent: true });
  }
  await fsp.rename(part, dest);
}

// Birden çok dosyayı sırayla indirir; ilerleme hepsinin toplamı üzerinden bildirilir.
// files: [{ repo, file, dest }]
// onProgress({ status, total, completed }) — durumlar arayüzdeki rapor ekranıyla aynı
async function downloadFiles(files, signal, onProgress) {
  const todo = files.filter((f) => !fs.existsSync(f.dest));
  if (!todo.length) return;
  for (const f of todo) await fsp.mkdir(path.dirname(f.dest), { recursive: true });
  onProgress({ status: 'pulling manifest', total: 0, completed: 0 });

  // Toplam boyutu baştan öğren: tek bir ilerleme çubuğu gösterebilelim
  const sizes = [];
  for (const f of todo) sizes.push((await withRetry(() => fileInfo(f, signal), signal, onProgress)).size);
  const total = sizes.reduce((a, b) => a + b, 0);

  let done = 0;
  for (let i = 0; i < todo.length; i++) {
    const f = todo[i];
    await withRetry(
      () => downloadOnce(f, f.dest, signal, (have) => onProgress({ status: 'downloading', total, completed: done + have })),
      signal, onProgress,
    );
    done += sizes[i];
  }
  onProgress({ status: 'verifying sha256 digest', total: 0, completed: 0 });
  onProgress({ status: 'success', total: 0, completed: 0 });
}

async function withRetry(fn, signal, onProgress) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      // Kullanıcı iptal ettiyse, dosya bozuksa veya çok denediysek vazgeç
      if (signal.aborted || err.permanent || attempt >= 8) throw err;
      onProgress({ status: 'retrying', total: 0, completed: 0 });
      await sleep(Math.min(2000 * attempt, 10000));
    }
  }
}

module.exports = { downloadFiles };
