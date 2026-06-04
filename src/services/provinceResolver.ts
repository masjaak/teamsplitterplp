// Infers an Indonesian province from a city name when the source data omits it.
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
};

/**
 * Returns the province for a city. Existing valid province values are kept;
 * missing/"Unknown" values are inferred from the city name. Falls back to
 * "Unknown" only when no mapping exists.
 */
export function resolveProvince(city: string, province?: string): string {
  const p = (province ?? "").trim();
  if (p && p.toLowerCase() !== "unknown") return p;
  const key = city
    .toLowerCase()
    .replace(/kab(upaten)?\.?|kota\s*(adm\.?)?/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return CITY_PROVINCE[key] ?? "Unknown";
}
