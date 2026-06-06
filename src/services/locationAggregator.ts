import type { MemberRow } from "./excelParser";

export interface CityData {
  city: string;
  province: string;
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
};

/** Normalise a city string into the lookup key shape: trim, lowercase,
 *  strip the "Kota " administrative prefix that Indonesian forms
 *  often emit, then resolve common abbreviations / nicknames to the
 *  canonical CITY_COORDS / CITY_PROVINCE key. Returns "" for null /
 *  undefined / non-string input so callers can pass raw column cells
 *  without guards. */
function cityLookupKey(city: unknown): string {
  if (typeof city !== "string") return "";
  const cleaned = city
    .toLowerCase()
    .replace(/^kota\s+/i, "")
    .replace(/^kab(?:upaten)?\.?\s+/i, "")
    .trim();
  if (!cleaned) return "";
  return CITY_ALIASES[cleaned] ?? cleaned;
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
  surakarta: "solo",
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

export function aggregateByCity(members: MemberRow[]): CityData[] {
  const map = new Map<string, { province: string; names: string[] }>();

  for (const m of members) {
    const key = m.city.toLowerCase().trim();
    const existing = map.get(key);
    if (existing) existing.names.push(m.name);
    else map.set(key, { province: m.province, names: [m.name] });
  }

  const result: CityData[] = [];
  for (const [city, { province, names }] of map) {
    const coords = getStaticCoords(city);
    if (coords) {
      result.push({
        city,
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
      city,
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

export function getMarkerColor(count: number): string {
  if (count <= 10) return "#22c55e";
  if (count <= 25) return "#eab308";
  if (count <= 50) return "#f97316";
  return "#ef4444";
}

export function getMarkerRadius(count: number, maxCount: number): number {
  return 8 + (count / Math.max(maxCount, 1)) * 28;
}
