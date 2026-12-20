(function () {
  const sensors = {
    light: 900,
    pot: 0,
    joy: "Nostate",
    ir: false,
    color: { r: 20, g: 20, b: 20 },
    gray: [1, 1, 0, 1, 1],
    heading: 0,
    ultrasonic: 40,
  };

  const state = {
    leds: ["00000", "00000", "00000", "00000", "00000"],
    motors: { M1: 0, M3: 0 },
    rgb: { on: false, color: "#000000" },
  };

  const ledEl = document.getElementById("led");
  for (let i = 0; i < 25; i++) ledEl.appendChild(document.createElement("i"));

  const grayBits = document.getElementById("gray-bits");
  for (let i = 0; i < 5; i++) {
    const cell = document.createElement("span");
    cell.dataset.gray = String(i);
    grayBits.appendChild(cell);
  }

  let runtime = null;
  let angles = { M1: 0, M3: 0 };
  let lastTs = 0;
  let resetQueued = false;

  function dirText(speed) {
    if (speed > 0) return "正转";
    if (speed < 0) return "反转";
    return "停";
  }

  function render() {
    const cells = ledEl.querySelectorAll("i");
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        cells[y * 5 + x].className = state.leds[y][x] === "1" ? "on" : "";
      }
    }
    const m1 = state.motors.M1 || 0;
    const m3 = state.motors.M3 || 0;
    document.getElementById("speed-m1").textContent = String(m1);
    document.getElementById("speed-m3").textContent = String(m3);
    document.getElementById("speed-m1").dataset.m1 = String(m1);
    document.getElementById("speed-m3").dataset.m3 = String(m3);
    document.getElementById("dir-m1").textContent = dirText(m1);
    document.getElementById("dir-m3").textContent = dirText(m3);
    document.getElementById("rgb").style.background = state.rgb.on ? state.rgb.color : "#333";
    placeTread("wheel-m1", angles.M1);
    placeTread("wheel-m3", angles.M3);
    renderGray();
  }

  function placeTread(wheelId, angle) {
    const wheel = document.getElementById(wheelId);
    const marks = wheel.querySelectorAll(".mark");
    const travel = Math.max(wheel.clientHeight - 16, 1);
    const gap = travel / marks.length;
    marks.forEach((mark, index) => {
      // Top-down view: the wheel stays parallel to the car. Forward speed
      // moves the visible tread toward the nose, reverse moves it toward the tail.
      let y = (-angle + index * gap) % travel;
      if (y < 0) y += travel;
      mark.style.top = y + "px";
    });
  }

  function renderGray() {
    sensors.gray.forEach((bit, i) => {
      const cell = grayBits.children[i];
      cell.textContent = String(bit);
      cell.className = bit === 0 ? "black" : "";
    });
  }

  function setGrayFromTape(pos) {
    sensors.gray = [1, 1, 1, 1, 1];
    const mid = 2 + Number(pos);
    if (mid >= 0 && mid <= 4) sensors.gray[mid] = 0;
    if (mid - 1 >= 0) sensors.gray[mid - 1] = 0;
    renderGray();
  }

  function setUltraFromY(clientY) {
    const box = document.querySelector(".ultra").getBoundingClientRect();
    const y = Math.min(Math.max(clientY, box.top + 8), box.bottom - 8);
    const ratio = (box.bottom - y) / box.height;
    const cm = Math.max(2, Math.round(ratio * 40));
    sensors.ultrasonic = cm;
    const label = document.getElementById("ultra-cm");
    label.textContent = cm + " cm";
    label.dataset.ultraCm = String(cm);
    document.getElementById("beam").style.height = Math.max(12, box.bottom - y) + "px";
    return cm;
  }

  function placeObstacle(el, clientY) {
    const box = document.querySelector(".ultra").getBoundingClientRect();
    const top = Math.min(Math.max(clientY - box.top - 30, 4), box.height - 76);
    el.style.top = top + "px";
    setUltraFromY(box.top + top + 60);
  }

  function bindDrag(el) {
    const move = (ev) => {
      const point = ev.touches ? ev.touches[0] : ev;
      placeObstacle(el, point.clientY);
    };
    el.addEventListener("pointerdown", (ev) => {
      el.setPointerCapture(ev.pointerId);
      move(ev);
    });
    el.addEventListener("pointermove", (ev) => {
      if (ev.buttons || ev.pressure) move(ev);
    });
  }

  bindDrag(document.getElementById("book"));
  bindDrag(document.getElementById("hand"));
  setUltraFromY(document.querySelector(".ultra").getBoundingClientRect().top + 40);

  function showWarn(text) {
    const el = document.getElementById("warn");
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = text;
  }

  function makeHost() {
    return {
      onState(next) {
        state.leds = next.leds;
        state.motors = next.motors;
        state.rgb = next.rgb;
        if (next.unsupportedHits && next.unsupportedHits.length) {
          showWarn("这块积木请下载到真车上看：" + next.unsupportedHits.join("、") + "。面板不会假装这些动作已经做完。");
        }
        render();
      },
      onNote(text) {
        const name = document.getElementById("program-name");
        if (!name.dataset.note) {
          name.dataset.note = "1";
          name.textContent += " " + text;
        }
      },
      onError(text) {
        showWarn(text);
      },
      requestReset() {
        resetQueued = true;
      },
      readLight: () => sensors.light,
      readPot: () => sensors.pot,
      readRocker: (dir) => sensors.joy === dir || (dir === "Nostate" && sensors.joy === "Nostate"),
      readUltrasonic: () => sensors.ultrasonic,
      readIr: () => sensors.ir,
      readColor: (ch) => {
        if (ch === "GetValueR" || ch === 1) return sensors.color.r;
        if (ch === "GetValueG" || ch === 2) return sensors.color.g;
        return sensors.color.b;
      },
      readGray: (i) => sensors.gray[i] ?? 1,
      readHeading: () => sensors.heading,
    };
  }

  async function runSource(source, title) {
    showWarn("");
    document.getElementById("program-name").textContent = "正在跑：" + title;
    document.getElementById("program-name").dataset.note = "";
    if (runtime) runtime.stop();
    runtime = CarRuntime.createRuntime(makeHost());
    window.__carRuntime = runtime;
    window.__carSensors = sensors;
    window.__carState = state;
    await runtime.start(source);
  }

  async function runHexBuffer(buffer, title) {
    const text = new TextDecoder("utf-8").decode(buffer);
    const project = await MicrobitHex.extractProjectFromHex(text);
    await runSource(project.source, title || project.meta.name || "hex");
  }

  async function loadHexUrl(url, title) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("找不到 " + url);
      await runHexBuffer(await res.arrayBuffer(), title);
    } catch (err) {
      showWarn((err && err.message) || String(err));
    }
  }

  document.querySelectorAll("[data-hex]").forEach((btn) => {
    btn.addEventListener("click", () => loadHexUrl(btn.dataset.hex, btn.textContent));
  });

  document.getElementById("hex-file").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      await runHexBuffer(buffer, file.name);
      if (window.parent !== window) {
        const hexText = new TextDecoder("utf-8").decode(buffer);
        window.parent.postMessage({
          type: "xiaofeiche-upload",
          name: file.name,
          hexText,
        }, location.origin);
      }
    } catch (err) {
      showWarn((err && err.message) || String(err));
    }
  });

  document.getElementById("btn-a").addEventListener("click", () => runtime && runtime.press("A"));
  document.getElementById("btn-b").addEventListener("click", () => runtime && runtime.press("B"));

  document.getElementById("light").addEventListener("input", (ev) => {
    sensors.light = Number(ev.target.value);
    document.getElementById("light-val").textContent = String(sensors.light);
    document.getElementById("light-val").dataset.light = String(sensors.light);
  });
  document.getElementById("pot").addEventListener("input", (ev) => {
    sensors.pot = Number(ev.target.value);
    document.getElementById("pot-val").textContent = String(sensors.pot);
    document.getElementById("pot-val").dataset.pot = String(sensors.pot);
  });
  document.querySelectorAll("[data-joy]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sensors.joy = btn.dataset.joy;
      const names = { Up: "上", Down: "下", Left: "左", Right: "右", Nostate: "松开" };
      document.getElementById("joy-val").textContent = names[sensors.joy];
      document.getElementById("joy-val").dataset.joy = names[sensors.joy];
    });
  });
  document.getElementById("ir").addEventListener("change", (ev) => {
    sensors.ir = ev.target.checked;
    const text = sensors.ir ? "挡住" : "没挡住";
    document.getElementById("ir-val").textContent = text;
    document.getElementById("ir-val").dataset.ir = text;
  });
  document.querySelectorAll("[data-color]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.color === "red") sensors.color = { r: 180, g: 30, b: 30 };
      else if (btn.dataset.color === "green") sensors.color = { r: 30, g: 180, b: 30 };
      else sensors.color = { r: 20, g: 20, b: 20 };
      document.getElementById("cr").textContent = String(sensors.color.r);
      document.getElementById("cg").textContent = String(sensors.color.g);
      document.getElementById("cb").textContent = String(sensors.color.b);
    });
  });
  document.getElementById("tape").addEventListener("input", (ev) => setGrayFromTape(ev.target.value));
  setGrayFromTape(0);

  function tick(ts) {
    if (!lastTs) lastTs = ts;
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    angles.M1 += (state.motors.M1 || 0) * dt * 0.35;
    angles.M3 += (state.motors.M3 || 0) * dt * 0.35;
    document.getElementById("wheel-m1").dataset.angle = String(Math.round(angles.M1));
    document.getElementById("wheel-m3").dataset.angle = String(Math.round(angles.M3));
    render();
    if (resetQueued && runtime) {
      resetQueued = false;
      const title = document.getElementById("program-name").textContent.replace(/^正在跑：/, "");
      runtime.start.length; 
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  let lastSource = "";
  const origRun = runSource;
  runSource = async function (source, title) {
    lastSource = source;
    await origRun(source, title);
  };

  setInterval(() => {
    if (resetQueued && lastSource) {
      resetQueued = false;
      runSource(lastSource, document.getElementById("program-name").textContent.replace(/^正在跑：/, ""));
    }
  }, 30);

  window.__carPanel = { loadHexUrl, runHexBuffer, runSource, sensors, state };

  const params = new URLSearchParams(location.search);
  const embedMode = params.get("embed") === "1";
  if (embedMode) {
    document.body.classList.add("embed");
    const intro = document.querySelector("header p");
    if (intro) intro.textContent = "课上的程序会自己装上，不用上传。这里看轮子、超声波和传感器。车默认架空。";
  } else {
    const requested = (params.get("hex") || "程序/microbit-驱动电机.hex").replace(/^\/+/, "");
    const safe = requested.startsWith("程序/") && requested.endsWith(".hex") && !requested.includes("..");
    const hexPath = "../" + (safe ? requested : "程序/microbit-驱动电机.hex");
    const title = hexPath.split("/").pop();
    loadHexUrl(hexPath, title);
  }

  window.addEventListener("message", async (ev) => {
    if (ev.origin !== location.origin || ev.source !== window.parent) return;
    const msg = ev.data;
    if (!msg || msg.type !== "xiaofeiche-run" || typeof msg.source !== "string") return;
    try {
      await runSource(msg.source, msg.title || "MakeCode");
    } catch (err) {
      showWarn((err && err.message) || String(err));
    }
  });

  if (window.parent !== window) {
    const announce = () => window.parent.postMessage({ type: "xiaofeiche-panel-ready" }, location.origin);
    announce();
    setTimeout(announce, 400);
  }
})();
