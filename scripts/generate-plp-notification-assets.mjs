import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = path.join(process.cwd(), "public");
const iconsDir = path.join(root, "icons");
const imagesDir = path.join(root, "images");
const logoPath = path.join(root, "plp-logo.png");

fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(imagesDir, { recursive: true });

for (const size of [192, 512]) {
  await sharp(logoPath)
    .resize(size, size, { fit: "contain" })
    .png()
    .toFile(path.join(iconsDir, `plp-icon-${size}.png`));

  const logoSize = Math.round(size * 0.76);
  const logo = await sharp(logoPath)
    .resize(logoSize, logoSize, { fit: "contain" })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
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
    .toFile(path.join(iconsDir, `plp-maskable-${size}.png`));
}

const badgeSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
  <rect width="96" height="96" fill="none"/>
  <path fill="#111111" d="M14 58 C21 44 35 44 48 57 C61 44 75 44 82 58 C75 73 58 76 48 64 C38 76 21 73 14 58 Z"/>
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
