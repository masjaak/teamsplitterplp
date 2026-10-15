import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const baseUrl = "http://127.0.0.1:4175";
const evidenceDir = join(import.meta.dirname, "evidence", "visual-qa");
const reportArg = process.argv.find((arg) => arg.startsWith("--report="));
const reportPath = join(
  evidenceDir,
  reportArg ? reportArg.slice("--report=".length) : "visual-qa-metrics.json",
);
const allWidths = [360, 390, 768, 1024, 1440];
const requestedWidths = process.argv.filter((arg) => arg.startsWith("--width="));
const widths = requestedWidths.length
  ? requestedWidths.map((arg) => Number(arg.slice("--width=".length)))
  : allWidths;
const heights = new Map([
  [360, 800],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
]);
const allScreens = [
  { name: "tournament-management-overview", scene: "detail", tab: "overview" },
  { name: "tournament-event-list", scene: "list" },
  { name: "create-event-wizard", scene: "wizard", wizard: "capacity" },
  { name: "registration-management", scene: "detail", tab: "participants", state: "registration" },
  { name: "waiting-list", scene: "detail", tab: "participants", state: "waitlist" },
  {
    name: "team-generation-preview",
    scene: "detail",
    tab: "participants",
    state: "generationPreview",
    action: "generation-preview",
  },
  { name: "roster-review-and-lock", scene: "detail", tab: "participants", state: "review" },
  { name: "tournament-settings-actions", scene: "detail", tab: "settings" },
  { name: "bracket-match-overview", scene: "bracket" },
  { name: "round-robin-standings", scene: "bracket", state: "roundRobin" },
  { name: "single-elimination-bracket", scene: "bracket", state: "singleElimination" },
  { name: "double-elimination-bracket", scene: "bracket" },
  { name: "grand-final-reset", scene: "bracket", state: "grandFinalReset" },
  { name: "team-roster-popup", scene: "bracket", action: "roster" },
  { name: "automatic-schedule-preview", scene: "bracket", action: "schedule-preview" },
  { name: "manual-schedule-editor", scene: "bracket", action: "schedule-editor" },
  { name: "completed-event", scene: "detail", tab: "overview", state: "completed" },
  { name: "archived-event", scene: "detail", tab: "overview", state: "archived" },
];
const requestedScreens = process.argv
  .filter((arg) => arg.startsWith("--screen="))
  .map((arg) => arg.slice("--screen=".length));
const screens = requestedScreens.length
  ? allScreens.filter((screen) => requestedScreens.includes(screen.name))
  : allScreens;

if (!widths.length || widths.some((width) => !allWidths.includes(width)) || !screens.length) {
  throw new Error("Select valid widths (360, 390, 768, 1024, 1440) and screen names.");
}

mkdirSync(evidenceDir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const report = {
  baseUrl,
  generatedAt: new Date().toISOString(),
  screens: [],
  blockedRequestOrigins: [],
};

try {
  for (const width of widths) {
    const context = await browser.newContext({
      viewport: { width, height: heights.get(width) },
      deviceScaleFactor: 1,
      locale: "id-ID",
      timezoneId: "Asia/Jakarta",
    });
    await context.route("**/*", async (route) => {
      const requestUrl = new URL(route.request().url());
      if (requestUrl.origin !== baseUrl) {
        report.blockedRequestOrigins.push(requestUrl.origin);
        await route.abort();
        return;
      }
      await route.continue();
    });

    for (const screen of screens) {
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const errors = [];
      const redactUrl = (message) => message.replace(/https?:\/\/[^\s)]+/g, "[url]");
      page.on("pageerror", (error) => errors.push(redactUrl(error.message)));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(redactUrl(message.text()));
      });
      const query = new URLSearchParams({ scene: screen.scene });
      if (screen.tab) query.set("tab", screen.tab);
      if (screen.state) query.set("state", screen.state);
      const entry = { name: screen.name, width, status: "PASS", errors: [] };
      try {
        await page.goto(`${baseUrl}/?${query}`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => document.fonts.status === "loaded");
        await page.waitForTimeout(250);

        if (screen.wizard === "capacity") {
          await page.getByLabel("Nama event").fill("PLP QA Community Cup");
          await page.getByRole("button", { name: /Lanjut/ }).click();
          await page.getByLabel("Jumlah tim").fill("32");
          await page.getByText("160 pemain", { exact: true }).waitFor();
        }

        if (screen.action === "generation-preview") {
          await page.getByRole("button", { name: "Preview pembagian team" }).click();
          await page.getByRole("region", { name: "Preview pembagian team" }).waitFor();
        }

        if (screen.scene === "bracket") {
          await page.getByRole("button", { name: /PLP Community Cup · Season V2/ }).click();
          await page.getByText("Pilih tournament untuk membuat atau melihat bracket.").waitFor();
          if (screen.action === "roster") {
            const teamRows = page.locator('[id^="plp-bracket-match-"] button');
            const count = await teamRows.count();
            let clicked = false;
            for (let index = 0; index < count; index += 1) {
              const button = teamRows.nth(index);
              if (!(await button.getAttribute("aria-label"))) {
                await button.click();
                clicked = true;
                break;
              }
            }
            if (!clicked) throw new Error("No clickable tournament team row was found.");
            await page.getByText(/Roster tournament · 5 pemain/).waitFor();
          }
          if (screen.action === "schedule-preview") {
            await page.getByText("Perencanaan otomatis", { exact: true }).click();
            await page.getByRole("button", { name: "Preview jadwal" }).click();
            await page.getByText(/Preview · 4 perubahan/).waitFor();
          }
          if (screen.action === "schedule-editor") {
            await page.getByText(/Edit waktu per match/).click();
            await page.getByLabel(/Waktu de-m1/).waitFor();
          }
        }

        await page.waitForTimeout(150);
        await page.screenshot({
          path: join(evidenceDir, `${screen.name}-${width}.png`),
          fullPage: true,
          animations: "disabled",
        });
        entry.metrics = await page.evaluate(() => ({
          viewportWidth: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          documentHeight: document.documentElement.scrollHeight,
          horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
          nativeSelectCount: document.querySelectorAll("select").length,
          formatActionVisible: (() => {
            const action = [...document.querySelectorAll("a, button")].find((element) =>
              element.textContent?.includes("Format & Bracket"),
            );
            if (!action) return null;
            const bounds = action.getBoundingClientRect();
            return bounds.left >= 0 && bounds.right <= window.innerWidth;
          })(),
          brokenImages: [...document.images]
            .filter((image) => image.complete && image.naturalWidth === 0)
            .map((image) => image.currentSrc),
        }));
        entry.errors = errors;
        if (
          errors.length ||
          entry.metrics.brokenImages.length ||
          entry.metrics.nativeSelectCount > 0 ||
          entry.metrics.horizontalOverflow ||
          entry.metrics.formatActionVisible === false
        ) {
          entry.status = "FAIL";
        }
      } catch (error) {
        entry.status = "FAIL";
        entry.errors.push(error instanceof Error ? error.message : String(error));
      } finally {
        await page.close();
        report.screens.push(entry);
        process.stdout.write(`${entry.status} ${screen.name} ${width}px\n`);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
}

if (
  report.blockedRequestOrigins.length ||
  report.screens.some((screen) => screen.status !== "PASS")
) {
  process.exitCode = 1;
}
