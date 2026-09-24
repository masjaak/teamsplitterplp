import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const css = readFileSync(resolve("src/styles.css"), "utf8");
const cssStart = css.indexOf("/* Profile dossier. */");
const cssEnd = css.indexOf("/* Onboarding:", cssStart);
if (cssStart < 0 || cssEnd < 0) throw new Error("Could not find the profile style section");

const profileCss = css.slice(cssStart, cssEnd);
const html = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body>
  <div class="plp-app-content">
    <header class="plp-app-header">Pak Login Pak</header>
    <main class="page-shell profile-v2-dossier">
      <div class="page-frame profile-v2-shell">
        <section class="profile-v2-identity">
          <div class="profile-v2-avatar"><button aria-label="Edit foto profil">
            <div class="relative"><div class="avatar-ring"><div data-profile-avatar="true"></div></div></div>
          </button></div>
          <header class="profile-v2-identity-copy">
            <h1>SuperLongNicknameThatMustWrapInsteadOfPushingTheAvatarOffCenter1234567890</h1>
            <p class="whatsapp">Nomor WhatsApp Grup: 628123456789012345678901234567890123456789</p>
            <p class="email">long.member.address.for.profile.layout@example-community-domain.test</p>
          </header>
          <div class="profile-v2-actions"><button>Edit profil</button></div>
          <div class="profile-v2-stats">
            <div class="profile-v2-stat" data-profile-stat="true"><span class="icon">♛</span><p class="value truncate">Mythical Immortal Supreme Rank 999999</p><p class="label">RANK</p></div>
            <div class="profile-v2-stat" data-profile-stat="true"><span class="icon">⬡</span><p class="value truncate">Mid</p><p class="label">ROLE</p></div>
            <div class="profile-v2-stat" data-profile-stat="true"><span class="icon">▦</span><p class="value truncate">Juli 2026</p><p class="label">JOIN</p></div>
          </div>
        </section>
        <div class="profile-v2-sections">
          <div class="profile-v2-detail-stage">
            <section class="profile-v2-data-card">
              <div><p class="eyebrow">Akun / Profil Mabar</p><h2>Update profil</h2><p>Ganti role, rank, domisili, mode registrasi, dan data verifikasi.</p><p class="status">Member Disetujui. Status member Pak Login Pak sudah disetujui.</p></div>
              <div class="profile-row">Nomor WhatsApp Grup <span>628123456789012345678901234567890123456789</span></div>
              <div class="profile-row">Nama panggilan <span>AnotherVeryLongNicknameForLayoutVerification1234567890</span></div>
              <div class="profile-row">Discord <span>long.member.address.for.profile.layout@example-community-domain.test</span></div>
              <div class="profile-row">Rank <span>Mythical Immortal Supreme Rank 999999</span></div>
            </section>
          </div>
        </div>
      </div>
    </main>
  </div>
  <nav class="plp-mobile-nav">Navigasi utama</nav>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; min-width: 0; font: 14px/1.45 system-ui, sans-serif; color: #242424; }
    h1, h2, p { margin: 0; }
    .plp-app-content { min-height: 100vh; padding-bottom: 88px; }
    .plp-app-header { position: sticky; top: 0; z-index: 2; height: 64px; padding: 20px; background: #fff; }
    .page-shell { min-height: 100vh; padding: 16px; }
    .page-frame { width: min(1200px, 100%); margin-inline: auto; padding-block: 24px 32px; }
    .profile-v2-identity, .profile-v2-data-card { border: 1px solid #dad8d1; border-radius: 16px; background: #fff; }
    .profile-v2-identity { margin: 0 auto; }
    .profile-v2-avatar > button { border: 0; padding: 0; background: transparent; font: inherit; }
    .relative { position: relative; }
    .avatar-ring { display: grid; width: 108px; height: 108px; place-items: center; border: 1px solid #dad8d1; border-radius: 50%; background: white; padding: 6px; }
    [data-profile-avatar] { display: block; width: 96px; height: 96px; border-radius: 50%; background: #ddd; }
    .profile-v2-identity-copy h1 { line-height: 1.15; }
    .profile-v2-identity-copy p { overflow-wrap: anywhere; }
    .profile-v2-actions button { width: 100%; min-height: 44px; border: 1px solid #dad8d1; border-radius: 12px; background: #fff; font: inherit; }
    .truncate { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .profile-v2-stat .icon { display: block; width: 20px; height: 20px; margin: 0 auto 8px; text-align: center; }
    .profile-v2-stat .value { margin: 0; font-size: 12px; font-weight: 700; }
    .profile-v2-stat .label { margin: 2px 0 0; font-size: 9px; font-weight: 600; letter-spacing: .08em; }
    .profile-v2-data-card { display: block; padding: 24px; }
    .profile-v2-data-card > * + * { margin-top: 16px; }
    .profile-v2-data-card > div:first-child p, .profile-v2-data-card h2 { margin: 0; }
    .profile-v2-data-card h2 { margin-top: 4px; }
    .profile-v2-data-card .status { margin-top: 12px; padding: 8px 12px; border: 1px solid #bbdec8; border-radius: 12px; background: #eef8f1; }
    .profile-row { min-width: 0; overflow-wrap: anywhere; }
    .profile-row span { display: block; font-weight: 600; }
    .plp-mobile-nav { position: fixed; z-index: 3; inset: auto 0 0; height: 64px; padding: 20px; border-top: 1px solid #dad8d1; background: white; }
    @media (min-width: 768px) { .page-shell { padding: 24px; } }
    @media (min-width: 1024px) { .plp-app-content { padding-bottom: 0; } .plp-mobile-nav { display: none; } }
    ${profileCss}
  </style>
</body></html>`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertNear(actual, target, tolerance, message) {
  assert(Math.abs(actual - target) <= tolerance, `${message}: ${actual.toFixed(2)}px`);
}

async function main() {
  const executablePath = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage();
    for (const [width, height] of [[390, 844], [360, 800], [430, 932], [1280, 900], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.setContent(html);
      const result = await page.evaluate(() => {
        const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
        const card = rect(".profile-v2-identity");
        const avatar = rect("[data-profile-avatar]");
        const name = rect(".profile-v2-identity-copy h1");
        const whatsapp = rect(".whatsapp");
        const email = rect(".email");
        const action = rect(".profile-v2-actions button");
        const stats = rect(".profile-v2-stats");
        const statItems = [...document.querySelectorAll("[data-profile-stat]")].map((item) => {
          const bounds = item.getBoundingClientRect();
          const style = getComputedStyle(item);
          return { left: bounds.left, width: bounds.width, border: style.borderWidth, background: style.backgroundColor, shadow: style.boxShadow };
        });
        const statsStyle = getComputedStyle(document.querySelector(".profile-v2-stats"));
        const dataRows = [...document.querySelectorAll(".profile-v2-data-card > .profile-row")];
        const detail = rect(".profile-v2-data-card");
        const separators = [...document.querySelectorAll(".profile-v2-data-card > *")].filter((item) => {
          const style = getComputedStyle(item);
          return parseFloat(style.borderTopWidth) > 0 || parseFloat(style.borderBottomWidth) > 0;
        }).length;
        const nav = document.querySelector(".plp-mobile-nav").getBoundingClientRect();
        window.scrollTo(0, document.documentElement.scrollHeight);
        const lastRowBottom = dataRows.at(-1).getBoundingClientRect().bottom;
        const actionBox = document.querySelector(".profile-v2-actions button").getBoundingClientRect();
        const headerCenters = [
          document.querySelector(".profile-v2-avatar > button").getBoundingClientRect(),
          document.querySelector(".profile-v2-identity-copy").getBoundingClientRect(),
          document.querySelector(".profile-v2-actions").getBoundingClientRect(),
        ].map((bounds) => bounds.top + bounds.height / 2);
        const header = document.querySelector(".profile-v2-identity-copy").getBoundingClientRect();
        return {
          width: innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          avatarCenterDelta: Math.abs(avatar.left + avatar.width / 2 - (card.left + card.width / 2)),
          avatarInsideCard: avatar.left >= card.left && avatar.right <= card.right,
          nameMetaGap: whatsapp.top - name.bottom,
          nameHeight: name.height,
          nameLineHeight: parseFloat(getComputedStyle(document.querySelector(".profile-v2-identity-copy h1")).lineHeight),
          metadataGap: email.top - whatsapp.bottom,
          editGap: action.top - email.bottom,
          actionInsidePadding: actionBox.left >= card.left + 24 && actionBox.right <= card.right - 24,
          statCount: statItems.length,
          statColumns: statsStyle.gridTemplateColumns,
          statWidths: statItems.map((item) => item.width),
          framedStatCount: statItems.filter((item) => item.border !== "0px" || item.background !== "rgba(0, 0, 0, 0)" || item.shadow !== "none").length + (statsStyle.borderTopWidth !== "0px" || statsStyle.borderRightWidth !== "0px" || statsStyle.borderBottomWidth !== "0px" || statsStyle.borderLeftWidth !== "0px" ? 1 : 0),
          dividerCount: separators,
          cardGap: detail.top - card.bottom,
          headerCenterSpread: Math.max(...headerCenters) - Math.min(...headerCenters),
          detailColumns: getComputedStyle(document.querySelector(".profile-v2-data-card")).gridTemplateColumns,
          lastRowBottom,
          navTop: nav.top,
          headerLeft: header.left,
        };
      });

      assert(result.scrollWidth <= width, `${width}px viewport overflows horizontally: ${result.scrollWidth}px`);
      assert(result.avatarInsideCard, `${width}px avatar escaped the main card`);
      assert(result.statCount === 3, `${width}px expected three stats, got ${result.statCount}`);
      assert(result.framedStatCount === 0, `${width}px stats still have a frame`);
      assert(result.dividerCount === 0, `${width}px detail rows still have divider lines`);
      assertNear(Math.max(...result.statWidths), Math.min(...result.statWidths), 1, `${width}px stat columns are not equal`);
      assert(result.cardGap >= 20, `${width}px main-to-details gap is too small: ${result.cardGap}px`);
      assert(result.nameHeight <= result.nameLineHeight * 2 + 2, `${width}px nickname exceeds two lines`);

      if (width < 1024) {
        assertNear(result.avatarCenterDelta, 0, 2, `${width}px avatar center delta`);
        assert(result.nameMetaGap >= 10 && result.nameMetaGap <= 18, `${width}px name/WhatsApp gap is ${result.nameMetaGap}px`);
        assert(result.metadataGap >= 4 && result.metadataGap <= 9, `${width}px WhatsApp/email gap is ${result.metadataGap}px`);
        assert(result.editGap >= 18 && result.editGap <= 26, `${width}px email/edit gap is ${result.editGap}px`);
        assert(result.actionInsidePadding, `${width}px edit button is not aligned with card padding`);
        assert(result.lastRowBottom <= result.navTop, `${width}px bottom navigation covers the final profile row`);
      } else {
        assert(result.headerCenterSpread <= 2, `${width}px desktop header is not vertically balanced`);
        assert(result.detailColumns.split(" ").length === 2, `${width}px details are not in two columns`);
      }

      const layout = width < 1024
        ? `avatar center delta ${result.avatarCenterDelta.toFixed(2)}px`
        : `header center spread ${result.headerCenterSpread.toFixed(2)}px`;
      console.log(`${width}px: ${layout}; stats 3 equal columns, 0 frames; card gap ${result.cardGap.toFixed(2)}px; no overflow`);
      if (width === 390 || width === 1280) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: join(tmpdir(), `plp-profile-${width}.png`) });
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`Profile visual check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
