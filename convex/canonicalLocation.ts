// One deterministic location catalog for the live census and map.
// Coordinates are city/regency centroids, never member GPS coordinates.

export type CanonicalLocationStatus =
  | "mappable"
  | "missing"
  | "partial"
  | "invalid"
  | "unmappable_coordinate";

export type CanonicalEntityType = "kota" | "kabupaten";

export interface CanonicalLocationResult {
  status: CanonicalLocationStatus;
  reason?:
    | "missing_province"
    | "missing_city"
    | "province_only_city"
    | "unknown_province"
    | "unknown_city"
    | "city_province_mismatch"
    | "invalid_coordinate";
  provinceId?: string;
  province?: string;
  cityId?: string;
  city?: string;
  entityType?: CanonicalEntityType;
  locationId?: string;
  lat?: number;
  lng?: number;
}

type Province = {
  id: string;
  name: string;
  aliases: string[];
};

type GeoEntity = {
  id: string;
  provinceId: string;
  city: string;
  type: CanonicalEntityType;
  lat: number;
  lng: number;
  aliases?: string[];
};

const PROVINCES: Province[] = [
  { id: "ID-AC", name: "Aceh", aliases: ["Aceh", "Nanggroe Aceh Darussalam"] },
  { id: "ID-SU", name: "Sumatera Utara", aliases: ["Sumatera Utara", "Sumatra Utara", "Sumut"] },
  { id: "ID-SB", name: "Sumatera Barat", aliases: ["Sumatera Barat", "Sumbar"] },
  { id: "ID-RI", name: "Riau", aliases: ["Riau"] },
  { id: "ID-KR", name: "Kepulauan Riau", aliases: ["Kepulauan Riau", "Kep Riau", "Kep. Riau", "Kepri"] },
  { id: "ID-JA", name: "Jambi", aliases: ["Jambi"] },
  { id: "ID-SS", name: "Sumatera Selatan", aliases: ["Sumatera Selatan", "Sumsel"] },
  { id: "ID-BB", name: "Kepulauan Bangka Belitung", aliases: ["Kepulauan Bangka Belitung", "Bangka Belitung", "Babel"] },
  { id: "ID-BE", name: "Bengkulu", aliases: ["Bengkulu"] },
  { id: "ID-LA", name: "Lampung", aliases: ["Lampung"] },
  { id: "ID-JK", name: "DKI Jakarta", aliases: ["DKI Jakarta", "DKI", "Jakarta", "Jakarta Selatan"] },
  { id: "ID-JB", name: "Jawa Barat", aliases: ["Jawa Barat", "Jabar", "Jawabarat", "Jawa barst"] },
  { id: "ID-BT", name: "Banten", aliases: ["Banten", "Banteng"] },
  { id: "ID-JT", name: "Jawa Tengah", aliases: ["Jawa Tengah", "Jateng"] },
  { id: "ID-YO", name: "DI Yogyakarta", aliases: ["DI Yogyakarta", "D.I Yogyakarta", "Daerah Istimewa Yogyakarta", "DIY", "Jogja", "Yogyakarta"] },
  { id: "ID-JI", name: "Jawa Timur", aliases: ["Jawa Timur", "Jatim"] },
  { id: "ID-BA", name: "Bali", aliases: ["Bali"] },
  { id: "ID-NB", name: "Nusa Tenggara Barat", aliases: ["Nusa Tenggara Barat", "NTB"] },
  { id: "ID-NT", name: "Nusa Tenggara Timur", aliases: ["Nusa Tenggara Timur", "NTT"] },
  { id: "ID-KB", name: "Kalimantan Barat", aliases: ["Kalimantan Barat", "Kalbar"] },
  { id: "ID-KT", name: "Kalimantan Tengah", aliases: ["Kalimantan Tengah", "Kalteng"] },
  { id: "ID-KS", name: "Kalimantan Selatan", aliases: ["Kalimantan Selatan", "Kalsel"] },
  { id: "ID-KI", name: "Kalimantan Timur", aliases: ["Kalimantan Timur", "Kaltim"] },
  { id: "ID-KU", name: "Kalimantan Utara", aliases: ["Kalimantan Utara", "Kaltara"] },
  { id: "ID-SA", name: "Sulawesi Utara", aliases: ["Sulawesi Utara", "Sulawesi utara", "Sulut"] },
  { id: "ID-GO", name: "Gorontalo", aliases: ["Gorontalo"] },
  { id: "ID-ST", name: "Sulawesi Tengah", aliases: ["Sulawesi Tengah", "Sulteng"] },
  { id: "ID-SR", name: "Sulawesi Barat", aliases: ["Sulawesi Barat", "Sulbar"] },
  { id: "ID-SN", name: "Sulawesi Selatan", aliases: ["Sulawesi Selatan", "Sulawesi Selatam", "Sulsel"] },
  { id: "ID-SG", name: "Sulawesi Tenggara", aliases: ["Sulawesi Tenggara", "Sultra"] },
  { id: "ID-MA", name: "Maluku", aliases: ["Maluku"] },
  { id: "ID-MU", name: "Maluku Utara", aliases: ["Maluku Utara", "Maluku utara", "Malut"] },
  { id: "ID-PA", name: "Papua", aliases: ["Papua"] },
  { id: "ID-PB", name: "Papua Barat", aliases: ["Papua Barat"] },
];

// This is intentionally limited to entities represented in the current live
// census plus the aliases already used by member forms/imports. New entities
// must be added with a verified centroid; unknown text stays unresolved.
const ENTITIES: GeoEntity[] = [
  { id: "ID-AC:aceh-besar", provinceId: "ID-AC", city: "Aceh Besar", type: "kabupaten", lat: 5.35, lng: 95.48 },
  { id: "ID-BA:badung", provinceId: "ID-BA", city: "Badung", type: "kabupaten", lat: -8.54, lng: 115.17 },
  { id: "ID-BA:buleleng", provinceId: "ID-BA", city: "Buleleng", type: "kabupaten", lat: -8.11, lng: 115.09 },
  { id: "ID-BA:tabanan", provinceId: "ID-BA", city: "Tabanan", type: "kabupaten", lat: -8.54, lng: 115.13 },
  { id: "ID-BA:denpasar", provinceId: "ID-BA", city: "Denpasar", type: "kota", lat: -8.6705, lng: 115.2126 },
  { id: "ID-BT:cilegon", provinceId: "ID-BT", city: "Cilegon", type: "kota", lat: -6.00, lng: 106.05 },
  { id: "ID-BT:kab-tangerang", provinceId: "ID-BT", city: "Kabupaten Tangerang", type: "kabupaten", lat: -6.28, lng: 106.45, aliases: ["Kab Tangerang", "Kab. Tangerang"] },
  { id: "ID-BT:kab-serang", provinceId: "ID-BT", city: "Kabupaten Serang", type: "kabupaten", lat: -6.14, lng: 106.13, aliases: ["Kab Serang", "Kab. Serang"] },
  { id: "ID-BT:kota-tangerang", provinceId: "ID-BT", city: "Tangerang", type: "kota", lat: -6.18, lng: 106.63, aliases: ["Kota Tangerang", "kota tangerang"] },
  { id: "ID-BT:tangerang-selatan", provinceId: "ID-BT", city: "Tangerang Selatan", type: "kota", lat: -6.29, lng: 106.72, aliases: ["Kota Tangerang Selatan", "Tangsel", "Tangerang Sslatan", "Tangerang Selatang"] },
  { id: "ID-BT:lebak", provinceId: "ID-BT", city: "Lebak", type: "kabupaten", lat: -6.56, lng: 106.25 },
  { id: "ID-BT:pandeglang", provinceId: "ID-BT", city: "Pandeglang", type: "kabupaten" , lat: -6.31, lng: 106.11 },
  { id: "ID-BT:serang", provinceId: "ID-BT", city: "Serang", type: "kota", lat: -6.12, lng: 106.15 },
  { id: "ID-JK:jakarta", provinceId: "ID-JK", city: "Jakarta", type: "kota", lat: -6.2088, lng: 106.8456, aliases: ["DKI Jakarta"] },
  { id: "ID-JK:jakarta-pusat", provinceId: "ID-JK", city: "Jakarta Pusat", type: "kota", lat: -6.1865, lng: 106.8343, aliases: ["Jakpus"] },
  { id: "ID-JK:jakarta-timur", provinceId: "ID-JK", city: "Jakarta Timur", type: "kota", lat: -6.225, lng: 106.9004, aliases: ["Jaktim", "JAKTIM", "Jatinegara"] },
  { id: "ID-JK:jakarta-barat", provinceId: "ID-JK", city: "Jakarta Barat", type: "kota", lat: -6.1683, lng: 106.7588 },
  { id: "ID-JK:jakarta-selatan", provinceId: "ID-JK", city: "Jakarta Selatan", type: "kota", lat: -6.2615, lng: 106.8106, aliases: ["South Jakarta", "Kebayoran Baru", "Cilandak"] },
  { id: "ID-JK:jakarta-utara", provinceId: "ID-JK", city: "Jakarta Utara", type: "kota", lat: -6.1214, lng: 106.8741 },
  { id: "ID-JA:jambi", provinceId: "ID-JA", city: "Jambi", type: "kota", lat: -1.61, lng: 103.61, aliases: ["Kota Jambi"] },
  { id: "ID-JB:kota-bekasi", provinceId: "ID-JB", city: "Bekasi", type: "kota", lat: -6.2383, lng: 106.9756, aliases: ["Kota Bekasi"] },
  { id: "ID-JB:kab-bekasi", provinceId: "ID-JB", city: "Kabupaten Bekasi", type: "kabupaten", lat: -6.30, lng: 107.17, aliases: ["Kab Bekasi", "Kab. Bekasi"] },
  { id: "ID-JB:kota-bandung", provinceId: "ID-JB", city: "Bandung", type: "kota", lat: -6.9175, lng: 107.6191, aliases: ["Kota Bandung"] },
  { id: "ID-JB:kab-bandung", provinceId: "ID-JB", city: "Kabupaten Bandung", type: "kabupaten", lat: -7.05, lng: 107.59, aliases: ["Kab Bandung", "Kab. Bandung", "KAB. BANDUNG"] },
  { id: "ID-JB:bandung-barat", provinceId: "ID-JB", city: "Bandung Barat", type: "kabupaten", lat: -6.84, lng: 107.49 },
  { id: "ID-JB:kota-bogor", provinceId: "ID-JB", city: "Bogor", type: "kota", lat: -6.597, lng: 106.806, aliases: ["Kota Bogor"] },
  { id: "ID-JB:kab-bogor", provinceId: "ID-JB", city: "Kabupaten Bogor", type: "kabupaten", lat: -6.48, lng: 106.82, aliases: ["Kab Bogor", "Kab. Bogor", "Cibinong"] },
  { id: "ID-JB:cianjur", provinceId: "ID-JB", city: "Cianjur", type: "kabupaten", lat: -6.82, lng: 107.14, aliases: ["Kab. Cianjur"] },
  { id: "ID-JB:depok", provinceId: "ID-JB", city: "Depok", type: "kota", lat: -6.4025, lng: 106.7942, aliases: ["Kota Depok"] },
  { id: "ID-JB:kota-cirebon", provinceId: "ID-JB", city: "Cirebon", type: "kota", lat: -6.7064, lng: 108.5518, aliases: ["Kota Cirebon"] },
  { id: "ID-JB:garut", provinceId: "ID-JB", city: "Garut", type: "kabupaten", lat: -7.21, lng: 107.90, aliases: ["Kab. Garut"] },
  { id: "ID-JB:indramayu", provinceId: "ID-JB", city: "Indramayu", type: "kabupaten", lat: -6.3276, lng: 108.3247 },
  { id: "ID-JB:karawang", provinceId: "ID-JB", city: "Karawang", type: "kabupaten", lat: -6.30, lng: 107.30, aliases: ["Kabupaten Karawang"] },
  { id: "ID-JB:majalengka", provinceId: "ID-JB", city: "Majalengka", type: "kabupaten", lat: -6.84, lng: 108.23 },
  { id: "ID-JB:purwakarta", provinceId: "ID-JB", city: "Purwakarta", type: "kabupaten", lat: -6.56, lng: 107.44 },
  { id: "ID-JB:sukabumi", provinceId: "ID-JB", city: "Sukabumi", type: "kabupaten", lat: -6.93, lng: 106.93, aliases: ["Kabupaten sukabumi"] },
  { id: "ID-JB:sumedang", provinceId: "ID-JB", city: "Sumedang", type: "kabupaten", lat: -6.86, lng: 107.92 },
  { id: "ID-JT:semarang", provinceId: "ID-JT", city: "Semarang", type: "kota", lat: -6.9666, lng: 110.4196, aliases: ["Kota Semarang", "Semarang Kota"] },
  { id: "ID-JT:surakarta", provinceId: "ID-JT", city: "Surakarta", type: "kota", lat: -7.5755, lng: 110.8243, aliases: ["Solo", "Kota Surakarta"] },
  { id: "ID-JT:wonosobo", provinceId: "ID-JT", city: "Wonosobo", type: "kabupaten", lat: -7.363, lng: 109.900 },
  { id: "ID-JT:karanganyar", provinceId: "ID-JT", city: "Karanganyar", type: "kabupaten", lat: -7.60, lng: 110.95 },
  { id: "ID-JT:cilacap", provinceId: "ID-JT", city: "Cilacap", type: "kabupaten", lat: -7.72, lng: 109.00 },
  { id: "ID-JT:jepara", provinceId: "ID-JT", city: "Jepara", type: "kabupaten", lat: -6.59, lng: 110.67 },
  { id: "ID-JT:blora", provinceId: "ID-JT", city: "Blora", type: "kabupaten", lat: -6.97, lng: 111.42, aliases: ["Kab Blora"] },
  { id: "ID-JT:magelang", provinceId: "ID-JT", city: "Magelang", type: "kota", lat: -7.4791, lng: 110.2177 },
  { id: "ID-JT:purworejo", provinceId: "ID-JT", city: "Purworejo", type: "kabupaten", lat: -7.72, lng: 110.01 },
  { id: "ID-JT:sukoharjo", provinceId: "ID-JT", city: "Sukoharjo", type: "kabupaten", lat: -7.68, lng: 110.84 },
  { id: "ID-JI:malang", provinceId: "ID-JI", city: "Malang", type: "kota", lat: -7.9666, lng: 112.6326, aliases: ["Kota Malang", "Malaany"] },
  { id: "ID-JI:kab-malang", provinceId: "ID-JI", city: "Kabupaten Malang", type: "kabupaten", lat: -8.15, lng: 112.65, aliases: ["Kab Malang", "Kab. Malang"] },
  { id: "ID-JI:sidoarjo", provinceId: "ID-JI", city: "Sidoarjo", type: "kabupaten", lat: -7.45, lng: 112.72, aliases: ["Kabupaten Sidoarjo"] },
  { id: "ID-JI:surabaya", provinceId: "ID-JI", city: "Surabaya", type: "kota", lat: -7.2575, lng: 112.7521, aliases: ["Kota Surabaya", "Kota Surabaya/Sambikerep"] },
  { id: "ID-JI:jombang", provinceId: "ID-JI", city: "Jombang", type: "kabupaten", lat: -7.55, lng: 112.23 },
  { id: "ID-JI:gresik", provinceId: "ID-JI", city: "Gresik", type: "kabupaten", lat: -7.16, lng: 112.65, aliases: ["Kab Gresik", "Kab. Gresik", "Kabupaten Gresik"] },
  { id: "ID-JI:blitar", provinceId: "ID-JI", city: "Blitar", type: "kota", lat: -8.10, lng: 112.16 },
  { id: "ID-JI:mojokerto", provinceId: "ID-JI", city: "Mojokerto", type: "kota", lat: -7.47, lng: 112.44, aliases: ["Kota Mojokerto"] },
  { id: "ID-JI:probolinggo", provinceId: "ID-JI", city: "Probolinggo", type: "kota", lat: -7.75, lng: 113.21, aliases: ["Kota Probolinggo"] },
  { id: "ID-JI:lamongan", provinceId: "ID-JI", city: "Lamongan", type: "kabupaten", lat: -7.12, lng: 112.42 },
  { id: "ID-JI:ngawi", provinceId: "ID-JI", city: "Ngawi", type: "kabupaten", lat: -7.40, lng: 111.45 },
  { id: "ID-JI:tulungagung", provinceId: "ID-JI", city: "Tulungagung", type: "kabupaten", lat: -8.07, lng: 111.90 },
  { id: "ID-JI:jember", provinceId: "ID-JI", city: "Jember", type: "kabupaten", lat: -8.17, lng: 113.70 },
  { id: "ID-JI:bondowoso", provinceId: "ID-JI", city: "Bondowoso", type: "kabupaten", lat: -7.91, lng: 113.82 },
  { id: "ID-KB:pontianak", provinceId: "ID-KB", city: "Pontianak", type: "kota", lat: -0.0263, lng: 109.3425 },
  { id: "ID-KT:palangka-raya", provinceId: "ID-KT", city: "Palangka Raya", type: "kota", lat: -2.2125, lng: 113.9165, aliases: ["Palangka raya"] },
  { id: "ID-KT:kotawaringin-barat", provinceId: "ID-KT", city: "Kotawaringin Barat", type: "kabupaten", lat: -2.68, lng: 111.62 },
  { id: "ID-KT:lamandau", provinceId: "ID-KT", city: "Lamandau", type: "kabupaten", lat: -2.42, lng: 111.68 },
  { id: "ID-KT:barito-utara", provinceId: "ID-KT", city: "Barito Utara", type: "kabupaten", lat: -0.95, lng: 114.90 },
  { id: "ID-KI:balikpapan", provinceId: "ID-KI", city: "Balikpapan", type: "kota", lat: -1.2379, lng: 116.8529, aliases: ["Kota Balikpapan"] },
  { id: "ID-KI:bontang", provinceId: "ID-KI", city: "Bontang", type: "kota", lat: 0.13, lng: 117.50, aliases: ["Kota Bontang"] },
  { id: "ID-KI:samarinda", provinceId: "ID-KI", city: "Samarinda", type: "kota", lat: -0.4948, lng: 117.1436, aliases: ["Kota Samarinda"] },
  { id: "ID-KI:kutai-kartanegara", provinceId: "ID-KI", city: "Kutai Kartanegara", type: "kabupaten", lat: -0.45, lng: 116.99 },
  { id: "ID-KI:penajam-paser-utara", provinceId: "ID-KI", city: "Penajam Paser Utara", type: "kabupaten", lat: -1.30, lng: 116.55, aliases: ["Penajam Paser"] },
  { id: "ID-KR:batam", provinceId: "ID-KR", city: "Batam", type: "kota", lat: 1.0456, lng: 104.0305, aliases: ["Kota Batam"] },
  { id: "ID-LA:bandar-lampung", provinceId: "ID-LA", city: "Bandar Lampung", type: "kota", lat: -5.4254, lng: 105.2583, aliases: ["Kota Bandar Lampung"] },
  { id: "ID-LA:lampung-tengah", provinceId: "ID-LA", city: "Lampung Tengah", type: "kabupaten", lat: -4.87, lng: 105.27 },
  { id: "ID-MA:ambon", provinceId: "ID-MA", city: "Ambon", type: "kota", lat: -3.6954, lng: 128.1814 },
  { id: "ID-MU:ternate", provinceId: "ID-MU", city: "Ternate", type: "kota", lat: 0.7736, lng: 127.3736 },
  { id: "ID-NB:sumbawa", provinceId: "ID-NB", city: "Sumbawa", type: "kabupaten", lat: -8.65, lng: 117.36 },
  { id: "ID-NT:kupang", provinceId: "ID-NT", city: "Kupang", type: "kota", lat: -10.1772, lng: 123.607, aliases: ["Kota Kupang"] },
  { id: "ID-PA:jayapura", provinceId: "ID-PA", city: "Jayapura", type: "kota", lat: -2.5916, lng: 140.669 },
  { id: "ID-PA:mimika", provinceId: "ID-PA", city: "Mimika", type: "kabupaten", lat: -4.55, lng: 136.88 },
  { id: "ID-RI:pekanbaru", provinceId: "ID-RI", city: "Pekanbaru", type: "kota", lat: 0.5071, lng: 101.4478 },
  { id: "ID-SB:padang-panjang", provinceId: "ID-SB", city: "Padang Panjang", type: "kota", lat: -0.46, lng: 100.40 },
  { id: "ID-SS:palembang", provinceId: "ID-SS", city: "Palembang", type: "kota", lat: -2.9761, lng: 104.7754, aliases: ["Kota Palembang"] },
  { id: "ID-SS:muara-enim", provinceId: "ID-SS", city: "Muara Enim", type: "kabupaten", lat: -3.65, lng: 103.77 },
  { id: "ID-SN:makassar", provinceId: "ID-SN", city: "Makassar", type: "kota" , lat: -5.1477, lng: 119.4327 },
  { id: "ID-SA:manado", provinceId: "ID-SA", city: "Manado", type: "kota", lat: 1.4748, lng: 124.8421, aliases: ["Kota Manado"] },
  { id: "ID-SA:minahasa", provinceId: "ID-SA", city: "Minahasa", type: "kabupaten", lat: 1.30, lng: 124.91 },
  { id: "ID-SU:medan", provinceId: "ID-SU", city: "Medan", type: "kota", lat: 3.5952, lng: 98.6722 },
  { id: "ID-SU:binjai", provinceId: "ID-SU", city: "Binjai", type: "kota", lat: 3.60, lng: 98.4854 },
  { id: "ID-SU:tanjungbalai", provinceId: "ID-SU", city: "Tanjungbalai", type: "kota", lat: 2.97, lng: 99.80, aliases: ["Kota Tanjung Balai"] },
  { id: "ID-YO:bantul", provinceId: "ID-YO", city: "Bantul", type: "kabupaten", lat: -7.91, lng: 110.33, aliases: ["Kabupaten Bantul"] },
  { id: "ID-YO:sleman", provinceId: "ID-YO", city: "Sleman", type: "kabupaten", lat: -7.72, lng: 110.35 },
  { id: "ID-YO:gunungkidul", provinceId: "ID-YO", city: "Gunungkidul", type: "kabupaten", lat: -8.03, lng: 110.62 },
  { id: "ID-YO:yogyakarta", provinceId: "ID-YO", city: "Yogyakarta", type: "kota", lat: -7.7956, lng: 110.3695, aliases: ["Kota Yogyakarta"] },
];

const provinceByKey = new Map<string, Province>();
for (const province of PROVINCES) {
  for (const alias of province.aliases) provinceByKey.set(normalizeKey(alias), province);
}

const entityByKey = new Map<string, GeoEntity>();
const entityById = new Map(ENTITIES.map((entity) => [entity.id, entity]));
for (const entity of ENTITIES) {
  for (const alias of [entity.city, ...(entity.aliases ?? [])]) {
    const city = normalizeCity(alias);
    entityByKey.set(`${entity.provinceId}|${city.token}`, entity);
    if (city.type === "bare") {
      entityByKey.set(`${entity.provinceId}|${entity.type}:${city.base}`, entity);
    }
  }
}

function text(value: unknown): string {
  return String(value ?? "").normalize("NFKC").trim();
}

function normalizeKey(value: unknown): string {
  return text(value)
    .toLowerCase()
    .replace(/[.,/|()-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[^a-z0-9 ]/g, "");
}

function normalizeCity(value: unknown): { base: string; type: "bare" | CanonicalEntityType; token: string } {
  const raw = text(value).split(/[\/,|]/)[0].trim();
  let type: "bare" | CanonicalEntityType = "bare";
  let base = raw;
  if (/^kab(?:upaten)?\.?\s*/i.test(base)) {
    type = "kabupaten";
    base = base.replace(/^kab(?:upaten)?\.?\s*/i, "");
  } else if (/^kota(?:\s+administrasi)?\.?\s*/i.test(base)) {
    type = "kota";
    base = base.replace(/^kota(?:\s+administrasi)?\.?\s*/i, "");
  }
  base = normalizeKey(base);
  return { base, type, token: `${type}:${base}` };
}

function invalid(reason: CanonicalLocationResult["reason"]): CanonicalLocationResult {
  return {
    status: reason === "missing_province" ? "missing" :
      reason === "missing_city" || reason === "province_only_city" ? "partial" : "invalid",
    reason,
  };
}

export function resolveCanonicalLocation(input: {
  province?: unknown;
  city?: unknown;
}): CanonicalLocationResult {
  const rawProvince = text(input.province);
  const rawCity = text(input.city);
  if (!rawProvince && !rawCity) return invalid("missing_province");
  if (!rawProvince) return invalid("missing_province");
  if (!rawCity) return invalid("missing_city");

  const province = provinceByKey.get(normalizeKey(rawProvince));
  if (!province) return invalid("unknown_province");
  const city = normalizeCity(rawCity);
  if (!city.base) return invalid("missing_city");

  const entity = entityByKey.get(`${province.id}|${city.token}`);
  if (entity) {
    if (!Number.isFinite(entity.lat) || !Number.isFinite(entity.lng)) {
      return {
        status: "unmappable_coordinate",
        reason: "invalid_coordinate",
        provinceId: province.id,
        province: province.name,
        cityId: entity.id,
        city: entity.city,
        entityType: entity.type,
        locationId: entity.id,
      };
    }
    return {
      status: "mappable",
      provinceId: province.id,
      province: province.name,
      cityId: entity.id,
      city: entity.city,
      entityType: entity.type,
      locationId: entity.id,
      lat: entity.lat,
      lng: entity.lng,
    };
  }

  const cityProvinceMatch = [...entityByKey.entries()].some(([key]) => key.endsWith(`|${city.token}`));
  if (cityProvinceMatch) return { ...invalid("city_province_mismatch"), provinceId: province.id, province: province.name };
  if (provinceByKey.has(normalizeKey(rawCity))) {
    return { ...invalid("province_only_city"), provinceId: province.id, province: province.name };
  }
  return { ...invalid("unknown_city"), provinceId: province.id, province: province.name };
}

export function canonicalLocationKey(city: unknown, province: unknown): string {
  const resolved = resolveCanonicalLocation({ city, province });
  if (resolved.locationId) return resolved.locationId;
  const provinceId = provinceByKey.get(normalizeKey(province))?.id ?? "unknown-province";
  const cityKey = normalizeCity(city);
  return `${provinceId}:${cityKey.token}`;
}

export function canonicalLocationCatalog() {
  return ENTITIES.map((entity) => ({ ...entity }));
}

export function canonicalProvinceCatalog() {
  return PROVINCES.map((province) => ({ ...province, aliases: [...province.aliases] }));
}

// Keep the lookup table itself honest; a bad catalog entry must fail tests
// rather than silently create a marker in an unrelated region.
for (const entity of entityById.values()) {
  if (
    entity.provinceId === "" ||
    !Number.isFinite(entity.lat) ||
    !Number.isFinite(entity.lng) ||
    entity.lat < -11 ||
    entity.lat > 6 ||
    entity.lng < 95 ||
    entity.lng > 141
  ) {
    throw new Error(`Invalid canonical geo entity: ${entity.id}`);
  }
}
