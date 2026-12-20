(function () {
  const MAKECODE_ORIGIN = "https://makecode.microbit.org";
  const editor = document.getElementById("makecode");
  const car = document.getElementById("car");
  const statusEl = document.getElementById("desk-status");
  const warnEl = document.getElementById("desk-warn");
  const back = document.getElementById("back-lesson");

  const LESSON_HEX = {
    "02-拼车单轮.html": "程序/microbit-驱动电机.hex",
    "03-遥控开走.html": "程序/小飞车.hex",
    "公共/蓝牙配对.html": "程序/小飞车.hex",
    "进阶/街舞达人.html": "程序/microbit-街舞达人.hex",
    "进阶/天黑开车灯.html": "程序/microbit-天黑开车灯.hex",
    "进阶/见光才走.html": "程序/microbit-见光才走.hex",
    "进阶/点阵指北.html": "程序/microbit-点阵指北.hex",
    "进阶/电位器调速.html": "程序/microbit-电位器调速.hex",
    "进阶/红外挡停.html": "程序/microbit-红外挡停.hex",
    "进阶/颜色认停.html": "程序/microbit-颜色认停.hex",
    "进阶/红绿信号.html": "程序/microbit-红绿信号.hex",
    "进阶/摇杆认方向.html": "程序/microbit-摇杆认方向.hex",
    "进阶/摇杆开车.html": "程序/microbit-摇杆开车.hex",
    "进阶/小飞车避障.html": "程序/小飞车避障.hex",
    "进阶/见光避障.html": "程序/microbit-见光避障.hex",
    "进阶/灰度循迹.html": "程序/microbit-灰度循迹.hex",
    "进阶/教室赛道.html": "程序/小飞车避障.hex",
    "进阶/HuskyLens认色停车.html": "程序/microbit-HuskyLens认色停车.hex",
    "进阶/下一辆车.html": "程序/铁甲圣手.hex",
    "进阶/摄像头.html": "程序/microbit-wifi-摄像头.hex",
    "进阶/手柄遥控.html": "程序/microbit-手柄遥控-小飞车.hex",
  };

  const params = new URLSearchParams(location.search);
  const lessonPath = params.get("from");
  const hexPath = params.get("hex") || (lessonPath && LESSON_HEX[lessonPath]) || (!lessonPath ? "程序/microbit-驱动电机.hex" : "");
  if (lessonPath) back.href = lessonPath;

  const projects = [];
  let editorReady = false;
  let panelReady = false;
  let pendingHex = null;
  let lastSent = "";
  let sendTimer = 0;
  let hexImported = false;
  let workspaceReady = false;

  function showWarn(text) {
    warnEl.hidden = !text;
    warnEl.textContent = text || "";
  }

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function remember(project) {
    if (!project || !project.header) return;
    const id = project.header.id;
    const index = projects.findIndex((item) => item.header && item.header.id === id);
    if (index >= 0) projects[index] = project;
    else projects.push(project);
  }

  function sourceOf(project) {
    return project && project.text && project.text["main.ts"] ? project.text["main.ts"] : "";
  }

  function isEmptyProgram(source) {
    const compact = source.replace(/\s+/g, "");
    return !compact || compact === "basic.forever(function(){})";
  }

  function sendToPanel(project) {
    const source = sourceOf(project);
    const title = (project && project.header && project.header.name) || "当前程序";
    if (!panelReady) {
      lastSent = "";
      return;
    }
    if (isEmptyProgram(source)) {
      if (!lastSent) {
        setStatus("MakeCode 已打开。这节课还没有现成程序，右边先停着。左边搭好积木后，右边会按这份程序跑。");
      }
      return;
    }
    if (source === lastSent) return;
    lastSent = source;
    car.contentWindow.postMessage({
      type: "xiaofeiche-run",
      source,
      title,
    }, location.origin);
    setStatus("右边正在按「" + title + "」跑。左边启动只动官方板子，轮子和超声波看右边。");
  }

  function scheduleSend(project) {
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => sendToPanel(project), 350);
  }

  function replySync(msg) {
    msg.projects = projects;
    msg.controllerId = "xiaofeiche-desk";
    editor.contentWindow.postMessage(msg, MAKECODE_ORIGIN);
  }

  async function importHex(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error("找不到课上的程序文件。");
    const hexText = await res.text();
    pendingHex = { path, hexText, name: path.split("/").pop() };
    flushHex();
    if (window.MicrobitHex) {
      const extracted = await MicrobitHex.extractProjectFromHex(hexText);
      if (panelReady) {
        lastSent = "";
        car.contentWindow.postMessage({
          type: "xiaofeiche-run",
          source: extracted.source,
          title: pendingHex.name,
        }, location.origin);
        lastSent = extracted.source;
        setStatus("右边先按课上的程序跑。MakeCode 打开同一份积木后，改积木会再更新右边。");
      }
    }
  }

  function flushHex() {
    if (!editorReady || !workspaceReady || !pendingHex || hexImported) return;
    hexImported = true;
    editor.contentWindow.postMessage({
      type: "importfile",
      filename: pendingHex.name,
      parts: [pendingHex.hexText],
    }, MAKECODE_ORIGIN);
  }

  window.addEventListener("message", (ev) => {
    if (ev.source === car.contentWindow && ev.origin === location.origin) {
      if (ev.data && ev.data.type === "xiaofeiche-upload" && ev.data.hexText) {
        pendingHex = { name: ev.data.name || "upload.hex", hexText: ev.data.hexText };
        hexImported = false;
        flushHex();
        setStatus("已装上上传的程序。右边在跑这份，左边 MakeCode 也会打开它。");
        return;
      }
      if (ev.data && ev.data.type === "xiaofeiche-panel-ready") {
        panelReady = true;
        if (pendingHex && window.MicrobitHex) {
          MicrobitHex.extractProjectFromHex(pendingHex.hexText).then((extracted) => {
            lastSent = "";
            sendToPanel({ header: { name: pendingHex.name }, text: { "main.ts": extracted.source } });
          }).catch((err) => showWarn(err.message || String(err)));
        } else if (projects.length) {
          scheduleSend(projects[projects.length - 1]);
        }
      }
      return;
    }
    if (ev.origin !== MAKECODE_ORIGIN) return;
    const msg = ev.data;
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "pxthost" && (msg.action === "workspacesync" || msg.action === "workspacereset")) {
      replySync(msg);
      return;
    }
    if (msg.action === "editorcontentloaded") {
      editorReady = true;
      setStatus("MakeCode 已打开。左边启动只动官方板子。");
      return;
    }
    if (msg.action === "workspaceloaded") {
      workspaceReady = true;
      setTimeout(flushHex, 800);
      return;
    }
    if (msg.type === "pxthost" && msg.action === "workspacesave" && msg.project) {
      remember(msg.project);
      scheduleSend(msg.project);
    }
  });

  if (hexPath) {
    const safe = hexPath.replace(/^\/+/, "");
    if (safe.includes("..") || !safe.endsWith(".hex")) {
      showWarn("课文带来的程序路径不对。");
    } else {
      importHex("../" + safe).catch((err) => showWarn(err.message || String(err)));
    }
  }

  editor.src = MAKECODE_ORIGIN + "/?lang=zh-cn&controller=1#editor";
})();
