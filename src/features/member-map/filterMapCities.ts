import type { CityData } from "@/services/locationAggregator";

export const MAP_PAGE_SIZE = 5; // Pen d0iJD: 5 rows per page

/** City list for the member map: name search + optional province, biggest first. */
export function filterMapCities(cities: CityData[], search: string, province: string | null) {
  const needle = search.trim().toLocaleLowerCase("id-ID");
  return cities
    .filter(
      (c) =>
        (!province || c.province === province) &&
        (!needle || c.city.toLocaleLowerCase("id-ID").includes(needle)),
    )
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
}
