import type { MemberRow } from "./excelParser";

export interface CityData {
  city: string;
  province: string;
  count: number;
  lat: number;
  lng: number;
  members: string[];
  resolved: boolean;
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
};

const INDONESIA_CENTER: [number, number] = [-2.5, 118];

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
    result.push({
      city,
      province,
      count: names.length,
      lat: coords ? coords[0] : INDONESIA_CENTER[0],
      lng: coords ? coords[1] : INDONESIA_CENTER[1],
      members: names,
      resolved: !!coords,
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
