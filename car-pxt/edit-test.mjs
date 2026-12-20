import { chromium } from "playwright";
const browser = await chromium.launch({channel:"chrome"});
try {
  const page = await browser.newPage({viewport:{width:2200,height:1800}});
  await page.goto(`${process.argv[2] || "http://127.0.0.1:3242"}/microbit/car/lesson.html?motor`);
  const sim = page.frameLocator("iframe").frameLocator("iframe[src*=simulator]").first();
  const speed = value => sim.locator(`#car figure:first-of-type output:text-is("${value}")`);
  await speed(255).waitFor({timeout:45000});
  const editor = page.frames()[1];
  await editor.locator(".blocklyWorkspace .blocklyBlockCanvas .blocklyFieldText").filter({hasText:/^255$/}).last().click({timeout:5000});
  const field = editor.locator("input.blocklyHtmlInput");
  await field.fill("125",{timeout:4000});
  await field.press("Enter");
  await speed(125).waitFor({timeout:15000});
  console.log("Edited block drives M1 at 125");
} finally {
  await browser.close();
}
