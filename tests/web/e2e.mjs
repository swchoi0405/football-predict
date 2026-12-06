// 데모 모드로 앱을 띄워 폰 크기에서 핵심 동작과 더블탭 확대 방지를 확인한다.
// 사용: npm run test:e2e   (CHROME 환경 변수로 브라우저 경로 지정 가능)
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import assert from "node:assert/strict";

const root = new URL("../../", import.meta.url).pathname;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^\/+/, "") || "index.html";
  try { res.writeHead(200, { "content-type": types[extname(p)] || "application/octet-stream" }); res.end(await readFile(join(root, p))); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/`;

console.log("launching");
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", timeout: 30000 });
console.log("launched");
const devices = [["iphone17", 402, 874, 3], ["galaxy-s25", 360, 780, 3]];
await mkdir(join(root, "screenshots"), { recursive: true });
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log("ok  ", name); } catch (e) { failed++; console.log("FAIL", name, "\n    ", e.message); } };

for (const [name, w, h, dpr] of devices) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "index.html?demo&nosw");

  await check(`${name}: 로그인 → 닉네임`, async () => {
    await page.click("#login");
    await page.fill("#nick", "테스터");
    await page.click("#nick-form button");
    await page.waitForSelector(".match");
  });
  await check(`${name}: 예측하기 탭에는 마감 안 된 경기만`, async () => {
    const n = await page.locator(".match").count();
    assert.ok(n >= 3, `경기 수 ${n}`);
    assert.equal(await page.locator(".match.locked").count(), 0);
  });
  await page.screenshot({ path: join(root, `screenshots/${name}-upcoming.png`) });

  await check(`${name}: 승무패와 안 맞는 스코어는 거절`, async () => {
    const card = page.locator(".match").first();
    await card.locator('[data-pick="H"]').tap();
    await card.locator('[data-side="scoreHome"]').fill("0");
    await card.locator('[data-side="scoreAway"]').fill("2");
    await card.locator(".save").tap();
    assert.match(await card.locator(".err").innerText(), /원정 승/);
  });
  await check(`${name}: 올바른 예측은 저장`, async () => {
    const card = page.locator(".match").first();
    await card.locator('[data-side="scoreHome"]').fill("2");
    await card.locator('[data-side="scoreAway"]').fill("0");
    await card.locator(".save").tap();
    await page.waitForFunction(() => document.querySelector(".match .save")?.textContent === "저장됨");
  });
  await check(`${name}: 리그 필터`, async () => {
    await page.locator('[data-comp="BL1"]').tap();
    const comps = await page.locator(".match .comp").allInnerTexts();
    assert.ok(comps.length > 0 && comps.every((c) => c === "분데스리가"), comps.join(","));
    await page.locator('[data-comp="ALL"]').tap();
  });
  await check(`${name}: 결과 탭`, async () => {
    await page.locator('[data-tab="results"]').tap();
    assert.ok(await page.locator(".match.locked").count() >= 2);
    await page.screenshot({ path: join(root, `screenshots/${name}-results.png`) });
    await page.locator('[data-tab="upcoming"]').tap();
  });
  await check(`${name}: 더블탭 후 확대 안 됨 (visualViewport.scale === 1)`, async () => {
    const box = await page.locator(".match .teams").first().boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.touchscreen.tap(x, y); await page.waitForTimeout(80); await page.touchscreen.tap(x, y);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => visualViewport.scale), 1);
  });
  await check(`${name}: 하단 탭이 화면 안, 가로 스크롤 없음`, async () => {
    const tb = await page.locator(".tabs").boundingBox();
    assert.ok(tb.y + tb.height <= h + 0.5);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  await check(`${name}: JS 에러 없음`, async () => assert.deepEqual(errors, []));
  await ctx.close();
}
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
