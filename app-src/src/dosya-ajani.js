// Onaylı dosya ajanı (0.2): kullanıcının seçtiği TEK bir klasördeki dosyaları düzenler.
// Güvenlik kuralları:
//  - Sadece seçilen klasörün içinde çalışır (alt klasörlere taşıma dahil); dışına hiçbir şey yazılmaz.
//  - Sadece klasör oluşturur, dosya taşır, dosya adı değiştirir. HİÇBİR ŞEY SİLMEZ, üzerine yazmaz.
//  - Önce plan çıkarılır ve kullanıcıya gösterilir; kullanıcı onaylamadan hiçbir şey yapılmaz.
//  - Yapılan her işlem kaydedilir, tek tıkla geri alınabilir.
//  - Model sadece isteği anlar (hangi düzenleme, hangi ayar); planı ve işlemleri bu kod yapar.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');

const MAX_FILES = 2000;
const KINDS = [
  ['Fotoğraflar', /\.(jpe?g|png|gif|webp|bmp|heic|heif|tiff?|svg|ico|raw|cr2|nef)$/i],
  ['Videolar', /\.(mp4|mkv|mov|avi|wmv|webm|flv|m4v|3gp)$/i],
  ['Müzikler', /\.(mp3|wav|flac|aac|ogg|m4a|wma|opus)$/i],
  ['Belgeler', /\.(pdf|docx?|odt|rtf|txt|md|epub)$/i],
  ['Tablolar', /\.(xlsx?|ods|csv)$/i],
  ['Sunumlar', /\.(pptx?|odp|key)$/i],
  ['Arşivler', /\.(zip|rar|7z|tar|gz|bz2|xz)$/i],
  ['Programlar', /\.(exe|msi|apk|appx|msix)$/i],
  ['Kodlar', /\.(js|ts|py|java|c|cpp|cs|html?|css|json|xml|php|rb|go|rs|sh|bat|ps1|sql|ipynb)$/i],
];
const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

class AgentError extends Error {}

// Seçilmesine izin verilmeyen klasörler: sürücü kökleri, Windows, Program Files, kullanıcı klasörünün kendisi
function checkRoot(dir) {
  const abs = path.resolve(dir);
  const parsed = path.parse(abs);
  const low = abs.toLowerCase();
  const home = os.homedir().toLowerCase();
  const sys = [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, process.env.APPDATA, process.env.LOCALAPPDATA]
    .filter(Boolean).map((x) => x.toLowerCase());
  if (abs === parsed.root) throw new AgentError('Bütün bir sürücüyü (örneğin C:\\) düzenleyemem. İçinde dosyaların olduğu bir klasör seç (örneğin İndirilenler).');
  if (low === home) throw new AgentError('Kullanıcı klasörünün tamamını düzenleyemem. İçindeki bir klasörü seç (örneğin İndirilenler ya da Masaüstü).');
  if (sys.some((s) => low === s || low.startsWith(s + path.sep))) throw new AgentError('Bu bir sistem klasörü; burada dosyalara dokunmam. Kendi dosyalarının olduğu bir klasör seç.');
  return abs;
}

// Klasördeki dosyaları listeler (sadece en üst seviye; gizli ve sistem dosyaları atlanır)
async function scan(root) {
  const entries = await fsp.readdir(root, { withFileTypes: true });
  const files = [];
  const folders = [];
  for (const e of entries) {
    if (e.name.startsWith('.') || /^(desktop\.ini|thumbs\.db)$/i.test(e.name)) continue;
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { folders.push(e.name); continue; }
    if (!e.isFile()) continue;
    if (files.length >= MAX_FILES) break;
    const st = await fsp.stat(path.join(root, e.name));
    files.push({ name: e.name, size: st.size, mtime: st.mtimeMs });
  }
  return { files, folders };
}

const kindOf = (name) => (KINDS.find(([, r]) => r.test(name)) || ['Diğer'])[0];

// Ad düzeltme: boşlukları ve garip karakterleri temizler (uzantı korunur)
function tidyName(name, style) {
  const ext = path.extname(name);
  let base = name.slice(0, name.length - ext.length);
  base = base.replace(/\s*\(\d+\)$/, (m) => m).replace(/[_\s]+/g, ' ').trim();
  if (style === 'alt_cizgi') base = base.replace(/ /g, '_');
  else if (style === 'tire') base = base.replace(/ /g, '-');
  else if (style === 'kucuk') base = base.toLocaleLowerCase('tr');
  return (base || 'dosya') + ext.toLowerCase();
}

// Plan: [{ op: 'mkdir', to } | { op: 'move', from, to }] — yollar seçilen klasöre göre
function makePlan({ files, folders }, intent) {
  const plan = [];
  const made = new Set(folders.map((f) => f.toLowerCase()));
  const taken = new Set([...files.map((f) => f.name.toLowerCase()), ...folders.map((f) => f.toLowerCase())]);
  const fileNames = new Set(files.map((f) => f.name.toLowerCase()));
  const dirName = new Map(); // aynı adda DOSYA varsa klasöre başka ad verilir
  const mkdir = (d) => {
    if (dirName.has(d)) return dirName.get(d);
    let real = d;
    for (let i = 2; fileNames.has(real.toLowerCase()); i++) real = `${d} (${i})`;
    dirName.set(d, real);
    if (!made.has(real.toLowerCase())) { made.add(real.toLowerCase()); taken.add(real.toLowerCase()); plan.push({ op: 'mkdir', to: real }); }
    return real;
  };
  const target = (dir, name) => {
    const ext = path.extname(name);
    const base = name.slice(0, name.length - ext.length);
    let to = dir ? `${dir}/${name}` : name;
    for (let i = 2; taken.has(to.toLowerCase()); i++) to = `${dir ? `${dir}/` : ''}${base} (${i})${ext}`;
    taken.add(to.toLowerCase());
    return to;
  };
  const only = intent.sadece ? new RegExp(KINDS.find(([k]) => k === intent.sadece)?.[1].source || '.', 'i') : null;
  for (const f of files) {
    if (only && !only.test(f.name)) continue;
    let dir = '';
    if (intent.islem === 'ture_gore') dir = kindOf(f.name);
    else if (intent.islem === 'tarihe_gore') {
      const d = new Date(f.mtime);
      dir = intent.ay ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')} ${AYLAR[d.getMonth()]}` : String(d.getFullYear());
    } else if (intent.islem === 'uzantiya_gore') dir = (path.extname(f.name).slice(1) || 'uzantısız').toUpperCase();
    else if (intent.islem === 'klasore_topla') dir = intent.klasor;
    if (intent.islem === 'ad_duzelt') {
      const name = tidyName(f.name, intent.stil);
      if (name === f.name) continue;
      taken.delete(f.name.toLowerCase());
      plan.push({ op: 'move', from: f.name, to: target('', name) });
      continue;
    }
    if (!dir) continue;
    const real = mkdir(dir);
    plan.push({ op: 'move', from: f.name, to: target(real, f.name) });
  }
  return plan;
}

// Yolun seçilen klasörün içinde kaldığından emin olur
function inside(root, rel) {
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) throw new AgentError('Klasör dışına çıkan bir işlem engellendi.');
  return abs;
}

// Planı uygular. Dönüş: { done: [geri alma için işlemler], errors: [] }
async function apply(root, plan) {
  root = checkRoot(root);
  const done = [];
  const errors = [];
  for (const s of plan) {
    try {
      if (s.op === 'mkdir') {
        const to = inside(root, s.to);
        if (!fs.existsSync(to)) { await fsp.mkdir(to); done.push(s); }
      } else if (s.op === 'move') {
        const from = inside(root, s.from);
        const to = inside(root, s.to);
        if (fs.existsSync(to)) throw new AgentError('aynı adda dosya var');
        await fsp.rename(from, to);
        done.push(s);
      }
    } catch (e) {
      errors.push(`${s.from || s.to}: ${e instanceof AgentError ? e.message : e.code === 'EBUSY' || e.code === 'EPERM' ? 'dosya açık ya da kullanımda' : e.code === 'ENOENT' ? 'dosya bulunamadı' : 'yapılamadı'}`);
    }
  }
  return { done, errors };
}

// Geri al: taşımaları ters sırayla geri çevirir, oluşturulan klasörleri BOŞSA kaldırır
async function undo(root, done) {
  root = checkRoot(root);
  const errors = [];
  for (const s of [...done].reverse()) {
    try {
      if (s.op === 'move') {
        const back = inside(root, s.from);
        if (fs.existsSync(back)) throw new AgentError('eski yerinde aynı adda dosya var');
        await fsp.rename(inside(root, s.to), back);
      } else if (s.op === 'mkdir') {
        const d = inside(root, s.to);
        if (!(await fsp.readdir(d)).length) await fsp.rmdir(d);
      }
    } catch (e) {
      errors.push(`${s.to}: ${e instanceof AgentError ? e.message : 'geri alınamadı'}`);
    }
  }
  return { errors };
}

// İsteği anlama: model tek bir JSON döndürür (grammar), ama önce kesin kalıplar denenir
const INTENT_SCHEMA = {
  type: 'object',
  properties: {
    islem: { enum: ['ture_gore', 'tarihe_gore', 'uzantiya_gore', 'ad_duzelt', 'klasore_topla', 'bilinmiyor'] },
    sadece: { enum: ['', ...KINDS.map(([k]) => k)] },
    ay: { type: 'boolean' },
    stil: { enum: ['bosluk', 'alt_cizgi', 'tire', 'kucuk'] },
    klasor: { type: 'string', maxLength: 40 },
  },
  required: ['islem', 'sadece', 'ay', 'stil', 'klasor'],
};
const INTENT_SYSTEM = 'Kullanıcı bir klasördeki dosyaları düzenlemek istiyor. İsteğini şu işlemlerden birine çevir:\n'
  + 'ture_gore: dosyaları türüne göre (fotoğraf, video, belge…) klasörlere ayır\n'
  + 'tarihe_gore: dosyaları tarihine göre yıl (ay=true ise yıl-ay) klasörlerine ayır\n'
  + 'uzantiya_gore: dosyaları uzantısına göre (PDF, DOCX…) klasörlere ayır\n'
  + 'ad_duzelt: dosya adlarını temizle (stil: bosluk, alt_cizgi, tire ya da kucuk harf)\n'
  + 'klasore_topla: belirli türdeki dosyaları tek bir klasöre topla (klasor: klasör adı, sadece: hangi tür)\n'
  + 'bilinmiyor: silme, programı çalıştırma, internete yükleme gibi bunların dışındaki her şey\n'
  + `sadece: sadece bir türdeki dosyalar isteniyorsa (${KINDS.map(([k]) => k).join(', ')}), değilse boş.`;
function buildIntentRequest(text) {
  return {
    messages: [{ role: 'system', content: INTENT_SYSTEM }, { role: 'user', content: String(text).slice(0, 400) }],
    stream: false, max_tokens: 120, temperature: 0,
    response_format: { type: 'json_object', schema: INTENT_SCHEMA },
    // Gemma, JSON istenince düşünme kapalıyken bile düşünüp boş cevap dönüyordu (2026-12-21)
    thinking_budget_tokens: 0,
    chat_template_kwargs: { enable_thinking: false },
  };
}
const n = (s) => String(s).toLocaleLowerCase('tr');
function ruleIntent(text) {
  const t = n(text);
  if (/\b(sil|silin|temizle(?! ad)|yok et|kaldır|boşalt|format)/.test(t) && !/\bad(ları|larını|ını)?\b/.test(t)) return { islem: 'bilinmiyor', neden: 'silme' };
  const sadece = /fotoğraf|resim|görsel/.test(t) ? 'Fotoğraflar' : /video/.test(t) ? 'Videolar' : /müzik|şarkı|ses dosya/.test(t) ? 'Müzikler' : /pdf|belge|döküman|doküman/.test(t) ? 'Belgeler' : '';
  if (/tür(ü|lerine|üne)|çeşid|kategori/.test(t)) return { islem: 'ture_gore', sadece: '', ay: false, stil: 'bosluk', klasor: '' };
  if (/tarih|yıl(a|lara)|ay(a|lara) göre|aylara/.test(t)) return { islem: 'tarihe_gore', sadece, ay: /(^|\s)(ay(a|lara|lık|lik)|ay ay)(\s|$)/.test(t), stil: 'bosluk', klasor: '' };
  if (/uzantı/.test(t)) return { islem: 'uzantiya_gore', sadece: '', ay: false, stil: 'bosluk', klasor: '' };
  if (/\bad(ları|larını|ını|lar)?\b.*(düzelt|temizle|değiştir|düzenle)|isim(leri|lerini).*(düzelt|temizle)/.test(t)) {
    return { islem: 'ad_duzelt', sadece, ay: false, stil: /alt ?çizgi/.test(t) ? 'alt_cizgi' : /tire/.test(t) ? 'tire' : /küçük/.test(t) ? 'kucuk' : 'bosluk', klasor: '' };
  }
  const m = /["“]([^"”]{1,40})["”]\s*(adlı|isimli)?\s*(bir )?klasör/.exec(text) || /(\S+)\s+(adlı|isimli)\s+(bir )?klasör/.exec(text);
  if (sadece && /(topla|taşı|koy|at)/.test(t)) return { islem: 'klasore_topla', sadece, ay: false, stil: 'bosluk', klasor: (m?.[1] || sadece).replace(/[\\/:*?"<>|]/g, '').trim() || sadece };
  return null;
}
function parseIntent(raw) {
  try {
    const j = JSON.parse(raw);
    if (!INTENT_SCHEMA.properties.islem.enum.includes(j.islem)) return null;
    if (j.islem === 'klasore_topla') j.klasor = String(j.klasor || j.sadece || 'Yeni klasör').replace(/[\\/:*?"<>|.]/g, '').trim().slice(0, 40) || 'Yeni klasör';
    return j;
  } catch { return null; }
}

function describe(intent) {
  const only = intent.sadece ? ` (sadece ${intent.sadece.toLocaleLowerCase('tr')})` : '';
  return {
    ture_gore: 'Dosyaları türüne göre klasörlere ayırma',
    tarihe_gore: `Dosyaları ${intent.ay ? 'yıl ve aya' : 'yıla'} göre klasörlere ayırma${only}`,
    uzantiya_gore: 'Dosyaları uzantısına göre klasörlere ayırma',
    ad_duzelt: `Dosya adlarını düzeltme${only}`,
    klasore_topla: `Dosyaları "${intent.klasor}" klasörüne toplama${only}`,
  }[intent.islem] || '';
}

module.exports = { checkRoot, scan, makePlan, apply, undo, ruleIntent, parseIntent, buildIntentRequest, describe, kindOf, tidyName, AgentError };
