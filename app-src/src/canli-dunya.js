// Canlı kaynaklar (0.2.4): yakındaki yerler, kripto para fiyatları, alan adı yaşı, elektrik ve karbon verileri.
// canli.js gibi: cevap modele yazdırılmaz, kaynaktaki veriden kurulur; izin, adres denetimi ve önbellek web-lookup.js'tedir.
module.exports = ({ norm, getJson, getText, source, num, dayText, findPlace, findCountry, uzaklik, NO_LOOKUP }) => {
  // ---------- Bir yerdeki kütüphane, hastane, müze… (Overpass, OpenStreetMap) ----------
  // [sorudaki söz, OpenStreetMap etiketi, yazılacak ad, simge]
  const TUR = [
    [/kutuphane\w*/, '"amenity"="library"', 'kütüphaneler', '📚'], [/hastane\w*/, '"amenity"="hospital"', 'hastaneler', '🏥'], [/muze\w*/, '"tourism"="museum"', 'müzeler', '🏛️'],
    [/sinema (salonu|salonlari)|sinemalar\w*|sinema/, '"amenity"="cinema"', 'sinemalar', '🎬'], [/tiyatro\w*/, '"amenity"="theatre"', 'tiyatrolar', '🎭'], [/(avm|alisveris merkezi)\w*/, '"shop"="mall"', 'alışveriş merkezleri', '🛍️'],
    [/kitapci\w*/, '"shop"="books"', 'kitapçılar', '📖'], [/(kirtasiye)\w*/, '"shop"="stationery"', 'kırtasiyeler', '✏️'], [/universite\w*/, '"amenity"="university"', 'üniversiteler', '🎓'],
    [/(yuzme havuz|havuz)\w*/, '"leisure"="sports_centre"]["sport"="swimming"', 'yüzme havuzları', '🏊'], [/(stadyum|stat|stadlar)\w*/, '"leisure"="stadium"', 'stadyumlar', '🏟️'], [/(kaykay park|skate ?park)\w*/, '"sport"="skateboard"', 'kaykay alanları', '🛹'],
    [/(hayvanat bahce)\w*/, '"tourism"="zoo"', 'hayvanat bahçeleri', '🦁'], [/akvaryum\w*/, '"tourism"="aquarium"', 'akvaryumlar', '🐠'], [/park(lar\w*)?/, '"leisure"="park"', 'parklar', '🌳'],
    [/veteriner\w*/, '"amenity"="veterinary"', 'veterinerler', '🐾'], [/postane\w*|ptt/, '"amenity"="post_office"', 'postaneler', '📮'], [/kaleler\w*|kale/, '"historic"="castle"', 'kaleler', '🏰'],
  ];
  // "müzelerini tanıt" gibi bilgi istekleri ve kişisel cümleler bu işe girmez
  const YER_DEGIL = /\b(nobetci|en (iyi|guzel|buyuk|eski|ucuz|unlu|yakin)|yakinimda\w*|bana yakin|calisi?yor\w*|randevu\w*|fiyat\w*|ucret\w*|bilet\w*|saat\w*|puan\w*|taban|bolum\w*|nedir|kimdir|tarihi|tarihce\w*|neden|niye|nasil|anlat|yaz|hikaye\w*|siir|gittim|gittik|gidecegim|gidiyorum|yatiyor\w*|kaldi\w*|ne zaman|kac|kim|yapildi|kuruldu|savasi\w*|film\w*|dizi\w*|oyun\w*|vizyon\w*|otopark\w*|park (yeri|etme\w*|et\w*|edebil\w*|cezasi)|is ilan\w*|sinavi\w*|hava|kalabalik)\b/;
  function yakinPlan(text, t) {
    if (text.length > 90 || YER_DEGIL.test(t) || NO_LOOKUP.test(t)) return null;
    const tur = TUR.find(([re]) => new RegExp(`(^|\\s)(${re.source})(\\s|$)`).test(t));
    if (!tur) return null;
    // "Kadıköy'de kütüphane var mı", "Kadıköy'deki müzeler", "İzmir müzeleri"
    const soru = /\b(var mi|varmi|nereler\w*|nerelerde|neler|hangileri|hangi|listele\w*|listesi|goster\w*|bul|bulur musun|soyle\w*|oner\w*)\b/.test(t);
    const cogul = /\w{3,}(lar|ler)(i|ini|in)?$/.test(t);
    if (!soru && !cogul) return null;
    const c = findPlace(text);
    if (!c) return null;
    // Yerin adı bir kurumun adıysa ("Ankara Üniversitesi", "Topkapı Müzesi") liste istenmiyor demektir
    if (tur[2] === 'üniversiteler' && !/universiteler|\b(da|de|daki|deki|ta|te|taki|teki)\b|\w(da|de|ta|te|daki|deki|taki|teki) /.test(t)) return null;
    return ['overpass', 'yakin', `${c[0]}: ${tur[2]}`, { sehir: c, etiket: tur[1], ad: tur[2], simge: tur[3] }];
  }
  async function yakin(p, io) {
    const [ad, lat, lon, il] = p.sehir;
    const ilce = il && il !== 'Türkiye';
    const r = ilce ? 6000 : 10000;
    const soru = `[out:json][timeout:9];nwr[${p.etiket}]["name"](around:${r},${lat},${lon});out center tags 200;`;
    const d = await getJson(`https://overpass-api.de/api/interpreter?${new URLSearchParams({ data: soru })}`, io);
    const harita = `${ad} ${p.ad}`;
    // Süresi dolan sorgu 200 döner ama "remark" yazar: yarım listeyi tam gibi göstermeyelim
    if (!d || (d.remark && !d.elements?.length)) return { notFound: true, harita, text: `${ad} için haritayı şu an okuyamadım, uydurmak da istemiyorum. Google Haritalar'dan bakabilirsin: 🗺️` };
    const gorulen = new Set(); const liste = [];
    for (const x of d.elements || []) {
      const g = x.tags || {}; const isim = String(g['name:tr'] || g.name || '').replace(/[*_`[\]<>\n]/g, ' ').replace(/\s+/g, ' ').trim();
      const [y, b] = [x.lat ?? x.center?.lat, x.lon ?? x.center?.lon];
      if (!isim || isim.length > 90 || !Number.isFinite(y) || !Number.isFinite(b) || gorulen.has(norm(isim)) || (p.ad === 'üniversiteler' && !/üniversite|university|akademi|enstitü/i.test(isim)) || g.disused === 'yes' || g.abandoned === 'yes') continue;
      gorulen.add(norm(isim));
      const semt = [g['addr:neighbourhood'] || g['addr:suburb'], g['addr:street']].filter(Boolean).join(', ').replace(/[*_`[\]<>\n]/g, ' ').slice(0, 70);
      // Vikipedi sayfası olan yerler daha bilinendir, üste alınır
      liste.push({ isim, semt, u: uzaklik(lat, lon, y, b), bilinen: !!(g.wikidata || g.wikipedia) });
    }
    if (!liste.length) return { notFound: true, harita, text: `${ad} çevresinde haritada kayıtlı ${p.ad} bulamadım. Bu, hiç yok demek değil; Google Haritalar'dan da bakabilirsin: 🗺️` };
    liste.sort((a, b) => b.bilinen - a.bilinen || a.u - b.u);
    const satir = liste.slice(0, 8).map((x) => `- **${x.isim}**${x.semt ? `: ${x.semt}` : ''} (merkeze ${x.u < 1 ? `${Math.max(100, Math.round(x.u * 10) * 100)} m` : `${num(x.u, 1)} km`})`);
    return {
      text: `**${ad} çevresindeki ${p.ad}** ${p.simge}\n\n${satir.join('\n')}${liste.length > 8 ? `\n\nHaritada ${liste.length >= 195 ? '200\'e yakın' : liste.length} kayıt var, 8 tanesini yazdım.` : ''}\n\nListeyi gönüllüler hazırlıyor; eksik ya da kapanmış yer olabilir. Gitmeden önce açık mı diye bak.`,
      harita, sources: [source('overpass', 'https://www.openstreetmap.org/copyright', '')],
    };
  }

  // ---------- Bitcoin dışındaki kripto paralar (CoinLore) ----------
  const COIN = [[/ethereum classic|etc/, 118, 'Ethereum Classic'], [/bitcoin cash|bch/, 2321, 'Bitcoin Cash'], [/ethereum\w*|eth|eter/, 80, 'Ethereum'], [/solana\w*/, 48543, 'Solana'], [/xrp|ripple\w*/, 58, 'XRP'], [/doge ?coin\w*|doge/, 2, 'Dogecoin'], [/shiba( inu)?( coin)?|shib/, 45088, 'Shiba Inu'],
    [/bnb|binance coin/, 2710, 'BNB'], [/cardano\w*/, 257, 'Cardano'], [/avax|avalanche/, 44883, 'Avalanche'], [/litecoin\w*|ltc/, 1, 'Litecoin'], [/polkadot/, 45219, 'Polkadot'], [/chainlink/, 2751, 'Chainlink'], [/tron|trx/, 2713, 'TRON'],
    [/pepe coin\w*|pepecoin\w*/, 93841, 'Pepe'], [/monero|xmr/, 28, 'Monero'], [/stellar|xlm/, 89, 'Stellar'], [/tether|usdt/, 518, 'Tether'], [/usdc/, 33285, 'USD Coin']];
  const COIN_SOR = /\b(kac (para|dolar|usd|tl|lira|euro)|ne kadar|fiyat\w*|kac|degeri|kactan|kaca)\b/;
  // Gelecek ve "alayım mı" soruları fiyat sorusu değildir; yatırım tavsiyesi verilmez
  const COIN_DEGIL = /\b(yuksel\w*|dus(er|ecek|ecegi)\w*|olur|olacak|olabilir|alayim|almali\w*|alinir|satayim|satmali\w*|tavsiye\w*|oner\w*|yatirim\w*|kazan\w*|neden|niye|nasil|nedir|kim|ne zaman|yilinda|eskiden|gecen|kopek\w*|cins\w*|arz\w*|gas|gwei|madenci\w*)\b|\b20\d\d\b/;
  function coinPlan(text, t) {
    if (!COIN_SOR.test(t) || COIN_DEGIL.test(t) || text.length > 80) return null;
    const c = COIN.find(([re]) => new RegExp(`(^|\\s)(${re.source})(\\s|$)`).test(t));
    if (!c) return null;
    const m = /(?:^|\s)(\d[\d.]*(?:,\d+)?)(?=\s)/.exec(text);
    const adet = m ? Number(m[1].replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : 1;
    // "0.5 ethereum" noktalı ondalıktır
    return adet > 0 && adet < 1e9 ? ['coinlore', 'coin', `${c[2]} fiyatı`, { id: c[1], ad: c[2], adet }] : null;
  }
  const para = (v) => num(v, v >= 100 ? 0 : v >= 1 ? 2 : v >= 0.01 ? 4 : 8);
  async function coin(p, io) {
    const d = await getJson(`https://api.coinlore.net/api/ticker/?id=${p.id}`, io);
    const x = Array.isArray(d) ? d[0] : null; const usd = Number(x?.price_usd);
    if (!x || Number(x.id) !== p.id || !(usd > 0)) return { notFound: true, ara: true, text: `${p.ad} fiyatını kaynakta okuyamadım, uydurmak da istemiyorum. Buradan bakabilirsin:` };
    let tl = 0; // lira karşılığı ayrı kaynaktan; o olmazsa dolar yine yazılır
    try { tl = (await getJson('https://api.frankfurter.dev/v2/rates?base=USD&quotes=TRY', io))?.find((r) => r.quote === 'TRY')?.rate || 0; } catch (e) { if (io.signal?.aborted) throw e; }
    const g = Number(x.percent_change_24h);
    const kaynak = [source('coinlore', 'https://www.coinlore.com/', '')];
    if (tl) kaynak.push(source('frankfurter', 'https://frankfurter.dev/', ''));
    return {
      text: `**${num(p.adet, 6)} ${p.ad} ≈ ${para(usd * p.adet)} dolar${tl ? ` (yaklaşık ${para(usd * tl * p.adet)} TL)` : ''}**${Number.isFinite(g) ? `\n\nSon 24 saatte %${num(Math.abs(g), 1)} ${g < 0 ? 'düştü' : 'yükseldi'}.` : ''}\n\nKripto fiyatları dakikadan dakikaya değişir, borsalar arasında da fark olur. Bu bir yatırım tavsiyesi değildir.`,
      sources: kaynak,
    };
  }

  // ---------- "Bu site güvenilir mi": alan adı ne zaman alınmış (RDAP, kayıt kuruluşlarının kendi servisi) ----------
  const RDAP = { com: 'https://rdap.verisign.com/com/v1/', net: 'https://rdap.verisign.com/net/v1/', org: 'https://rdap.publicinterestregistry.org/rdap/', app: 'https://pubapi.registry.google/rdap/', dev: 'https://pubapi.registry.google/rdap/', xyz: 'https://rdap.centralnic.com/xyz/',
    shop: 'https://rdap.gmoregistry.net/rdap/', info: 'https://rdap.identitydigital.services/rdap/', live: 'https://rdap.identitydigital.services/rdap/', pro: 'https://rdap.identitydigital.services/rdap/', ai: 'https://rdap.identitydigital.services/rdap/',
    online: 'https://rdap.radix.host/rdap/', site: 'https://rdap.radix.host/rdap/', store: 'https://rdap.radix.host/rdap/', club: 'https://rdap.nic.club/', top: 'https://rdap.zdnsgtld.com/top/' };
  const ALAN = /(?:^|[\s"'(])(?:https?:\/\/)?((?:[a-z0-9-]+\.)+([a-z]{2,10}))(?=[\s/"'’?,!:).]|$)/i;
  const ALAN_SOR = /\b(guvenilir\w*|guvenli\w*|guvenebilir\w*|guveneyim|dolandirici\w*|sahte\w*|gercek mi|sahici mi|ne zaman (kuruldu|acildi|alindi|kaydedildi|kayit\w*)|kac yillik|kac yasinda|kayit tarihi|alan adi\w*|domain\w*)\b/;
  function alanPlan(text, t) {
    if (!ALAN_SOR.test(t) || text.length > 160) return null;
    const m = ALAN.exec(text);
    if (!m || !Object.hasOwn(RDAP, m[2].toLowerCase())) return null; // .tr ve ülke uzantılarının açık kaydı yok
    const ad = m[1].toLowerCase().split('.').slice(-2).join('.');
    return /^[a-z0-9][a-z0-9-]{0,61}\.[a-z]+$/.test(ad) ? ['rdap', 'alan', ad, { uzanti: m[2].toLowerCase() }] : null;
  }
  // Sık taklit edilen markalar: adı geçiyor ama asıl sitesi değilse uyarılır
  const MARKA = { trendyol: ['trendyol.com'], hepsiburada: ['hepsiburada.com'], sahibinden: ['sahibinden.com'], amazon: ['amazon.com'], instagram: ['instagram.com'], whatsapp: ['whatsapp.com', 'whatsapp.net'], roblox: ['roblox.com'], steam: ['steampowered.com', 'steamcommunity.com'], netflix: ['netflix.com'], letgo: ['letgo.com'], getir: ['getir.com'], turkiye: [], edevlet: [], ptt: [], discord: ['discord.com', 'discordapp.com'], minecraft: ['minecraft.net'], valorant: [], epicgames: ['epicgames.com'], paypal: ['paypal.com', 'paypal.me'] };
  const GUVEN = 'Kendin şunlara bak:\n- Adres harfi harfine doğru mu? Sahte siteler bir harf değiştirir.\n- Fiyat inanılmayacak kadar ucuz mu, acele mi ettiriyor?\n- Şifre, SMS kodu ya da kart bilgisi istiyorsa girmeden önce bir büyüğüne danış.';
  async function alan(p, io) {
    const d = await getJson(`${RDAP[p.uzanti]}domain/${p.query}`, io);
    const govde = p.query.split('.')[0].replace(/-/g, '');
    const taklit = Object.keys(MARKA).find((m) => govde.includes(m) && !MARKA[m].includes(p.query));
    const uyari = taklit ? `⚠️ Adresin içinde "${taklit}" geçiyor ama bu, bildiğim resmî adresi değil. Çok dikkatli ol.\n\n` : '';
    if (!d) return { notFound: true, text: `**${p.query}** kayıtlarda görünmüyor; böyle bir site olmayabilir. Adresi yanlış yazmış olabilirsin.\n\n${uyari}${GUVEN}`, sources: [source('rdap', `${RDAP[p.uzanti]}domain/${p.query}`, p.query)] };
    const at = new Date((d.events || []).find((e) => e.eventAction === 'registration')?.eventDate || NaN);
    if (!(at.getTime() > 0) || at > Date.now() + 864e5) return { notFound: true, text: `**${p.query}** kayıtlı ama ne zaman alındığı yazmıyor.\n\n${uyari}${GUVEN}` };
    const gun = Math.max(0, Math.floor((Date.now() - at) / 864e5)); const yil = Math.floor(gun / 365.25);
    const yas = yil >= 1 ? `${yil} yıldan uzun süredir` : gun >= 60 ? `${Math.floor(gun / 30.44)} aydır` : `${gun} gündür`;
    const soz = gun < 180 ? '⚠️ **Bu çok yeni bir adres.** Dolandırıcı siteler çoğu zaman yeni açılır; alışveriş yapmadan ve bilgi girmeden önce iyice araştır.'
      : gun < 730 ? 'Çok eski bir adres sayılmaz; tanımadığın bir yerse dikkatli ol.' : 'Eski olması iyi bir işaret ama güvenilir olduğunu tek başına göstermez.';
    return { text: `**${p.query}** adresi ${dayText(at, { year: 'numeric' })} tarihinde alınmış, yani ${yas} kayıtlı.\n\n${uyari}${soz}\n\n${GUVEN}`, sources: [source('rdap', `${RDAP[p.uzanti]}domain/${p.query}`, p.query)] };
  }

  // ---------- Elektrik, karbon, elektrikli araba (Our World in Data) ----------
  const ISO3 = Object.fromEntries(('AF:AFG AL:ALB DZ:DZA AD:AND AO:AGO AG:ATG AR:ARG AM:ARM AU:AUS AT:AUT AZ:AZE BS:BHS BH:BHR BD:BGD BB:BRB BY:BLR BE:BEL BZ:BLZ BJ:BEN BT:BTN BO:BOL BA:BIH BW:BWA BR:BRA BN:BRN BG:BGR BF:BFA BI:BDI KH:KHM CM:CMR CA:CAN CV:CPV CF:CAF TD:TCD CL:CHL CN:CHN CO:COL KM:COM CG:COG CD:COD CR:CRI CI:CIV HR:HRV CU:CUB CY:CYP CZ:CZE DK:DNK DJ:DJI DM:DMA DO:DOM EC:ECU EG:EGY SV:SLV GQ:GNQ '
    + 'ER:ERI EE:EST ET:ETH FJ:FJI FI:FIN FR:FRA GA:GAB GM:GMB GE:GEO DE:DEU GH:GHA GR:GRC GD:GRD GT:GTM GN:GIN GW:GNB GY:GUY HT:HTI HN:HND HU:HUN IS:ISL IN:IND ID:IDN IR:IRN IQ:IRQ IE:IRL IL:ISR IT:ITA JM:JAM JP:JPN JO:JOR KZ:KAZ KE:KEN KR:KOR KW:KWT KG:KGZ LA:LAO LV:LVA LB:LBN LS:LSO LR:LBR LY:LBY LI:LIE LT:LTU LU:LUX MG:MDG MW:MWI MY:MYS MV:MDV ML:MLI MT:MLT MR:MRT MU:MUS MX:MEX MD:MDA MN:MNG '
    + 'ME:MNE MA:MAR MZ:MOZ MM:MMR NA:NAM NP:NPL NL:NLD NZ:NZL NI:NIC NE:NER NG:NGA KP:PRK MK:MKD NO:NOR OM:OMN PK:PAK PA:PAN PG:PNG PY:PRY PE:PER PH:PHL PL:POL PT:PRT QA:QAT RO:ROU RU:RUS RW:RWA SA:SAU SN:SEN RS:SRB SC:SYC SL:SLE SG:SGP SK:SVK SI:SVN SO:SOM ZA:ZAF SS:SSD ES:ESP LK:LKA SD:SDN SE:SWE CH:CHE SY:SYR TJ:TJK TZ:TZA TH:THA TL:TLS TG:TGO TN:TUN TR:TUR TM:TKM UG:UGA UA:UKR AE:ARE GB:GBR US:USA UY:URY UZ:UZB VE:VEN VN:VNM YE:YEM ZM:ZMB ZW:ZWE WLD:OWID_WRL').split(' ').map((x) => x.split(':')));
  const KAYNAK = [['Coal', 'kömür', /\bkomur\w*/], ['Gas', 'doğal gaz', /\b(dogal ?gaz|gaz)\w*/], ['Hydropower', 'su gücü', /\b(hidro\w*|baraj\w*|su gucu\w*|sudan)\b/], ['Solar', 'güneş', /\bgunes\w*/], ['Wind', 'rüzgâr', /\bruzgar\w*/], ['Nuclear', 'nükleer', /\bnukleer\w*/], ['Bioenergy', 'biyoenerji', /\bbiyo\w*/], ['Other renewables', 'jeotermal ve diğer yenilenebilirler', /\bjeotermal\w*/], ['Oil', 'petrol', /\bpetrol\w*/]];
  const YENILENEBILIR = ['Hydropower', 'Solar', 'Wind', 'Bioenergy', 'Other renewables'];
  const OWID_DEGIL = /\b(neden|niye|nasil|nedir$|ne demek|sirala\w*|en (cok|az|yuksek|dusuk|buyuk|temiz|kirli)|azalt\w*|onle\w*|yaz|anlat|hikaye|fatura\w*|kac (tl|lira)|fiyat\w*|kesinti\w*|kesil\w*|santral\w* (nerede|kac)|fark\w*|olacak|yilinda|gelecekte)\b|\b(1[89]|20)\d\d\b/;
  function owidPlan(text, t) {
    if (OWID_DEGIL.test(t) || text.length > 120) return null;
    const oran = /\b(ne kadar\w*|yuzde\w*|kac\w*|oran\w*|pay\w*|miktar\w*|neyden|nelerden|nereden|hangi kaynak\w*|kaynaklari)\b/.test(t);
    if (!oran) return null;
    let k = null;
    if (/\b(karbon (sali\w*|emisyon\w*|ayak izi)|co2|karbondioksit (sali\w*|emisyon\w*))/.test(t)) k = 'karbon';
    else if (/\belektrikli (araba|arac|otomobil)\w*/.test(t)) k = 'araba';
    else if (/\belektri[kg]\w*/.test(t) && (/\b(uret\w*|neyden|nelerden|hangi kaynak\w*|kaynaklari|yenilenebilir\w*)\b/.test(t) || KAYNAK.some(([, , re]) => re.test(t)))) k = 'elektrik';
    const c = k && findCountry(text);
    if (!c || !ISO3[c.code]) return null;
    return ['owid', 'cevre', `${c.name}: ${{ karbon: 'karbondioksit salımı', araba: 'elektrikli araba payı', elektrik: 'elektrik kaynakları' }[k]}`, { ulke: c.name, iso: ISO3[c.code], konu: k, soru: t }];
  }
  function csvOku(yazi, iso) {
    const [bas, ...satir] = String(yazi || '').trim().split(/\r?\n/).map((x) => (x.includes('"') ? [...x.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map((m) => m[1] ?? m[2]) : x.split(',')));
    if (!bas || bas[1] !== 'Code' || bas[2] !== 'Year') return null;
    const al = (kod) => satir.filter((s) => s[1] === kod && s.length === bas.length).map((s) => Object.fromEntries(bas.map((b, i) => [b, i > 1 && s[i] !== '' ? Number(s[i]) : s[i]]))).sort((a, b) => b.Year - a.Year);
    return { bas, ulke: al(iso), dunya: al('OWID_WRL') };
  }
  async function cevre(p, io) {
    const grafik = { karbon: 'co-emissions-per-capita', araba: 'electric-car-sales-share', elektrik: 'share-elec-by-source' }[p.konu];
    const adres = (g) => `https://ourworldindata.org/grapher/${g}.csv?csvType=filtered&country=${p.iso === 'OWID_WRL' ? '~OWID_WRL' : `${p.iso}~OWID_WRL`}&time=2021..latest`;
    const v = csvOku(await getText(adres(grafik), io), p.iso);
    const yok = { notFound: true, ara: true, text: `${p.ulke} için bu veriyi kaynakta bulamadım, uydurmak da istemiyorum.` };
    const s = v?.ulke[0];
    if (!s) return yok;
    const deger = v.bas[3]; const dunya = p.iso !== 'OWID_WRL' && v.dunya.find((x) => x.Year === s.Year);
    const sources = [source('owid', `https://ourworldindata.org/grapher/${grafik}`, { karbon: 'Global Carbon Budget', araba: 'Uluslararası Enerji Ajansı', elektrik: 'Ember' }[p.konu])];
    const yuzde = (x) => `%${num(x, x < 1 ? 2 : 1)}`;
    if (p.konu === 'araba') {
      if (!(s[deger] >= 0 && s[deger] <= 100)) return yok;
      return { text: `**${p.ulke}: ${s.Year} yılında satılan yeni arabaların ${yuzde(s[deger])} kadarı elektrikliydi.** 🚗\n\n${dunya ? `Dünya ortalaması aynı yıl ${yuzde(dunya[deger])}. ` : ''}Bu sayıya şarj edilebilen hibrit arabalar da girer; yoldaki bütün arabaların oranı değildir.`, sources };
    }
    if (p.konu === 'karbon') {
      if (!(s[deger] >= 0)) return yok;
      let toplam = '';
      const t = csvOku(await getText(adres('annual-co2-emissions-per-country'), io), p.iso);
      const ts = t?.ulke.find((x) => x.Year === s.Year);
      if (ts && ts[t.bas[3]] > 0) { const m = ts[t.bas[3]] / 1e6; toplam = `\n- **Toplam:** ${m >= 1000 ? `${num(m / 1000, 1)} milyar` : num(m, m < 10 ? 1 : 0) + ' milyon'} ton`; }
      return { text: `**${p.ulke}, karbondioksit salımı (${s.Year})** 🌍\n\n- **Kişi başına:** ${num(s[deger], 1)} ton${toplam}${dunya ? `\n- **Dünya ortalaması:** kişi başına ${num(dunya[deger], 1)} ton` : ''}\n\nFosil yakıtlar ve sanayi sayılır; orman kesimi ve arazi kullanımı bu sayıya girmez.`, sources };
    }
    const var_ = KAYNAK.filter(([k]) => Number.isFinite(s[k]));
    const top = var_.reduce((n, [k]) => n + s[k], 0);
    if (var_.length < 5 || top < 90 || top > 110) return yok; // tablo değişmiş ya da eksik
    const yen = YENILENEBILIR.reduce((n, k) => n + (Number.isFinite(s[k]) ? s[k] : 0), 0);
    // Tek bir kaynak ("güneşten") sorulduysa önce o yazılır
    const tek = KAYNAK.find(([k, , re]) => re.test(p.soru) && Number.isFinite(s[k]));
    const bas = tek ? `**${p.ulke}, ${s.Year} yılında elektriğinin ${yuzde(s[tek[0]])} kadarını ${tek[1]} ile üretti.** ⚡` : /yenilenebilir/.test(p.soru) ? `**${p.ulke}, ${s.Year} yılında elektriğinin ${yuzde(yen)} kadarını yenilenebilir kaynaklardan üretti.** ⚡` : `**${p.ulke} elektriğini neyden üretiyor (${s.Year})** ⚡`;
    const satir = var_.filter(([k]) => s[k] >= 0.05).sort((a, b) => s[b[0]] - s[a[0]]).map(([k, ad]) => `- **${ad[0].toLocaleUpperCase('tr')}${ad.slice(1)}:** ${yuzde(s[k])}`);
    return { text: `${bas}\n\n${satir.join('\n')}\n\nYenilenebilir kaynakların toplamı: **${yuzde(yen)}**.`, sources };
  }

  // Kripto sorusu döviz kuralından önce sorulmalı: "ethereum kaç dolar" dolar kuru sanılıyordu
  const planla = (text, t) => alanPlan(text, t) || owidPlan(text, t) || yakinPlan(text, t);
  return { coinPlan, planla, RUN: { yakin, coin, alan, cevre } };
};
