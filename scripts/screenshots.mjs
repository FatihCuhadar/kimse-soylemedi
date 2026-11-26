// Mobil ekran görüntüleri: çalışan `npm run dev` sunucusuna karşı gerçek bir oyunu tarayıcıda oynar.
// Kullanım: node scripts/screenshots.mjs [--base=http://localhost:8787] [--out=../kimse-soylemedi-shots]
import { chromium } from "playwright-core";
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { DAYS } from "../content/questions.mjs";

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const BASE = args.base || "http://localhost:8787";
const OUT = args.out || "../kimse-soylemedi-shots";
mkdirSync(OUT, { recursive: true });
const exe = ["/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, headless: true });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "tr-TR",
  timezoneId: "Europe/Istanbul", extraHTTPHeaders: { "x-dev-ip": "10.77.0.1" }, acceptDownloads: true,
});
const page = await ctx.newPage();
const shot = async (name, full = false) => { await page.waitForTimeout(350); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); console.log("📸", `${OUT}/${name}.png`); };

await page.goto(BASE + "/#/");
await page.waitForSelector("#start");
await shot("01-giris");
await page.click("#start");
const prompts = DAYS.flat();
for (let i = 0; i < 5; i++) {
  await page.waitForSelector("#ans");
  const prompt = await page.textContent(".prompt");
  const item = prompts.find((x) => x.q === prompt);
  const canon = item.a.filter((e) => !e.endsWith("=0")).map((e) => e.split("=")[0].split("|")[0].replace(/\?$/, ""));
  if (i === 0) await shot("02-soru");
  if (i === 1) {
    // Listede olmayan cevap → onay kutusu
    await page.fill("#ans", "Uzay çorbası");
    await page.click("#send");
    await page.waitForSelector("#keep");
    await shot("04-bilinmeyen-cevap");
    await page.click("#change");
  }
  if (i === 2) {
    await page.fill("#ans", "amk");
    await page.click("#send");
    await page.waitForSelector(".feedback.bad");
    await shot("05-kufur-reddi");
  }
  const text = i === 0 ? canon[canon.length - 2] : i === 3 ? canon[0] : canon[Math.min(canon.length - 1, 6 + i)];
  await page.fill("#ans", text);
  await page.click("#send");
  await page.waitForSelector("#next");
  if (i === 0) await shot("03-cevap-sonucu");
  await page.click("#next");
}
await page.waitForSelector(".score");
await shot("06-sonuc", true);

// Paylaşım kartları (istemci tarafı PNG)
const cards = await page.evaluate(async () => {
  const toUrl = (b) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
  const st = window.__ksState;
  return [await toUrl(await window.__ksMakeCard(st, 1200, 675)), await toUrl(await window.__ksMakeCard(st, 1080, 1920))];
});
writeFileSync(`${OUT}/07-kart-x.png`, Buffer.from(cards[0].split(",")[1], "base64")); console.log("📸", `${OUT}/07-kart-x.png`);
writeFileSync(`${OUT}/08-kart-story.png`, Buffer.from(cards[1].split(",")[1], "base64")); console.log("📸", `${OUT}/08-kart-story.png`);

await page.goto(BASE + "/#/dun"); await page.waitForSelector(".chips"); await shot("09-dunun-cevaplari", true);
await page.goto(BASE + "/#/nasil"); await shot("10-nasil-oynanir");
await page.goto(BASE + "/#/kvkk"); await shot("11-kvkk", true);

const admin = await ctx.newPage();
await admin.goto(BASE + "/admin.html");
await admin.fill("#token", "yerel-admin");
await admin.click("#load");
await admin.waitForSelector("table.admin");
await admin.waitForTimeout(300);
await admin.screenshot({ path: `${OUT}/12-yonetim.png`, fullPage: true }); console.log("📸", `${OUT}/12-yonetim.png`);
await browser.close();
