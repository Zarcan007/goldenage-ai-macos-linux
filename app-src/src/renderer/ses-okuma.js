// Sesli konuşmanın hesap kısmı (0.2, 2026-12-22): yazıyı okunur hâle getirir, akan cevabı cümlelere böler, susmayı algılar.
// Ekran ve ses aygıtı kullanmaz; eval/ses-okuma-testi.js ile denenir. Düğme ve kayıt app.js'te.
(function (root) {
  const KOMUT = {
    cdot: ' çarpı ', times: ' çarpı ', div: ' bölü ', pm: ' artı eksi ', mp: ' eksi artı ', neq: ' eşit değildir ', ne: ' eşit değildir ',
    leq: ' küçük eşittir ', le: ' küçük eşittir ', geq: ' büyük eşittir ', ge: ' büyük eşittir ', lt: ' küçüktür ', gt: ' büyüktür ', approx: ' yaklaşık ', infty: ' sonsuz ',
    int: ' integral ', sum: ' toplam ', lim: ' limit ', to: ' giderken ', rightarrow: ' giderken ', Rightarrow: ', buradan ', implies: ', buradan ', degree: ' derece ', circ: ' derece ',
    pi: ' pi ', alpha: ' alfa ', beta: ' beta ', gamma: ' gama ', theta: ' teta ', Delta: ' delta ', delta: ' delta ', lambda: ' lamda ', sigma: ' sigma ', omega: ' omega ',
    sin: ' sinüs ', cos: ' kosinüs ', tan: ' tanjant ', cot: ' kotanjant ', log: ' logaritma ', ln: ' le ne ', quad: ' ', qquad: ' ', left: '', right: '', in: ' elemanıdır ',
  };
  const us = (n) => (n === '2' ? ' kare ' : n === '3' ? ' küp ' : ` üssü ${n} `);
  const UST = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', 'ⁿ': 'n' };
  const ustler = (s) => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻ⁿ]+/g, (m) => us([...m].map((c) => UST[c]).join('')));

  // LaTeX ya da düz matematik → Türkçe okunuş: "\frac{x^2+1}{2}" → "x kare artı 1 bölü 2"
  function matematikOku(tex) {
    let s = String(tex).replace(/\\(text|mathrm|mathbf|operatorname|boxed)\s*\{([^{}]*)\}/g, ' $2 ').replace(/\\[,;:! ]/g, ' ').replace(/\\\\/g, ', ')
      .replace(/\\(begin|end)\{[^}]*\}/g, ' ').replace(/&/g, ' ').replace(/\^\s*\{?\s*\\circ\s*\}?/g, ' derece ');
    for (let i = 0; i < 6; i++) { // içten dışa
      const once = s;
      s = s.replace(/\^\{([^{}]*)\}/g, (_, n) => us(n.trim())).replace(/_\{([^{}]*)\}/g, ' $1 ')
        .replace(/\\sqrt\[([^\]]*)\]\{([^{}]*)\}/g, ' $1. dereceden kök $2 ').replace(/\\sqrt\{([^{}]*)\}/g, ' karekök $1 ')
        .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, ' $1 bölü $2 ');
      if (s === once) break;
    }
    return ustler(s).replace(/\^\s*(-?\w)/g, (_, n) => us(n)).replace(/_(\w)/g, ' $1 ')
      .replace(/\\([a-zA-Z]+)/g, (_, k) => KOMUT[k] ?? ' ')
      .replace(/√/g, ' karekök ').replace(/[·×*]/g, ' çarpı ').replace(/[÷/]/g, ' bölü ').replace(/±/g, ' artı eksi ')
      .replace(/≠/g, ' eşit değildir ').replace(/≤/g, ' küçük eşittir ').replace(/≥/g, ' büyük eşittir ').replace(/≈/g, ' yaklaşık ')
      .replace(/=/g, ' eşittir ').replace(/\+/g, ' artı ').replace(/[-−]/g, ' eksi ').replace(/</g, ' küçüktür ').replace(/>/g, ' büyüktür ')
      .replace(/→/g, ' giderken ').replace(/∞/g, ' sonsuz ').replace(/π/g, ' pi ').replace(/°/g, ' derece ').replace(/'/g, ' üssü ')
      .replace(/(\d)\s*([a-zçğıöşü])(?![a-zçğıöşü])/gi, '$1 $2').replace(/[(){}[\]|\\]/g, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  }

  const TERIM = String.raw`(?:√?\(?-?\d*[.,]?\d*[a-zA-Z]?[²³⁴⁵⁶⁷⁸⁹]?(?:\^\d+)?\)?)`;
  const DENKLEM = new RegExp(String.raw`(?<![\p{L}\d/.])${TERIM}(?:\s*[+×÷·*=≠≤≥≈±√]\s*${TERIM}|\s[-−/<>]\s${TERIM}|(?<=\d)/(?=\d)\d+(?!/))+(?![\p{L}\d/])`, 'gu');
  // Mesaj → okunacak düz yazı
  function okunur(text) {
    const mat = (_, m) => ` ${matematikOku(m)} `;
    return String(text)
      .replace(/```[\s\S]*?(```|$)/g, ' Kodu ekranda görebilirsin. ')
      .replace(/\$\$([\s\S]*?)\$\$/g, mat).replace(/\\\[([\s\S]*?)\\\]/g, mat).replace(/\\\((.*?)\\\)/g, mat)
      .replace(/(^|[^\\$\w])\$([^$\n]+)\$(?!\d)/g, (_, pre, m) => `${pre} ${matematikOku(m)} `)
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' bağlantı ')
      .replace(/^\s*(\d+)[.)]\s+/gm, '$1, ').replace(/^\s*[-*•]\s+/gm, '').replace(/^\s*#+\s*/gm, '')
      .replace(/\*\*|__|`/g, '')
      .replace(DENKLEM, (m) => (/\d|[²³=]/.test(m) && /[+×÷·*=≠≤≥≈±√/<>−-]/.test(m.trim().slice(1)) ? ` ${matematikOku(m)} ` : m))
      .replace(/√\s*(\d+)/g, ' karekök $1 ').replace(/([a-zA-Z\d])([²³⁴-⁹]+)/g, (_, a, b) => `${a}${ustler(b)}`)
      .replace(/^[\s|:-]+$/gm, ' ').replace(/\|/g, ', ').replace(/[*_#>~]/g, ' ')
      .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ')
      .replace(/([^.!?…:,;\s])\s*\n+/g, '$1. ').replace(/\s+/g, ' ').replace(/ ([.,!?;:])/g, '$1').replace(/^[\s.,]+/, '').trim();
  }

  // Akan cevap: bitmiş cümleleri sırayla verir. Kod ya da formül ortasında, "26. yüzyıl" ve "Dr." gibi yerlerde bölmez.
  const KISALTMA = /(?:^|[\s(])(?:Dr|Prof|Doç|Av|Hz|Sn|St|vb|vs|örn|bkz|yy|[A-ZÇĞİÖŞÜ])\.$/;
  class CumleBolucu {
    constructor() { this.yer = 0; }
    // text: cevabın şimdiye kadarki tamamı; bitti: başka yazı gelmeyecek. Dönüş: okunacak yeni parçalar
    al(text, bitti = false) {
      const parca = [];
      const re = /[.!?…]+["”')*_]*(?=\s)|\n+/g;
      re.lastIndex = this.yer;
      for (let m; (m = re.exec(text));) {
        const son = m.index + m[0].length;
        const p = text.slice(this.yer, son);
        if ((p.match(/```/g) || []).length % 2 || (p.match(/\$/g) || []).length % 2 || (p.match(/\\[([]/g) || []).length > (p.match(/\\[)\]]/g) || []).length) continue;
        if (m[0][0] === '.' && (/\d\.$/.test(p) || KISALTMA.test(p))) continue;
        const o = okunur(p);
        this.yer = son;
        if (/[\p{L}\d]/u.test(o)) parca.push(o);
      }
      if (bitti && this.yer < text.length) {
        const o = okunur(text.slice(this.yer));
        this.yer = text.length;
        if (/[\p{L}\d]/u.test(o)) parca.push(o);
      }
      return parca;
    }
  }

  // Susma algılama: ortamın gürültüsünü ölçer, konuşma onun belirgin üstündeyse "konuşuyor" sayar.
  // ekle(örnekler) → '' | 'basladi' | 'bitti' | 'sessiz' (hiç konuşulmadı)
  class SusmaAlgilayici {
    constructor(rate, { sus = 1.4, bekle = 8 } = {}) { this.rate = rate; this.sus = sus; this.bekle = bekle; this.taban = 0.006; this.sesli = 0; this.sessiz = 0; this.gecen = 0; this.basladi = false; }
    ekle(ornek) {
      const sn = ornek.length / this.rate;
      let t = 0;
      for (let i = 0; i < ornek.length; i++) t += ornek[i] * ornek[i];
      const guc = Math.sqrt(t / ornek.length);
      this.gecen += sn;
      this.taban = guc < this.taban ? this.taban * 0.6 + guc * 0.4 : Math.min(0.05, this.taban * (1 + 0.15 * sn) + 1e-5);
      const esik = Math.max(0.008, this.taban * 3);
      if (guc > (this.basladi ? esik * 0.6 : esik)) { this.sesli += sn; this.sessiz = 0; } else { this.sessiz += sn; if (!this.basladi) this.sesli = 0; }
      if (!this.basladi && this.sesli >= 0.25) { this.basladi = true; return 'basladi'; }
      if (this.basladi && this.sessiz >= this.sus) return 'bitti';
      if (!this.basladi && this.gecen >= this.bekle) return 'sessiz';
      return '';
    }
  }

  // "Şunu mu dedin?" sorusunun cevabı: { tur: 'evet' | 'hayir' | 'yeni', metin }. "Hayır, hava nasıl dedim" → yeni: "hava nasıl"
  function soruCevabi(s) {
    const t = String(s || '').trim();
    const duz = t.toLocaleLowerCase('tr').replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (/^(evet|aynen|doğru|he|hı hı|tabii|tabi|tamam|olur|gönder)( (evet|öyle|onu|bunu|aynen|doğru|dedim|gönder|onu dedim|bunu dedim|öyle dedim))*$/.test(duz)) return { tur: 'evet', metin: '' };
    if (/^(hayır|yok|yanlış)( (hayır|yok|öyle|onu|bunu|değil|demedim|yanlış|duydun|anladın))*$/.test(duz)) return { tur: 'hayir', metin: '' };
    const kalan = t.replace(/^(hayır|yok)[\s,.!]+/i, '').replace(/\s+(dedim|diyorum)[.!?]*$/i, '').trim();
    return { tur: 'yeni', metin: kalan || t };
  }
  const api = { soruCevabi, matematikOku, okunur, CumleBolucu, SusmaAlgilayici };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.sesOkuma = api;
})(typeof window !== 'undefined' ? window : globalThis);
