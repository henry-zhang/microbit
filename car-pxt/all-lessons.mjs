import { chromium } from "playwright";
import { readFileSync } from "node:fs";

// Open every course HEX in the lesson page; fail on any 4xx/5xx or a simulator that never starts.
const base = process.argv[2] || "http://127.0.0.1:3242";
const files = JSON.parse(readFileSync("course-projects.json", "utf8")).map((item) => item.file);
const browser = await chromium.launch({ channel: "chrome" });
const failures = [];
// CDN bot protection slows the HeadlessChrome user agent; measure what a real browser gets.
const { userAgent: headless } = await (await browser.newBrowserCDPSession()).send("Browser.getVersion");
const userAgent = headless.replace("HeadlessChrome", "Chrome");
try {
  await Promise.all([...Array(Number(process.env.WORKERS || 1)).keys()].map(async (worker) => {
    for (let i = worker; i < files.length; i += Number(process.env.WORKERS || 1)) {
      const context = await browser.newContext({ userAgent });
      const bad = new Set();
      context.on("response", (res) => { if (res.status() >= 400) bad.add(`${res.status()} ${decodeURIComponent(res.url())}`); });
      context.on("requestfailed", (req) => bad.add(`失败 ${req.failure()?.errorText} ${decodeURIComponent(req.url())}`));
      const pending = new Map();
      context.on("request", (req) => pending.set(req, Date.now()));
      context.on("requestfinished", (req) => pending.delete(req));
      context.on("requestfailed", (req) => pending.delete(req));
      const page = await context.newPage();
      page.on("console", (msg) => { if (/status of [45]\d\d/.test(msg.text())) bad.add(`${msg.text()} ${decodeURIComponent(msg.location().url)}`); });
      await page.goto(`${base}/microbit/car/lesson.html?hex=${encodeURIComponent(files[i])}`);
      const started = Date.now();
      let running = false;
      for (let t = 0; t < 240 && !running; t++) {
        await page.waitForTimeout(500);
        const sim = page.frames().filter((f) => f.url().includes("simulator.html")).at(-1);
        running = !!sim && await sim.evaluate(() => !document.getElementById("car-wait") && !!document.querySelector("svg")).catch(() => false);
      }
      const problems = [...bad].filter((line) => !line.includes("/translations?") && !line.endsWith(".map"));
      if (!running) {
        const frames = page.frames().map((f) => f.url().split("/").pop().split("?")[0]).join(" ");
        const sim = page.frames().filter((f) => f.url().includes("simulator.html")).at(-1);
        const wait = sim ? await sim.evaluate(() => document.getElementById("car-wait")?.textContent || "无遮罩").catch(() => "读不到") : "无模拟器";
        await page.screenshot({ path: `/tmp/lesson-fail-${i}.png` });
        problems.push(`模拟器没有启动（${wait}；frames: ${frames}；截图 /tmp/lesson-fail-${i}.png）`);
        for (const [req, at] of pending) problems.push(`  未完成 ${Math.round((Date.now() - at) / 1000)}s ${decodeURIComponent(req.url()).slice(0, 160)}`);
      }
      console.log(`${problems.length ? "✗" : "✓"} ${files[i]} ${Math.round((Date.now() - started) / 1000)}s`);
      for (const line of problems) console.log(`    ${line}`);
      if (problems.length) failures.push(files[i]);
      await context.close();
    }
  }));
} finally {
  await browser.close();
}
console.log(`${files.length - failures.length}/${files.length} 课正常`);
if (failures.length) process.exit(1);
