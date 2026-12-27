// Windows kurulumundan çıkarılan kaynağa macOS/Linux düzeltmelerini uygular.
// Kaynak her sürümde yeniden çıkarıldığı için düzeltmeler burada tutulur.
const fs = require('node:fs');

function patch(file, old, replacement) {
  let source = fs.readFileSync(file, 'utf8');
  if (source.includes(replacement)) return;
  if (!source.includes(old)) throw new Error(`Could not patch ${file}`);
  fs.writeFileSync(file, source.replace(old, () => replacement));
}

for (const [file, binary] of [
  ['app-src/src/llama-engine.js', 'llama-server'],
  ['app-src/src/image-engine.js', 'sd-cli'],
]) {
  patch(
    file,
    `const exe = path.join(this.binRoot, variant, '${binary}.exe');`,
    `const name = process.platform === 'win32' ? '${binary}.exe' : '${binary}';\n    const exe = path.join(this.binRoot, variant, name);`,
  );
}

// macOS kendini güncelleyemez (Apple Developer imzası gerekir): indirme sayfasını aç.
const guard = 'if (!updater || !state.version) return false;';
patch(
  'app-src/src/updater.js',
  guard,
  `${guard}
    if (process.platform === 'darwin') {
      await require('electron').shell.openExternal(\`https://github.com/goldenage-interactive/goldenage-ai-macos-linux/releases/tag/v\${state.version}\`);
      return true;
    }`,
);

// Sesli konuşma motorunun adı platforma göre değişir.
patch(
  'app-src/src/ses.js',
  "const exe = path.join(this.binRoot, 'cpu', 'whisper-cli.exe');",
  "const exe = path.join(this.binRoot, 'cpu', process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');",
);

// Yeni sürümler yeni kütüphane ekleyebilir: paketlenen bağımlılıkları kaynaktan al.
const root = JSON.parse(fs.readFileSync('package.json', 'utf8'));
root.dependencies = JSON.parse(fs.readFileSync('app-src/package.json', 'utf8')).dependencies;
fs.writeFileSync('package.json', `${JSON.stringify(root, null, 2)}\n`);
