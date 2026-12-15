// Fotoğraf isteklerinde sık geçen Türkçe kelimelerin İngilizcesi.
// Küçük sohbet modeli Türkçe kelimeleri bazen yanlış çeviriyor ("fil" → "kuş"). İstekteki kelimeler
// bu sözlükte bulunur ve modele ipucu olarak verilir; böylece çeviri çok daha doğru olur.
// Kelimeler ek almış hâlde de bulunur: "kedisi", "dağların", "ejderhalı" gibi.

const WORDS = {
  // Hayvanlar
  kedi: 'cat', yavru: 'baby', köpek: 'dog', kopek: 'dog', kuçu: 'puppy', at: 'horse', midilli: 'pony', inek: 'cow', öküz: 'ox',
  koyun: 'sheep', kuzu: 'lamb', keçi: 'goat', domuz: 'pig', tavuk: 'chicken', civciv: 'chick', horoz: 'rooster',
  ördek: 'duck', kaz: 'goose', kuş: 'bird', serçe: 'sparrow', güvercin: 'pigeon', kartal: 'eagle', şahin: 'hawk',
  baykuş: 'owl', papağan: 'parrot', penguen: 'penguin', flamingo: 'flamingo', tavus: 'peacock', kuğu: 'swan',
  aslan: 'lion', kaplan: 'tiger', leopar: 'leopard', çita: 'cheetah', ayı: 'bear', panda: 'panda', kurt: 'wolf',
  tilki: 'fox', tavşan: 'rabbit', sincap: 'squirrel', fare: 'mouse', sıçan: 'rat', kirpi: 'hedgehog', fil: 'elephant',
  zürafa: 'giraffe', zebra: 'zebra', gergedan: 'rhino', suaygırı: 'hippo', maymun: 'monkey', goril: 'gorilla',
  deve: 'camel', geyik: 'deer', kanguru: 'kangaroo', koala: 'koala', yılan: 'snake', kertenkele: 'lizard',
  kaplumbağa: 'turtle', timsah: 'crocodile', kurbağa: 'frog', balık: 'fish', köpekbalığı: 'shark', yunus: 'dolphin',
  balina: 'whale', ahtapot: 'octopus', yengeç: 'crab', denizanası: 'jellyfish', denizyıldızı: 'starfish',
  kelebek: 'butterfly', arı: 'bee', karınca: 'ant', örümcek: 'spider', uğurböceği: 'ladybug', böcek: 'bug',
  salyangoz: 'snail', solucan: 'worm', dinozor: 'dinosaur', ejderha: 'dragon', ejder: 'dragon', tekboynuz: 'unicorn',
  unicorn: 'unicorn', anka: 'phoenix', denizkızı: 'mermaid', peri: 'fairy', canavar: 'monster', hayalet: 'ghost',
  zombi: 'zombie', vampir: 'vampire', cadı: 'witch', büyücü: 'wizard', dev: 'giant', cüce: 'dwarf', elf: 'elf',
  robot: 'robot', uzaylı: 'alien',

  // İnsanlar
  insan: 'person', adam: 'man', kadın: 'woman', erkek: 'boy', kız: 'girl', çocuk: 'child', bebek: 'baby',
  dede: 'grandfather', büyükbaba: 'grandfather', nine: 'grandmother', büyükanne: 'grandmother', anne: 'mother',
  baba: 'father', kardeş: 'sibling', aile: 'family', arkadaş: 'friend', öğretmen: 'teacher', öğrenci: 'student',
  doktor: 'doctor', hemşire: 'nurse', polis: 'police officer', itfaiyeci: 'firefighter', asker: 'soldier',
  pilot: 'pilot', astronot: 'astronaut', bilim: 'science', bilimci: 'scientist', şövalye: 'knight',
  prens: 'prince', prenses: 'princess', kral: 'king', kraliçe: 'queen', korsan: 'pirate', ninja: 'ninja',
  samuray: 'samurai', kovboy: 'cowboy', aşçı: 'chef', çiftçi: 'farmer', balıkçı: 'fisherman', ressam: 'painter',
  müzisyen: 'musician', futbolcu: 'football player', sporcu: 'athlete', kahraman: 'hero', süper: 'super',
  yaşlı: 'old', genç: 'young', gülümseyen: 'smiling', gülen: 'laughing', ağlayan: 'crying', mutlu: 'happy',
  üzgün: 'sad', kızgın: 'angry', şaşkın: 'surprised', uyuyan: 'sleeping', koşan: 'running', yürüyen: 'walking',
  oturan: 'sitting', uçan: 'flying', yüzen: 'swimming', dans: 'dance', oynayan: 'playing', okuyan: 'reading',
  yazan: 'writing', yiyen: 'eating', içen: 'drinking', bakan: 'looking', tutan: 'holding', giyen: 'wearing',
  sürücü: 'driver', süren: 'driving', binen: 'riding',

  // Doğa ve yerler
  dağ: 'mountain', tepe: 'hill', orman: 'forest', ağaç: 'tree', çiçek: 'flower', gül: 'rose', lale: 'tulip',
  papatya: 'daisy', ayçiçeği: 'sunflower', çimen: 'grass', çim: 'grass', yaprak: 'leaf', bahçe: 'garden',
  park: 'park', deniz: 'sea', okyanus: 'ocean', göl: 'lake', nehir: 'river', ırmak: 'river', şelale: 'waterfall',
  plaj: 'beach', sahil: 'coast', kum: 'sand', ada: 'island', çöl: 'desert', vaha: 'oasis', mağara: 'cave',
  volkan: 'volcano', yanardağ: 'volcano', buzul: 'glacier', kutup: 'polar', vadi: 'valley', tarla: 'field',
  çayır: 'meadow', köy: 'village', şehir: 'city', kent: 'city', kasaba: 'town', sokak: 'street', cadde: 'avenue',
  yol: 'road', köprü: 'bridge', liman: 'harbor', gökyüzü: 'sky', gök: 'sky', bulut: 'cloud', güneş: 'sun',
  ay: 'moon', yıldız: 'star', gezegen: 'planet', uzay: 'space', galaksi: 'galaxy', dünya: 'earth',
  gökkuşağı: 'rainbow', yağmur: 'rain', kar: 'snow', kardan: 'snow', fırtına: 'storm', şimşek: 'lightning',
  sis: 'fog', rüzgar: 'wind', rüzgâr: 'wind', buz: 'ice', ateş: 'fire', su: 'water', taş: 'stone', kaya: 'rock',
  toprak: 'soil', gün: 'day', gece: 'night', sabah: 'morning', akşam: 'evening', gündoğumu: 'sunrise',
  günbatımı: 'sunset', gün_batımı: 'sunset', ilkbahar: 'spring', bahar: 'spring', yaz: 'summer', sonbahar: 'autumn',
  kış: 'winter',

  // Yapılar ve eşyalar
  ev: 'house', evi: 'house', kulübe: 'hut', saray: 'palace', şato: 'castle', kale: 'castle', kule: 'tower',
  cami: 'mosque', kilise: 'church', tapınak: 'temple', piramit: 'pyramid', okul: 'school', hastane: 'hospital',
  kütüphane: 'library', müze: 'museum', dükkan: 'shop', market: 'market', pazar: 'bazaar', restoran: 'restaurant',
  kafe: 'cafe', oda: 'room', mutfak: 'kitchen', salon: 'living room', yatak: 'bed', kanepe: 'sofa', koltuk: 'armchair',
  masa: 'table', sandalye: 'chair', pencere: 'window', kapı: 'door', merdiven: 'stairs', çatı: 'roof',
  havuz: 'pool', havuzlu: 'with a pool', bahçeli: 'with a garden', kat: 'floor', katlı: 'storey', fener: 'lantern',
  deniz_feneri: 'lighthouse', lamba: 'lamp', mum: 'candle', saat: 'clock', ayna: 'mirror', kitap: 'book',
  defter: 'notebook', kalem: 'pen', çanta: 'bag', şemsiye: 'umbrella', top: 'ball', oyuncak: 'toy',
  balon: 'balloon', uçurtma: 'kite', hediye: 'gift', pasta: 'cake', kek: 'cake', bilgisayar: 'computer',
  telefon: 'phone', televizyon: 'television', kamera: 'camera', gitar: 'guitar', piyano: 'piano', keman: 'violin',
  davul: 'drum', kılıç: 'sword', kalkan: 'shield', taç: 'crown', hazine: 'treasure', sandık: 'chest',
  harita: 'map', bayrak: 'flag',

  // Taşıtlar
  araba: 'car', otomobil: 'car', kamyon: 'truck', otobüs: 'bus', tren: 'train', metro: 'subway', bisiklet: 'bicycle',
  motosiklet: 'motorcycle', motor: 'motorcycle', uçak: 'airplane', helikopter: 'helicopter', roket: 'rocket',
  gemi: 'ship', vapur: 'ferry', tekne: 'boat', sandal: 'rowboat', yelkenli: 'sailboat', denizaltı: 'submarine',
  traktör: 'tractor', taksi: 'taxi', ambulans: 'ambulance', itfaiye: 'fire truck', uzay_gemisi: 'spaceship',

  // Yiyecekler
  elma: 'apple', armut: 'pear', muz: 'banana', çilek: 'strawberry', kiraz: 'cherry', karpuz: 'watermelon',
  portakal: 'orange', limon: 'lemon', üzüm: 'grapes', ekmek: 'bread', simit: 'simit sesame bagel',
  pizza: 'pizza', hamburger: 'hamburger', dondurma: 'ice cream', çikolata: 'chocolate', şeker: 'candy',
  kurabiye: 'cookie', çay: 'tea', kahve: 'coffee', süt: 'milk', yumurta: 'egg', peynir: 'cheese',
  mantı: 'Turkish manti dumplings', kebap: 'kebab', döner: 'doner kebab', baklava: 'baklava', lahmacun: 'lahmacun',
  çorba: 'soup', salata: 'salad', meyve: 'fruit', sebze: 'vegetable', havuç: 'carrot', domates: 'tomato',
  tabak: 'plate', bardak: 'glass', fincan: 'cup', kase: 'bowl',

  // Renkler
  kırmızı: 'red', mavi: 'blue', yeşil: 'green', sarı: 'yellow', turuncu: 'orange', mor: 'purple', pembe: 'pink',
  siyah: 'black', beyaz: 'white', gri: 'gray', kahverengi: 'brown', lacivert: 'navy blue', turkuaz: 'turquoise',
  altın: 'golden', gümüş: 'silver', renkli: 'colorful', rengarenk: 'colorful',

  // Sıfatlar
  büyük: 'big', küçük: 'small', minik: 'tiny', dev_gibi: 'giant', uzun: 'tall', kısa: 'short', şişman: 'fat',
  zayıf: 'thin', güzel: 'beautiful', sevimli: 'cute', tatlı: 'cute', korkunç: 'scary', komik: 'funny',
  eski: 'old', yeni: 'new', antik: 'ancient', modern: 'modern', fütüristik: 'futuristic', gelecek: 'future',
  geleceğin: 'futuristic', karanlık: 'dark', aydınlık: 'bright', parlak: 'shiny', sihirli: 'magical',
  büyülü: 'enchanted', gizemli: 'mysterious', huzurlu: 'peaceful', sıcak: 'warm', soğuk: 'cold', karlı: 'snowy',
  yağmurlu: 'rainy', bulutlu: 'cloudy', güneşli: 'sunny', ıslak: 'wet', ahşap: 'wooden', taştan: 'stone',
  cam: 'glass', metal: 'metal', kristal: 'crystal', kocaman: 'huge', neon: 'neon', ışık: 'light',
  ışıklar: 'lights', ışıklı: 'lit', gözlük: 'glasses', gözlüklü: 'wearing glasses', şapka: 'hat',
  şapkalı: 'wearing a hat', elbise: 'dress', elbiseli: 'in a dress', ceket: 'jacket', gömlek: 'shirt',
  pantolon: 'trousers', etek: 'skirt', ayakkabı: 'shoes', atkı: 'scarf', kask: 'helmet', zırh: 'armor',
  zırhlı: 'armored', kanat: 'wings', kanatlı: 'winged', boynuz: 'horn',

  // Görünüş ("kaslı ve yakışıklı bir adam" sözlükte yoktu: model "kaslı"yı yanlış çevirip şişman,
  // sakallı bir adam çizdi; Safa'nın denemesi, 5 Aralık)
  kaslı: 'muscular', yakışıklı: 'handsome', çirkin: 'ugly', şık: 'stylish', sportif: 'athletic',
  atletik: 'athletic', güçlü: 'strong', yaşlı: 'old', genç: 'young', esmer: 'dark-haired', sarışın: 'blonde',
  kızıl: 'red-haired', kel: 'bald', gülümseyen: 'smiling', gülen: 'laughing', üzgün: 'sad', mutlu: 'happy',
  kızgın: 'angry', ciddi: 'serious', cesur: 'brave',
  saç: 'hair', saçlı: 'haired', göz: 'eyes', gözlü: 'eyed', sakal: 'beard', sakallı: 'bearded', bıyık: 'mustache',
  bıyıklı: 'with a mustache', kuyruk: 'tail', kuyruklu: 'with a tail', pelerin: 'cape', pelerinli: 'with a cape',
  maske: 'mask', maskeli: 'masked', kamp: 'camp', çadır: 'tent', kervan: 'caravan', sualtı: 'underwater',
  sualtında: 'underwater', kumdan: 'sand', buzdan: 'made of ice', çikolatadan: 'made of chocolate', şekerden: 'made of candy',

  // Konumlar ("altında" → "altın" + "da" sanılmasın)
  altında: 'under', altındaki: 'under', üstünde: 'on top of', üzerinde: 'on', önünde: 'in front of',
  arkasında: 'behind', yanında: 'next to', içinde: 'inside', arasında: 'among', karşısında: 'facing',
  kenarında: 'at the edge of', ortasında: 'in the middle of', etrafında: 'around',

  // Tarzlar
  çizgi: 'line', çizgi_film: 'cartoon', karikatür: 'caricature', anime: 'anime', manga: 'manga',
  gerçekçi: 'photorealistic', fotoğraf: 'photo', yağlı_boya: 'oil painting', suluboya: 'watercolor',
  sulu_boya: 'watercolor', karakalem: 'pencil sketch', eskiz: 'sketch', tablo: 'painting', resim: 'picture',
  çizim: 'drawing', piksel: 'pixel art', minecraft: 'Minecraft-like blocky', blok: 'block', bloklardan: 'made of blocks',
  animasyon: 'animation', boyutlu: 'dimensional', poster: 'poster', logo: 'logo', ikon: 'icon', manzara: 'landscape',
  portre: 'portrait', portresi: 'portrait', minimalist: 'minimalist', vintage: 'vintage', retro: 'retro',
  futbol: 'football', basketbol: 'basketball', voleybol: 'volleyball', tenis: 'tennis', oyun: 'game',
  boğaz: 'strait', istanbul: 'Istanbul', ankara: 'Ankara', kapadokya: 'Cappadocia', türk: 'Turkish',
};

// Birden çok kelimelik ifadeler (önce bunlar aranır)
const PHRASES = {
  'çizgi film': 'cartoon', 'yağlı boya': 'oil painting', 'sulu boya': 'watercolor', 'deniz feneri': 'lighthouse',
  'uzay gemisi': 'spaceship', 'gün batımı': 'sunset', 'güneş batarken': 'at sunset', 'gün doğumu': 'sunrise',
  'kar yağarken': 'while snowing', 'yağmur yağarken': 'while raining', 'kardan adam': 'snowman',
  'istanbul boğazı': 'the Bosphorus in Istanbul', 'galata kulesi': 'Galata Tower', 'kız kulesi': "Maiden's Tower",
  'iki katlı': 'two-storey', 'üç katlı': 'three-storey', '3d': '3D', 'üç boyutlu': '3D', 'iki boyutlu': '2D',
  'uçan araba': 'flying car', 'süper kahraman': 'superhero', 'dev gibi': 'giant', 'piksel sanatı': 'pixel art',
  'okul bahçesi': 'schoolyard', 'futbol oynayan': 'playing football',
};

// Türkçe kelime ekleri: kısa kelimelerin ("at", "ay", "su") başka kelimelerin başı sanılmaması için
// kısa kökler sadece bu eklerden biriyle birlikte kabul edilir.
const SUFFIX = /^(y|n|s)?(l[ae]r)?([ıiuü]|[ae]|[ıiuü]n|[dt][ae]|[dt][ae]n|l[ıiuü]|l[ae]|y?l[ae]|n[ıiuü]n|c[ıiuü]k|ç[ıiuü]k)?$/u;

const lower = (s) => String(s).toLocaleLowerCase('tr');

// Sözlük anahtarlarını hazırla (alt çizgi boşluk demek)
// Ünsüz yumuşaması: "ağaç" → "ağacı", "köpek" → "köpeği", "kitap" → "kitabı" da bulunsun
const SOFT = { ç: 'c', k: 'ğ', p: 'b', t: 'd' };
const ENTRIES = [];
for (const [key, v] of Object.entries(WORDS)) {
  const k = lower(key.replace(/_/g, ' '));
  if (k.includes(' ')) continue;
  ENTRIES.push([k, v]);
  const last = k.slice(-1);
  if (k.length >= 4 && SOFT[last]) ENTRIES.push([k.slice(0, -1) + SOFT[last], v]);
}
for (const [k, v] of Object.entries(WORDS)) if (k.includes('_')) PHRASES[k.replace(/_/g, ' ')] = v;
const PHRASE_LIST = Object.entries(PHRASES).map(([k, v]) => [lower(k), v]).sort((a, b) => b[0].length - a[0].length);

// İstekteki bilinen kelimeleri bulur: [{ tr, en }]
function findHints(text) {
  let t = ' ' + lower(text).replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ') + ' ';
  const hints = [];
  const seen = new Set();
  const add = (tr, en) => { if (!seen.has(tr)) { seen.add(tr); hints.push({ tr, en }); } };

  for (const [k, v] of PHRASE_LIST) {
    const i = t.indexOf(' ' + k);
    if (i >= 0) {
      add(k, v);
      // Eşleşen kısmı (ekleriyle birlikte) çıkar: aynı kelimeler tek tek tekrar aranmasın
      const end = t.indexOf(' ', i + k.length + 1);
      t = t.slice(0, i) + t.slice(end);
    }
  }
  for (const word of t.trim().split(' ')) {
    if (!word) continue;
    // En uzun eşleşen kökü bul
    let best = null;
    for (const [k, v] of ENTRIES) {
      if (!word.startsWith(k)) continue;
      const rest = word.slice(k.length);
      // Kısa kökler (≤3 harf) sadece bilinen bir ekle; uzunlar en fazla 6 harflik ek ile
      if (k.length <= 3 ? !SUFFIX.test(rest) : rest.length > 6) continue;
      if (!best || k.length > best[0].length) best = [k, v];
    }
    if (best) add(word, best[1]);
  }
  return hints;
}

module.exports = { findHints };

// İstekte yön belirtildiyse fotoğraf boyutu. Varsayılan kare (512×512).
// Dikdörtgenler kareyle yaklaşık aynı piksel sayısında: 768×512 bu laptopta 3 kat yavaştı (145 sn).
const WIDE = /(yatay|geniş açı|panorama|masaüstü|bilgisayar (duvar|arka plan)|landscape orientation|horizontal|widescreen|panoram|desktop wallpaper)/i;
const TALL = /(dikey|telefon|poster|afiş|boy portre|vertical|phone wallpaper|portrait orientation|mobile wallpaper)/i;

function detectSize(text) {
  const t = String(text);
  if (WIDE.test(t)) return { width: 640, height: 448 };
  if (TALL.test(t)) return { width: 448, height: 640 };
  return { width: 512, height: 512 };
}

module.exports.detectSize = detectSize;
