export type HeroTeamAsset = {
  name: string;
  image: string;
};

export const HERO_TEAM_ASSETS: readonly HeroTeamAsset[] = [
  { name: "Absen Finger Lord", image: "/team-logos/Absen Finger Lord.png" },
  { name: "Antar Anak Goldlane", image: "/team-logos/Antar Anak Goldlane.png" },
  { name: "Anter Bensin Recall", image: "/team-logos/Anter Bensin Recall.png" },
  { name: "Bangun Pagi Winstreak", image: "/team-logos/Bangun Pagi Winstreak.png" },
  { name: "Cek Tensi Roamer", image: "/team-logos/Cek Tensi Roamer.png" },
  { name: "Cuci Motor Hyper", image: "/team-logos/Cuci Motor Hyper.png" },
  { name: "Deadline Jungle", image: "/team-logos/Deadline Jungle.png" },
  { name: "Grup WA Teamfight", image: "/team-logos/Grup WA Teamfight.png" },
  { name: "Jemuran Split Push", image: "/team-logos/Jemuran Split Push.png" },
  { name: "KPR Maniac", image: "/team-logos/KPR Maniac.png" },
  { name: "Kasbon EpicComeback", image: "/team-logos/Kasbon EpicComeback.png" },
  { name: "Kerja Bakti Turtle", image: "/team-logos/Kerja Bakti Turtle.png" },
  { name: "Ketua RT Goldlane", image: "/team-logos/Ketua RT Goldlane.png" },
  { name: "Nasi Pandang Jungler", image: "/team-logos/Nasi Pandang Jungler.png" },
  { name: "Nonton Bola Gank", image: "/team-logos/Nonton Bola GAnk.png" },
  { name: "Nunggu Gajian Immortal", image: "/team-logos/Nunggu Gajian Immortal.png" },
  { name: "Rapat Dadakan", image: "/team-logos/Rapat Dadakan.png" },
  { name: "Remote TV Recall", image: "/team-logos/Remote TV Recall.png" },
  { name: "Tagihan Turret", image: "/team-logos/Tagihan Turret.png" },
  { name: "Arisan Roamer", image: "/team-logos/arisan-roamer.png" },
  { name: "Bapak Turret", image: "/team-logos/bapak-turret.png" },
  { name: "Bensin Hyper", image: "/team-logos/bensin-hyper.png" },
  { name: "Cicilan Epic Comeback", image: "/team-logos/cicilan-epic-comeback.png" },
  { name: "Cicilan Savage", image: "/team-logos/cicilan-savage.png" },
  { name: "Galon Buff Biru", image: "/team-logos/galon-buff-biru.png" },
  { name: "Izin Istri MVP", image: "/team-logos/izin-istri-mvp.png" },
  { name: "Jemput Anak Gank", image: "/team-logos/jemput-anak-gank.png" },
  { name: "Kontrakan Mythic", image: "/team-logos/kontrakan-mythic.png" },
  { name: "Kopi Hitam Midlane", image: "/team-logos/kopihitammidlane.png" },
  { name: "Kredit Immortal", image: "/team-logos/kredit-immortal.png" },
  { name: "Lembur Legends", image: "/team-logos/lembur-legends.png" },
  { name: "Lord Sebelum Subuh", image: "/team-logos/lord-sebelum-subuh.png" },
  { name: "Panik Recall", image: "/team-logos/panik-recall.png" },
  { name: "Poskampling Draft Pick", image: "/team-logos/poskampling-draft-pick.png" },
  { name: "Push Rank RT", image: "/team-logos/push-rank-rt.png" },
  { name: "Ronda Midlane", image: "/team-logos/ronda-midlane.png" },
  { name: "Satpam Lord", image: "/team-logos/satpam-lord.png" },
  { name: "Tukang Galon Winstreak", image: "/team-logos/tukang-galon-winstreak.png" },
  { name: "Warkop Jungler", image: "/team-logos/warkop-jungler.png" },
  { name: "Warung Team Fight", image: "/team-logos/warung-team-fight.png" },
].map((asset) => ({
  ...asset,
  image: asset.image.replace("/team-logos/", "/team-logos/optimized/").replace(/\.png$/i, ".webp"),
}));

export function buildHeroTeamPool(
  entries: readonly HeroTeamAsset[] = HERO_TEAM_ASSETS,
  isAvailable: (asset: HeroTeamAsset) => boolean = () => true,
) {
  const seenNames = new Set<string>();
  const seenImages = new Set<string>();

  return entries.filter((asset) => {
    const name = asset.name.trim();
    const image = asset.image.trim();
    const identity = `${name} ${image}`;
    const nameKey = name.toLowerCase();
    if (
      !name ||
      !image ||
      !image.startsWith("/team-logos/") ||
      !image.endsWith(".webp") ||
      /placeholder|generic|dummy/i.test(identity) ||
      !isAvailable(asset) ||
      seenNames.has(nameKey) ||
      seenImages.has(image)
    ) {
      return false;
    }
    seenNames.add(nameKey);
    seenImages.add(image);
    return true;
  });
}
