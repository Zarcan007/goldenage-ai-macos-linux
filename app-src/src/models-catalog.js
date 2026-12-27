// Hangi bilgisayara hangi modelin uygun olduğunu belirleyen katalog ve kurallar.
// Gemma 4 ve Qwen3 aileleri: ikisi de Apache 2.0 lisanslı, ticari kullanıma izin veriyor.
// memGB: çalışırken kullandığı bellek (yoksa sizeGB). Gemma'nın dosyasının bir kısmı diskten okunur, belleğe girmez.
// speedGB: hız tahmininde kullanılan boyut (yoksa sizeGB). İkisi de bu laptopta ölçüldü (2026-12-20).
// Dosyalar Hugging Face'ten GGUF (Q4_K_M sıkıştırma) olarak indirilir.

const CHAT_MODELS = [
  { id: 'qwen3:0.6b', label: 'Qwen3 0.6B', sizeGB: 0.5, level: 'Çok temel', hf: { repo: 'unsloth/Qwen3-0.6B-GGUF', file: 'Qwen3-0.6B-Q4_K_M.gguf' },
    pros: ['En hızlısı, eski bilgisayarda bile çalışır', 'Az yer kaplar, çabuk iner'],
    cons: ['Çok sık yanılır ve uydurur, ders ve kod için yetersiz', 'Bazen masum soruları da reddeder'] },
  { id: 'qwen3:1.7b', label: 'Qwen3 1.7B', sizeGB: 1.4, level: 'Temel', hf: { repo: 'unsloth/Qwen3-1.7B-GGUF', file: 'Qwen3-1.7B-Q4_K_M.gguf' },
    pros: ['8 GB RAM\'li laptopta akıcı çalışır', 'Günlük sohbet, basit matematik ve kısa kod için yeterli'],
    cons: ['Türkçesi bozuk olabilir: ekleri karıştırır, deyimleri ve çevirileri sık yanlış anlar', 'İnternetsizken tarih ve coğrafyada sık yanılır'] },
  { id: 'qwen3:4b',   label: 'Qwen3 4B',   sizeGB: 2.6, level: 'İyi', hf: { repo: 'unsloth/Qwen3-4B-GGUF', file: 'Qwen3-4B-Q4_K_M.gguf' },
    pros: ['1.7B\'den daha bilgili, matematikte ve kodda daha iyi', 'Ders ve kod için iyi bir denge'],
    cons: ['Ekran kartı yoksa cevaplar yavaş gelir', 'Türkçesi yer yer çeviri gibi; deyimlerde ve çeviride yanılabilir'] },
  { id: 'gemma4:e2b', label: 'Gemma 4 E2B', sizeGB: 3.1, memGB: 2.7, speedGB: 1.5, level: 'İyi', hf: { repo: 'unsloth/gemma-4-E2B-it-GGUF', file: 'gemma-4-E2B-it-Q4_K_M.gguf' },
    pros: ['Türkçesi doğal ve düzgün: deyim, çeviri ve yazıda Qwen3 4B\'den iyi', '8 GB RAM\'li laptopta akıcı çalışır'],
    cons: ['İndirmesi büyük: yaklaşık 3 GB', 'İnternetsizken tarih ve coğrafyada yanılabilir'] },
  { id: 'gemma4:e4b', label: 'Gemma 4 E4B', sizeGB: 5, memGB: 4.2, speedGB: 3, level: 'Çok iyi', hf: { repo: 'unsloth/gemma-4-E4B-it-GGUF', file: 'gemma-4-E4B-it-Q4_K_M.gguf' },
    pros: ['Denediklerimiz içinde Türkçesi en iyi olan', 'E2B\'den daha bilgili; sınav modunda en düzgün soruları o hazırlıyor'],
    cons: ['Ekran kartı yoksa cevaplar yavaş gelir', 'Yaklaşık 5 GB yer kaplar, en az 8 GB RAM ister'] },
  { id: 'qwen3:8b',   label: 'Qwen3 8B',   sizeGB: 5.2, level: 'Çok iyi', hf: { repo: 'unsloth/Qwen3-8B-GGUF', file: 'Qwen3-8B-Q4_K_M.gguf' },
    pros: ['Uzun yazı, ders ve kodda belirgin şekilde daha iyi', 'Talimatları daha iyi takip eder'],
    cons: ['Rahat çalışması için 8 GB ekran kartı gerekir', 'Sadece işlemciyle çok yavaştır'] },
  { id: 'qwen3:14b',  label: 'Qwen3 14B',  sizeGB: 9.3, level: 'Güçlü', hf: { repo: 'unsloth/Qwen3-14B-GGUF', file: 'Qwen3-14B-Q4_K_M.gguf' },
    pros: ['Zor sorularda ve kodda güçlü', 'Daha az uydurur'],
    cons: ['Rahat çalışması için 12 GB ekran kartı gerekir', 'İndirmesi uzun sürer'] },
  { id: 'qwen3:30b',  label: 'Qwen3 30B',  sizeGB: 19,  level: 'Çok güçlü', moe: true, hf: { repo: 'unsloth/Qwen3-30B-A3B-GGUF', file: 'Qwen3-30B-A3B-Q4_K_M.gguf' },
    pros: ['Listedeki en bilgili model', 'Her kelimede sadece bir kısmı çalıştığı için boyutuna göre hızlıdır'],
    cons: ['En az 32 GB RAM ya da çok büyük bir ekran kartı ister', 'Yaklaşık 19 GB yer kaplar'] },
];

// Fotoğraf modelleri. Hepsi ticari kullanıma izin veren lisanslarda:
//  - DreamShaper 8 LCM (Lykon, CreativeML OpenRAIL-M): kayıt istemez, sadece kötüye kullanım yasakları
//    var. Stable Diffusion 1.5'in geliştirilmiş hâli; LCM sayesinde 20+ adım yerine 4 adımda çizer.
//  - TAESD (MIT): fotoğrafı son aşamada çok hızlı çözen küçük kod çözücü
//  - AdamCodd/vit-base-nsfw-detector (Apache 2.0): uygunsuz fotoğrafları yakalayan sınıflandırıcı
// Denenip elenenler: SD 1.5 + LCM-LoRA (aynı hızda ama çok daha düşük kalite),
// SD-Turbo (daha hızlı ama ticari kullanım için Stability AI'a kayıt ve 'Powered by Stability AI' şart).
const IMAGE_MODELS = [
  {
    id: 'dreamshaper8-lcm',
    label: 'Standart fotoğraf (DreamShaper 8)',
    sizeGB: 2.2,
    files: [
      // İndirildikten sonra bir kere q8_0 biçimine çevrilir (9 sn): %23 az bellek, aynı kalite
      { key: 'model', repo: 'Lykon/dreamshaper-8-lcm', file: 'DreamShaper8_LCM.safetensors', save: 'dreamshaper8-lcm.safetensors',
        convert: { type: 'q8_0', save: 'dreamshaper8-lcm-q8_0.gguf' } },
      { key: 'taesd', repo: 'madebyollin/taesd', file: 'diffusion_pytorch_model.safetensors', save: 'taesd.safetensors' },
      // Uygunluk kontrolü (image-check.js): her fotoğraf gösterilmeden önce bundan geçer
      { key: 'checker', repo: 'AdamCodd/vit-base-nsfw-detector', file: 'onnx/model_int8.onnx', save: 'nsfw-vit-int8.onnx' },
    ],
  },
];

const bestGpu = (hw) =>
  hw.gpus.filter((g) => g.dedicated).sort((a, b) => b.vramGB - a.vramGB)[0] || null;

// Saniyede kaç kelime parçası (token) üretir? Kaba tahmin.
// Hız çoğunlukla belleğin hızına bağlı: model ne kadar büyükse o kadar yavaş.
// (Bu laptopta llama.cpp ile 1.7B modelde ölçülen hız ~9 idi; CPU katsayısı ona göre ayarlandı.)
function estimateSpeed(model, onGpu) {
  // 30B "MoE" modeli her adımda sadece ~3B parametre kullanır, bu yüzden boyutuna göre hızlıdır
  const effectiveGB = model.moe ? model.sizeGB / 6 : model.speedGB || model.sizeGB;
  const tps = onGpu ? 180 / effectiveGB : 12.5 / effectiveGB;
  return Math.max(1, Math.round(Math.min(tps, 120)));
}

// Model ekran kartının belleğine tamamen sığıyor mu? (konuşma için biraz boşluk da kalmalı)
const fitsGpu = (m, vramGB) => m.sizeGB * 1.25 <= vramGB;
// İndirmek için diskte yer var mı? Kurulu model zaten diskte.
const hasDisk = (m, hw, installed) => installed.includes(m.id) || hw.diskFreeGB == null || m.sizeGB * 1.2 < hw.diskFreeGB;
const speedStatus = (speed) => (speed >= 20 ? 'cok-iyi' : speed >= 8 ? 'iyi' : 'yavas');

// Modelin işlemcide çalışması için gereken toplam bellek: model + Windows ve diğer programlar
const memGB = (m) => m.memGB || m.sizeGB;
const needRamGB = (m) => memGB(m) * 1.15 + 3;

// Listedeki her model bu bilgisayarda nasıl çalışır? Kullanıcı istediğini seçebilir;
// sadece belleğe ya da diske sığmayanların indirmesi kapalıdır (bilgisayar kilitlenmesin).
function rateModels(hw, installed = []) {
  const gpu = bestGpu(hw);
  return CHAT_MODELS.map((m) => {
    const onGpu = !!gpu && fitsGpu(m, gpu.vramGB);
    const needRam = Math.ceil(needRamGB(m));
    const speed = estimateSpeed(m, onGpu);
    let blocked = '';
    if (!onGpu && m !== CHAT_MODELS[0] && needRamGB(m) > hw.ramGB) blocked = `Belleğe sığmaz: yaklaşık ${needRam} GB RAM gerekir, sende ${hw.ramGB} GB var`;
    else if (!hasDisk(m, hw, installed)) blocked = `Diskte yer yok: yaklaşık ${Math.ceil(m.sizeGB * 1.2)} GB boş yer gerekir, sende ${hw.diskFreeGB} GB var`;
    return { id: m.id, label: m.label, level: m.level, sizeGB: m.sizeGB, pros: m.pros, cons: m.cons, onGpu, speed, blocked, installed: installed.includes(m.id), status: blocked ? 'calismaz' : speedStatus(speed) };
  });
}

// En uygun sohbet modelini seç
function recommendChatModel(hw, installed = []) {
  const gpu = bestGpu(hw);
  const fitsDisk = (m) => hasDisk(m, hw, installed);

  const byId = (id) => CHAT_MODELS.find((m) => m.id === id);
  let pick = null;
  let onGpu = false;
  if (gpu) {
    // Model ekran kartı belleğine sığmalı (biraz da boşluk kalmalı)
    pick = [...CHAT_MODELS].reverse().find((m) => fitsGpu(m, gpu.vramGB) && fitsDisk(m));
    onGpu = !!pick;
  }
  // 30B MoE: büyük RAM'li bilgisayarlarda işlemcide bile kullanılabilir hızda
  const moe = CHAT_MODELS.find((m) => m.moe);
  // Takılı RAM 32 GB olsa da Windows ~31,8 gösterir: ekran kartına model sığmadıysa 30 yeterli sayılır
  if (fitsDisk(moe) && (pick ? hw.ramGB >= 32 && pick.sizeGB < 9 : hw.ramGB >= 30)) { pick = moe; onGpu = false; }
  if (!pick) {
    // Sadece işlemci: modelin RAM'in en fazla beşte biri kadar olması akıcı kalması için gerekli
    // Türkçesi en iyi olan Gemma 4 (ölçüm: 2026-12-20): 10 GB'tan fazla RAM'de E4B (ölçüm: 4,2 GB kullanıyor), 7 GB ve üstünde E2B. Daha azında Qwen3 1.7B, o da sığmazsa 0.6B.
    const e4b = byId('gemma4:e4b');
    const e2b = byId('gemma4:e2b');
    pick = (hw.ramGB >= 10 && fitsDisk(e4b) && e4b) || (needRamGB(e2b) <= hw.ramGB && fitsDisk(e2b) && e2b) || CHAT_MODELS[0];
    // 0.6B çok sık yanılıyor (okul bilgisayarı denemesi, Aralık 2026): 1.7B belleğe sığıyorsa (yaklaşık 4,6 GB RAM) onu öner.
    // Biraz daha yavaş çalışır ama cevaplar belirgin şekilde daha doğru.
    const temel = CHAT_MODELS[1];
    if (pick === CHAT_MODELS[0] && needRamGB(temel) <= hw.ramGB && fitsDisk(temel)) pick = temel;
  }
  return { ...pick, onGpu, speed: estimateSpeed(pick, onGpu) };
}

// Uyumluluk raporu: her özellik için "Çok iyi / İyi / Yavaş / Çalışmaz"
function buildReport(hw, installed = []) {
  const gpu = bestGpu(hw);
  const vram = gpu ? gpu.vramGB : 0;
  const chat = recommendChatModel(hw, installed);

  const rate = (status, note) => ({ status, note });
  const speedWord = chat.speed >= 20 ? 'çok iyi' : chat.speed >= 8 ? 'iyi' : 'yavaş';

  const features = [
    {
      name: 'Sohbet',
      ...rate(chat.speed >= 20 ? 'cok-iyi' : chat.speed >= 8 ? 'iyi' : 'yavas',
        `${chat.label} modeli · ~${chat.speed} kelime parçası/sn (${speedWord})`),
    },
    {
      name: 'Fotoğraf üretme – standart kalite',
      ...(vram >= 4 ? rate('cok-iyi', '1 fotoğraf ≈ birkaç saniye')
        // Ölçüm (i5-8365U + Intel UHD 620, 8 GB RAM, DreamShaper 4 adım): dahili kartla 50-65 sn, işlemciyle ~80 sn
        : hw.ramGB >= 7.5 ? rate('yavas', hw.gpus.length ? '1 fotoğraf ≈ 1 dakika' : '1 fotoğraf ≈ 1-1,5 dakika')
        : rate('calismaz', 'En az 8 GB RAM gerekiyor')),
    },
    {
      name: 'Fotoğraf üretme – yüksek kalite (Pro)',
      ...(vram >= 8 ? rate('cok-iyi', '1 fotoğraf ≈ 10-20 saniye')
        : vram >= 6 ? rate('iyi', '1 fotoğraf ≈ 30-60 saniye')
        : rate('calismaz', 'En az 6 GB belleği olan ekran kartı gerekiyor')),
    },
    {
      name: 'Video üretme (Pro)',
      ...(vram >= 16 ? rate('iyi', 'Kısa video ≈ birkaç dakika')
        : vram >= 12 ? rate('yavas', 'Kısa video ≈ 10+ dakika')
        : rate('calismaz', 'En az 12 GB belleği olan ekran kartı gerekiyor')),
    },
    {
      name: 'Ultra kodlama ve matematik özellikleri',
      ...(chat.sizeGB > 5 ? rate('cok-iyi', 'Model kod için yeterince güçlü')
        : chat.sizeGB >= 2.5 ? rate('iyi', 'Çalışır; zor işlerde model zorlanabilir')
        : rate('yavas', 'Çalışır ama küçük model yüzünden kalite düşük olur')),
    },
  ];

  return { hardware: hw, gpu, chatModel: chat, models: rateModels(hw, installed), features };
}

// Modelin ailesi: Gemma'nın üslup, güvenlik ve kimlik ayarları Qwen'den farklı (bkz. chat-settings.js, chat-safety.js)
const modelFamily = (id) => (/^gemma/i.test(String(id || '')) ? 'gemma' : 'qwen');

module.exports = { modelFamily, IMAGE_MODELS, CHAT_MODELS, recommendChatModel, rateModels, fitsGpu, bestGpu, buildReport };
