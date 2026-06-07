import pw from "/Users/masjak/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.js"; const { chromium } = pw;
const b=await chromium.launch({channel:"chrome",headless:true});
const page=await b.newPage({viewport:{width:900,height:1200}});
const errs=[]; page.on("pageerror",e=>errs.push(e.message.slice(0,140)));
await page.goto("http://localhost:5199/admin",{waitUntil:"networkidle"}); await page.waitForTimeout(2000);
console.log("gate tabs — Login:",await page.locator("button:has-text('Login')").count(),"PIN Master:",await page.locator("button:has-text('PIN Master')").count(),"Daftar:",await page.locator("button:has-text('Daftar')").count());
console.log("Username field:", await page.locator("input[placeholder='Username']").count());
// switch to register tab
await page.locator("button:has-text('Daftar')").first().click(); await page.waitForTimeout(400);
console.log("register: PIN master field:", await page.locator("input[placeholder*='PIN master']").count());
// admin/admins page (no token → gate message)
await page.goto("http://localhost:5199/admin/admins",{waitUntil:"networkidle"}); await page.waitForTimeout(1500);
console.log("admins gate msg:", await page.locator("text=/Login dulu lewat dashboard/").count());
console.log("errs:", errs.slice(0,3).join(" | ")||"(none)");
await b.close();
