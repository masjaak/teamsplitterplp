import { chromium } from "playwright";
const b = await chromium.launch();
for (const w of [390, 1440])
  for (const fail of [false, true]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, reducedMotion: "reduce" });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await p.goto(`http://localhost:5198/?path=/sign-in${fail ? "&fail=1" : ""}`);
    await p.getByRole("button", { name: "Lupa Password?" }).click();
    const shot = async (n) => {
      const o = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      await p.screenshot({
        path: `qa/member-redesign/shots/refine02-recovery-${n}-${w}.png`,
        fullPage: true,
      });
      return o;
    };
    const res = {};
    if (!fail) res.email = await shot("email");
    await p.fill("#recovery-email", "tester@example.com");
    await p.getByRole("button", { name: "Kirim Kode Reset" }).click();
    if (fail) {
      await p.getByRole("alert").waitFor();
      res.error = await shot("error");
    } else {
      await p.locator("#recovery-code").waitFor();
      res.code = await shot("code");
      await p.fill("#recovery-code", "123456");
      await p.getByRole("button", { name: "Verifikasi Kode" }).click();
      await p.locator("#recovery-password").waitFor();
      res.password = await shot("password");
    }
    console.log(JSON.stringify({ w, fail, overflow: res, errors }));
    await p.close();
  }
await b.close();
