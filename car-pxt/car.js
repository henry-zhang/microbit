// Loaded inside the PXT board iframe. Only the simulated hardware is changed.
(() => {
  const { pins, DalBoard } = pxsim;
  const init = DalBoard.prototype.initAsync;
  const write = pins.i2cWriteBuffer;
  const read = pins.i2cReadBuffer;
  const pulse = pins.pulseIn;
  const analog = pins.analogReadPin;
  const digital = pins.digitalReadPin;
  const sendStrip = pxsim.light.sendWS2812Buffer;
  const sendRadio = pxsim.radio.sendRawPacket;
  const readSerial = pxsim.serial.readString;
  let distance = 40;
  let light = 900;
  let pot = 0;
  let blocked = false;
  let rocker = "松开";
  let pad = "松开";
  let color = "白";
  let line = 0b11011;
  let husky = false;
  let keys = new Set();
  let used = {};
  let pwm, wheels;
  let runToken = 0;
  let registers = {};
  let huskyFrames = [];
  let uart = [];
  let uartReaders = [];
  let wifi = [];
  let bluetoothListening;
  let connectWhenListening;

  // Raw sensor readings that the course extensions turn into these colors.
  const colors = {
    白: [700, 1400, 820],
    红: [2300, 900, 500],
    绿: [400, 4600, 600],
    蓝: [300, 1200, 2700],
  };
  const BLE_ID = 1000;
  const BLE_CONNECTED = 1;
  const colorRegisters = { 0x10: 0, 0x0d: 1, 0x13: 2 };
  // GHBit handle: x on P1 is up/down, y on P2 is right/left.
  const padPins = { 上: [0, 512], 下: [1023, 512], 左: [512, 1023], 右: [512, 0] };

  // The compiler inlines bluetooth.uartReadUntil(delimiter) as a constant "".
  // Turn each inlined read into a blocking read that the app buttons below feed.
  pxsim.Runtime = new Proxy(pxsim.Runtime, {
    construct(target, args) {
      const msg = args[0];
      if (msg && msg.code && msg.code.includes("pxsim.bluetooth.onBluetoothConnected")) {
        let step = 9000;
        msg.code = msg.code.replace(
          /r0 = pxsim_String_\.fromCharCode\((\d+)\);(\s*)r0 = pxsim_String_\.mkEmpty\(\);/g,
          (_, delimiter, gap) => `r0 = pxsim_String_.fromCharCode(${delimiter});${gap}setupResume(s, ${++step});${gap}`
            + `pxsim.bluetooth.uartReadUntil(r0);${gap}checkResumeConsumed();${gap}return;\n  case ${step}:${gap}r0 = s.retval;`,
        );
      }
      return Reflect.construct(target, args);
    },
  });

  const showCover = () => {
    if (document.getElementById("car-wait")) return;
    const cover = document.createElement("div");
    cover.id = "car-wait";
    cover.textContent = "正在准备小飞车";
    cover.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#eef3f8;color:#243249;font:600 16px sans-serif";
    document.documentElement.appendChild(cover);
  };
  const hideCover = () => document.getElementById("car-wait")?.remove();
  const editorState = () => {
    try {
      const doc = parent.document;
      const text = doc.body ? doc.body.innerText : "";
      return {
        loading: /正在加载项目|正在加载块|Loading project|Loading blocks/i.test(text),
        blocks: doc.querySelectorAll(".blocklyBlockCanvas .blocklyDraggable").length,
      };
    } catch {
      return { loading: false, blocks: 0 };
    }
  };
  // The first simulator run after opening a project is the blank starter program.
  const starterProgram = (code) =>
    code.length < 4500 && code.includes('pxsim.setTitle("无标题")') && code.includes("pxsim.basic.forever");
  const waitForProgram = async (token, code) => {
    const deadline = Date.now() + 12000;
    while (token === runToken && Date.now() < deadline) {
      const state = editorState();
      const starterStillWaiting = starterProgram(code) && state.blocks > 2;
      if (!state.loading && !starterStillWaiting) return;
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  };
  showCover();

  const rockerPins = () => {
    if (rocker === "左") return [0, 512];
    if (rocker === "右") return [900, 512];
    if (rocker === "上") return [512, 900];
    if (rocker === "下") return [512, 0];
    return [512, 512];
  };
  const huskyFrame = (command, values = []) => {
    const frame = [0x55, 0xaa, 0x11, values.length * 2, command];
    for (const value of values) frame.push(value & 0xff, value >> 8);
    frame.push(frame.reduce((sum, byte) => sum + byte, 0) & 0xff);
    return frame;
  };
  const sendUart = (text) => {
    const reader = uartReaders.shift();
    if (reader) reader(text);
    else uart.push(text);
  };
  const sendRadioString = (text) => {
    const state = pxsim.getRadioState();
    const data = new Uint8Array(10 + text.length);
    data[0] = 2;
    data[9] = text.length;
    for (let i = 0; i < text.length; i++) data[10 + i] = text.charCodeAt(i);
    state.receivePacket({ rssi: -50, serial: 0, time: Date.now(), payload: { type: 0, groupId: state.groupId, bufferData: data } });
  };
  const buttons = (title, attr, items) =>
    `<div class="pad">${title} ${items.map(([label, value]) => `<button type="button" data-${attr}="${value}">${label}</button>`).join("")}</div>`;
  const drive = [["前进", "A"], ["后退", "B"], ["左转", "C"], ["右转", "D"], ["停", "0"]];

  DalBoard.prototype.initAsync = async function (msg) {
    const token = ++runToken;
    showCover();
    await init.call(this, msg);
    const code = msg.code || "";
    used = {
      motors: /MotorRun|MotorStop/.test(code),
      ultrasonic: /Ultrasonic/.test(code),
      rocker: /SuperBitV2_Analog_Rocker/.test(code),
      light: /Analog_Light|Light\(/.test(code),
      pot: /Potentiometer/.test(code),
      ir: /Digital_IR|IR\(/.test(code),
      color: /Module_World_Color_GetRGB/.test(code),
      line: /emakefun_FiveLineTrackerV3_digitalValue/.test(code),
      husky: /huskylens_request/.test(code),
      pad: /GHBit_Rocker/.test(code),
      keys: /GHBit_Button/.test(code),
      bluetooth: /pxsim\.bluetooth\.onBluetoothConnected/.test(code),
      radioIn: /pxsim\.radio\.onDataReceived/.test(code),
      radioOut: /pxsim\.radio\.sendRawPacket/.test(code),
      wifi: /WIFI_Camera_GET_controlData/.test(code),
      rgb: /SuperBitV2_RGB_Program/.test(code),
      servo: /SuperBitV2_Servo/.test(code),
    };
    const servoRange = /SuperBitV2_Servo2__/.test(code) ? 270 : 180;
    pwm = new Uint16Array(16);
    registers = {};
    huskyFrames = [];
    uart = [];
    uartReaders = [];
    wifi = [];
    keys = new Set();
    bluetoothListening = undefined;
    connectWhenListening = false;
    document.getElementById("car")?.remove();
    document.body.style.removeProperty("--car-top");
    document.body.style.removeProperty("--car-bottom");
    if (!Object.values(used).some(Boolean)) {
      await waitForProgram(token, code);
      if (token === runToken) hideCover();
      return;
    }
    const panel = document.createElement("section");
    panel.innerHTML = `
      <style>
        body > svg {width:68%!important;height:calc(100% - var(--car-top,28%) - var(--car-bottom,2%))!important;left:16%!important;top:var(--car-top,28%)!important;position:absolute}
        #car {position:absolute;inset:0;color:#243249;font:bold clamp(11px,3.4vw,22px) sans-serif;pointer-events:none;text-align:center;
          -webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
        #car label, #car .pad {display:block;pointer-events:auto;background:#fff3cb;border-radius:2vw;padding:0.6vw 1vw;margin:0.4vw}
        #car input {width:46%;min-height:24px;vertical-align:middle;touch-action:none}
        #car button {font:inherit;margin:0.3vw;min-width:clamp(30px,7vw,48px);min-height:clamp(28px,6vw,44px);pointer-events:auto;touch-action:manipulation}
        #car [data-key] {touch-action:none}
        #car .mini {display:none}
        #safari-mute-button-outer {top:auto!important;right:auto!important;bottom:4px;left:4px}
        @media (max-width:240px) {
          #car .controls, #car .status {display:none}
          #car .mini {display:block;position:absolute;left:0;right:0;bottom:0;font-size:10px}
        }
        #car button.on {background:#243249;color:#fff}
        #car figure {position:absolute;top:calc(var(--car-top,28%) + 8%);width:16%;margin:0}
        #car figure:last-of-type {right:0}
        #car i {display:block;margin:1vw auto;width:12vw;height:22vw;border-radius:3vw;
          background:repeating-linear-gradient(#a52d25 0 2vw,#ee6450 2vw 3vw,#a52d25 3vw 5vw)}
        #car .status {position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:center;gap:3vw;flex-wrap:wrap}
        #car .status:empty {display:none}
        #car .status b {display:inline-block;width:clamp(14px,6vw,36px);height:clamp(14px,6vw,36px);margin:0 0.8vw;border-radius:50%;background:#000;border:0.4vw solid #8a94a6;vertical-align:middle}
        #car [data-light] ~ input {width:34%}
        #car .status .lamps {background:#243249;color:#fff;border-radius:2vw;padding:0.8vw 1.5vw}
      </style>
      <div class="controls">
      ${used.ultrasonic ? `<label>障碍物 <input data-part="ultrasonic" type="range" min="1" max="80" value="${distance}"><output>${distance} cm</output></label>` : ""}
      ${used.light ? `<label>光线 <button type="button" data-light="150">天黑</button><input data-part="light" type="range" min="0" max="1023" value="${light}"><button type="button" data-light="950">天亮</button> <output>${light}</output></label>` : ""}
      ${used.pot ? `<label>电位器 <input data-part="pot" type="range" min="0" max="1023" value="${pot}"><output>${pot}</output></label>` : ""}
      ${used.ir ? `<label>红外 <button type="button" data-part="ir">没挡住</button></label>` : ""}
      ${used.color ? buttons("颜色卡", "color", Object.keys(colors).map((name) => [name, name])) : ""}
      ${used.line ? buttons("灰度 ●=黑线", "line", [0, 1, 2, 3, 4].map((i) => ["○", i])) : ""}
      ${used.husky ? `<label>HuskyLens <button type="button" data-part="husky">没看到 1 号色块</button></label>` : ""}
      ${used.rocker ? buttons("摇杆", "rocker", ["上", "下", "左", "右", "松开"].map((d) => [d, d])) : ""}
      ${used.pad ? buttons("手柄摇杆", "pad", ["上", "下", "左", "右", "按下", "松开"].map((d) => [d, d])) : ""}
      ${used.keys ? buttons("手柄按住", "key", [1, 2, 3, 4].map((n) => ["B" + n, n])) : ""}
      ${used.radioIn ? buttons("手柄发来", "radio", [...drive, ["红灯", "E"], ["绿灯", "F"], ["蓝灯", "G"], ["黄灯", "H"], ["关灯", "I"]]) : ""}
      ${used.bluetooth ? `<div class="pad">蓝牙 App <button type="button" data-part="bt">连接</button></div>`
        + buttons("", "bt", [...drive, ["红灯", "G"], ["绿灯", "H"], ["蓝灯", "I"], ["黄灯", "J"], ["关灯", "M"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]]) : ""}
      ${used.wifi ? buttons("WiFi 遥控", "wifi", [["前进", 1], ["后退", 2], ["左", 3], ["右", 4], ["原地左转", 5], ["原地右转", 6], ["停", 7]]) : ""}
      </div>
      ${used.motors ? `<figure>M1<i></i><output>0</output></figure><figure>M3<i></i><output>0</output></figure>` : ""}
      <div class="mini">全屏后可操作</div>
      <div class="status">${used.rgb ? `<span class="lamps">车灯 <b></b><b></b><b></b><b></b></span>` : ""}${used.servo ? `<span>舵机 S1 <output data-servo>—</output></span>` : ""}${used.radioOut ? `<span>无线发出 <output data-sent>—</output></span>` : ""}</div>`;
    panel.id = "car";
    document.body.append(panel);
    // MakeCode resizes this frame between the side panel, the tablet mini view and full screen.
    const controls = panel.querySelector(".controls");
    const status = panel.querySelector(".status");
    const layout = () => {
      if (!panel.isConnected) return resize.disconnect();
      document.body.style.setProperty("--car-top", controls.offsetHeight + 4 + "px");
      document.body.style.setProperty("--car-bottom", Math.max(status.offsetHeight, panel.querySelector(".mini").offsetHeight) + 4 + "px");
    };
    const resize = new ResizeObserver(layout);
    layout();
    resize.observe(panel);
    await waitForProgram(token, code);
    if (token !== runToken) return;
    hideCover();
    panel.querySelector("[data-part=ultrasonic]")?.addEventListener("input", (e) => {
      distance = e.target.valueAsNumber;
      e.target.nextElementSibling.textContent = distance + " cm";
    });
    panel.querySelector("[data-part=light]")?.addEventListener("input", (e) => {
      light = e.target.valueAsNumber;
      e.target.parentElement.querySelector("output").textContent = String(light);
    });
    panel.querySelectorAll("[data-light]").forEach((btn) => {
      btn.onclick = () => {
        const input = panel.querySelector("[data-part=light]");
        input.value = btn.dataset.light;
        input.dispatchEvent(new Event("input"));
      };
    });
    panel.querySelector("[data-part=pot]")?.addEventListener("input", (e) => {
      pot = e.target.valueAsNumber;
      e.target.nextElementSibling.textContent = String(pot);
    });
    panel.querySelector("[data-part=ir]")?.addEventListener("click", (e) => {
      blocked = !blocked;
      e.target.textContent = blocked ? "挡住了" : "没挡住";
    });
    panel.querySelector("[data-part=husky]")?.addEventListener("click", (e) => {
      husky = !husky;
      e.target.textContent = husky ? "看到 1 号色块" : "没看到 1 号色块";
    });
    const pick = (attr, current, set) => {
      const all = panel.querySelectorAll(`[data-${attr}]`);
      const mark = () => all.forEach((btn) => btn.classList.toggle("on", btn.dataset[attr] === current()));
      all.forEach((btn) => { btn.onclick = () => { set(btn.dataset[attr]); mark(); }; });
      mark();
    };
    pick("rocker", () => rocker, (v) => { rocker = v; });
    pick("pad", () => pad, (v) => { pad = v; });
    pick("color", () => color, (v) => { color = v; });
    const lineButtons = panel.querySelectorAll("[data-line]");
    const paintLine = () => lineButtons.forEach((btn) => { btn.textContent = line >> btn.dataset.line & 1 ? "○" : "●"; });
    lineButtons.forEach((btn) => { btn.onclick = () => { line ^= 1 << btn.dataset.line; paintLine(); }; });
    paintLine();
    panel.querySelectorAll("[data-key]").forEach((btn) => {
      const n = Number(btn.dataset.key);
      btn.onpointerdown = () => { keys.add(n); btn.classList.add("on"); };
      btn.onpointerup = btn.onpointerleave = btn.onpointercancel = () => { keys.delete(n); btn.classList.remove("on"); };
    });
    panel.querySelectorAll("[data-radio]").forEach((btn) => {
      btn.onclick = () => sendRadioString(btn.dataset.radio);
    });
    panel.querySelector("[data-part=bt]")?.addEventListener("click", (e) => {
      if (e.target.disabled) return;
      e.target.disabled = true;
      e.target.textContent = "已连接";
      // The panel can be tapped before the program registers its handler.
      if (bluetoothListening) pxsim.board().bus.queue(BLE_ID, BLE_CONNECTED);
      else connectWhenListening = true;
    });
    panel.querySelectorAll("[data-bt]").forEach((btn) => {
      btn.onclick = () => sendUart(btn.dataset.bt);
    });
    panel.querySelectorAll("[data-wifi]").forEach((btn) => {
      btn.onclick = () => wifi.push(`$${btn.dataset.wifi},0,0,0#`);
    });
    if (!used.motors && !used.servo) return;
    wheels = panel.querySelectorAll("figure");
    const servo = panel.querySelector("[data-servo]");
    const runtime = pxsim.runtime;
    const offset = [0, 0];
    let last = performance.now();
    function tick(now) {
      if (!panel.isConnected) return;
      // Keep the car visible while MakeCode stops and recompiles. Removing it
      // uncovers the default board until the next program starts.
      if (runtime !== pxsim.runtime || runtime.dead) {
        wheels.forEach((wheel) => { wheel.querySelector("output").value = "0"; });
        return;
      }
      // SuperBitV2 reverses the channel pair on the left side.
      const speeds = [(pwm[9] - pwm[8]) / 16, (pwm[12] - pwm[13]) / 16];
      wheels.forEach((wheel, i) => {
        const speed = Math.round(speeds[i]);
        const out = wheel.querySelector("output");
        if (out.value !== String(speed)) out.value = speed;
        offset[i] = (offset[i] - speed * (now - last) / 10000) % 5;
        wheel.querySelector("i").style.backgroundPositionY = offset[i] + "vw";
      });
      if (servo && pwm[0]) {
        const angle = Math.min(servoRange, Math.max(0, Math.round(((pwm[0] * 20000) / 4096 - 600) / 1800 * servoRange)));
        if (servo.value !== angle + "°") servo.value = angle + "°";
      }
      last = now;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  };
  pins.i2cWriteBuffer = function (address, buf, repeat) {
    const data = buf.data;
    if (pwm && address === 0x40 && data.length === 5) {
      const channel = (data[0] - 6) / 4;
      if (Number.isInteger(channel)) pwm[channel] = data[3] | (data[4] << 8);
    }
    if (data.length === 1) registers[address] = data[0];
    if (used.husky && address === 0x32 && data[0] === 0x55) {
      huskyFrames = data[4] === 0x20
        ? [huskyFrame(0x29, [husky ? 1 : 0, 1, 0, 0, 0]), ...(husky ? [huskyFrame(0x2a, [160, 120, 60, 60, 1])] : [])]
        : [huskyFrame(0x2e)];
    }
    return write(address, buf, repeat);
  };
  // The HuskyLens extension decodes at most one reply frame per 16-byte read.
  pins.i2cReadBuffer = function (address, size, repeat) {
    const buf = read(address, size, repeat);
    const data = buf.data;
    if (used.color && address === 0x53 && registers[address] in colorRegisters) {
      const value = colors[color][colorRegisters[registers[address]]];
      data[0] = value & 0xff;
      data[1] = value >> 8;
    }
    if (used.line && address === 0x50 && registers[address] === 0x1a) data[0] = line;
    if (used.husky && address === 0x32 && huskyFrames.length) data.set(huskyFrames.shift().slice(0, size));
    return buf;
  };
  pins.pulseIn = (pin, value, max) =>
    used.ultrasonic && pin === 109 && value === 4 ? distance * 58 : pulse(pin, value, max);
  pins.analogReadPin = (pin) => {
    if (used.rocker && (pin === 101 || pin === 102)) return rockerPins()[pin - 101];
    if (used.pad && (pin === 101 || pin === 102)) return (padPins[pad] || [512, 512])[pin - 101];
    if (used.light && pin === 100) return 1024 - light;
    if (used.pot && pin === 104) return pot;
    return analog(pin);
  };
  pins.digitalReadPin = (pin) => {
    if (used.ir && pin === 105) return blocked ? 0 : 1;
    if (used.pad && pin === 108) return pad === "按下" ? 0 : 1;
    if (used.keys && pin >= 113 && pin <= 116) return keys.has(pin - 112) ? 0 : 1;
    return digital(pin);
  };
  pxsim.light.sendWS2812Buffer = (buffer, pin) => {
    const dots = used.rgb && document.querySelectorAll("#car .status b");
    if (dots) {
      const data = buffer.data;
      dots.forEach((dot, i) => {
        const rgb = `rgb(${data[i * 3 + 1] || 0},${data[i * 3] || 0},${data[i * 3 + 2] || 0})`;
        dot.style.background = rgb;
        dot.style.boxShadow = data[i * 3] || data[i * 3 + 1] || data[i * 3 + 2] ? `0 0 2.5vw 1vw ${rgb}` : "";
      });
    }
    return sendStrip(buffer, pin);
  };
  pxsim.radio.sendRawPacket = (buf) => {
    const data = buf.data;
    const out = used.radioOut && data[0] === 2 && document.querySelector("#car [data-sent]");
    if (out) out.value = String.fromCharCode(...data.slice(10, 10 + data[9]));
    return sendRadio(buf);
  };
  pxsim.bluetooth.onBluetoothConnected = (handler) => {
    bluetoothListening = true;
    pxsim.pxtcore.registerWithDal(BLE_ID, BLE_CONNECTED, handler);
    if (connectWhenListening) setTimeout(() => pxsim.board().bus.queue(BLE_ID, BLE_CONNECTED));
  };
  pxsim.bluetooth.uartReadUntil = () => {
    const resume = pxsim.getResume();
    if (uart.length) setTimeout(() => resume(uart.shift()));
    else uartReaders.push(resume);
  };
  pxsim.serial.readString = () => (used.wifi ? wifi.shift() || "" : readSerial());
})();
