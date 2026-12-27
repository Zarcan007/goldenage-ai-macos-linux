// Küçük ve güvenli bir Markdown çevirici.
// Modelin yazdığı metin HTML olarak çalıştırılmaz: önce her şey kaçışlanır (escape),
// sonra sadece bizim izin verdiğimiz biçimler (kalın, kod, başlık, liste...) eklenir.
// Böylece model "<script>" yazsa bile bu sadece yazı olarak görünür.
(function () {
  const escapeHtml = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // Kod renklendirme (basit): yorum, yazı, sayı, anahtar kelime, fonksiyon adı.
  // Kod parça parça okunur; her parça kaçışlanır ve sadece sabit sınıflı <span> içine konur (güvenli).
  const KEYWORDS = new Set(('if else elif for while do break continue return def class import from as with try except finally raise '
    + 'lambda yield pass in is not and or None True False print function const let var new this typeof instanceof switch case default '
    + 'null undefined true false async await public private static void int float double char bool boolean string long struct include '
    + 'using namespace std cout cin endl echo then fi end begin select where insert update delete create table').split(' '));
  const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|--[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)(?=\s*\()|([A-Za-z_]\w*)/g;
  function colorCode(code, lang) {
    if (code.length > 20000 || /^(text|txt|plain|metin)$/i.test(lang || '')) return escapeHtml(code);
    // "#" yorum işareti sadece Python, kabuk ve benzerlerinde; C/C++'ta "#include" yorum değildir
    const hashComment = !/^(c|cpp|c\+\+|h|cs|csharp|css|html|xml)$/i.test(lang || '');
    let out = '';
    let last = 0;
    for (const m of code.matchAll(TOKEN)) {
      out += escapeHtml(code.slice(last, m.index));
      last = m.index + m[0].length;
      const [all, comment, str, num, fn, word] = m;
      let cls = '';
      if (comment && (hashComment || !all.startsWith('#')) && !(all.startsWith('--') && !/^(sql|lua|haskell)$/i.test(lang || ''))) cls = 'c-com';
      else if (str) cls = 'c-str';
      else if (num) cls = 'c-num';
      else if ((fn || word) && KEYWORDS.has(fn || word)) cls = 'c-kw';
      else if (fn) cls = 'c-fn';
      out += cls ? `<span class="${cls}">${escapeHtml(all)}</span>` : escapeHtml(all);
    }
    return out + escapeHtml(code.slice(last));
  }

  // Formüller (LaTeX:$...$, \(...\), $$...$$, \[...\]): KaTeX ile MathML'e çevrilir, tarayıcı kendisi çizer.
  // MathML seçildi çünkü KaTeX'in HTML çıktısı satır içi stil ister, sayfanın güvenlik kuralı (CSP) buna izin vermez.
  // KaTeX çıktısı güvenlidir: metni kendisi kaçışlar, bağlantı ve HTML komutlarına izin vermez (trust: false).
  function tex(src, display) {
    if (!window.katex) return escapeHtml(src);
    try {
      return window.katex.renderToString(src, { output: 'mathml', displayMode: display, throwOnError: false, strict: 'ignore', trust: false });
    } catch {
      return escapeHtml(src);
    }
  }

  // Satır içi biçimler: `kod`, formül, **kalın**, *italik*
  function inline(text) {
    const codes = [];
    const maths = [];
    text = text.replace(/`([^`\n]+)`/g, (_, c) => {
      codes.push(c);
      return `\u0000${codes.length - 1}\u0000`;
    });
    const math = (src, display) => { maths.push(tex(src, display)); return `\u0001${maths.length - 1}\u0001`; };
    text = text
      .replace(/\$\$([^$\n]+?)\$\$/g, (_, m) => math(m, true))
      .replace(/\\\[(.+?)\\\]/g, (_, m) => math(m, true))
      .replace(/\\\((.+?)\\\)/g, (_, m) => math(m, false))
      // $x^2$: açılıştan sonra ve kapanıştan önce boşluk yok, kapanıştan sonra rakam yok ("5$ ile 10$" para olarak kalır)
      .replace(/(^|[^\\$\w])\$(?![\s$])([^$\n]*?[^\s\\$])\$(?!\d)/g, (_, pre, m) => pre + math(m, false))
      // Model çoğu zaman "$ f'(x) = \frac{2x}{x} $" diye boşluklu yazar: içinde formül işareti varsa formül say
      .replace(/(^|[^\\$\w])\$\s([^$\n]+?)\s\$(?!\d)/g, (all, pre, m) => (/\\[a-zA-Z]+|[\^_=]/.test(m) ? pre + math(m, false) : all));
    text = escapeHtml(text)
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    return text
      .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escapeHtml(codes[i])}</code>`)
      .replace(/\u0001(\d+)\u0001/g, (_, i) => maths[i]);
  }

  function render(src) {
    const lines = src.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;
    // Açık listeler (iç içe olabilir): [{ type: 'ul' | 'ol', indent }]
    const stack = [];
    const closeList = () => { while (stack.length) out.push(`</li></${stack.pop().type}>`); };
    const isItem = (l) => /^\s*([-*•]|\d+[.)])\s+/.test(l);

    while (i < lines.length) {
      const line = lines[i];

      // Kod bloğu ``` ... ``` (yazılırken kapanmamış olabilir; o zaman sona kadar kod say)
      const fence = line.match(/^\s*```\s*([\w+#.-]*)\s*$/);
      if (fence) {
        closeList();
        const lang = fence[1];
        const code = [];
        i++;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]);
        i++; // kapanış ```
        out.push(
          `<div class="codeblock"><div class="codehead"><span>${escapeHtml(lang || 'kod')}</span>` +
          `<span class="codebtns"><button class="savecode" type="button" data-lang="${escapeHtml(lang)}" title="Doğru uzantıyla dosyaya kaydet">Kaydet</button>` +
          `<button class="copy" type="button">Kopyala</button></span></div>` +
          `<pre><code>${colorCode(code.join('\n'), lang)}</code></pre></div>`
        );
        continue;
      }

      // Formül bloğu: $$ ... $$ ya da \[ ... \] (birkaç satır olabilir; yazılırken kapanmamışsa düz yazı kalır)
      const open = line.trim().match(/^(\$\$|\\\[)/);
      if (open) {
        const close = open[1] === '$$' ? '$$' : '\\]';
        const first = line.trim().slice(2);
        let j = i;
        let body = first;
        let end = first.indexOf(close);
        while (end < 0 && j + 1 < lines.length) { j++; body += '\n' + lines[j]; end = body.indexOf(close); }
        if (end >= 0 && !body.slice(end + 2).trim()) {
          closeList();
          out.push(`<div class="math">${window.katex ? '<button class="texcopy" type="button" title="Formülün LaTeX yazılışını kopyala (ödev, Word için)">' + (window.icons ? window.icons.svg('copy') : '') + '<span>LaTeX</span></button>' : ''}${tex(body.slice(0, end).trim(), true)}</div>`);
          i = j + 1;
          continue;
        }
      }

      // Tablo: | a | b | satırı, altında | --- | --- | ayırıcı (yazılırken ayırıcı henüz gelmemişse düz yazı kalır)
      const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      if (/^\s*\|.*\|/.test(line) && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1] || '')) {
        closeList();
        const head = cells(line);
        const rows = [];
        i += 2;
        while (i < lines.length && /^\s*\|.*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        out.push(`<div class="mdtable"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>` +
          `<tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        continue;
      }

      const heading = line.match(/^(#{1,4})\s+(.*)$/);
      const bullet = line.match(/^(\s*)[-*•]\s+(.*)$/);
      const numbered = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);

      if (heading) {
        closeList();
        const level = heading[1].length + 2; // # -> h3, ## -> h4 ... (sohbette büyük başlık istemiyoruz)
        out.push(`<h${Math.min(level, 6)}>${inline(heading[2])}</h${Math.min(level, 6)}>`);
      } else if (bullet || numbered) {
        const type = bullet ? 'ul' : 'ol';
        const indent = (bullet || numbered)[1].replace(/\t/g, '    ').length;
        const text = bullet ? bullet[2] : numbered[3];
        // Daha içerideki listeleri kapat; aynı seviyede tür değiştiyse onu da kapat
        while (stack.length && (indent < stack.at(-1).indent ||
               (indent === stack.at(-1).indent && type !== stack.at(-1).type))) {
          out.push(`</li></${stack.pop().type}>`);
        }
        if (stack.length && indent === stack.at(-1).indent) {
          out.push('</li>'); // aynı listede yeni madde
        } else {
          // Yeni liste (veya bir maddenin altında iç liste). Numaralı liste kaldığı sayıdan başlar.
          const start = numbered && numbered[2] !== '1' ? ` start="${Number(numbered[2])}"` : '';
          out.push(`<${type}${start}>`);
          stack.push({ type, indent });
        }
        out.push(`<li>${inline(text)}`);
      } else if (!line.trim()) {
        // Maddeler arasındaki boş satır listeyi bölmesin
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (!(stack.length && j < lines.length && isItem(lines[j]))) closeList();
      } else {
        closeList();
        // Arka arkaya gelen normal satırları tek paragrafta topla
        const para = [line];
        while (i + 1 < lines.length && lines[i + 1].trim() &&
               !/^(#{1,4}\s|\s*[-*•]\s|\s*\d+[.)]\s|\s*```|\s*\$\$|\s*\\\[|\s*\|.*\|)/.test(lines[i + 1])) {
          para.push(lines[++i]);
        }
        out.push(`<p>${para.map(inline).join('<br>')}</p>`);
      }
      i++;
    }
    closeList();
    return out.join('');
  }

  window.markdown = { render };
})();
