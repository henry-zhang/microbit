import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = process.argv[2] || "http://127.0.0.1:3242";
const browser = await chromium.launch({ channel: "chrome" });
try {
  // CDN bot protection slows the HeadlessChrome user agent; test what a real browser gets.
  const { userAgent } = await (await browser.newBrowserCDPSession()).send("Browser.getVersion");
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, userAgent: userAgent.replace("HeadlessChrome", "Chrome") });
  await page.goto(`${base}/microbit/car/lesson.html?motor`);
  for (const label of ["首页", "新建", "导入", "我的项目"]) {
    await page.getByRole("button", { name: label, exact: true }).waitFor({ timeout: 5000 });
  }
  const sim = page.frameLocator("iframe").frameLocator("iframe[src*=simulator]").first();
  await sim.locator('#car figure:first-of-type output:text-is("255")').waitFor({ timeout: 45000 });
  console.log("Lesson still runs");

  await page.getByRole("button", { name: "首页", exact: true }).click();
  await page.waitForURL(`${base}/microbit/`, { timeout: 20000 });
  await page.getByRole("link", { name: "小飞车模拟器" }).first().waitFor({ timeout: 20000 });
  console.log("Home passed");

  await page.goto(`${base}/microbit/car/lesson.html?motor`);
  await page.getByRole("button", { name: "新建", exact: true }).click({ timeout: 2000 });
  await page.getByText("创建项目", { exact: true }).waitFor({ timeout: 20000 });
  console.log("New passed");

  await page.goto(`${base}/microbit/car/lesson.html?motor`);
  await page.getByRole("button", { name: "导入", exact: true }).click();
  await page.getByText("导入文件...", { exact: true }).waitFor({ timeout: 20000 });
  console.log("Import passed");

  await page.goto(`${base}/microbit/car/lesson.html?motor`);
  await page.getByRole("button", { name: "我的项目", exact: true }).click();
  await page.getByRole("heading", { name: "我的项目", exact: true }).waitFor({ timeout: 5000 });
  const listed = await page.locator("#project-list button").count();
  assert.equal(listed, 23);
  await page.getByText("microbit-见光才走.hex", { exact: false }).waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: /见光才走/ }).click();
  await page.waitForURL(/hex=/);
  console.log("Projects passed");
} finally {
  await browser.close();
}
