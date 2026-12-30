// Uygulama içi güncelleme: yeni sürüm var mı diye bakar, kullanıcı "Onayla" derse indirip kurar.
// Kullanıcı sormadan hiçbir şey indirilmez (autoDownload kapalı).
// "Boşver" denen sürüm hatırlanır ve "Bekleyen güncellemelerim" kutusunda bekler.
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs/promises');

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000; // 4 saatte bir tekrar bak
const FIRST_CHECK_MS = 8 * 1000;           // açılıştan biraz sonra (motor açılışını yavaşlatmasın)

// status: yok | var | iniyor | hazir | hata
let state = { status: 'yok', version: null, notes: '', percent: 0, postponed: false, error: null };
let win = null;
let updater = null;
let testMode = false;

// Test modunda indirilen dosya gerçek bir kurulum değildir: çalıştırma, sadece günlüğe yaz
function installNow() {
  if (testMode) { console.log('[test] quitAndInstall çağrılırdı'); return; }
  // Kurulum penceresi görünsün: sessizken uygulama kayboluyor, kısayol çalışmıyordu (2026-12-28).
  // Bütün kullanıcılara kurulmuşsa (Program Files) yönetici izni gerektiği için eskisi gibi sessiz kurulur.
  const kendi = process.env.LOCALAPPDATA && process.execPath.toLowerCase().startsWith(process.env.LOCALAPPDATA.toLowerCase() + path.sep);
  updater.quitAndInstall(!kendi, true);
}

const prefsFile = () => path.join(app.getPath('userData'), 'guncelleme.json');

async function readPrefs() {
  try { return JSON.parse(await fs.readFile(prefsFile(), 'utf8')); } catch { return {}; }
}
async function writePrefs(p) {
  await fs.writeFile(prefsFile(), JSON.stringify(p, null, 2), 'utf8');
}

function send() {
  if (win && !win.isDestroyed()) win.webContents.send('update:state', state);
}
function setState(patch) {
  state = { ...state, ...patch };
  send();
}

// Sürüm notları GitHub'da HTML ya da liste olarak gelebilir: düz yazıya çevir
function plainNotes(notes) {
  if (!notes) return '';
  const text = Array.isArray(notes) ? notes.map((n) => n.note || '').join('\n') : String(notes);
  return text.replace(/<[^>]+>/g, '').trim().slice(0, 1500);
}

async function check() {
  if (!updater || state.status === 'iniyor' || state.status === 'hazir') return;
  try {
    await updater.checkForUpdates();
  } catch (err) {
    // İnternet yoksa ya da sunucuya ulaşılamazsa sessiz kal: bu çevrimdışı bir uygulama
    console.warn('Güncelleme kontrolü olmadı:', err?.message);
  }
}

function setup(mainWindow) {
  win = mainWindow;

  ipcMain.handle('update:state', () => state);

  // Onayla: indir, bitince hemen yeniden başlatıp kur
  ipcMain.handle('update:install', async () => {
    if (!updater || !state.version) return false;
    if (process.platform === 'darwin') {
      await require('electron').shell.openExternal(`https://github.com/goldenage-interactive/goldenage-ai-macos-linux/releases/tag/v${state.version}`);
      return true;
    }
    if (state.status === 'hazir') {
      installNow();
      return true;
    }
    if (state.status === 'iniyor') return true;
    setState({ status: 'iniyor', percent: 0, error: null });
    try {
      await updater.downloadUpdate();
    } catch (err) {
      setState({ status: 'hata', error: 'İndirme yarıda kaldı. İnternet bağlantını kontrol edip tekrar dene.' });
      console.warn('Güncelleme indirilemedi:', err?.message);
    }
    return true;
  });

  // Boşver: bu sürümü "bekleyen" olarak hatırla
  ipcMain.handle('update:postpone', async () => {
    if (!state.version) return false;
    const prefs = await readPrefs();
    prefs.postponed = state.version;
    await writePrefs(prefs);
    setState({ postponed: true });
    return true;
  });

  // Geliştirirken güncelleme sadece test için açılır (GAAI_GUNCELLEME_TEST=1)
  testMode = !app.isPackaged && process.env.GAAI_GUNCELLEME_TEST === '1';
  if (!app.isPackaged && !testMode) return;

  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch (err) {
    console.warn('electron-updater yüklenemedi:', err?.message);
    return;
  }
  updater.autoDownload = false;          // sormadan indirme
  updater.autoInstallOnAppQuit = false;  // "Boşver" dendiyse kapanışta da kurma
  updater.allowDowngrade = false;
  updater.disableWebInstaller = true;     // tek parça kurulum dosyası kullanıyoruz
  if (testMode) updater.forceDevUpdateConfig = true; // dev-app-update.yml'i kullan

  updater.on('update-available', async (info) => {
    const prefs = await readPrefs();
    setState({
      status: 'var',
      version: info.version,
      notes: plainNotes(info.releaseNotes),
      percent: 0,
      error: null,
      postponed: prefs.postponed === info.version,
    });
  });
  updater.on('update-not-available', () => {
    if (state.status !== 'iniyor') setState({ status: 'yok', version: null, postponed: false });
  });
  updater.on('download-progress', (p) => setState({ status: 'iniyor', percent: Math.round(p.percent || 0) }));
  updater.on('update-downloaded', () => {
    setState({ status: 'hazir', percent: 100 });
    // Kullanıcı zaten "Onayla" dedi: hemen kur ve yeniden aç
    setTimeout(installNow, 4000); // "kısayola basma" yazısı okunabilsin
  });
  updater.on('error', (err) => {
    console.warn('Güncelleme hatası:', err?.message);
    if (state.status === 'iniyor') {
      setState({ status: 'hata', error: 'Güncelleme indirilemedi. Biraz sonra tekrar dene.' });
    }
  });

  setTimeout(check, FIRST_CHECK_MS);
  setInterval(check, CHECK_EVERY_MS);
}

module.exports = { setupUpdater: setup };
