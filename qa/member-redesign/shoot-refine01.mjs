// REFINE-01 interaction captures: party picker (?state=join) and calendar menu.
import { chromium } from "playwright";
const b = await chromium.launch();
for (const w of [390, 1440]) {
  for (const [name, url, act] of [
    ["join", "/?state=join&path=/room/c4g5jm", async (p) => {
      await p.getByRole("button", { name: "Bareng Temen" }).click();
      await p.getByRole("button", { name: /Player 1/ }).click();
      return { pressed: await p.getByRole("button", { name: /Player 1/ }).getAttribute("aria-pressed") };
    }],
    ["calendar", "/?state=verified&path=/jadwal", async (p) => {
      await p.getByRole("button", { name: /Tambah ke kalender/i }).first().click();
      return { menu: await p.getByRole("menu").isVisible() };
    }],
  ]) {
    const p = await b.newPage({ viewport: { width: w, height: 844 }, reducedMotion: "reduce" });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await p.goto("http://localhost:5199" + url);
    await p.waitForTimeout(1500);
    const note = await act(p);
    await p.screenshot({ path: `qa/member-redesign/shots/refine01-${name}-${w}.png`, fullPage: name === "join" });
    const overflowX = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    console.log(JSON.stringify({ name, w, overflowX, ...note, errors }));
    await p.close();
  }
}
await b.close();
