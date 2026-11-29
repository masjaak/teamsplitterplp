import { useState } from "react";
import type { DistributionPreview } from "./landingTypes";
import type { SnapshotRow } from "@/lib/distribution-snapshots";
import type { PublishedSlotImage } from "./landingPublicApi";
export { MerchandiseEditorial } from "./LandingMerchShowcase";

/** `image`: Admin Landing Assets → community_editorial_visual; absent = bundled archive photo. */
export function CommunityEditorial({ image }: { image?: PublishedSlotImage } = {}) {
  return (
    <section
      className="plp-release-a plp-a-community plp-community-section"
      id="community"
      aria-labelledby="community-title"
    >
      <div>
        <p className="plp-a-eyebrow">Kenal PLP</p>
        <h2 id="community-title" tabIndex={-1}>
          MAIN BARENG.
          <br />
          CERITA PANJANG.
        </h2>
      </div>
      <div className="plp-a-community-story">
        <figure>
          <img
            src={image?.imageUrl ?? "/images/landing-a/ngobrol.webp"}
            alt={image ? image.altText : "Arsip program Ngobrol Santai dan Curhat Anonim Pak Login Pak"}
            width={880}
            height={495}
            loading="lazy"
            decoding="async"
          />
          {image ? (
            image.caption ? <figcaption>{image.caption}</figcaption> : null
          ) : (
            <figcaption>Ngobrol Santai · Arsip program PLP</figcaption>
          )}
        </figure>
        <p>
          Dari Ngobrol Santai sampai Charity Match. Yang dicari bukan cuma satu kemenangan, tapi
          teman yang bikin pengin balik lagi.
        </p>
        <a className="plp-a-button" href="/about">
          Kenalan dengan PLP
        </a>
      </div>
    </section>
  );
}

export function CommunityMap({
  preview,
  loading,
  unavailable = false,
  snapshot,
}: {
  preview: DistributionPreview;
  loading: boolean;
  unavailable?: boolean;
  snapshot?: Pick<SnapshotRow, "generatedAt" | "publishedAt" | "uploadedAt" | "freshnessStatus">;
}) {
  const [selected, setSelected] = useState("");
  const provinces = [...new Set(preview.cities.map((city) => city.province))].sort();
  const region = provinces.includes(selected) ? selected : "";
  const cities = region
    ? preview.cities.filter((city) => city.province === region)
    : preview.cities;
  const members = region ? cities.reduce((sum, city) => sum + city.count, 0) : preview.totalMembers;
  const timestamp = snapshot?.publishedAt ?? snapshot?.generatedAt ?? snapshot?.uploadedAt;
  const date = timestamp
    ? new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      }).format(timestamp)
    : null;
  const stats = [
    [members, "anggota terpetakan"],
    [region ? cities.length : preview.totalCities, "kota & kabupaten"],
    [region ? 1 : preview.totalProvinces, "provinsi"],
  ] as const;
  return (
    <section className="plp-release-a plp-a-map" id="map" aria-labelledby="map-title">
      <div className="plp-a-map-heading">
        <h2 id="map-title">
          DARI MANA
          <br />
          AJA, PAK?
        </h2>
        <p>Lihat sebaran anggota per wilayah.</p>
      </div>
      <div className="plp-a-map-grid plp-map-stage">
        <div>
          <div className="plp-a-map-plane">
            <svg
              viewBox="0 0 1000 410"
              role="img"
              aria-label="Peta Indonesia; titik kota ditampilkan bila data publik tersedia"
              className="plp-a-map-svg"
            >
              <image href="/assets/plp-hall/hero/indonesia-base.svg" width="1000" height="410" />
              {cities.map((city) => (
                <circle
                  key={`${city.province}:${city.city}`}
                  cx={(city.lng - 94) * 21.2}
                  cy={(6.8 - city.lat) * 21.2}
                  r={Math.min(9, 3 + Math.sqrt(city.count) * 0.4)}
                  fill="#171815"
                  stroke="#ffde50"
                  strokeWidth="1.3"
                >
                  <title>
                    {city.city}: {city.count} anggota
                  </title>
                </circle>
              ))}
            </svg>
            {cities.length === 0 ? (
              <p className="plp-a-map-unavailable-note" role="status">
                {loading
                  ? "Memuat data sebaran…"
                  : unavailable
                    ? "Sebaran belum dapat dimuat saat ini."
                    : "Dataset publik belum tersedia."}
              </p>
            ) : null}
          </div>
          <p className="plp-a-map-note plp-a-map-note-desktop">
            {date ? `Snapshot ${date}` : "Snapshot agregat publik"}
            {snapshot?.freshnessStatus === "outdated" ? " · Data belum diperbarui." : ""}
            <br />
            Lokasi agregat, bukan alamat anggota.
          </p>
        </div>
        <div className="plp-a-map-rail">
          <dl aria-live="polite">
            {stats.map(([value, label]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value === null ? "—" : new Intl.NumberFormat("id-ID").format(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="plp-a-map-note plp-a-map-note-mobile">
            {date ? `Snapshot ${date}` : "Snapshot agregat publik"}
            {snapshot?.freshnessStatus === "outdated" ? " · Data belum diperbarui." : ""}
            <br />
            Lokasi agregat, bukan alamat anggota.
          </p>
          <label htmlFor="plp-map-region">Lihat wilayah</label>
          <select
            id="plp-map-region"
            value={region}
            onChange={(event) => {
              if (event.target.value === "" || provinces.includes(event.target.value))
                setSelected(event.target.value);
            }}
          >
            <option value="">Semua wilayah</option>
            {provinces.map((province) => (
              <option key={province} value={province}>
                {province}
              </option>
            ))}
          </select>
          <p>{region || "Pilih provinsi untuk melihat agregat wilayah."}</p>
          <a className="plp-a-button" href="/distribution-map">
            Jelajahi peta PLP
          </a>
        </div>
      </div>
    </section>
  );
}
