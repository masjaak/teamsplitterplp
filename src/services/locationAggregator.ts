import type { MemberRow } from "./excelParser";

export interface CityData {
  city: string;
  province: string;
  cityId?: string;
  provinceId?: string;
  locationId?: string;
  entityType?: "kota" | "kabupaten";
  count: number;
  lat: number;
  lng: number;
  members: string[];
  resolved: boolean;
  /** True when coords are a province-centroid fallback (not exact city). */
  approx?: boolean;
}

const CITY_COORDS: Record<string, [number, number]> = {
  jakarta: [-6.2088, 106.8456],
  surabaya: [-7.2575, 112.7521],
  bandung: [-6.9175, 107.6191],
  medan: [3.5952, 98.6722],
  semarang: [-6.9666, 110.4196],
  makassar: [-5.1477, 119.4327],
  palembang: [-2.9761, 104.7754],
  tangerang: [-6.1781, 106.63],
  depok: [-6.4025, 106.7942],
  bekasi: [-6.2383, 106.9756],
  denpasar: [-8.6705, 115.2126],
  yogyakarta: [-7.7956, 110.3695],
  bogor: [-6.597, 106.806],
  malang: [-7.9666, 112.6326],
  solo: [-7.5755, 110.8243],
  surakarta: [-7.5755, 110.8243],
  balikpapan: [-1.2379, 116.8529],
  pontianak: [-0.0263, 109.3425],
  banjarmasin: [-3.3186, 114.5944],
  samarinda: [-0.4948, 117.1436],
  manado: [1.4748, 124.8421],
  padang: [-0.9471, 100.4172],
  pekanbaru: [0.5071, 101.4478],
  jambi: [-1.6101, 103.6131],
  lampung: [-5.4254, 105.2583],
  "bandar lampung": [-5.4254, 105.2583],
  batam: [1.0456, 104.0305],
  cirebon: [-6.7064, 108.5518],
  serang: [-6.1103, 106.1502],
  tasikmalaya: [-7.3274, 108.2207],
  sukabumi: [-6.9277, 106.9301],
  purwokerto: [-7.4316, 109.2477],
  tegal: [-6.8797, 109.1256],
  pekalongan: [-6.8886, 109.6753],
  kediri: [-7.848, 112.0178],
  madiun: [-7.6298, 111.5239],
  jember: [-8.1845, 113.6681],
  mataram: [-8.5833, 116.1167],
  kupang: [-10.1772, 123.607],
  ambon: [-3.6954, 128.1814],
  jayapura: [-2.5916, 140.669],
  sorong: [-0.8616, 131.255],
  kendari: [-3.9985, 122.5129],
  palu: [-0.8917, 119.8707],
  gorontalo: [0.5435, 123.0568],
  ternate: [0.7736, 127.3736],
  bengkulu: [-3.7928, 102.2608],
  pangkalpinang: [-2.1291, 106.1169],
  "tanjung pinang": [0.9188, 104.4467],
  mamuju: [-2.6748, 118.8885],
  cilegon: [-6.0023, 106.0507],
  "tangerang selatan": [-6.2886, 106.7186],
  palangkaraya: [-2.2125, 113.9165],
  tarakan: [3.3274, 117.5773],
  // Jakarta admin sub-cities (5 kota administrasi DKI). Coords from
  // OpenStreetMap. Each is a distinct canonical bucket so the dot
  // appears in the right neighbourhood on the map; the umbrella
  // "Jakarta" key stays for rows tagged with no sub-city.
  "jakarta pusat": [-6.1865, 106.8343],
  "jakarta utara": [-6.1214, 106.8741],
  "jakarta selatan": [-6.2615, 106.8106],
  "jakarta barat": [-6.1683, 106.7588],
  "jakarta timur": [-6.225, 106.9004],
  // Newly added — common cities seen in member uploads but missing
  // from the original 50-city seed. Coordinates from OpenStreetMap.
  "banda aceh": [5.5483, 95.3238],
  cepu: [-7.1438, 111.5928],
  kendal: [-6.9213, 110.2031],
  tulungagung: [-8.0666, 111.9024],
  sidoarjo: [-7.4478, 112.7183],
  gresik: [-7.1546, 112.6535],
  banyuwangi: [-8.2192, 114.3691],
  probolinggo: [-7.7543, 113.2159],
  blitar: [-8.0954, 112.1609],
  pasuruan: [-7.6453, 112.9075],
  klaten: [-7.7059, 110.6035],
  magelang: [-7.4791, 110.2177],
  salatiga: [-7.3305, 110.5084],
  karawang: [-6.3056, 107.3026],
  cikarang: [-6.2615, 107.1525],
  cibinong: [-6.4815, 106.8546],
  garut: [-7.2278, 107.9087],
  cimahi: [-6.8714, 107.5421],
  manokwari: [-0.8615, 134.0641],
  "lubuk linggau": [-3.2929, 102.8617],
  binjai: [3.6, 98.4854],
  // Sleman/Bantul are part of greater Yogyakarta — for plotting we
  // collapse to the Jogja centroid so a "Yogyakarta" search doesn't
  // miss DI Yogya neighbouring members.
  sleman: [-7.7166, 110.3554],
  bantul: [-7.8881, 110.328],
  jombang: [-7.5469, 112.2336],
  "pangkalan bun": [-2.6833, 111.6167],
  // Overseas — plotted on their real country; grouped under the
  // "Luar Negeri" province in the stats.
  jepang: [35.6895, 139.6917],
  singapura: [1.3521, 103.8198],
  malaysia: [3.139, 101.6869],
};
// Re-exported so tests can introspect the data set without coupling
// to private state. Same shape as the const above.
export { CITY_COORDS };

// City → province map. Keys MUST stay aligned with CITY_COORDS so the
// dashboard never plots a marker without a province label. Province
// names follow the canonical Indonesian admin spelling (no "DKI " in
// front of "DKI Jakarta", "DI Yogyakarta" with the DI prefix, etc.).
const CITY_PROVINCE: Record<string, string> = {
  jakarta: "DKI Jakarta",
  surabaya: "Jawa Timur",
  bandung: "Jawa Barat",
  medan: "Sumatera Utara",
  semarang: "Jawa Tengah",
  makassar: "Sulawesi Selatan",
  palembang: "Sumatera Selatan",
  tangerang: "Banten",
  depok: "Jawa Barat",
  bekasi: "Jawa Barat",
  denpasar: "Bali",
  yogyakarta: "DI Yogyakarta",
  bogor: "Jawa Barat",
  malang: "Jawa Timur",
  solo: "Jawa Tengah",
  surakarta: "Jawa Tengah",
  balikpapan: "Kalimantan Timur",
  pontianak: "Kalimantan Barat",
  banjarmasin: "Kalimantan Selatan",
  samarinda: "Kalimantan Timur",
  manado: "Sulawesi Utara",
  padang: "Sumatera Barat",
  pekanbaru: "Riau",
  jambi: "Jambi",
  lampung: "Lampung",
  "bandar lampung": "Lampung",
  batam: "Kepulauan Riau",
  cirebon: "Jawa Barat",
  serang: "Banten",
  tasikmalaya: "Jawa Barat",
  sukabumi: "Jawa Barat",
  purwokerto: "Jawa Tengah",
  tegal: "Jawa Tengah",
  pekalongan: "Jawa Tengah",
  kediri: "Jawa Timur",
  madiun: "Jawa Timur",
  jember: "Jawa Timur",
  mataram: "Nusa Tenggara Barat",
  kupang: "Nusa Tenggara Timur",
  ambon: "Maluku",
  jayapura: "Papua",
  sorong: "Papua Barat Daya",
  kendari: "Sulawesi Tenggara",
  palu: "Sulawesi Tengah",
  gorontalo: "Gorontalo",
  ternate: "Maluku Utara",
  bengkulu: "Bengkulu",
  pangkalpinang: "Kepulauan Bangka Belitung",
  "tanjung pinang": "Kepulauan Riau",
  mamuju: "Sulawesi Barat",
  cilegon: "Banten",
  "tangerang selatan": "Banten",
  palangkaraya: "Kalimantan Tengah",
  tarakan: "Kalimantan Utara",
  "jakarta pusat": "DKI Jakarta",
  "jakarta utara": "DKI Jakarta",
  "jakarta selatan": "DKI Jakarta",
  "jakarta barat": "DKI Jakarta",
  "jakarta timur": "DKI Jakarta",
  "banda aceh": "Aceh",
  cepu: "Jawa Tengah",
  kendal: "Jawa Tengah",
  tulungagung: "Jawa Timur",
  sidoarjo: "Jawa Timur",
  gresik: "Jawa Timur",
  banyuwangi: "Jawa Timur",
  probolinggo: "Jawa Timur",
  blitar: "Jawa Timur",
  pasuruan: "Jawa Timur",
  klaten: "Jawa Tengah",
  magelang: "Jawa Tengah",
  salatiga: "Jawa Tengah",
  karawang: "Jawa Barat",
  cikarang: "Jawa Barat",
  cibinong: "Jawa Barat",
  garut: "Jawa Barat",
  cimahi: "Jawa Barat",
  manokwari: "Papua Barat",
  "lubuk linggau": "Sumatera Selatan",
  binjai: "Sumatera Utara",
  sleman: "DI Yogyakarta",
  bantul: "DI Yogyakarta",
  jombang: "Jawa Timur",
  "pangkalan bun": "Kalimantan Tengah",
  // Overseas members — grouped under "Luar Negeri", plotted on their
  // real country (coords above).
  jepang: "Luar Negeri",
  singapura: "Luar Negeri",
  malaysia: "Luar Negeri",
  "luar negeri": "Luar Negeri",
};

/** Normalise a city string into the lookup key shape: trim, lowercase,
 *  strip the "Kota " / "Kabupaten " administrative prefix that
 *  Indonesian forms often emit, then resolve common abbreviations /
 *  nicknames to the canonical CITY_COORDS / CITY_PROVINCE key.
 *  Returns "" for null / undefined / non-string input so callers can
 *  pass raw column cells without guards. Exported so the aggregator
 *  uses the same normalisation when bucketing rows — keeps the
 *  shorthand-merging contract consistent end-to-end. */
export function cityLookupKey(city: unknown): string {
  if (typeof city !== "string") return "";
  const lower = city.toLowerCase();
  const cleaned = lower
    .replace(/^kota\s+/i, "")
    .replace(/^kab(?:upaten)?\.?\s+/i, "")
    .trim();
  if (!cleaned) return "";
  // Fast path: a direct alias, or a key already in the reference tables.
  const alias = CITY_ALIASES[cleaned];
  if (alias) return alias;
  if (CITY_COORDS[cleaned] || CITY_PROVINCE[cleaned]) return cleaned;
  // Smart path: "/"-joined lists, comma lists, and chatty free-text
  // ("kerja di kalteng, tinggal di jambi") — scan for a known city
  // token, preferring one introduced by a residence keyword.
  const scanned = scanCityKey(lower);
  if (scanned) return scanned;
  // Fallback: the cleaned raw string (unchanged legacy behaviour).
  return cleaned;
}

// Words that signal RESIDENCE — a city right after one of these wins
// when a chatty answer lists several places ("kerja di X, tinggal di Y").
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

/** Scan free text for the best known-city token. Returns the canonical
 *  lookup key, preferring a residence-introduced match, else the first. */
function scanCityKey(text: string): string | null {
  const words = text.split(/[^a-z]+/).filter(Boolean);
  const hits: { key: string; idx: number }[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let len = 3; len >= 1; len--) {
      if (i + len > words.length) continue;
      const phrase = words.slice(i, i + len).join(" ");
      const key = CITY_ALIASES[phrase] ?? phrase;
      if (CITY_COORDS[key] || CITY_PROVINCE[key]) {
        hits.push({ key, idx: i });
        i += len - 1;
        break;
      }
    }
  }
  if (hits.length === 0) return null;
  if (hits.length === 1) return hits[0].key;
  for (const h of hits) {
    if (RESIDE_WORDS.has(words[h.idx - 1]) || RESIDE_WORDS.has(words[h.idx - 2])) {
      return h.key;
    }
  }
  return hits[0].key;
}

// City / province shorthands → canonical key in CITY_COORDS or
// CITY_PROVINCE. Indonesian admin forms routinely accept these
// abbreviations and our lookup must follow. Province-level shorthands
// resolve to a representative city in that province so the marker
// still plots; admin can refine the row later.
const CITY_ALIASES: Record<string, string> = {
  // City-level shorthands
  tangsel: "tangerang selatan",
  jogja: "yogyakarta",
  jogjakarta: "yogyakarta",
  yogya: "yogyakarta",
  jogyakarta: "yogyakarta",
  // Solo == Surakarta (same city). Canonical bucket = "surakarta" so
  // the dot reads "Surakarta" (admin's preference), and "Solo" / the
  // "surakart" typo all merge into it.
  solo: "surakarta",
  surakart: "surakarta",
  surakrta: "surakarta",
  dki: "jakarta",
  "dki jakarta": "jakarta",
  bdg: "bandung",
  sby: "surabaya",
  jkt: "jakarta",
  bandar: "bandar lampung",
  // Province-level shorthands → fall through to one canonical city
  // per province (CITY_PROVINCE then maps that city back to the
  // correct province label).
  kalteng: "palangkaraya",
  kalsel: "banjarmasin",
  kaltim: "samarinda",
  kalbar: "pontianak",
  kaltara: "tarakan",
  sumut: "medan",
  sumbar: "padang",
  sumsel: "palembang",
  jateng: "semarang",
  jatim: "surabaya",
  jabar: "bandung",
  sulsel: "makassar",
  sulut: "manado",
  sulteng: "palu",
  sultra: "kendari",
  sulbar: "mamuju",
  ntt: "kupang",
  ntb: "mataram",
  babel: "pangkalpinang",
  kepri: "tanjung pinang",
  // Common typos / spelling drift seen in real admin uploads.
  // Add new entries here as users surface them; canonical key on
  // the right MUST exist in CITY_PROVINCE / CITY_COORDS.
  "tangerang selafan": "tangerang selatan",
  "tangerang selatang": "tangerang selatan",
  "tanggerang": "tangerang",
  "tanggerang selatan": "tangerang selatan",
  "tangxel": "tangerang selatan",
  "tangsl": "tangerang selatan",
  "tagsel": "tangerang selatan",
  "tngsel": "tangerang selatan",
  "jogjakata": "yogyakarta",
  "jakart": "jakarta",
  "bandungg": "bandung",
  "surabay": "surabaya",
  "padangg": "padang",
  // Jakarta administrative sub-cities (DKI province has 5 kota
  // administrasi). They are DISTINCT canonical buckets — Jakarta
  // Selatan stays its own dot on the map. Only the umbrella "DKI"
  // / "Jkt" / "DKI Jakarta" shorthands collapse into the parent
  // "jakarta" bucket. Sub-city shorthands (jaksel/jakpus/etc.)
  // resolve to their own sub-city key.
  jakpus: "jakarta pusat",
  jakut: "jakarta utara",
  jaksel: "jakarta selatan",
  jakbar: "jakarta barat",
  jaktim: "jakarta timur",
  // Aceh province shorthand → its capital city.
  aceh: "banda aceh",
  // (Kepri already aliased above to tanjung pinang.)
  // Variant spellings (no-space, alternative joins).
  tanjungpinang: "tanjung pinang",
  // Two-letter / three-letter city shorthands.
  bks: "bekasi",
  bgr: "bogor",
  dpk: "depok",
  tng: "tangerang",
  bjm: "banjarmasin",
  smg: "semarang",
  plg: "palembang",
  mks: "makassar",
  mks2: "makassar",
  mdn: "medan",
  bli: "denpasar",
  bpn: "balikpapan",
  smr: "samarinda",
  pky: "palangkaraya",
  pny: "pontianak",
  yia: "yogyakarta",
  // Region-specific one-offs surfaced from real uploads.
  jawsel: "kediri", // admin: treat "Jawsel" as Kediri (Jawa Timur)
  "parung panjang": "bogor", // kecamatan in Kab. Bogor, Jawa Barat
  "kotawaringin barat": "pangkalan bun", // capital of the regency (Kalteng)
  "kobar": "pangkalan bun",
  // Overseas — each plotted on its own country, grouped under the
  // "Luar Negeri" province in the stats.
  jepang: "jepang",
  japan: "jepang",
  singapura: "singapura",
  singapore: "singapura",
  malaysia: "malaysia",
  "kuala lumpur": "malaysia",
  "luar negeri": "luar negeri",
};

/**
 * Resolve an Indonesian city name to its province, or `null` when the
 * city isn't in our reference table. Used by the Excel uploader to
 * auto-fill the province column when the source sheet only has
 * cities — and by the location aggregator to label the public map
 * markers.
 */
export function getProvinceForCity(city: unknown): string | null {
  const key = cityLookupKey(city);
  if (!key) return null;
  return CITY_PROVINCE[key] ?? null;
}

const INDONESIA_CENTER: [number, number] = [-2.5, 118];

// Provincial capital coordinates — guaranteed on-land fallback so a city
// without exact coords still plots inside its province (never the sea
// center). Keyed by the canonical province name from provinceResolver.
const PROVINCE_CENTROID: Record<string, [number, number]> = {
  "DKI Jakarta": [-6.21, 106.85],
  "Jawa Barat": [-6.91, 107.61],
  "Jawa Tengah": [-6.97, 110.42],
  "DI Yogyakarta": [-7.8, 110.36],
  "Jawa Timur": [-7.26, 112.74],
  Banten: [-6.12, 106.15],
  Bali: [-8.65, 115.22],
  "Nusa Tenggara Barat": [-8.58, 116.1],
  "Nusa Tenggara Timur": [-10.18, 123.61],
  Aceh: [5.55, 95.32],
  "Sumatera Utara": [3.59, 98.67],
  "Sumatera Barat": [-0.95, 100.35],
  Riau: [0.51, 101.45],
  "Kepulauan Riau": [0.92, 104.46],
  Jambi: [-1.61, 103.61],
  "Sumatera Selatan": [-2.98, 104.76],
  Bengkulu: [-3.8, 102.27],
  Lampung: [-5.4, 105.27],
  "Kepulauan Bangka Belitung": [-2.13, 106.11],
  "Kalimantan Barat": [-0.02, 109.34],
  "Kalimantan Tengah": [-2.21, 113.92],
  "Kalimantan Selatan": [-3.32, 114.59],
  "Kalimantan Timur": [-0.5, 117.15],
  "Kalimantan Utara": [2.84, 117.37],
  "Sulawesi Utara": [1.49, 124.84],
  "Sulawesi Tengah": [-0.9, 119.87],
  "Sulawesi Selatan": [-5.13, 119.42],
  "Sulawesi Tenggara": [-3.99, 122.51],
  Gorontalo: [0.54, 123.06],
  "Sulawesi Barat": [-2.68, 118.89],
  Maluku: [-3.65, 128.19],
  "Maluku Utara": [0.79, 127.38],
  Papua: [-2.53, 140.72],
  "Papua Barat": [-0.86, 134.06],
};

export function getProvinceCentroid(province: string): [number, number] | null {
  return PROVINCE_CENTROID[province] ?? null;
}

export function getStaticCoords(city: string): [number, number] | null {
  const key = city.toLowerCase().replace(/kota\s*/i, "").trim();
  return CITY_COORDS[key] || null;
}

/**
 * Title-case a lower-case city key for display: "tangerang selatan"
 * → "Tangerang Selatan". Keeps multi-word names readable in the
 * dashboard table after canonical-key merging collapses casing.
 */
function titleCaseCity(key: string): string {
  return key
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export function aggregateByCity(members: MemberRow[]): CityData[] {
  // Bucket by canonical lookup key — collapses Tangsel + Tangerang
  // Selatan + Tangerang Selafan + KOTA TANGERANG SELATAN + DKI +
  // Jkt etc. into one entry. Display label is the title-cased
  // canonical form so the dashboard never shows the raw user input
  // ("tangsel", "DKI") that confused viewers about merging.
  const map = new Map<string, { province: string; names: string[] }>();

  for (const m of members) {
    const key = cityLookupKey(m.city);
    if (!key) continue;
    const existing = map.get(key);
    if (existing) {
      existing.names.push(m.name);
      // Promote a real province if the bucket currently holds the
      // "Unknown" placeholder (last-write-wins for known values).
      if (
        existing.province === "Unknown" &&
        m.province &&
        m.province !== "Unknown"
      ) {
        existing.province = m.province;
      }
    } else {
      map.set(key, {
        province: m.province || getProvinceForCity(key) || "Unknown",
        names: [m.name],
      });
    }
  }

  const result: CityData[] = [];
  for (const [key, { province, names }] of map) {
    const display = titleCaseCity(key);
    const coords = getStaticCoords(key);
    if (coords) {
      result.push({
        city: display,
        province,
        count: names.length,
        lat: coords[0],
        lng: coords[1],
        members: names,
        resolved: true,
      });
      continue;
    }
    // No exact city coords → fall back to the province centroid (on-land)
    // when the province is known; geocoding can later refine to the city.
    const centroid = getProvinceCentroid(province);
    result.push({
      city: display,
      province,
      count: names.length,
      lat: centroid ? centroid[0] : INDONESIA_CENTER[0],
      lng: centroid ? centroid[1] : INDONESIA_CENTER[1],
      members: names,
      resolved: !!centroid,
      approx: !!centroid,
    });
  }

  return result.sort((a, b) => b.count - a.count);
}

/**
 * Re-bucket already-aggregated CityData[] by their canonical lookup
 * key. Used by the public dashboard to apply alias / lookup
 * improvements to LEGACY snapshots that don't have raw members
 * stored — admin uploaded before the long-term refactor; we don't
 * want to force a re-upload just because we added "tangsel" to the
 * alias map. Counts and member name lists are summed; coordinates
 * and "resolved" status get promoted from whichever input bucket
 * had the better (resolved + non-approx) location.
 */
export function rebucketCitiesByCanonicalKey(
  cities: CityData[],
): CityData[] {
  const map = new Map<string, CityData>();
  for (const c of cities) {
    const key = cityLookupKey(c.city);
    if (!key) continue;
    const existing = map.get(key);
    if (!existing) {
      const stored = Number.isFinite(c.lat) && Number.isFinite(c.lng);
      const exact = stored ? null : getStaticCoords(key);
      const approximate = stored || exact ? null : getProvinceCentroid(c.province);
      const coordinates = stored
        ? ([c.lat, c.lng] as [number, number])
        : (exact ?? approximate ?? INDONESIA_CENTER);
      // Title-case the canonical key so the merged display name
      // never echoes raw user input ("tangsel", "JAKSEL").
      map.set(key, {
        ...c,
        city: titleCaseCity(key),
        lat: coordinates[0],
        lng: coordinates[1],
        resolved: stored ? c.resolved : !!(exact ?? approximate),
        approx: stored ? c.approx : !exact && !!approximate,
      });
      continue;
    }
    existing.count += c.count;
    existing.members = existing.members.concat(c.members);
    // Promote the better location: a static-resolved bucket beats
    // an approx province-centroid placement, which beats the
    // country-centroid fallback.
    const incomingBetter =
      (c.resolved && !c.approx) &&
      (!existing.resolved || existing.approx);
    if (incomingBetter) {
      existing.lat = c.lat;
      existing.lng = c.lng;
      existing.resolved = true;
      existing.approx = false;
    }
    // Promote a real province if the existing bucket holds the
    // "Unknown" placeholder.
    if (
      existing.province === "Unknown" &&
      c.province &&
      c.province !== "Unknown"
    ) {
      existing.province = c.province;
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export function getMarkerColor(count: number): string {
  if (count <= 10) return "#22c55e";
  if (count <= 25) return "#eab308";
  if (count <= 50) return "#f97316";
  return "#ef4444";
}

export function getMarkerRadius(count: number, maxCount: number): number {
  return 8 + (count / Math.max(maxCount, 1)) * 28;
}
