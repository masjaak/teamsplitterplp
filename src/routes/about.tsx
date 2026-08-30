// /about — public Pak Login Pak identity page.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../convex/_generated/api";
import {
  buildLandingAssetMap,
  getLandingAssetImages,
  type LandingImageAsset,
} from "@/features/landing/landingAssetUtils";
import { buildPublicSocialLinks, PublicFooter, PublicNav } from "@/features/landing/PublicChrome";
import { ArrowUpRight, Camera, Map, Users } from "lucide-react";
import { useMemo } from "react";

type CommunitySettings = {
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
};

type LandingStats = {
  signedInMembersCount: number;
  uniqueCitiesCount: number;
  activeRoomCount: number;
  seasonCount: number;
};

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "Tentang Pak Login Pak — Komunitas MLBB Bapak-Bapak" },
      {
        name: "description",
        content:
          "Pak Login Pak adalah komunitas Mobile Legends untuk bapak-bapak: mabar santai, turnamen internal, map member, dan app komunitas.",
      },
      { property: "og:title", content: "Tentang Pak Login Pak" },
      { property: "og:description", content: "Komunitas Mobile Legends bapak-bapak Indonesia." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og-image.png" },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const stats = useQuery(anyApi.landingStats.getLandingStats, {}) as LandingStats | undefined;
  const assets = useQuery(api.landingAssets.listPublic, {}) as LandingImageAsset[] | undefined;
  const assetMap = useMemo(() => buildLandingAssetMap(assets), [assets]);
  const socialLinks = buildPublicSocialLinks(settings?.sosmedLinks ?? []);
  const loading = assets === undefined;

  return (
    <main className="plp-public plp-about">
      <PublicNav active="About" />
      <section className="plp-about-opening">
        <div className="plp-public-container plp-about-opening-grid">
          <div className="plp-about-opening-copy">
            <p className="plp-public-eyebrow">Tentang Pak Login Pak</p>
            <h1>MAINNYA BOLEH SERIUS. SUASANANYA TETAP BAPAK-BAPAK.</h1>
            <p>
              PLP lahir dari kebutuhan sederhana: punya waktu main yang terbatas, tapi tetap ingin
              punya team, cerita, dan kompetisi yang terasa dekat.
            </p>
            <Link to="/sign-up" className="plp-public-button plp-public-button-light">
              Gabung komunitas <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <AboutImage
            className="plp-about-opening-image"
            asset={assetMap.community_visual}
            loading={loading}
            fallbackSrc="/backgroundtimsplitterportrait.webp"
            fallbackAlt="Komunitas Pak Login Pak bermain Mobile Legends"
          />
        </div>
      </section>

      <section className="plp-public-section plp-about-essay">
        <div className="plp-public-container plp-about-essay-grid">
          <p className="plp-public-eyebrow">Cerita singkat</p>
          <div>
            <h2>KAMI TIDAK MENGEJAR RAMAI. KAMI MENJAGA RITME.</h2>
            <p>
              Urusan kerja, keluarga, dan waktu istirahat selalu ikut masuk ke kalender. Karena itu
              komunitas yang baik bukan cuma tempat berkumpul, tetapi tempat yang mengerti kapan
              harus siap main dan kapan cukup menyapa.
            </p>
            <p>
              Di PLP, jadwal room, turnamen, map member, profile, dan history dibuat sebagai alat
              bantu. Yang paling penting tetap orang-orangnya: komunikasi yang enak, match yang
              seru, dan ruang yang aman untuk kembali lagi.
            </p>
          </div>
        </div>
      </section>

      <section className="plp-public-section plp-about-journey">
        <div className="plp-public-container">
          <div className="plp-about-journey-intro">
            <div>
              <p className="plp-public-eyebrow">Bagaimana rasanya di PLP</p>
              <h2>DARI WAKTU LUANG, JADI CERITA BARENG.</h2>
            </div>
            <p>
              Setiap bagian punya peran sendiri, tetapi semuanya kembali ke satu hal: main bareng
              dengan lebih baik.
            </p>
          </div>
          <div className="plp-about-journey-list">
            <article>
              <span>01</span>
              <div>
                <h3>Cari waktunya</h3>
                <p>
                  Jadwal mabar membantu member menemukan room yang cocok dengan ritme hariannya.
                </p>
              </div>
              <ArrowUpRight className="h-5 w-5" aria-hidden />
            </article>
            <article>
              <span>02</span>
              <div>
                <h3>Kenal team-nya</h3>
                <p>Profile dan data komunitas membuat pertemuan baru terasa lebih punya konteks.</p>
              </div>
              <Users className="h-5 w-5" aria-hidden />
            </article>
            <article>
              <span>03</span>
              <div>
                <h3>Simpan momennya</h3>
                <p>
                  Turnamen dan history memberi ruang untuk mengingat siapa yang pernah bertanding.
                </p>
              </div>
              <Map className="h-5 w-5" aria-hidden />
            </article>
          </div>
        </div>
      </section>

      <section className="plp-public-section plp-about-facts">
        <div className="plp-public-container plp-about-facts-grid">
          <div className="plp-about-facts-heading">
            <p className="plp-public-eyebrow">Jejak yang bisa dilihat</p>
            <h2>DATA MEMBER MENJADI PETA. BUKAN ETALASE PRIBADI.</h2>
            <p>
              Angka yang tampil di ruang publik adalah ringkasan agregat dari komunitas yang terus
              bergerak.
            </p>
          </div>
          <div className="plp-about-facts-values">
            <FactValue label="Member di PLP Apps" value={metric(stats?.signedInMembersCount)} />
            <FactValue label="Kota terpantau" value={metric(stats?.uniqueCitiesCount)} />
            <FactValue label="Room aktif" value={metric(stats?.activeRoomCount)} />
            <FactValue label="Season tercatat" value={metric(stats?.seasonCount)} />
          </div>
          <AboutImage
            className="plp-about-facts-image"
            asset={assetMap.app_preview_visual}
            loading={loading}
            fallbackSrc="/og-distribution-map.jpg"
            fallbackAlt="Visual peta distribusi member Pak Login Pak"
          />
        </div>
      </section>

      <section className="plp-public-section plp-about-principles">
        <div className="plp-public-container plp-about-principles-grid">
          <AboutImage
            className="plp-about-principles-image"
            asset={assetMap.mabar_moment_visual}
            loading={loading}
            fallbackSrc="/backgroundtimsplitterlandscape.webp"
            fallbackAlt="Momen mabar komunitas Pak Login Pak"
          />
          <div className="plp-about-principles-copy">
            <p className="plp-public-eyebrow">Yang kami jaga</p>
            <h2>HANGAT DI LUAR MATCH. TERTIB DI DALAMNYA.</h2>
            <div className="plp-about-principle-lines">
              <p>
                <strong>Komunikasi dulu.</strong> Biar strategi, candaan, dan jadwal tidak saling
                bertabrakan.
              </p>
              <p>
                <strong>Kompetitif secukupnya.</strong> Menang itu menyenangkan, tetapi pulang
                dengan cerita lebih penting.
              </p>
              <p>
                <strong>Ruang untuk kembali.</strong> Komunitas bertahan karena orang merasa
                diterima, bukan dikejar.
              </p>
            </div>
            <Link to="/distribution-map" className="plp-public-text-link">
              Lihat jejak komunitas <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      <section className="plp-public-section plp-about-closing">
        <div className="plp-public-container">
          <div className="plp-about-closing-object">
            <Camera className="h-5 w-5" aria-hidden />
            <span>Pak Login Pak</span>
            <strong>Kalau sudah siap, kita ketemu di room.</strong>
          </div>
          <div className="plp-about-closing-copy">
            <p className="plp-public-eyebrow">Mabar berikutnya dimulai dari sini</p>
            <h2>WAKTUNYA LOGIN BARENG.</h2>
            <Link to="/sign-in" className="plp-public-button">
              Masuk PLP Apps <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </section>
      <PublicFooter socialLinks={socialLinks} />
    </main>
  );
}

function AboutImage({
  asset,
  fallbackSrc,
  fallbackAlt,
  loading,
  className,
}: {
  asset?: LandingImageAsset;
  fallbackSrc: string;
  fallbackAlt: string;
  loading: boolean;
  className: string;
}) {
  const image = getLandingAssetImages(asset)[0];
  const src = image?.imageUrl ?? fallbackSrc;
  return (
    <figure className={`plp-about-image ${className}`} data-assets-loading={loading}>
      {src ? (
        <img src={src} alt={image?.altText ?? asset?.altText ?? fallbackAlt} loading="eager" />
      ) : (
        <div className="plp-image-loading" />
      )}
      {image?.caption ? <figcaption>{image.caption}</figcaption> : null}
    </figure>
  );
}

function FactValue({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function metric(value: number | undefined) {
  return typeof value === "number" ? new Intl.NumberFormat("id-ID").format(value) : "—";
}
