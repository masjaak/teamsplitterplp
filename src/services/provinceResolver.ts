// Infers an Indonesian province from a city name when the source data omits it.
import { ID_REGENCY_PROVINCE } from "./indonesia-regencies";
const CITY_PROVINCE: Record<string, string> = {
  // DKI Jakarta
  jakarta: "DKI Jakarta",
  "jakarta selatan": "DKI Jakarta",
  "jakarta utara": "DKI Jakarta",
  "jakarta barat": "DKI Jakarta",
  "jakarta timur": "DKI Jakarta",
  "jakarta pusat": "DKI Jakarta",
  jaksel: "DKI Jakarta",
  jakut: "DKI Jakarta",
  jakbar: "DKI Jakarta",
  jaktim: "DKI Jakarta",
  jakpus: "DKI Jakarta",
  // Jawa Barat
  bandung: "Jawa Barat",
  bekasi: "Jawa Barat",
  bogor: "Jawa Barat",
  depok: "Jawa Barat",
  cirebon: "Jawa Barat",
  sukabumi: "Jawa Barat",
  tasikmalaya: "Jawa Barat",
  cimahi: "Jawa Barat",
  garut: "Jawa Barat",
  karawang: "Jawa Barat",
  // Banten
  tangerang: "Banten",
  "tangerang selatan": "Banten",
  tangsel: "Banten",
  serang: "Banten",
  cilegon: "Banten",
  // Jawa Tengah
  semarang: "Jawa Tengah",
  solo: "Jawa Tengah",
  surakarta: "Jawa Tengah",
  purwokerto: "Jawa Tengah",
  tegal: "Jawa Tengah",
  pekalongan: "Jawa Tengah",
  magelang: "Jawa Tengah",
  salatiga: "Jawa Tengah",
  kudus: "Jawa Tengah",
  // DI Yogyakarta
  yogyakarta: "DI Yogyakarta",
  jogja: "DI Yogyakarta",
  jogjakarta: "DI Yogyakarta",
  yogya: "DI Yogyakarta",
  sleman: "DI Yogyakarta",
  bantul: "DI Yogyakarta",
  // Jawa Timur
  surabaya: "Jawa Timur",
  malang: "Jawa Timur",
  kediri: "Jawa Timur",
  madiun: "Jawa Timur",
  jember: "Jawa Timur",
  sidoarjo: "Jawa Timur",
  gresik: "Jawa Timur",
  mojokerto: "Jawa Timur",
  probolinggo: "Jawa Timur",
  banyuwangi: "Jawa Timur",
  // Bali & Nusa Tenggara
  denpasar: "Bali",
  badung: "Bali",
  gianyar: "Bali",
  mataram: "Nusa Tenggara Barat",
  kupang: "Nusa Tenggara Timur",
  // Sumatra
  medan: "Sumatera Utara",
  binjai: "Sumatera Utara",
  padang: "Sumatera Barat",
  bukittinggi: "Sumatera Barat",
  pekanbaru: "Riau",
  dumai: "Riau",
  batam: "Kepulauan Riau",
  "tanjung pinang": "Kepulauan Riau",
  tanjungpinang: "Kepulauan Riau",
  palembang: "Sumatera Selatan",
  jambi: "Jambi",
  "bandar lampung": "Lampung",
  lampung: "Lampung",
  bengkulu: "Bengkulu",
  "banda aceh": "Aceh",
  aceh: "Aceh",
  lhokseumawe: "Aceh",
  pangkalpinang: "Kepulauan Bangka Belitung",
  // Kalimantan
  pontianak: "Kalimantan Barat",
  banjarmasin: "Kalimantan Selatan",
  samarinda: "Kalimantan Timur",
  balikpapan: "Kalimantan Timur",
  bontang: "Kalimantan Timur",
  palangkaraya: "Kalimantan Tengah",
  "palangka raya": "Kalimantan Tengah",
  tarakan: "Kalimantan Utara",
  // Sulawesi
  makassar: "Sulawesi Selatan",
  parepare: "Sulawesi Selatan",
  manado: "Sulawesi Utara",
  palu: "Sulawesi Tengah",
  kendari: "Sulawesi Tenggara",
  gorontalo: "Gorontalo",
  mamuju: "Sulawesi Barat",
  // Maluku & Papua
  ambon: "Maluku",
  ternate: "Maluku Utara",
  jayapura: "Papua",
  sorong: "Papua Barat",
  manokwari: "Papua Barat",
  // --- Additional regencies/cities (expanded coverage) ---
  // Jawa Barat
  indramayu: "Jawa Barat",
  "bandung barat": "Jawa Barat",
  kuningan: "Jawa Barat",
  majalengka: "Jawa Barat",
  cianjur: "Jawa Barat",
  purwakarta: "Jawa Barat",
  subang: "Jawa Barat",
  sumedang: "Jawa Barat",
  ciamis: "Jawa Barat",
  banjar: "Jawa Barat",
  pangandaran: "Jawa Barat",
  // Jawa Tengah
  kendal: "Jawa Tengah",
  cepu: "Jawa Tengah",
  blora: "Jawa Tengah",
  jepara: "Jawa Tengah",
  rembang: "Jawa Tengah",
  pati: "Jawa Tengah",
  demak: "Jawa Tengah",
  grobogan: "Jawa Tengah",
  klaten: "Jawa Tengah",
  boyolali: "Jawa Tengah",
  sragen: "Jawa Tengah",
  wonogiri: "Jawa Tengah",
  karanganyar: "Jawa Tengah",
  sukoharjo: "Jawa Tengah",
  purworejo: "Jawa Tengah",
  kebumen: "Jawa Tengah",
  banyumas: "Jawa Tengah",
  cilacap: "Jawa Tengah",
  brebes: "Jawa Tengah",
  batang: "Jawa Tengah",
  temanggung: "Jawa Tengah",
  wonosobo: "Jawa Tengah",
  banjarnegara: "Jawa Tengah",
  purbalingga: "Jawa Tengah",
  // Jawa Timur
  lamongan: "Jawa Timur",
  tulungagung: "Jawa Timur",
  jombang: "Jawa Timur",
  bojonegoro: "Jawa Timur",
  tuban: "Jawa Timur",
  nganjuk: "Jawa Timur",
  blitar: "Jawa Timur",
  pasuruan: "Jawa Timur",
  lumajang: "Jawa Timur",
  bondowoso: "Jawa Timur",
  situbondo: "Jawa Timur",
  ponorogo: "Jawa Timur",
  magetan: "Jawa Timur",
  ngawi: "Jawa Timur",
  pacitan: "Jawa Timur",
  trenggalek: "Jawa Timur",
  sampang: "Jawa Timur",
  pamekasan: "Jawa Timur",
  sumenep: "Jawa Timur",
  bangkalan: "Jawa Timur",
  batu: "Jawa Timur",
  // Banten
  pandeglang: "Banten",
  lebak: "Banten",
  // DI Yogyakarta
  kulonprogo: "DI Yogyakarta",
  "kulon progo": "DI Yogyakarta",
  "gunung kidul": "DI Yogyakarta",
  gunungkidul: "DI Yogyakarta",
  // Misc reported
  cibinong: "Jawa Barat",
  tenggarong: "Kalimantan Timur",
  "tebing tinggi": "Sumatera Utara",
  "pematang siantar": "Sumatera Utara",
  siantar: "Sumatera Utara",
  duri: "Riau",
  // Region one-offs — kept in sync with locationAggregator CITY_ALIASES
  // so the prefilled province matches the map's city bucket.
  jawsel: "Jawa Timur", // admin: "Jawsel" = Kediri area (Jawa Timur)
  "parung panjang": "Jawa Barat", // Kab. Bogor
  "kotawaringin barat": "Kalimantan Tengah",
  jepang: "Luar Negeri", // overseas
};

/**
 * Canonical province names + common aliases/abbreviations, keyed normalized.
 * Lets a row whose "city" is actually a PROVINCE (e.g. "Bali", "Jawa Timur",
 * "Riau", "NTT") resolve to that province instead of falling to Unknown.
 */
const PROVINCE_ALIAS: Record<string, string> = {
  "dki jakarta": "DKI Jakarta",
  dki: "DKI Jakarta",
  "jawa barat": "Jawa Barat",
  jabar: "Jawa Barat",
  "jawa tengah": "Jawa Tengah",
  jateng: "Jawa Tengah",
  "jawa timur": "Jawa Timur",
  jatim: "Jawa Timur",
  "di yogyakarta": "DI Yogyakarta",
  diy: "DI Yogyakarta",
  banten: "Banten",
  bali: "Bali",
  "nusa tenggara barat": "Nusa Tenggara Barat",
  ntb: "Nusa Tenggara Barat",
  "nusa tenggara timur": "Nusa Tenggara Timur",
  ntt: "Nusa Tenggara Timur",
  aceh: "Aceh",
  "sumatera utara": "Sumatera Utara",
  sumut: "Sumatera Utara",
  "sumatera barat": "Sumatera Barat",
  sumbar: "Sumatera Barat",
  "sumatera selatan": "Sumatera Selatan",
  sumsel: "Sumatera Selatan",
  riau: "Riau",
  "kepulauan riau": "Kepulauan Riau",
  kepri: "Kepulauan Riau",
  jambi: "Jambi",
  bengkulu: "Bengkulu",
  lampung: "Lampung",
  "bangka belitung": "Kepulauan Bangka Belitung",
  "kepulauan bangka belitung": "Kepulauan Bangka Belitung",
  babel: "Kepulauan Bangka Belitung",
  "kalimantan barat": "Kalimantan Barat",
  kalbar: "Kalimantan Barat",
  "kalimantan tengah": "Kalimantan Tengah",
  kalteng: "Kalimantan Tengah",
  "kalimantan selatan": "Kalimantan Selatan",
  kalsel: "Kalimantan Selatan",
  "kalimantan timur": "Kalimantan Timur",
  kaltim: "Kalimantan Timur",
  "kalimantan utara": "Kalimantan Utara",
  kaltara: "Kalimantan Utara",
  "sulawesi selatan": "Sulawesi Selatan",
  sulsel: "Sulawesi Selatan",
  "sulawesi utara": "Sulawesi Utara",
  sulut: "Sulawesi Utara",
  "sulawesi tengah": "Sulawesi Tengah",
  sulteng: "Sulawesi Tengah",
  "sulawesi tenggara": "Sulawesi Tenggara",
  sultra: "Sulawesi Tenggara",
  "sulawesi barat": "Sulawesi Barat",
  sulbar: "Sulawesi Barat",
  gorontalo: "Gorontalo",
  maluku: "Maluku",
  "maluku utara": "Maluku Utara",
  malut: "Maluku Utara",
  papua: "Papua",
  "papua barat": "Papua Barat",
};

/** Levenshtein distance (small strings) — used for 1-char typo tolerance. */
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

function normalizeLoc(s: string): string {
  return s
    .toLowerCase()
    .replace(/kab(upaten)?\.?|kota\s*(adm(inistrasi)?\.?)?|kec(amatan)?\.?/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function lookup(key: string): string | null {
  if (!key) return null;
  return CITY_PROVINCE[key] ?? PROVINCE_ALIAS[key] ?? ID_REGENCY_PROVINCE[key] ?? null;
}

// Words that signal RESIDENCE — the map cares about where someone lives, not
// where they work. A location right after one of these wins on chatty inputs
// like "kerja di kalteng, tinggal di jambi".
const RESIDE_WORDS = new Set([
  "tinggal",
  "domisili",
  "domisil",
  "menetap",
  "asal",
  "tempat",
  "rumah",
  "kampung",
]);

/**
 * Last-resort scan for a free-text / narrative answer (e.g.
 * "kerja di kalteng, tinggal di jambi. pulang 1x sebulan wkwk").
 * Finds every known location token; if a residence keyword precedes one,
 * that wins, else the first match. Returns null when nothing is found.
 */
function scanForLocation(text: string): string | null {
  const words = text.split(/[^a-z]+/).filter(Boolean);
  const hits: { prov: string; idx: number }[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let len = 3; len >= 1; len--) {
      if (i + len > words.length) continue;
      const phrase = words.slice(i, i + len).join(" ");
      const p = lookup(phrase);
      if (p) {
        hits.push({ prov: p, idx: i });
        i += len - 1;
        break;
      }
    }
  }
  if (hits.length === 0) return null;
  if (hits.length === 1) return hits[0].prov;
  for (const h of hits) {
    if (RESIDE_WORDS.has(words[h.idx - 1]) || RESIDE_WORDS.has(words[h.idx - 2])) {
      return h.prov;
    }
  }
  return hits[0].prov;
}

/**
 * Returns the province for a city. Existing valid province values are kept
 * (canonicalized if an alias); otherwise inferred from the location string:
 *   1. exact city map / province name+alias,
 *   2. segment split (handles "kupang-ntt", "cepu / blora", "x, jatim"),
 *   3. fuzzy match (≤1 edit) to tolerate typos ("tangerang selafan").
 * Falls back to "Unknown" only when nothing matches.
 */
export function resolveProvince(city: string, province?: string): string {
  const p = (province ?? "").trim();
  if (p && p.toLowerCase() !== "unknown") {
    return PROVINCE_ALIAS[normalizeLoc(p)] ?? p;
  }
  const key = normalizeLoc(city);

  const direct = lookup(key);
  if (direct) return direct;

  const segments = key
    .split(/[-/,()]| dan | & /)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const seg of segments) {
    const hit = lookup(seg);
    if (hit) return hit;
  }

  // 2b. "{city} {province}" with no separator, e.g. "tebing tinggi sumut",
  //     "indramayu jabar". Try the trailing 1-2 words as a province alias,
  //     and the leading words as a city.
  const words = key.split(" ").filter(Boolean);
  if (words.length >= 2) {
    for (let take = Math.min(2, words.length - 1); take >= 1; take--) {
      const tail = words.slice(-take).join(" ");
      if (PROVINCE_ALIAS[tail]) return PROVINCE_ALIAS[tail];
      const head = words.slice(0, words.length - take).join(" ");
      const headHit = lookup(head);
      if (headHit) return headHit;
    }
  }

  // Free-text / narrative scan (e.g. "kerja di kalteng, tinggal di jambi").
  const scanned = scanForLocation(key);
  if (scanned) return scanned;

  if (key.length >= 5) {
    const candidates = [
      ...Object.keys(CITY_PROVINCE),
      ...Object.keys(PROVINCE_ALIAS),
      ...Object.keys(ID_REGENCY_PROVINCE),
    ];
    let best: string | null = null;
    let bestDist = 2;
    for (const cand of candidates) {
      if (cand.length < 5) continue;
      const d = editDistance(key, cand);
      if (d < bestDist) {
        bestDist = d;
        best = cand;
        if (d === 0) break;
      }
    }
    if (best && bestDist <= 1) return lookup(best) ?? "Unknown";
  }

  return "Unknown";
}
