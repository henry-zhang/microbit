import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.evaluate(() => {
    window.pxsim = {
      DalBoard: class { async initAsync() { document.body.replaceChildren(); } },
      Runtime: class {},
      runtime: { dead: false },
      pins: {
        i2cWriteBuffer() {},
        i2cReadBuffer: (address, size) => ({ data: new Uint8Array(size) }),
        pulseIn: () => 5000,
        analogReadPin: () => 7,
        digitalReadPin: () => 1,
      },
      light: { sendWS2812Buffer() {} },
      radio: { sendRawPacket() {} },
      serial: { readString: () => "" },
      bluetooth: {},
    };
  });
  await page.addScriptTag({ path: "car.js" });
  await page.evaluate(async () => {
    await new pxsim.DalBoard().initAsync({ code: "" });
  });
  assert.equal(await page.locator("#car").count(), 0);
  await page.evaluate(async () => {
    await new pxsim.DalBoard().initAsync({ code: "SuperBitV2_MotorRun Ultrasonic" });
    for (const [channel, speed] of [[8, 255], [12, 100]]) {
      pxsim.pins.i2cWriteBuffer(64, {
        data: Uint8Array.of(6 + channel * 4, 0, 0, speed << 4, speed >> 4),
      });
    }
  });
  await page.waitForFunction(() => document.querySelector("figure output").value === "-255");
  assert.deepEqual(await page.locator("figure output").allTextContents(), ["-255", "100"]);
  await page.locator("[data-part=ultrasonic]").fill("9");
  assert.deepEqual(await page.evaluate(() => [109, 108].map(pin => pxsim.pins.pulseIn(pin, 4))), [522, 5000]);
  await page.evaluate(() => { pxsim.runtime.dead = true; });
  await page.waitForFunction(() => [...document.querySelectorAll("figure output")].every(node => node.value === "0"));
  assert.equal(await page.locator("#car").count(), 1);
  assert.equal(await page.locator("#car-wait").count(), 0);

  await page.evaluate(async () => {
    await new pxsim.DalBoard().initAsync({ code: "GHBit_Rocker GHBit_Button" });
  });
  assert.equal(await page.locator("[data-rocker]").count(), 0);
  await page.locator("[data-pad=上]").click();
  assert.deepEqual(await page.evaluate(() => [101, 102].map(pin => pxsim.pins.analogReadPin(pin))), [0, 512]);
  assert.equal(await page.evaluate(() => pxsim.pins.digitalReadPin(113)), 1);

  await page.evaluate(async () => {
    await new pxsim.DalBoard().initAsync({ code: "Module_World_Color_GetRGB emakefun_FiveLineTrackerV3_digitalValue huskylens_request" });
  });
  const sensors = () => page.evaluate(() => {
    const { pins } = pxsim;
    const readRegister = (address, register, size) => {
      pins.i2cWriteBuffer(address, { data: Uint8Array.of(register) });
      return [...pins.i2cReadBuffer(address, size).data];
    };
    pins.i2cWriteBuffer(0x32, { data: Uint8Array.of(0x55, 0xaa, 0x11, 0, 0x20, 0x30) });
    return {
      red: readRegister(0x53, 0x10, 2),
      line: readRegister(0x50, 0x1a, 1)[0],
      husky: [...pins.i2cReadBuffer(0x32, 16).data],
    };
  });
  let values = await sensors();
  assert.deepEqual(values.red, [700 & 0xff, 700 >> 8]);
  assert.equal(values.line, 0b11011);
  assert.deepEqual(values.husky.slice(0, 7), [0x55, 0xaa, 0x11, 10, 0x29, 0, 0]);
  await page.locator("[data-color=红]").click();
  await page.locator("[data-line='0']").click();
  await page.locator("[data-part=husky]").click();
  values = await sensors();
  assert.deepEqual(values.red, [2300 & 0xff, 2300 >> 8]);
  assert.equal(values.line, 0b11010);
  assert.deepEqual(values.husky.slice(0, 7), [0x55, 0xaa, 0x11, 10, 0x29, 1, 0]);
} finally {
  await browser.close();
}
