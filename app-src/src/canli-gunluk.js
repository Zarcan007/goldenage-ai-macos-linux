// Canlı kaynaklar (0.2.3): bedava oyunlar, iki şehir arası yol, İSPARK ve İstanbul trafiği, depremler.
// canli.js gibi: cevap modele yazdırılmaz, kaynaktaki veriden kurulur; izin, adres denetimi ve önbellek web-lookup.js'tedir.
module.exports = ({ norm, getJson, source, num, dayText, findCity, NO_LOOKUP, CITIES }) => {
  const saat = (d) => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const rad = (x) => (x * Math.PI) / 180;
  // Kuş uçuşu uzaklık (km)
  const uzaklik = (a, b, c, d) => 12742 * Math.asin(Math.sqrt(Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2));

  // ---------- Bedava oyunlar (GamerPower) ----------
  const BEDAVA = '(bedava|ucretsiz|beles)';
  const OYUN_SOR = new RegExp(`\\b${BEDAVA} (olan |dagitilan |verilen |pc |steam |epic( games)? |playstation |ps[45] |xbox |mobil |android |bilgisayar )*oyun(lar|lari|larin)?\\b|\\b(hangi|ne) oyun(lar|u|lari)? .{0,20}\\b(${BEDAVA}|veriyor|dagitiyor)\\b|\\boyun(lar|lari)? .{0,12}\\b${BEDAVA} (dagitiliyor|veriliyor|oldu|var mi)\\b|\\bepic( games)?\\b.{0,30}\\b(${BEDAVA}|ne veriyor|hangi oyun\\w*|haftanin oyunu)\\b`);
  const OYUN_DEGIL = /\b(yap(alim|mak|sana|ar|iyorum)?|yaz|kodla\w*|roblox\w*|minecraft\w*|gta\w*|valorant\w*|fortnite\w*|pubg\w*|brawl|fifa\w*|crack\w*|korsan\w*|torrent\w*|hile\w*|bahis\w*|kumar\w*|casino|bonus\w*|cevrimsiz|internetsiz|tarayici\w*|para|nedir|neden|niye|kac)\b/;
  const PLATFORM = [[/\bps ?5|playstation 5\b/, 'ps5', 'PlayStation 5'], [/\bps ?4|playstation\b/, 'ps4', 'PlayStation 4'], [/\bxbox\b/, 'xbox-series-xs', 'Xbox'], [/\b(android|mobil|telefon\w*)\b/, 'android', 'Android'], [/\b(iphone|ios)\b/, 'ios', 'iPhone'], [/\bsteam\b/, 'steam', 'Steam'], [/\bepic\b/, 'epic-games-store', 'Epic Games'], [/\bgog\b/, 'gog', 'GOG']];
  function oyunPlan(t) {
    if (!OYUN_SOR.test(t) || OYUN_DEGIL.test(t) || NO_LOOKUP.test(t)) return null;
    const p = PLATFORM.find(([re]) => re.test(t)) || [null, 'pc', 'bilgisayar'];
    return ['gamerpower', 'oyun', `Şu an bedava olan oyunlar (${p[2]})`, { platform: p[1], ad: p[2] }];
  }
  const UYGUNSUZ = /\b(adult|hentai|nsfw|sex\w*|erotic\w*|18\+|nud\w+|lewd|waifu\w*|casino|gambl\w*|betting|slots?)\b/i;
  const MAGAZA = [[/epic/i, 'Epic Games'], [/steam/i, 'Steam'], [/gog/i, 'GOG'], [/ubisoft/i, 'Ubisoft'], [/playstation/i, 'PlayStation'], [/xbox/i, 'Xbox'], [/android/i, 'Google Play'], [/ios/i, 'App Store'], [/itch/i, 'itch.io']];
  async function oyun(p, io) {
    const d = await getJson(`https://www.gamerpower.com/api/giveaways?platform=${encodeURIComponent(p.platform)}&type=game&sort-by=popularity`, io);
    const simdi = Date.now();
    const liste = (Array.isArray(d) ? d : []).map((x) => {
      const magaza = MAGAZA.findIndex(([re]) => re.test(x.platforms || ''));
      const bitis = /^\d{4}-\d\d-\d\d/.test(x.end_date) ? new Date(x.end_date.replace(' ', 'T')) : null;
      return { ad: String(x.title || '').replace(/\s*\([^)]*\)\s*(\w+ )?Giveaway$|\s*Giveaway$/i, '').trim(), magaza, bitis, fiyat: /^\$[1-9]/.test(x.worth) ? x.worth : '', x };
    // Anahtar (key) dağıtan siteler üyelik ve takip istiyor: sadece mağazanın kendi verdiği oyunlar yazılır
    }).filter((o) => o.ad && o.magaza >= 0 && o.x.status === 'Active' && (!o.bitis || o.bitis > simdi) && !/\bkeys?\b/i.test(o.x.title) && !UYGUNSUZ.test(`${o.x.title} ${o.x.description}`));
    if (!liste.length) return { notFound: true, ara: true, text: `Şu an ${p.ad} için bedava dağıtılan bir oyun bulamadım. Buradan da bakabilirsin: 🎮` };
    liste.sort((a, b) => (a.magaza === 8) - (b.magaza === 8) || parseFloat(b.fiyat.slice(1) || 0) - parseFloat(a.fiyat.slice(1) || 0));
    const satir = liste.slice(0, 8).map((o) => `- **${o.ad}** (${MAGAZA[o.magaza][1]})${o.fiyat ? `, normalde ${o.fiyat.replace('.', ',')}` : ''}${o.bitis ? `, son gün ${dayText(o.bitis)}` : ''}`);
    return {
      text: `Şu an bedava dağıtılan oyunlar${p.platform === 'pc' ? '' : ` (${p.ad})`}: 🎮\n\n${satir.join('\n')}\n\nOyunu mağazanın kendi sitesinden al; kart bilgisi ya da şifre isteyen başka sitelere güvenme. Bazıları Türkiye'de kapalı olabilir.`,
      sources: [source('gamerpower', 'https://www.gamerpower.com/', '')],
    };
  }

  // ---------- İki şehir arası yol (OSRM, OpenStreetMap) ----------
  const YOL_SOR = /\b(kac (km|kilometre|saat|dakika)|ne kadar (surer|surede|uzak\w*|tutar|yol)|mesafe\w*|uzaklig\w*|kus ucusu|kac saatte|kac saatlik)\b/;
  const YOL_DEGIL = /\b(saat farki|ucak\w*|ucus (suresi|saati)|tren\w*|hizli tren|yht|otobus\w*|bilet\w*|yuru\w*|bisiklet\w*|gemi\w*|fiyat\w*|kac (tl|lira)|benzin\w*|yakit\w*|nufus\w*|yuzolcum\w*|savas\w*|maraton\w*|kosu\w*|isik yili|gezegen\w*)\b/;
  const YOL_AT = /^(..?|kac|saat|saatte|arasi|arasinda|aradaki|mesafe\w*|yol\w*|araba\w*|ile|kadar|sur(er|uyor|ede)|kus|ucusu|tam|uzak\w*|kilometre|dakika|git\w*|otoyol\w*|var|nasil)$/;
  // Yol sorusunda şehir ekiyle yazılır: "izmirden vana". Burada iki şehir birden arandığı için "van", "ordu" gibi adlar da alınır
  const ADLA = new Map();
  for (const c of CITIES) { const n = norm(c[0]); if (!ADLA.has(n)) ADLA.set(n, c); }
  const sehirBul = (x) => { const n = norm(x).replace(/ (dan|den|tan|ten|ya|ye|a|e|in|un|nin|nun)$/, '$1'); return ADLA.get(n) || ADLA.get(n.replace(/(dan|den|tan|ten|ya|ye|a|e)$/, '')) || null; };
  function yolPlan(text, t) {
    if (!YOL_SOR.test(t) || (YOL_DEGIL.test(t) && !/\bkus ucusu\b/.test(t)) || text.length > 110) return null;
    const sehir = [];
    const w = text.replace(/[-–—/→]/g, ' ').replace(/[?!.,;:"“”()]/g, ' ').split(/\s+/).filter(Boolean);
    for (let k = 0; k < w.length; k++) {
      const c = (w[k + 1] && sehirBul(`${w[k]} ${w[k + 1]}`)) || (YOL_AT.test(norm(w[k])) ? null : sehirBul(w[k]) || findCity(w[k]));
      if (!c) continue;
      if (norm(c[0]).includes(' ')) k++;
      if (!sehir.includes(c)) sehir.push(c);
    }
    return sehir.length === 2 ? ['osrm', 'yol', `${sehir[0][0]} → ${sehir[1][0]}`, { a: sehir[0], b: sehir[1] }] : null;
  }
  async function yol(p, io) {
    const [[an, a1, a2], [bn, b1, b2]] = [p.a, p.b];
    const kus = Math.round(uzaklik(a1, a2, b1, b2));
    let r = null;
    // Deniz aşırı yerlerde yol yok: kaynak hata döndürür, kuş uçuşu uzaklık yine de doğrudur
    if (kus < 5000) { try { r = (await getJson(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${a2},${a1};${b2},${b1}?overview=false`, io))?.routes?.[0]; } catch (e) { if (!/\(400\)/.test(e.message)) throw e; } }
    if (!r?.distance) return { text: `**${an} ile ${bn} arası kuş uçuşu yaklaşık ${num(kus, 0)} km.**\n\nİki yer arasında arabayla gidilebilecek bir yol bulamadım.`, sources: [source('osrm', 'https://www.openstreetmap.org/copyright', '')] };
    const dk = Math.round(r.duration / 60 / 5) * 5;
    const sure = `${dk >= 60 ? `${Math.floor(dk / 60)} saat` : ''}${dk % 60 ? ` ${dk % 60} dakika` : ''}`.trim() || 'birkaç dakika';
    return {
      text: `**${an} ile ${bn} arası arabayla yaklaşık ${num(r.distance / 1000, 0)} km.**\n\n- **Süre:** Yaklaşık ${sure} (mola ve trafik hariç)\n- **Kuş uçuşu:** ${num(kus, 0)} km\n\nŞehir merkezleri arasındaki yolu hesapladım; seçtiğin yola göre değişebilir.`,
      harita: `${an} ${bn} yol tarifi`,
      sources: [source('osrm', 'https://www.openstreetmap.org/copyright', '')],
    };
  }

  // ---------- İstanbul: İSPARK otoparkları ve trafik (İBB) ----------
  const ILCE = ['Ümraniye', 'Şişli', 'Kağıthane', 'Eyüpsultan', 'Üsküdar', 'Beşiktaş', 'Fatih', 'Beyoğlu', 'Büyükçekmece', 'Arnavutköy', 'Bakırköy', 'Sarıyer', 'Avcılar', 'Bağcılar', 'Bahçelievler', 'Başakşehir', 'Bayrampaşa', 'Beykoz', 'Kadıköy', 'Ataşehir', 'Kartal', 'Esenler', 'Güngören', 'Çekmeköy', 'Zeytinburnu', 'Esenyurt', 'Gaziosmanpaşa', 'Pendik', 'Maltepe', 'Beylikdüzü', 'Küçükçekmece', 'Sultanbeyli', 'Sultangazi', 'Tuzla'];
  const SEMT = { taksim: 'Beyoğlu', eminonu: 'Fatih', aksaray: 'Fatih', sultanahmet: 'Fatih', mecidiyekoy: 'Şişli', levent: 'Beşiktaş', ortakoy: 'Beşiktaş', karakoy: 'Beyoğlu', eyup: 'Eyüpsultan', bostanci: 'Kadıköy', moda: 'Kadıköy' };
  function istanbulPlan(t) {
    if (/\b(ispark\w*|otopark\w*)\b/.test(t) && !/\b(nedir|ne demek|oyun\w*|kanun\w*|yonetmelig\w*|ceza\w*|is ilan\w*|maas\w*|abone\w*|ucret\w*|fiyat\w*|kac (tl|lira)|site(de|nin|miz\w*)|apartman\w*|yaz|hikaye|ingilizce\w*)\b/.test(t)) {
      const ilce = ILCE.find((x) => new RegExp(`\\b${norm(x)}`).test(t)) || SEMT[Object.keys(SEMT).find((x) => new RegExp(`\\b${x}`).test(t))];
      if (!ilce && !/\bispark|\bistanbul/.test(t)) return null; // başka şehrin otoparkı bu kaynakta yok
      return ['ibb', 'otopark', ilce ? `${ilce} İSPARK otoparkları` : 'İSPARK otoparkları', { ilce: ilce || '' }];
    }
    if (/\bistanbul\w*\b/.test(t) && /\btrafi[kg]\w* (nasil|yogun\w*|ne durumda|durumu|var mi|acik mi|cok mu)|\btrafi[kg]\w* .{0,12}(simdi|su an) (nasil|yogun\w*)/.test(t) && !/\b(yarin|neden|niye|cezasi|kaza\w*|cozum\w*|genelde|genellikle|her zaman)\b/.test(t)) return ['ibb', 'trafik', 'İstanbul trafik yoğunluğu'];
    return null;
  }
  async function otopark(p, io) {
    const d = await getJson('https://api.ibb.gov.tr/ispark/Park', io);
    const hepsi = (Array.isArray(d) ? d : []).filter((x) => x.isOpen === 1 && x.parkName && Number.isInteger(x.capacity) && Number.isInteger(x.emptyCapacity) && x.emptyCapacity <= x.capacity);
    if (!hepsi.length) return { notFound: true, harita: `${p.ilce} otopark`.trim(), text: 'İSPARK\'ın güncel listesini okuyamadım, uydurmak da istemiyorum. Haritadan bakabilirsin: 🅿️' };
    const kaynak = [source('ibb', 'https://data.ibb.gov.tr/dataset/ispark-otopark-bilgileri-web-servisi', 'İSPARK')];
    if (!p.ilce) return { text: `İSPARK'ın şu an açık ${hepsi.length} otoparkında toplam **${num(hepsi.reduce((n, x) => n + x.emptyCapacity, 0), 0)} boş yer** var.\n\nHangi ilçeye bakayım? Örneğin "Kadıköy'de otopark var mı" yazabilirsin. 🅿️`, sources: kaynak };
    const ara = norm(p.ilce).replace('eyupsultan', 'eyup');
    const yer = hepsi.filter((x) => norm(x.district).startsWith(ara)).sort((a, b) => b.emptyCapacity - a.emptyCapacity);
    if (!yer.length) return { notFound: true, harita: `${p.ilce} otopark`, text: `${p.ilce} için İSPARK listesinde şu an açık bir otopark göremedim. Haritadan diğer otoparklara bakabilirsin: 🅿️` };
    const satir = yer.slice(0, 6).map((x) => `- **${x.parkName}:** ${x.emptyCapacity ? `${x.emptyCapacity} boş yer` : 'dolu'} (${x.capacity} araçlık${x.workHours ? `, ${String(x.workHours).toLocaleLowerCase('tr')}` : ''}${x.freeTime ? `, ilk ${x.freeTime} dakika ücretsiz` : ''})`);
    return { text: `**${p.ilce} İSPARK otoparkları** 🅿️\n\n${satir.join('\n')}${yer.length > 6 ? `\n\nİlçede açık ${yer.length} İSPARK otoparkı var, en boş 6 tanesini yazdım.` : ''}\n\nBoş yer sayısı sen gidene kadar değişebilir.`, harita: `${yer[0].parkName} İSPARK ${p.ilce}`, sources: kaynak };
  }
  async function trafik(_p, io) {
    const d = await getJson('https://api.ibb.gov.tr/tkmservices/api/TrafficData/v1/TrafficIndex_Sc1_Cont', io);
    const [g, an, av] = [d?.TI, d?.TI_An, d?.TI_Av];
    if (![g, an, av].every((x) => Number.isFinite(x) && x >= 0 && x <= 100)) return { notFound: true, harita: 'İstanbul trafik', text: 'İstanbul\'un trafik yoğunluğunu kaynakta okuyamadım. Haritadan bakabilirsin: 🚗' };
    const soz = g >= 70 ? 'çok yoğun' : g >= 50 ? 'yoğun' : g >= 30 ? 'orta' : 'açık';
    return { text: `**İstanbul'da trafik şu an ${soz}: yoğunluk %${g}.** 🚗\n\n- **Anadolu Yakası:** %${an}\n- **Avrupa Yakası:** %${av}\n\nBu sayı bütün şehrin ortalaması, senin yolun farklı olabilir.`, harita: 'İstanbul trafik', sources: [source('ibb', 'https://data.ibb.gov.tr/dataset/istanbul-trafik-indeksi', 'Trafik indeksi')] };
  }

  // ---------- Depremler (EMSC; ulaşılamazsa USGS, bkz. web-lookup.js) ----------
  // "Şu an deprem oluyor" acil durumdur, chat-safety.js cevaplar; "deprem nasıl oluşur" da bilgi sorusudur
  function depremPlan(text, t) {
    const sor = /\bson deprem(ler)?\b|\bdeprem (mi )?oldu( mu)?\b|\bdeprem(ler)? listesi|\b(bugun|az once|demin|dun) .{0,20}deprem|\b(az once|demin|simdi) .{0,15}(sallandik|sarsil\w*|sarsinti)|\bsarsinti (mi )?oldu|\bsallandik mi\b/;
    if (!sor.test(t) || /oluyor|\b(19|20)\d\d\b|\bneden\b|\bnasil\b/.test(t)) return null;
    const c = findCity(text);
    const sehir = c && c[1] > 35 && c[1] < 43 && c[2] > 25 && c[2] < 45.5 ? c : null;
    return ['emsc', 'deprem', 'Türkiye çevresinde son 7 gün', { ...(sehir && { sehir }) }];
  }
  const TR_SEHIR = CITIES.filter((c) => c[1] > 34 && c[1] < 44 && c[2] > 23 && c[2] < 47);
  function yakin(lat, lon) {
    let en = null;
    for (const c of TR_SEHIR) { const u = uzaklik(lat, lon, c[1], c[2]); if (!en || u < en.u) en = { c, u }; }
    if (!en || en.u > 150) return 'denizde ya da sınır dışında';
    const il = en.c[3] && en.c[3] !== 'Türkiye' ? `, ${en.c[3]}` : '';
    return `${en.c[0]}${il} ${en.u < 8 ? 'yakını' : `(${Math.round(en.u)} km uzağı)`}`;
  }
  async function deprem(p, io, eski) {
    const bas = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    let d;
    try { d = await getJson(`https://www.seismicportal.eu/fdsnws/event/1/query?format=json&minlat=35.5&maxlat=42.5&minlon=25.5&maxlon=45&orderby=time&minmag=2&limit=300&start=${bas}`, io); } catch (e) { if (io.signal?.aborted) throw e; return eski(p, io); }
    const hepsi = (d?.features || []).map((f) => f.properties).filter((q) => q?.evtype === 'ke' && Number.isFinite(q.mag) && Number.isFinite(Date.parse(q.time)));
    if (!hepsi.length) return eski(p, io);
    const yaz = (q) => { const at = new Date(q.time); return `- **${q.mag.toFixed(1).replace('.', ',')}** büyüklüğünde, ${yakin(q.lat, q.lon)}, ${dayText(at)} ${saat(at)}`; };
    const not = 'Yeni bir deprem listeye birkaç dakika geç girebilir, büyüklüğü de sonradan düzeltilebilir. Kesin bilgi için AFAD\'a bak. Sarsıntı hissettiysen ve tehlike varsa 112\'yi ara.';
    const sources = [source('emsc', 'https://www.seismicportal.eu/', '')];
    if (p.sehir) {
      const [ad, lat, lon] = p.sehir;
      const cevre = hepsi.filter((q) => uzaklik(lat, lon, q.lat, q.lon) <= 120);
      if (cevre.length) return { text: `**${ad} çevresinde (120 km) son 7 gündeki depremler**, en yenisi üstte:\n\n${cevre.slice(0, 6).map(yaz).join('\n')}\n\n${not}`, sources };
      return { text: `**${ad} çevresinde (120 km) son 7 günde 2 ve üstü büyüklükte deprem görünmüyor.**\n\nTürkiye çevresindeki en yenileri:\n\n${hepsi.slice(0, 3).map(yaz).join('\n')}\n\n${not}`, sources };
    }
    const enb = hepsi.reduce((a, b) => (b.mag > a.mag ? b : a));
    return { text: `**Türkiye ve çevresindeki son depremler**, en yenisi üstte:\n\n${hepsi.slice(0, 6).map(yaz).join('\n')}\n\nSon 7 günün en büyüğü:\n\n${yaz(enb)}\n\n${not}`, sources };
  }

  const planla = (text, t) => depremPlan(text, t) || istanbulPlan(t) || oyunPlan(t) || yolPlan(text, t);
  return { planla, RUN: { oyun, yol, otopark, trafik, deprem }, uzaklik };
};
