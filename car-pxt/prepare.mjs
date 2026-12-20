import { readFileSync, writeFileSync } from "node:fs";

const path = "node_modules/pxt-microbit/built/sim.js";
writeFileSync("node_modules/pxtcli.json", JSON.stringify({ targetdir: "pxt-microbit" }));
const marker = "\n// car-pxt simulator\n";
const base = readFileSync(path, "utf8").split(marker)[0];
for (const hook of [
  "pxsim.DalBoard =", "pins.i2cWriteBuffer =", "pins.i2cReadBuffer =", "pins.pulseIn =",
  "light.sendWS2812Buffer =", "radio.sendRawPacket =", "serial.readString =", "bluetooth.uartReadUntil =",
]) {
  if (!base.includes(hook)) throw new Error(`不兼容的 PXT 版本：缺少 ${hook}`);
}
writeFileSync(path, base + marker + readFileSync("car.js", "utf8"));
