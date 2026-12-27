// Periyodik tablo: "Fe hangi element?", "Demirin sembolü ne?", "26. element hangisi?"
// Küçük model sembolleri uyduruyordu ("Fe, Feynman elementidir"), internet de "Fe" için başka maddeler buluyordu.
const { norm } = require('./web-lookup');

// Atom numarası sırasıyla
const E = ('H Hidrojen,He Helyum,Li Lityum,Be Berilyum,B Bor,C Karbon,N Azot,O Oksijen,F Flor,Ne Neon,Na Sodyum,Mg Magnezyum,Al Alüminyum,Si Silisyum,P Fosfor,S Kükürt,Cl Klor,Ar Argon,K Potasyum,Ca Kalsiyum,'
  + 'Sc Skandiyum,Ti Titanyum,V Vanadyum,Cr Krom,Mn Mangan,Fe Demir,Co Kobalt,Ni Nikel,Cu Bakır,Zn Çinko,Ga Galyum,Ge Germanyum,As Arsenik,Se Selenyum,Br Brom,Kr Kripton,Rb Rubidyum,Sr Stronsiyum,Y İtriyum,Zr Zirkonyum,'
  + 'Nb Niyobyum,Mo Molibden,Tc Teknesyum,Ru Rutenyum,Rh Rodyum,Pd Paladyum,Ag Gümüş,Cd Kadmiyum,In İndiyum,Sn Kalay,Sb Antimon,Te Tellür,I İyot,Xe Ksenon,Cs Sezyum,Ba Baryum,La Lantan,Ce Seryum,Pr Praseodim,Nd Neodim,'
  + 'Pm Prometyum,Sm Samaryum,Eu Evropiyum,Gd Gadolinyum,Tb Terbiyum,Dy Disprozyum,Ho Holmiyum,Er Erbiyum,Tm Tulyum,Yb İterbiyum,Lu Lutesyum,Hf Hafniyum,Ta Tantal,W Tungsten,Re Renyum,Os Osmiyum,Ir İridyum,Pt Platin,Au Altın,Hg Cıva,'
  + 'Tl Talyum,Pb Kurşun,Bi Bizmut,Po Polonyum,At Astatin,Rn Radon,Fr Fransiyum,Ra Radyum,Ac Aktinyum,Th Toryum,Pa Protaktinyum,U Uranyum,Np Neptünyum,Pu Plütonyum,Am Amerikyum,Cm Küriyum,Bk Berkelyum,Cf Kaliforniyum,Es Aynştaynyum,Fm Fermiyum,'
  + 'Md Mendelevyum,No Nobelyum,Lr Lavrensiyum,Rf Rutherfordiyum,Db Dubniyum,Sg Seaborgiyum,Bh Bohriyum,Hs Hassiyum,Mt Meitneriyum,Ds Darmstadtiyum,Rg Röntgenyum,Cn Kopernikyum,Nh Nihonyum,Fl Flerovyum,Mc Moskovyum,Lv Livermoryum,Ts Tennesin,Og Oganesson')
  .split(',').map((x, i) => { const [s, ad] = x.split(' '); return { s, ad, no: i + 1, n: norm(ad).trim() }; });
const yaz = (x) => `${x.ad} (${x.s}), periyodik tablonun ${x.no}. elementi. ⚗️`;
const kokler = (w) => [w, ...['nin', 'nun', 'in', 'un'].filter((e) => w.endsWith(e)).map((e) => w.slice(0, -e.length))].flatMap((x) => [x, x.replace(/g$/, 'k')]);

function elementCevap(text) {
  const raw = String(text || '').trim();
  const t = norm(raw).trim();
  if (raw.length > 90 || !/\b(element|sembol|simge|atom numara|periyodik)/.test(t) || !/\b(ne|nedir|hangi|hangisi\w*|kac\w*|neydi)\b/.test(t)) return null;
  if (/\b(emoji|takim|bayrak|ulke|matematik|harita|para|en|grup\w*|periyotta|ozellik\w*)\b/.test(t)) return null;
  // Ad geçiyorsa ("demirin sembolü", "altının atom numarası")
  const w = t.split(' ');
  const ad = /\b(sembol|simge|atom numara)/.test(t) ? E.find((x) => w.some((y) => kokler(y).includes(x.n))) : null;
  if (ad) return { text: yaz(ad) };
  const no = /\b(\d{1,3}) (numarali )?element|atom numarasi (\d{1,3})\b/.exec(t);
  if (no) { const x = E[+(no[1] || no[3]) - 1]; return x ? { text: yaz(x) } : null; }
  // Sembol: tırnak içinde ya da doğru yazılmış büyük harfle ("Fe hangi element", "'O' sembolü")
  const tirnak = /['"“‘’]([A-Z][a-z]?)['"”’]/.exec(raw)?.[1];
  const ilk = /(?:^|\s)([A-Z][a-z]?)(?:\s+(?:hangi|sembol|simge|element|ne)\S*)/.exec(raw)?.[1];
  if (!tirnak && ilk === 'Ne' && !/Ne hangi element/.test(raw)) return null; // "Ne sembolü bu?"
  // Küçük harfle yazılmış iki harfli sembol: "fe hangi element" ("in", "as", "at" gibi Türkçe kelimeler hariç)
  const kucuk = /^([a-z]{1,2}) (hangi|ne) element\w*$|^([a-z]{1,2}) element\w* (ne|nedir|hangisi)$/.exec(t);
  const x = E.find((y) => y.s === (tirnak || ilk)) || (kucuk && E.find((y) => y.s.toLowerCase() === (kucuk[1] || kucuk[3]) && !/^(bu|su|ne|en|in|at|as|es|o)$/.test(y.s.toLowerCase())));
  return x ? { text: yaz(x) } : null;
}

module.exports = { elementCevap, ELEMENTLER: E };
