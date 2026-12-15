// Bilgisayarın donanımını okur: işlemci, RAM, ekran kartı (ve belleği), boş disk alanı.
// Bu bilgiler hiçbir yere gönderilmez; sadece uygun modeli seçmek için kullanılır.
const os = require('os');
const fs = require('fs/promises');
const { execFile } = require('child_process');

const GB = 1024 ** 3;

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout: 15000 }, (err, stdout) => resolve(err ? '' : stdout));
  });
}

// Ekran kartları. Windows'un "AdapterRAM" değeri 4 GB'ta takılı kaldığı için
// ekran kartı belleğini kayıt defterinden (qwMemorySize) okuyoruz; bu değer doğru.
async function detectGpus() {
  if (process.platform !== 'win32') return [];
  const script =
    "$k='HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*';" +
    "@(Get-ItemProperty $k -ErrorAction SilentlyContinue | Where-Object DriverDesc | ForEach-Object {" +
    " $q=$_.'HardwareInformation.qwMemorySize'; $m=$_.'HardwareInformation.MemorySize';" +
    " if ($m -is [byte[]]) { $m=[BitConverter]::ToUInt32($m,0) };" +
    " [pscustomobject]@{ name=$_.DriverDesc; bytes=[double]$(if ($q) {$q} elseif ($m) {$m} else {0}) } }) | ConvertTo-Json -Compress";
  const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
  let list = [];
  try {
    const parsed = JSON.parse(out || '[]');
    list = Array.isArray(parsed) ? parsed : [parsed];
  } catch { return []; }

  // Aynı kart kayıt defterinde birden fazla görünebilir
  const seen = new Set();
  return list
    .filter((g) => g && g.name && !seen.has(g.name) && seen.add(g.name))
    .map((g) => {
      const vramGB = +(g.bytes / GB).toFixed(1);
      // Ayrı (harici) ekran kartı mı? Dahili kartlar (Intel UHD/Iris, çoğu AMD APU) modeli hızlandırmaz.
      const dedicated =
        /nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|intel.*arc/i.test(g.name) && vramGB >= 2;
      return { name: g.name, vramGB, dedicated };
    })
    .filter((g) => !/basic display|remote|virtual/i.test(g.name));
}

async function freeDiskGB(dataPath) {
  try {
    const s = await fs.statfs(dataPath);
    return +((s.bavail * s.bsize) / GB).toFixed(0);
  } catch { return null; } // bilinmiyor
}

async function detectHardware(dataPath) {
  const cpus = os.cpus();
  return {
    cpu: { model: (cpus[0]?.model || 'Bilinmiyor').trim(), cores: cpus.length },
    ramGB: +(os.totalmem() / GB).toFixed(1),
    gpus: await detectGpus(),
    diskFreeGB: await freeDiskGB(dataPath),
  };
}

module.exports = { detectHardware, freeDiskGB };
