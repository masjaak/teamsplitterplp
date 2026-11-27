// Auth/onboarding captures on the 5198 harness. Usage: node shoot-auth.mjs <width...>
import { chromium } from "playwright";
const widths = process.argv.slice(2).map(Number);
const cases = [
  ["sign-in", "/sign-in", "verified"],
  ["sign-up", "/sign-up", "verified"],
  ["onboarding-eligibility", "/complete-profile", "onboarding"],
  ["onboarding-found", "/complete-profile", "onboarding-found"],
  ["onboarding-claim", "/complete-profile", "onboarding-claim"],
  ["onboarding-update", "/complete-profile", "verified"],
  ["callback-error", "/auth-callback", "verified"],
  ["loading", "/app-launch", "verified"],
];
const browser = await chromium.launch();
for (const w of widths) {
  for (const [name, path, state] of cases) {
    const page = await browser.newPage({
      viewport: { width: w, height: 844 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`http://localhost:5198/?state=${state}&path=${path}`);
    await page.waitForLoadState("networkidle");
    await page.locator("h1").first().waitFor({ timeout: 20000 });
    await page.evaluate(() => document.fonts.ready);
    const note = {};
    if (name === "onboarding-eligibility") {
      note.disabledBefore = await page.getByRole("button", { name: "Lanjut" }).isDisabled();
      await page.getByText("Menikah", { exact: true }).click();
      await page.getByRole("checkbox").check();
      note.enabledAfter = !(await page.getByRole("button", { name: "Lanjut" }).isDisabled());
    }
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await page.screenshot({
      path: `qa/member-redesign/shots/auth-${name}-${w}.png`,
      fullPage: true,
    });
    console.log(JSON.stringify({ w, name, overflowX, ...note, errors }));
    await page.close();
  }
}
await browser.close();
