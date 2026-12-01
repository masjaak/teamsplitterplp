import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const b = await chromium.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const p = await b.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const root = new URL("./", import.meta.url).pathname;
const metrics = [];
for (const width of [1440, 1024, 768, 390, 360, 320]) {
  await p.setViewportSize({ width, height: 900 });
  await p.goto("http://127.0.0.1:4185/fixture.html");
  await p.getByRole("button", { name: "Ubah jadwal M1" }).click();
  await p.getByRole("dialog").waitFor();
  await p.evaluate(() => document.fonts.ready);
  await p.getByRole("button", { name: "Preview waktu" }).click();
  await p.getByText("Lawan masih TBD; validasi ulang setelah slot terisi.").waitFor();
  const m = await p
    .getByRole("dialog")
    .evaluate((x) => ({
      width: innerWidth,
      dialogWidth: x.getBoundingClientRect().width,
      overflow: document.documentElement.scrollWidth - innerWidth,
      font: getComputedStyle(x).fontFamily,
      titleFont: getComputedStyle(x.querySelector("h2")).fontFamily,
      surface: getComputedStyle(x).backgroundColor,
      titleSize: parseFloat(getComputedStyle(x.querySelector("h2")).fontSize),
      previewHeight: [...x.querySelectorAll("button")]
        .find((b) => b.textContent.includes("Preview waktu"))
        .getBoundingClientRect().height,
    }));
  assert.equal(m.titleSize, 26);
  assert(m.previewHeight >= 48);
  assert.equal(m.width, width);
  assert.equal(m.overflow, 0);
  assert(m.dialogWidth <= width);
  assert(m.font.includes("PLP Member Interface"));
  metrics.push(m);
  await p.screenshot({ path: root + "schedule-" + width + ".png", fullPage: true });
}
await p.goto("http://127.0.0.1:4185/fixture.html?state=conflict");
await p.getByRole("button", { name: "Ubah jadwal M1" }).click();
await p.getByRole("button", { name: "Preview waktu" }).click();
await p.getByText("Peserta bertanding pada slot lain.").waitFor();
assert(await p.getByRole("button", { name: "Simpan waktu" }).isDisabled());
await p.goto("http://127.0.0.1:4185/fixture.html?state=save-error");
await p.getByRole("button", { name: "Ubah jadwal M1" }).click();
await p.getByLabel("Alasan M1").fill("Perubahan fixture");
await p.getByRole("button", { name: "Preview waktu" }).click();
await p.getByRole("button", { name: "Simpan waktu" }).click();
await p.getByText("Jadwal berubah, tinjau ulang.").waitFor();
assert.equal(await p.getByLabel("Alasan M1").inputValue(), "Perubahan fixture");
await p.getByRole("button", { name: "Tutup editor" }).click();
await p.getByRole("dialog").waitFor({ state: "hidden" });
assert.equal(await p.getByRole("dialog").count(), 0);
assert.deepEqual(errors, []);
writeFileSync(
  root + "schedule-metrics.json",
  JSON.stringify({ metrics, conflictBlocked: true, failedSaveRetainsDraft: true, errors }, null, 2),
);
console.log(JSON.stringify({ metrics, errors }));
await b.close();
