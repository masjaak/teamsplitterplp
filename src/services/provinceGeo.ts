// Province choropleth helpers: lazy GeoJSON loading, name canonicalization
// (our modern province names <-> the GeoJSON's older "Propinsi" labels), and
// a muted sequential color scale that matches the homepage design language.

const GEOJSON_URL =
  "https://cdn.jsdelivr.net/gh/superpikar/indonesia-geojson@master/indonesia-province-simple.json";

export type ProvinceGeoJSON = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: unknown;
  }>;
};

let _cache: ProvinceGeoJSON | null = null;
let _inflight: Promise<ProvinceGeoJSON> | null = null;

/** Lazily fetch + cache the Indonesia province GeoJSON (≈185KB). */
export async function loadProvinceGeoJSON(): Promise<ProvinceGeoJSON> {
  if (_cache) return _cache;
  if (_inflight) return _inflight;
  _inflight = fetch(GEOJSON_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`GeoJSON ${r.status}`);
      return r.json() as Promise<ProvinceGeoJSON>;
    })
    .then((g) => {
      _cache = g;
      return g;
    })
    .finally(() => {
      _inflight = null;
    });
  return _inflight;
}

/** Reads the province name from a GeoJSON feature's properties. */
export function featureProvinceName(props: Record<string, unknown>): string {
  return String(props.Propinsi ?? props.NAME_1 ?? props.name ?? props.state ?? "");
}

/**
 * Maps both our modern province names and the GeoJSON's older labels to a
 * single canonical token so they can be matched.
 */
export function canonProvince(name: string): string {
  let s = name
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/\bDAERAH ISTIMEWA\b/g, "DI")
    .replace(/\bKEPULAUAN\b/g, "KEP")
    .replace(/\s+/g, "")
    .trim();
  const aliases: Record<string, string> = {
    PROBANTEN: "BANTEN",
    DIACEH: "ACEH",
    NANGGROEACEHDARUSSALAM: "ACEH",
    BANGKABELITUNG: "KEPBANGKABELITUNG",
    BABEL: "KEPBANGKABELITUNG",
    BANTENG: "BANTEN",
    DKI: "DKIJAKARTA",
    JAKARTA: "DKIJAKARTA",
    JAKARTASELATAN: "DKIJAKARTA",
    JABAR: "JAWABARAT",
    JAWABARST: "JAWABARAT",
    JATENG: "JAWATENGAH",
    JATIM: "JAWATIMUR",
    DIY: "DIYOGYAKARTA",
    JOGJA: "DIYOGYAKARTA",
    YOGYAKARTA: "DIYOGYAKARTA",
    SUMUT: "SUMATERAUTARA",
    SUMBAR: "SUMATERABARAT",
    SUMSEL: "SUMATERASELATAN",
    KEPRI: "KEPRIAU",
    SULAWESISELATAM: "SULAWESISELATAN",
    IRIANJAYATIMUR: "PAPUA",
    IRIANJAYATENGAH: "PAPUA",
    IRIANJAYABARAT: "PAPUABARAT",
  };
  return aliases[s] ?? s;
}

// Muted green sequential scale (very light → strong). No neon, no flashing.
export interface ChoroplethTier {
  min: number;
  label: string;
  color: string;
}
export const CHOROPLETH_SCALE: ChoroplethTier[] = [
  { min: 101, label: "100+", color: "#2f6b4f" },
  { min: 51, label: "51–100", color: "#5a9678" },
  { min: 26, label: "26–50", color: "#93bfa5" },
  { min: 11, label: "11–25", color: "#c5dccd" },
  { min: 1, label: "1–10", color: "#e6f0ea" },
];

export function choroplethColor(members: number): string {
  if (members <= 0) return "#efefeb"; // surface-frame, no data
  for (const tier of CHOROPLETH_SCALE) if (members >= tier.min) return tier.color;
  return "#efefeb";
}
