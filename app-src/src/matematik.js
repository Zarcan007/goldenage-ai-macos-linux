// Matematik motoru (0.2): hesapları model değil, mathjs kütüphanesi yapar; sonuç kesin doğrudur.
// Küçük model çarpımı, kesri, denklemi "tahminle" çözüyor ve yanlış sayı yazabiliyordu.
//  - Sadece hesap isteniyorsa ("125*48 kaç", "200'ün %15'i") cevap doğrudan motordan gelir.
//  - Açıklama, adım ya da denklem çözümü isteniyorsa model anlatır, ama sonucu motordan alır.
const math = require('mathjs');

// Güvenlik: kullanıcının yazdığı ifade hesaplanırken mathjs'in tehlikeli fonksiyonları kapalı
const limited = math.create(math.all);
const evaluate = limited.evaluate;
limited.import({
  import() { throw new Error('kapalı'); },
  createUnit() { throw new Error('kapalı'); },
  parse() { throw new Error('kapalı'); },
  simplify() { throw new Error('kapalı'); },
  derivative() { throw new Error('kapalı'); },
  resolve() { throw new Error('kapalı'); },
}, { override: true });

function norm(s) {
  return String(s).toLocaleLowerCase('tr').replace(/i̇/g, 'i')
    .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c]);
}

const fmt = (v) => {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return v > 0 ? 'sonsuz' : v < 0 ? '-sonsuz' : 'tanımsız';
    const r = Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-6 && v !== 0) ? limited.format(v, { precision: 10 }) : String(Number(v.toPrecision(12)));
    return r.replace('.', ',');
  }
  return limited.format(v, { precision: 12 }).replace(/(\d)\.(\d)/g, '$1,$2');
};

// Türkçe yazımı matematik ifadesine çevirir: "3,5" → 3.5, "1.000.000" → 1000000, "artı" → +, "x" çarpı işareti…
function toExpr(text) {
  let s = ` ${String(text)} `;
  s = s.replace(/(\d)\.(?=\d{3}(?!\d))(?!\d{3},\d{4})/g, (m, d, i, str) => (/\d\.\d{3}(\.\d{3})*(?!\d)/.test(str.slice(i - 1, i + 12)) && !/\d\.\d{3}\d/.test(str.slice(i - 1, i + 6)) ? d : m));
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  s = s.replace(/[×✕]/g, '*').replace(/[÷:]/g, (c, i, str) => (/\d\s*$/.test(str.slice(0, i)) && /^\s*\d/.test(str.slice(i + 1)) ? '/' : c))
    .replace(/[−–]/g, '-').replace(/√\s*\(?(\d+(\.\d+)?)\)?/g, 'sqrt($1)').replace(/π/g, 'pi');
  s = s.replace(/(\d)\s*[xX]\s*(?=\d)/g, '$1*'); // 12 x 5 → 12*5 (sadece iki sayı arasında)
  const words = [
    [/(?<!\p{L})art[ıi](?!\p{L})/giu, '+'], [/(?<!\p{L})eksi(?!\p{L})/giu, '-'], [/(?<!\p{L})[çc]arp[ıi](?!\p{L})/giu, '*'], [/(?<!\p{L})b[öo]l[üu](?!\p{L})/giu, '/'],
    [/(?<!\p{L})(üss[üu]|[üu]zeri|kuvveti)(?!\p{L})/giu, '^'],
  ];
  for (const [r, v] of words) s = s.replace(r, ` ${v} `);
  return s.trim();
}

const EXPR = /^[\d\s+\-*/^().,!%a-z]*$/i;
const FUNCS = /\b(sqrt|sin|cos|tan|log|ln|abs|pi|e|exp|nthRoot|cbrt)\b/g;

// Soru içinden saf hesap ifadesini çıkarır ("125*48 kaç eder" → "125*48")
function pureCalc(text) {
  const t = norm(text);
  // Sözlü kalıplar
  let m = /(\d+(?:[.,]\d+)?)\s*'?\s*(?:[iıuü]n|n[iıuü]n)?\s*(?:%|yuzde)\s*(\d+(?:[.,]\d+)?)\s*'?\s*(?:[iıuü]|s[iıuü])?\b/.exec(t)
    || /(?:%|yuzde)\s*(\d+(?:[.,]\d+)?)\s*'?\s*(?:[iıuü]|s[iıuü])?\s+(\d+(?:[.,]\d+)?)/.exec(t);
  if (m && /(kac|nedir|ne eder|hesapla|bul|=|\?|$)/.test(t)) {
    const [a, b] = /^(?:%|yuzde)/.test(m[0].trim()) ? [m[2], m[1]] : [m[1], m[2]];
    return { expr: `${b.replace(',', '.')}% * ${a.replace(',', '.')}`, show: `${a}'in %${b}'i`, calc: `${a.replace(',', '.')} * ${b.replace(',', '.')} / 100` };
  }
  if ((m = /(\d+)\s*'?\s*(?:[iıuü]n|n[iıuü]n)?\s*karekok\w*|karekok\w*\s*(\d+)/.exec(t))) { const n = m[1] || m[2]; return { calc: `sqrt(${n})`, show: `√${n}` }; }
  if ((m = /(\d+)\s*(?:faktoriyel\w*|!)/.exec(t))) { if (+m[1] > 170) return null; return { calc: `factorial(${m[1]})`, show: `${m[1]}!` }; }
  if ((m = /(\d+(?:\s*,\s*|\s+ve\s+|\s+ile\s+)\d+(?:(?:\s*,\s*|\s+ve\s+)\d+)*)\s*'?\s*(?:[iıuü]n|n[iıuü]n)?\s*(ebob|ekok|obeb|okek)\w*/.exec(t)
    || /(ebob|ekok|obeb|okek)\w*\s*\(?\s*(\d+(?:\s*[, ]\s*\d+)+)/.exec(t))) {
    const nums = (m[1].match(/\d+/) ? m[1] : m[2]).match(/\d+/g);
    const kind = /ebob|obeb/.test(m[0]) ? 'gcd' : 'lcm';
    if (nums.length < 2 || nums.some((x) => +x === 0 || x.length > 12)) return null;
    return { calc: `${kind}(${nums.join(',')})`, show: `${kind === 'gcd' ? 'EBOB' : 'EKOK'}(${nums.join(', ')})` };
  }
  if ((m = /(\d+)\s*'?\s*\w*\s*asal (sayi )?(mi|midir|mıdır)/.exec(t))) return { prime: +m[1], show: `${m[1]} asal mı` };
  // Sembollerle yazılmış ifade
  const e = toExpr(text).replace(/\s*(=\s*\?|=)\s*$/, '')
    .replace(/\s*(ka[çc]\s*(eder|yapar|t[ıi]r|olur)?|nedir|ne eder|ne yapar|sonucu ne(dir)?|hesapla\p{L}*|bul|cevap)\s*\??\s*$/iu, '')
    .replace(/^\s*(hesapla\w*|bul|sonucu nedir)\s*:?\s*/i, '').replace(/\?$/, '').trim();
  let bare = e.replace(FUNCS, '');
  let ex = e;
  // "125*48 nasıl hesaplanır anlat": açıklama istenince sözcükler atılır, ifade kalır
  if (/[a-z]/i.test(bare) && /(nasil|anlat|acikla|adim|hesapla|kac|cozumu|islem)/.test(t)) {
    ex = toExpr(text).replace(/'\p{L}*/gu, '').replace(/(?<![\p{L}\d])\p{L}{2,}(?![\p{L}\d])/gu, (w) => (/^(sqrt|sin|cos|tan|log|abs|pi|cbrt)$/i.test(w) ? w : ' ')).replace(/[?:]/g, ' ').replace(/\s+/g, ' ').trim();
    bare = ex.replace(FUNCS, '');
  }
  const e2 = ex;
  if (!e2 || !/\d/.test(e2) || /[a-z]/i.test(bare) || !EXPR.test(e2)) return null;
  if (!/[+\-*/^!%]|sqrt|sin|cos|tan|log|abs|cbrt/.test(e2)) return null; // tek sayı hesap değil
  if (/^\d{1,2}[./-]\d{1,2}([./-]\d{2,4})?$/.test(e2.trim()) && !/ka[çc]|eder|hesapla|sonu[çc]|=/i.test(text)) return null; // tarih olabilir (12/05)
  return { calc: e2, show: e2.replace(/\s+/g, ' ').replace(/(\d)\.(\d)/g, '$1,$2').replace(/\*/g, '×').replace(/\//g, '÷') };
}

function isPrime(n) {
  if (!Number.isSafeInteger(n) || n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
}

// Bir bilinmeyenli denklem: "3x + 5 = 20", "x^2 - 5x + 6 = 0"
function equation(text) {
  const KEEP = new Set(['sqrt', 'sin', 'cos', 'tan', 'log', 'ln', 'abs', 'pi', 'exp', 'cbrt']);
  // Sözcükleri at ("nasıl çözülür adım adım anlat"), sadece denklem kalsın; tek harfler (x) ve 3x gibi terimler kalır
  const e = toExpr(text).replace(/'\p{L}*/gu, '').replace(/(?<![\p{L}\d])\p{L}{2,}(?![\p{L}\d])/gu, (w) => (KEEP.has(w.toLowerCase()) ? w : ' '))
    .replace(/[:?!,;]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/([\d)])\s+[a-z]$/i, '$1').replace(/^[a-z]\s+(?=[\d(])/i, ''); // ", x kaçtır" gibi sondaki tek harf
  const parts = e.split('=');
  if (parts.length !== 2) return null;
  const vars = [...new Set((e.replace(FUNCS, '').match(/[a-z]/gi) || []))];
  if (vars.length !== 1) return null;
  const v = vars[0];
  if (parts.some((p) => /^\s*[a-z]\s*$/i.test(p)) && parts.some((p) => /^\s*-?[\d.]+\s*$/.test(p))) return null; // "a=5 ise": çözülecek bir şey yok
  if (!/^[\d\s+\-*/^().=a-z]*$/i.test(e)) return null;
  const f = `(${parts[0]}) - (${parts[1]})`;
  let coeffs = null;
  try { coeffs = math.rationalize(f, {}, true).coefficients; } catch { /* polinom değil */ }
  const roots = [];
  if (coeffs && coeffs.length <= 3 && coeffs.every((c) => typeof c === 'number')) {
    const [c, b, a = 0] = coeffs;
    if (coeffs.length === 1) return { show: e, v, text: c === 0 ? 'her sayı çözümdür' : 'çözümü yok' };
    if (a === 0) roots.push(math.fraction(-c, 1).div(b));
    else {
      const d = b * b - 4 * a * c;
      if (d < 0) return { show: e, v, text: 'gerçek sayılarda çözümü yok (diskriminant < 0)' };
      const s = Math.sqrt(d);
      if (Number.isInteger(s)) { roots.push(math.fraction(-b + s, 2 * a)); if (d > 0) roots.push(math.fraction(-b - s, 2 * a)); }
      else if (b === 0 && Number.isInteger(-c / a)) { roots.push(`√${-c / a} (≈ ${fmt(Math.sqrt(-c / a))})`, `-√${-c / a} (≈ ${fmt(-Math.sqrt(-c / a))})`); }
      else { roots.push(`(${-b} + √${d}) / ${2 * a} (≈ ${fmt((-b + s) / (2 * a))})`, `(${-b} - √${d}) / ${2 * a} (≈ ${fmt((-b - s) / (2 * a))})`); }
    }
  } else {
    // Polinom değil ya da 3. dereceden büyük: sayısal kök arama
    const g = math.compile(f);
    const val = (x) => { try { const r = g.evaluate({ [v]: x }); return typeof r === 'number' ? r : NaN; } catch { return NaN; } };
    let prev = val(-1000);
    for (let x = -1000 + 0.25; x <= 1000 && roots.length < 6; x += 0.25) {
      const cur = val(x);
      if (Number.isFinite(prev) && Number.isFinite(cur) && (cur === 0 || prev * cur < 0)) {
        let lo = x - 0.25; let hi = x;
        for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (val(lo) * val(mid) <= 0) hi = mid; else lo = mid; }
        const r = Number(((lo + hi) / 2).toPrecision(10));
        if (!roots.some((q) => Math.abs(q - r) < 1e-6)) roots.push(r);
      }
      prev = cur;
    }
    if (!roots.length) return { show: e, v, text: '-1000 ile 1000 arasında çözüm bulamadım' };
  }
  const shown = roots.map((r) => (typeof r === 'string' ? r : r.toFraction ? (Number(r.d) === 1 ? r.toFraction() : `${r.toFraction()} (≈ ${fmt(Number(r.valueOf()))})`) : fmt(r)));
  return { show: e, v, roots: shown, text: shown.map((r) => `${v} = ${r}`).join(' veya ') };
}

function derivative(text) {
  const t = norm(text);
  if (!/turev/.test(t)) return null;
  const e = toExpr(text).toLocaleLowerCase('tr').replace(/f\s*\(\s*x\s*\)\s*=/, ' ')
    .replace(/'?\s*(n?[ıiuü]n)?\s*(fonksiyonunun|fonksiyonun|ifadesinin|t[üu]rev\p{L}*|al|nedir|ne|bul|hesapla|ka[çc]|y[ıi]n)(?!\p{L})/gu, ' ')
    .replace(/[^\dx+\-*/^(). a-z]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/[a-wyz]{2,}/.test(e.replace(FUNCS, ''))) return null; // içinde başka kelime kaldı
  if (!/x/.test(e)) return null;
  try {
    const d = math.derivative(e.replace(/\s+/g, ' '), 'x');
    return { show: e, text: `f(x) = ${e} için f'(x) = ${math.simplify(d).toString().replace(/\s*\*\s*/g, '·')}` };
  } catch { return null; }
}

const EXPLAIN = /\b(anlat\w*|acikla\w*|adim\w*|nasil|neden|niye|ogret\w*|goster\w*|islem\w* ile|cozumlu|cozumu\w*)\b/;

// Dönüş: null (matematik değil) | { direct: true, text } (doğrudan cevap) | { fact } (modele verilecek kesin sonuç)
function mathAnswer(text, { odev = false } = {}) {
  const raw = String(text || '');
  if (raw.length > 300) return null;
  const t = norm(raw);
  const wantsSteps = odev || EXPLAIN.test(t);
  try {
    const eq = /=/.test(raw) && /[a-z]/i.test(toExpr(raw).replace(FUNCS, '').replace(/[^=]*:/, '')) ? equation(raw) : null;
    if (eq) return { fact: `${eq.show} denkleminin çözümü: ${eq.text}`, kind: 'denklem' };
    const dv = derivative(raw);
    if (dv) return { fact: dv.text, kind: 'türev' };
    const p = pureCalc(raw);
    if (!p) return null;
    let result;
    if (p.prime != null) {
      result = isPrime(p.prime) ? `Evet, ${p.prime} asal sayıdır.` : p.prime < 2 ? `Hayır, ${p.prime} asal sayı değildir (asal sayılar 2'den başlar).`
        : `Hayır, ${p.prime} asal değildir: ${(() => { for (let i = 2; ; i++) if (p.prime % i === 0) return `${i} × ${p.prime / i}`; })()}.`;
      return wantsSteps ? { fact: result, kind: 'asal' } : { direct: true, text: `🧮 ${result}` };
    }
    const v = evaluate(p.calc);
    if (v == null || typeof v === 'function' || (typeof v === 'object' && !math.isFraction(v) && !math.isBigNumber(v) && !math.isComplex(v))) return null;
    const r = fmt(v);
    const exact = typeof v === 'number' && !Number.isInteger(v) && /\//.test(p.calc) && !/\./.test(p.calc) && !/sqrt|sin|cos|tan|log/.test(p.calc)
      ? (() => { try { const fr = evaluate(p.calc.replace(/(\d+)/g, 'fraction($1)')); return fr.d !== 1 && fr.d < 10000 ? ` (kesir olarak ${fr.toFraction()})` : ''; } catch { return ''; } })() : '';
    const line = `${p.show} = ${r}${exact}`;
    return wantsSteps ? { fact: line, kind: 'hesap' } : { direct: true, text: `🧮 **${line}**` };
  } catch {
    return null;
  }
}

module.exports = { mathAnswer, toExpr, pureCalc, equation, derivative, isPrime };
