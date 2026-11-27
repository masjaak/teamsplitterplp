// Member Map — Pen m8b3pW (1440) … Rnpaz (320), selected city sjZ7t / r2TsB6.
// Same live aggregate as the public /distribution-map, shown inside the member
// shell: search + province filter, Markers/Heatmap, city list, city detail.
// Aggregates only — member names in CityData.members are never rendered here.
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { MapTrifold } from "@phosphor-icons/react/ssr";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import type { MapMode } from "@/components/distribution-map/DistributionMap";
import type { CityData } from "@/services/locationAggregator";
import { buildProvinceStats } from "@/services/provinceIntelligence";
import { canonProvince } from "@/services/provinceGeo";
import { formatHistoryDateWib } from "@/lib/history-date";
import { filterMapCities, MAP_PAGE_SIZE } from "./filterMapCities";

const DistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((m) => ({
    default: m.DistributionMap,
  })),
);

type LiveMapData = {
  generatedAt: number;
  totalCities: number;
  totalProvinces: number;
  cities: CityData[];
};

const ALL = "__all__";

export function MemberMapPage() {
  return (
    <RouteErrorBoundary
      fallback={(retry) => (
        <main className="plp-m-page plp-m-map">
          <MapIntro />
          <section className="plp-m-feedback plp-m-feedback--error" role="alert">
            <p className="plp-m-feedback-title">Peta belum berhasil dimuat.</p>
            <p className="plp-m-body-secondary">Periksa koneksi lalu coba lagi.</p>
            <button
              type="button"
              onClick={retry}
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            >
              Coba Lagi
            </button>
          </section>
        </main>
      )}
    >
      <MemberMap />
    </RouteErrorBoundary>
  );
}

function MapIntro() {
  return (
    <section className="plp-m-intro">
      <h1 className="plp-m-page-title">Beda kota, satu komunitas.</h1>
      <p className="plp-m-body-secondary">Cari sebaran PLP di tingkat kota dan provinsi.</p>
    </section>
  );
}

function MemberMap() {
  const live = useQuery(anyApi.memberDirectory.getLiveMemberDistribution, {}) as
    LiveMapData | null | undefined;
  const [search, setSearch] = useState("");
  const [province, setProvince] = useState(ALL);
  const [mode, setMode] = useState<MapMode>("markers");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<CityData | null>(null);
  const [expanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLElement>(null);

  const cities = useMemo(() => live?.cities ?? [], [live]);
  const stats = useMemo(() => buildProvinceStats(cities), [cities]);
  const membersByProvince = useMemo(
    () => new Map(stats.map((s) => [canonProvince(s.province), s.members])),
    [stats],
  );
  const provinces = useMemo(() => stats.map((s) => s.province).sort(), [stats]);
  const filtered = useMemo(
    () => filterMapCities(cities, search, province === ALL ? null : province),
    [cities, search, province],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / MAP_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(currentPage * MAP_PAGE_SIZE, (currentPage + 1) * MAP_PAGE_SIZE);
  const summary =
    stats.find(
      (s) => s.province === (selected?.province ?? (province === ALL ? null : province)),
    ) ?? [...stats].sort((a, b) => b.members - a.members)[0];

  const intro = <MapIntro />;

  if (live === undefined) {
    return (
      <main className="plp-m-page plp-m-map">
        {intro}
        <div
          className="plp-m-map-viewport plp-m-skeleton"
          aria-busy="true"
          aria-label="Memuat peta"
        />
      </main>
    );
  }
  if (!live || cities.length === 0) {
    return (
      <main className="plp-m-page plp-m-map">
        {intro}
        <section className="plp-m-history-empty">
          <MapTrifold size={32} aria-hidden />
          <h2 className="plp-m-section-title">Belum ada data sebaran</h2>
          <p className="plp-m-body-secondary">
            Peta muncul setelah ada member terverifikasi dengan domisili kota yang valid.
          </p>
        </section>
      </main>
    );
  }

  const selectCity = (city: CityData) => setSelected(city);

  return (
    <main className="plp-m-page plp-m-map">
      {intro}
      <div className="plp-m-map-filters">
        <div className="plp-m-field-group">
          <label htmlFor="map-search" className="plp-m-field-label">
            Cari kota
          </label>
          <input
            id="map-search"
            type="search"
            className="soft-input"
            placeholder="Ketik nama kota"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <div className="plp-m-field-group">
          <label htmlFor="map-province" className="plp-m-field-label">
            Provinsi
          </label>
          <SoftSelect
            id="map-province"
            value={province}
            onValueChange={(value) => {
              setProvince(value);
              setPage(0);
            }}
          >
            <SoftSelectItem value={ALL}>Semua provinsi</SoftSelectItem>
            {provinces.map((p) => (
              <SoftSelectItem key={p} value={p}>
                {p}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </div>
      </div>

      <div className="plp-m-map-mode">
        <div className="plp-m-tabs" role="tablist" aria-label="Mode peta">
          {(["markers", "heatmap"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
            >
              {m === "markers" ? "Markers" : "Heatmap"}
            </button>
          ))}
        </div>
        <p className="plp-m-body-secondary">
          {live.totalProvinces} provinsi · {live.totalCities} kota terpantau
        </p>
      </div>

      <div className="plp-m-map-stage" data-selected={selected ? true : undefined}>
        <section className="plp-m-map-viewport" aria-label="Peta sebaran member">
          <div className="plp-m-map-canvas" data-expanded={expanded || undefined}>
            <Suspense fallback={<div className="plp-m-skeleton" aria-busy="true" />}>
              <DistributionMap
                data={filtered}
                mode={mode}
                membersByProvince={membersByProvince}
                focusCity={selected}
                onSelectCity={selectCity}
                onSelectProvince={(canon) => {
                  const hit = stats.find((s) => canonProvince(s.province) === canon);
                  if (hit) setProvince(hit.province);
                }}
              />
            </Suspense>
          </div>
          <div className="plp-m-map-legend">
            <p className="plp-m-slide-meta">Titik kota agregat, bukan lokasi rumah</p>
            <p className="plp-m-slide-meta">
              {mode === "markers"
                ? "Pilih titik atau kota pada daftar"
                : "Pilih provinsi untuk menyaring daftar"}
            </p>
          </div>
          <div className="plp-m-map-actions">
            <button
              type="button"
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
              aria-pressed={expanded}
              onClick={() => {
                setExpanded((v) => !v);
                // Leaflet re-measures its container only on window resize.
                requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
              }}
            >
              {expanded ? "Perkecil peta" : "Perbesar peta"}
            </button>
            <button
              type="button"
              className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed plp-m-map-to-list"
              onClick={() => listRef.current?.scrollIntoView({ block: "start" })}
            >
              Lihat daftar kota
            </button>
          </div>
        </section>

        {selected ? (
          <aside className="plp-m-map-detail" aria-label={`Detail ${selected.city}`}>
            <h2 className="plp-m-page-title">{selected.city}</h2>
            <p className="plp-m-body-secondary">{selected.province}</p>
            <dl className="plp-m-fields">
              <div className="plp-m-field">
                <dt>Member terdata</dt>
                <dd>{selected.count}</dd>
              </div>
            </dl>
            <p className="plp-m-slide-meta">
              Jumlah agregat kota. Identitas dan lokasi rumah member tidak ditampilkan.
            </p>
            <button
              type="button"
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
              onClick={() => setSelected(null)}
            >
              Tutup detail
            </button>
          </aside>
        ) : null}
      </div>

      <div className="plp-m-map-lists">
        <section className="plp-m-map-table" ref={listRef} aria-labelledby="map-cities-title">
          <h2 id="map-cities-title" className="plp-m-section-title">
            Kota terpantau
          </h2>
          {pageRows.length === 0 ? (
            <p className="plp-m-body-secondary">Tidak ada kota yang cocok dengan pencarian.</p>
          ) : (
            <ul>
              {pageRows.map((city) => (
                <li key={`${city.province}:${city.city}`}>
                  <button
                    type="button"
                    className="plp-m-map-row"
                    aria-pressed={
                      selected?.city === city.city && selected.province === city.province
                    }
                    onClick={() => selectCity(city)}
                  >
                    <span>
                      <span className="plp-m-subheading">{city.city}</span>
                      <span className="plp-m-slide-meta">{city.province}</span>
                    </span>
                    <span className="plp-m-map-count">{city.count} member</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="plp-m-map-pagination">
            <p className="plp-m-body-secondary">
              {pageRows.length} dari {filtered.length} kota ditampilkan
            </p>
            {currentPage > 0 ? (
              <button
                type="button"
                className="plp-m-btn plp-m-btn--secondary"
                onClick={() => setPage(currentPage - 1)}
              >
                Sebelumnya
              </button>
            ) : null}
            {currentPage < pageCount - 1 ? (
              <button
                type="button"
                className="plp-m-btn plp-m-btn--secondary"
                onClick={() => setPage(currentPage + 1)}
              >
                Berikutnya
              </button>
            ) : null}
          </div>
        </section>

        <aside className="plp-m-map-summary">
          <h2 className="plp-m-section-title">Dekat lewat komunitas.</h2>
          <p>
            Peta menampilkan sebaran kota dan provinsi. Alamat rumah dan koordinat pribadi tidak
            ditampilkan.
          </p>
          {summary ? (
            <>
              <hr />
              <p className="plp-m-subheading">{summary.province}</p>
              <p>
                {summary.members} member di {summary.cityCount} kota
              </p>
            </>
          ) : null}
        </aside>
      </div>

      <p className="plp-m-slide-meta">
        Data agregat diperbarui {formatHistoryDateWib(live.generatedAt)}.
      </p>
    </main>
  );
}
