// Profile edit states. Usage: node shoot-edit.mjs <width...>
// Captures: default, validation (empty nickname), failure (?fail=1), unsaved dialog.
import { chromium } from "playwright";
const widths = process.argv.slice(2).map(Number);
const browser = await chromium.launch();
const out = (name, w) => `qa/member-redesign/shots/edit-${name}-${w}.png`;
for (const w of widths) {
  for (const mode of ["default", "validation", "failure", "unsaved"]) {
    const page = await browser.newPage({
      viewport: { width: w, height: 844 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(
      `http://localhost:5199/?state=verified&path=/profile${mode === "failure" ? "&fail=1" : ""}`,
    );
    await page.getByRole("button", { name: "Edit Profil" }).first().click();
    await page.evaluate(() => document.fonts.ready);
    let note = {};
    if (mode === "validation") {
      await page.fill("#pf-ingameNickname", "");
      await page.getByRole("button", { name: "Simpan perubahan" }).click();
      note = {
        focused: await page.evaluate(() => document.activeElement?.id),
        invalid: await page.locator("[aria-invalid=true]").count(),
      };
    }
    if (mode === "failure") {
      await page.getByRole("button", { name: "Simpan perubahan" }).click();
      await page.getByText("Perubahan belum tersimpan").waitFor();
      note = { stillEditing: await page.locator("#pf-displayName").inputValue() };
    }
    if (mode === "unsaved") {
      await page.fill("#pf-displayName", "Nama baru");
      await page.getByRole("button", { name: "Batal edit" }).click();
      note.dialog = await page.getByRole("alertdialog").isVisible();
      await page.getByRole("button", { name: "Lanjut edit" }).last().click();
      note.keptValue = await page.locator("#pf-displayName").inputValue();
      await page.getByRole("link", { name: "Home" }).first().click();
      note.navBlocked = await page.getByRole("alertdialog").isVisible();
      await page.screenshot({ path: out(mode, w) });
      await page.getByRole("button", { name: "Buang perubahan" }).click();
      note.leftTo = await page.evaluate(() => document.querySelector("main")?.className);
    } else {
      await page.addStyleTag({ content: ".plp-mobile-nav{position:static!important}" });
      await page.screenshot({ path: out(mode, w), fullPage: true });
    }
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(JSON.stringify({ w, mode, overflowX, ...note, errors }));
    await page.close();
  }
}
await browser.close();
