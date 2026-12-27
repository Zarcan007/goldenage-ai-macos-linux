// Kod bloğunu doğru uzantıyla dosyaya kaydetmek için ad ve uzantı seçer.
// Not Defteri "oyun.html" adını "oyun.html.txt" yapıyordu ve oyun açılmıyordu (Safa, 2026-12-24).
const UZANTI = {
  html: 'html', htm: 'html', xhtml: 'html', css: 'css', scss: 'scss', js: 'js', javascript: 'js', mjs: 'mjs', node: 'js', jsx: 'jsx', ts: 'ts', typescript: 'ts', tsx: 'tsx',
  py: 'py', python: 'py', python3: 'py', java: 'java', c: 'c', h: 'h', cpp: 'cpp', 'c++': 'cpp', cs: 'cs', 'c#': 'cs', csharp: 'cs', go: 'go', rust: 'rs', rs: 'rs', php: 'php', rb: 'rb', ruby: 'rb',
  swift: 'swift', kotlin: 'kt', kt: 'kt', dart: 'dart', lua: 'lua', r: 'r', sql: 'sql', json: 'json', xml: 'xml', svg: 'svg', yaml: 'yaml', yml: 'yml', csv: 'csv', md: 'md', markdown: 'md',
  bash: 'sh', sh: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1', bat: 'bat', cmd: 'bat', batch: 'bat', ini: 'ini', toml: 'toml', latex: 'tex', tex: 'tex',
};
// Model dili yazmadıysa içerikten anla; emin değilsek .txt
function uzantiBul(kod, dil) {
  const d = UZANTI[String(dil || '').toLowerCase().trim()];
  if (d) return d;
  const k = String(kod || '');
  if (/<!doctype html|<html[\s>]|<body[\s>]/i.test(k)) return 'html';
  if (/^\s*<svg[\s>]/i.test(k)) return 'svg';
  if (/^\s*#include\s*[<"]/m.test(k)) return /\b(std::|cout|cin|using namespace)/.test(k) ? 'cpp' : 'c';
  if (/^\s*(def \w+\(.*\)\s*(->.*)?:|import \w+(\.\w+)*\s*$|from \w+(\.\w+)* import |if __name__ ==|print\(.*\)\s*$)/m.test(k)) return 'py';
  if (/\bpublic\s+(static\s+)?(class|void)\b/.test(k)) return 'java';
  if (/^\s*(const|let|var)\s+\w+\s*=|\bfunction\s+\w+\s*\(|=>\s*[{(]|console\.log\(/m.test(k)) return 'js';
  if (/^\s*[.#]?[\w-]+(\s*[,>]?\s*[.#]?[\w-]+)*\s*\{\s*[\w-]+\s*:/m.test(k)) return 'css';
  if (/^\s*[[{]/.test(k)) { try { JSON.parse(k); return 'json'; } catch { /* JSON değil */ } }
  return 'txt';
}
const TEMIZ = (s) => String(s || '').replace(/&\w+;/g, ' ').replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 50).trim();
const AYRILMIS = /^(con|prn|aux|nul|com\d|lpt\d)$/i; // Windows bu adları kabul etmez
function dosyaAdi(kod, dil) {
  const uz = uzantiBul(kod, dil);
  let ad = '';
  if (uz === 'html') ad = TEMIZ(String(kod).match(/<title>([^<]{1,80})<\/title>/i)?.[1]);
  if (uz === 'java') ad = String(kod).match(/\bpublic\s+class\s+(\w+)/)?.[1] || ''; // Java dosya adı sınıf adıyla aynı olmalı
  if (!ad || AYRILMIS.test(ad)) ad = { html: 'sayfa', css: 'stil', txt: 'metin' }[uz] || 'kod';
  return { ad: `${ad}.${uz}`, uz };
}
module.exports = { uzantiBul, dosyaAdi };
