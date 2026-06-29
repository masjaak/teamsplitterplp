import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = path.join(process.cwd(), "public");
const iconsDir = path.join(root, "icons");
const imagesDir = path.join(root, "images");
const logoPath = path.join(root, "plp-logo.png");
const appIconBg = { r: 247, g: 243, b: 234, alpha: 1 };

fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(imagesDir, { recursive: true });

for (const size of [192, 512]) {
  const iconLogoSize = Math.round(size * 0.78);
  const iconLogo = await sharp(logoPath)
    .resize(iconLogoSize, iconLogoSize, { fit: "contain" })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: appIconBg,
    },
  })
    .composite([
      {
        input: iconLogo,
        left: Math.round((size - iconLogoSize) / 2),
        top: Math.round((size - iconLogoSize) / 2),
      },
    ])
    .png()
    .toFile(path.join(iconsDir, `plp-icon-${size}-v3.png`));

  const logoSize = Math.round(size * 0.62);
  const logo = await sharp(logoPath)
    .resize(logoSize, logoSize, { fit: "contain" })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: appIconBg,
    },
  })
    .composite([
      {
        input: logo,
        left: Math.round((size - logoSize) / 2),
        top: Math.round((size - logoSize) / 2),
      },
    ])
    .png()
    .toFile(path.join(iconsDir, `plp-maskable-${size}-v3.png`));
}

const appleIconSize = 180;
const appleLogoSize = Math.round(appleIconSize * 0.78);
const appleLogo = await sharp(logoPath)
  .resize(appleLogoSize, appleLogoSize, { fit: "contain" })
  .png()
  .toBuffer();

await sharp({
  create: {
    width: appleIconSize,
    height: appleIconSize,
    channels: 4,
    background: appIconBg,
  },
})
  .composite([
    {
      input: appleLogo,
      left: Math.round((appleIconSize - appleLogoSize) / 2),
      top: Math.round((appleIconSize - appleLogoSize) / 2),
    },
  ])
  .png()
  .toFile(path.join(root, "apple-touch-icon-v3.png"));

for (const size of [16, 32]) {
  await sharp(logoPath)
    .resize(size, size, { fit: "contain" })
    .png()
    .toFile(path.join(root, `favicon-${size}x${size}-v3.png`));
}

const badgeSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
  <rect width="96" height="96" fill="none"/>
  <path fill="#FFFFFF" d="M12 58 C20 42 35 41 48 56 C61 41 76 42 84 58 C77 74 58 78 48 64 C38 78 19 74 12 58 Z"/>
</svg>`;

for (const size of [72, 96, 128]) {
  await sharp(Buffer.from(badgeSvg))
    .resize(size, size)
    .png()
    .toFile(path.join(iconsDir, `plp-badge-${size}.png`));
}

const bannerSvg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0A1324"/>
      <stop offset="0.58" stop-color="#111827"/>
      <stop offset="1" stop-color="#B8872A"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="600" cy="315" r="218" fill="#F6D17B" opacity="0.18"/>
  <circle cx="600" cy="315" r="178" fill="#050914" opacity="0.56"/>
  <text x="600" y="536" text-anchor="middle" font-family="Arial, sans-serif" font-size="46" font-weight="900" fill="#FFFFFF">PakLoginPak</text>
</svg>`;

const bannerLogo = await sharp(logoPath).resize(300, 300, { fit: "contain" }).png().toBuffer();

await sharp(Buffer.from(bannerSvg))
  .composite([{ input: bannerLogo, left: 450, top: 130 }])
  .png()
  .toFile(path.join(imagesDir, "plp-notification-banner.png"));
