/* Run the MakeCode subset used by the 小飞车 course. */
(function (root) {
  const ICONS = {
    Heart: ["01010", "11111", "11111", "01110", "00100"],
    Happy: ["00000", "01010", "00000", "10001", "01110"],
    Sad: ["00000", "01010", "00000", "01110", "10001"],
    Yes: ["00000", "00001", "00010", "10100", "01000"],
    No: ["10001", "01010", "00100", "01010", "10001"],
    Asleep: ["00000", "11011", "00000", "01110", "00000"],
    Confused: ["00000", "01010", "00000", "01010", "10101"],
    SmallDiamond: ["00100", "01010", "10001", "01010", "00100"],
    Diamond: ["00100", "01110", "11111", "01110", "00100"],
    Square: ["11111", "10001", "10001", "10001", "11111"],
    SmallSquare: ["00000", "01110", "01010", "01110", "00000"],
  };

  const ARROWS = {
    North: ["00100", "01110", "10101", "00100", "00100"],
    South: ["00100", "00100", "10101", "01110", "00100"],
    East: ["00100", "00010", "11111", "00010", "00100"],
    West: ["00100", "01000", "11111", "01000", "00100"],
  };

  const UNSUPPORTED = [
    ["huskylens", "HuskyLens"],
    ["WIFI_Camera", "WiFi 摄像头"],
    ["bluetooth.", "蓝牙遥控"],
    ["radio.", "无线电"],
    ["SuperBitV2.Servo", "舵机"],
    ["GHBit.", "手柄"],
    ["input.onGesture", "手势"],
  ];

  function tokenize(src) {
    const tokens = [];
    let i = 0;
    const push = (type, value) => tokens.push({ type, value });
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      if (c === "/" && src[i + 1] === "/") {
        while (i < src.length && src[i] !== "\n") i++;
        continue;
      }
      if (c === "/" && src[i + 1] === "*") {
        i += 2;
        while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++;
        i += 2;
        continue;
      }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1]))) {
        let j = i + 1;
        while (j < src.length && /[0-9.]/.test(src[j])) j++;
        push("num", Number(src.slice(i, j)));
        i = j;
        continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1;
        let out = "";
        while (j < src.length && src[j] !== c) {
          if (src[j] === "\\") {
            out += src[j + 1];
            j += 2;
          } else {
            out += src[j++];
          }
        }
        push("str", out);
        i = j + 1;
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        let j = i + 1;
        while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
        const word = src.slice(i, j);
        if (word === "true" || word === "false") push("bool", word === "true");
        else push("id", word);
        i = j;
        continue;
      }
      const two = src.slice(i, i + 2);
      if (["==", "!=", "<=", ">=", "&&", "||", "=>"].includes(two)) {
        push("op", two);
        i += 2;
        continue;
      }
      push("op", c);
      i++;
    }
    push("eof", "");
    return tokens;
  }

  function parse(src) {
    const tokens = tokenize(src);
    let p = 0;
    const peek = () => tokens[p];
    const eat = (value) => {
      const t = tokens[p];
      if (value && t.value !== value && t.type !== value) {
        throw new Error("程序写法面板还不认识：" + t.value);
      }
      p++;
      return t;
    };
    const match = (value) => peek().value === value || peek().type === value;

    function parseProgram() {
      const body = [];
      while (!match("eof")) body.push(parseStmt());
      return { type: "block", body };
    }

    function parseBlock() {
      eat("{");
      const body = [];
      while (!match("}") && !match("eof")) body.push(parseStmt());
      eat("}");
      return { type: "block", body };
    }

    function parseStmt() {
      if (match("let")) {
        eat("let");
        const name = eat("id").value;
        let init = null;
        if (match("=")) {
          eat("=");
          init = parseExpr();
        }
        return { type: "let", name, init };
      }
      if (match("if")) return parseIf();
      if (match("while")) {
        eat("while");
        eat("(");
        const test = parseExpr();
        eat(")");
        return { type: "while", test, body: parseBlock() };
      }
      if (match("function")) {
        eat("function");
        const name = match("id") ? eat("id").value : "";
        eat("(");
        const params = [];
        if (!match(")")) {
          params.push(eat("id").value);
          while (match(",")) {
            eat(",");
            params.push(eat("id").value);
          }
        }
        eat(")");
        return { type: "fundef", name, params, body: parseBlock() };
      }
      if (match("return")) {
        eat("return");
        const value = match("}") || match("eof") ? null : parseExpr();
        return { type: "return", value };
      }
      if (match("{")) return parseBlock();
      const expr = parseExpr();
      return { type: "expr", expr };
    }

    function parseIf() {
      eat("if");
      eat("(");
      const test = parseExpr();
      eat(")");
      const then = match("{") ? parseBlock() : { type: "block", body: [parseStmt()] };
      let alt = null;
      if (match("else")) {
        eat("else");
        alt = match("if") ? parseIf() : match("{") ? parseBlock() : { type: "block", body: [parseStmt()] };
      }
      return { type: "if", test, then, alt };
    }

    function parseExpr() {
      return parseAssign();
    }

    function parseAssign() {
      const left = parseTernary();
      if (match("=")) {
        eat("=");
        return { type: "assign", left, right: parseAssign() };
      }
      return left;
    }

    function parseTernary() {
      const test = parseOr();
      if (match("?")) {
        eat("?");
        const yes = parseExpr();
        eat(":");
        const no = parseExpr();
        return { type: "cond", test, yes, no };
      }
      return test;
    }

    function parseOr() {
      let left = parseAnd();
      while (match("||")) {
        eat("||");
        left = { type: "bin", op: "||", left, right: parseAnd() };
      }
      return left;
    }

    function parseAnd() {
      let left = parseCmp();
      while (match("&&")) {
        eat("&&");
        left = { type: "bin", op: "&&", left, right: parseCmp() };
      }
      return left;
    }

    function parseCmp() {
      let left = parseAdd();
      while (["==", "!=", "<", ">", "<=", ">="].includes(peek().value)) {
        const op = eat().value;
        left = { type: "bin", op, left, right: parseAdd() };
      }
      return left;
    }

    function parseAdd() {
      let left = parseMul();
      while (peek().value === "+" || peek().value === "-") {
        const op = eat().value;
        left = { type: "bin", op, left, right: parseMul() };
      }
      return left;
    }

    function parseMul() {
      let left = parseUnary();
      while (peek().value === "*" || peek().value === "/" || peek().value === "%") {
        const op = eat().value;
        left = { type: "bin", op, left, right: parseUnary() };
      }
      return left;
    }

    function parseUnary() {
      if (peek().value === "!" || peek().value === "-" || peek().value === "+") {
        const op = eat().value;
        return { type: "unary", op, expr: parseUnary() };
      }
      return parseCall();
    }

    function parseCall() {
      let node = parsePrimary();
      while (true) {
        if (match(".")) {
          eat(".");
          node = { type: "member", obj: node, name: eat("id").value };
        } else if (match("(")) {
          eat("(");
          const args = [];
          if (!match(")")) {
            args.push(parseExpr());
            while (match(",")) {
              eat(",");
              args.push(parseExpr());
            }
          }
          eat(")");
          node = { type: "call", callee: node, args };
        } else break;
      }
      return node;
    }

    function parsePrimary() {
      const t = peek();
      if (t.type === "num" || t.type === "str" || t.type === "bool") {
        eat();
        return { type: "lit", value: t.value };
      }
      if (match("function")) {
        eat("function");
        if (match("id")) eat("id");
        eat("(");
        const params = [];
        if (!match(")")) {
          params.push(eat("id").value);
          while (match(",")) {
            eat(",");
            params.push(eat("id").value);
          }
        }
        eat(")");
        return { type: "fun", params, body: parseBlock() };
      }
      if (t.type === "id") {
        eat();
        return { type: "id", name: t.value };
      }
      if (match("(")) {
        eat("(");
        const expr = parseExpr();
        eat(")");
        return expr;
      }
      throw new Error("程序写法面板还不认识：" + t.value);
    }

    return parseProgram();
  }

  function scanUnsupported(source) {
    const found = [];
    for (const [needle, label] of UNSUPPORTED) {
      if (source.includes(needle) && !found.includes(label)) found.push(label);
    }
    return found;
  }

  function createRuntime(host) {
    let generation = 0;
    let vars = Object.create(null);
    let functions = Object.create(null);
    let buttonHandlers = { A: [], B: [] };
    let forevers = [];
    let leds = emptyLeds();
    let motors = { M1: 0, M2: 0, M3: 0, M4: 0 };
    let rgb = { on: false, color: "#000000" };
    let unsupportedHits = [];

    function emptyLeds() {
      return ["00000", "00000", "00000", "00000", "00000"];
    }

    function snapshot() {
      host.onState({
        leds,
        motors: { ...motors },
        rgb: { ...rgb },
        unsupportedHits: unsupportedHits.slice(),
      });
    }

    function noteUnsupported(label) {
      if (!unsupportedHits.includes(label)) unsupportedHits.push(label);
      snapshot();
    }

    function lookup(name) {
      if (name in vars) return vars[name];
      if (name in functions) return functions[name];
      if (ENUMS[name] !== undefined) return ENUMS[name];
      if (NAMESPACES.includes(name)) return { __ns: name };
      return undefined;
    }

    const NAMESPACES = [
      "basic",
      "input",
      "control",
      "SuperBitV2",
      "SuperBitV2_Analog",
      "SuperBitV2_Digital",
      "Module_World_Color",
      "emakefun",
      "Math",
      "neopixel",
      "music",
      "huskylens",
      "WIFI_Camera",
      "bluetooth",
      "radio",
      "GHBit",
    ];

    const ENUMS = {
      IconNames: { __enum: true },
      ArrowNames: { __enum: true },
      Button: { A: "A", B: "B" },
      NeoPixelColors: { White: 0xffffff, Red: 0xff0000, Green: 0x00ff00, Blue: 0x0000ff, Purple: 0xff00ff },
    };

    function memberValue(obj, name) {
      if (obj == null) return undefined;
      if (typeof obj === "object" && name in obj) return obj[name];
      return undefined;
    }

    async function evalNode(node, env) {
      if (!node) return undefined;
      switch (node.type) {
        case "lit":
          return node.value;
        case "id":
          if (node.name in env) return env[node.name];
          return lookup(node.name);
        case "member": {
          const obj = await evalNode(node.obj, env);
          if (obj && typeof obj === "object" && obj.__ns) {
            const next = obj.__ns + "." + node.name;
            if (/\.(enMotors|mwAnalogNum|mwAnalogNum2|enRocker|mwDigitalNum|enObstacle|enGetRGB)$/.test(obj.__ns)) {
              return node.name;
            }
            return { __ns: next };
          }
          if (obj && obj.__enum) return node.name;
          if (node.obj.type === "id" && ENUMS[node.obj.name] && !ENUMS[node.obj.name].__enum) {
            return ENUMS[node.obj.name][node.name];
          }
          if (obj && typeof obj === "object" && typeof obj[node.name] !== "undefined") return obj[node.name];
          return memberValue(obj, node.name);
        }
        case "unary": {
          const v = await evalNode(node.expr, env);
          if (node.op === "!") return !v;
          if (node.op === "-") return -v;
          return +v;
        }
        case "bin": {
          if (node.op === "&&") return (await evalNode(node.left, env)) && (await evalNode(node.right, env));
          if (node.op === "||") return (await evalNode(node.left, env)) || (await evalNode(node.right, env));
          const a = await evalNode(node.left, env);
          const b = await evalNode(node.right, env);
          switch (node.op) {
            case "+":
              return a + b;
            case "-":
              return a - b;
            case "*":
              return a * b;
            case "/":
              return a / b;
            case "%":
              return a % b;
            case "==":
              return a == b;
            case "!=":
              return a != b;
            case "<":
              return a < b;
            case ">":
              return a > b;
            case "<=":
              return a <= b;
            case ">=":
              return a >= b;
            default:
              return undefined;
          }
        }
        case "cond":
          return (await evalNode(node.test, env)) ? evalNode(node.yes, env) : evalNode(node.no, env);
        case "assign": {
          const value = await evalNode(node.right, env);
          if (node.left.type === "id") {
            if (node.left.name in env) env[node.left.name] = value;
            else vars[node.left.name] = value;
          }
          return value;
        }
        case "fun":
          return { __fun: node, env };
        case "call":
          return callNode(node, env);
        default:
          return undefined;
      }
    }

    function calleeName(node) {
      if (!node) return "";
      if (node.type === "id") return node.name;
      if (node.type === "member") return calleeName(node.obj) + "." + node.name;
      if (node.type === "call") return calleeName(node.callee) + "()";
      return "";
    }

    async function callNode(node, env) {
      const evaluated = await evalNode(node.callee, env);
      const name =
        evaluated && evaluated.__ns
          ? evaluated.__ns
          : calleeName(node.callee);
      const args = [];
      for (const arg of node.args) args.push(await evalNode(arg, env));
      if (typeof evaluated === "function") return evaluated(...args);
      return invoke(name, args, node, env);
    }

    async function invoke(name, args, node, env) {
      const alive = generation;
      const check = () => {
        if (alive !== generation) throw StopSignal.instance;
      };

      if (name === "basic.forever") {
        forevers.push(args[0]);
        return;
      }
      if (name === "input.onButtonPressed") {
        const btn = args[0] === "B" || args[0] === 1 ? "B" : "A";
        buttonHandlers[btn].push(args[1]);
        return;
      }
      if (name === "basic.pause") {
        await sleep(Number(args[0]) || 0, alive);
        return;
      }
      if (name === "basic.showIcon") {
        leds = (ICONS[args[0]] || emptyLeds()).slice();
        snapshot();
        return;
      }
      if (name === "basic.showArrow") {
        leds = (ARROWS[args[0]] || emptyLeds()).slice();
        snapshot();
        return;
      }
      if (name === "basic.clearScreen") {
        leds = emptyLeds();
        snapshot();
        return;
      }
      if (name === "basic.showNumber" || name === "basic.showString") {
        host.onNote("点阵滚动数字或文字，第一版先不画出来。");
        return;
      }
      if (name === "control.reset") {
        host.requestReset();
        throw StopSignal.instance;
      }
      if (name === "SuperBitV2.MotorRun") {
        const motor = String(args[0]);
        motors[motor] = Number(args[1]) || 0;
        snapshot();
        return;
      }
      if (name === "SuperBitV2.MotorRunDual") {
        motors[String(args[0])] = Number(args[1]) || 0;
        motors[String(args[2])] = Number(args[3]) || 0;
        snapshot();
        return;
      }
      if (name === "SuperBitV2.MotorStopAll") {
        motors = { M1: 0, M2: 0, M3: 0, M4: 0 };
        snapshot();
        return;
      }
      if (name === "SuperBitV2.RGB_Program" || name === "SuperBitV2.RGB_Program()") {
        return rgbStrip();
      }
      if (name.startsWith("SuperBitV2.RGB_Program().")) {
        return rgbCall(name.slice("SuperBitV2.RGB_Program().".length), args);
      }
      if (name === "SuperBitV2_Analog.Light") return host.readLight();
      if (name === "SuperBitV2_Analog.Potentiometer") return host.readPot();
      if (name === "SuperBitV2_Analog.Rocker") return host.readRocker(args[1]);
      if (name === "SuperBitV2_Digital.Ultrasonic") return host.readUltrasonic();
      if (name === "SuperBitV2_Digital.IR") {
        const blocked = host.readIr();
        const wantObstacle = args[1] === "Obstacle" || args[1] === 1 || args[1] === true;
        return wantObstacle ? blocked : !blocked;
      }
      if (name === "Module_World_Color.GetRGBValue") return host.readColor(args[0]);
      if (name === "emakefun.createFiveLineTrackerV3") {
        return {
          digitalValue: (i) => host.readGray(Number(i)),
        };
      }
      if (name === "Math.map") {
        const [x, inMin, inMax, outMin, outMax] = args.map(Number);
        if (inMax === inMin) return outMin;
        return ((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
      }
      if (name === "neopixel.colors") return args[0];
      if (name === "input.calibrateCompass") return;
      if (name === "input.compassHeading") return host.readHeading();
      if (name === "music.setBuiltInSpeakerEnabled" || name === "music.stopAllSounds" || name === "music._playDefaultBackground" || name === "music.builtInPlayableMelody") {
        host.onNote("音乐请在真车上听。轮子和灯还会在面板上动。");
        return args[0];
      }

      const unsupported = UNSUPPORTED.find(([needle]) => name.includes(needle.replace(/\.$/, "")));
      if (unsupported) {
        noteUnsupported(unsupported[1]);
        return 0;
      }

      const fn = (node.callee.type === "id" && (env[node.callee.name] || functions[node.callee.name] || vars[node.callee.name])) || (await evalNode(node.callee, env));
      if (fn && fn.__fun) {
        const local = Object.create(fn.env || null);
        fn.__fun.params.forEach((p, i) => {
          local[p] = args[i];
        });
        return execBlock(fn.__fun.body, local);
      }
      if (node.callee.type === "member") {
        const obj = await evalNode(node.callee.obj, env);
        if (obj && typeof obj[node.callee.name] === "function") {
          return obj[node.callee.name](...args);
        }
      }
      if (typeof fn === "function") return fn(...args);

      if (name) {
        noteUnsupported(name);
      }
      check();
      return 0;
    }

    function rgbStrip() {
      return {
        showColor(color) {
          rgb.on = true;
          rgb.color = typeof color === "number" ? "#" + color.toString(16).padStart(6, "0") : "#ffffff";
          snapshot();
        },
        clear() {
          rgb.on = false;
          rgb.color = "#000000";
          snapshot();
        },
        show() {
          snapshot();
        },
      };
    }

    function rgbCall(method, args) {
      const strip = rgbStrip();
      if (typeof strip[method] === "function") strip[method](...args);
    }

    function sleep(ms, alive) {
      return new Promise((resolve, reject) => {
        const start = Date.now();
        const tick = () => {
          if (alive !== generation) {
            reject(StopSignal.instance);
            return;
          }
          if (Date.now() - start >= ms) resolve();
          else setTimeout(tick, 16);
        };
        tick();
      });
    }

    async function execBlock(block, env) {
      for (const stmt of block.body) {
        const result = await execStmt(stmt, env);
        if (result && result.__return) return result;
      }
      return undefined;
    }

    async function execStmt(stmt, env) {
      if (generation < 0) throw StopSignal.instance;
      switch (stmt.type) {
        case "block":
          return execBlock(stmt, env);
        case "let":
          vars[stmt.name] = stmt.init ? await evalNode(stmt.init, env) : 0;
          return;
        case "expr":
          await evalNode(stmt.expr, env);
          return;
        case "if":
          if (await evalNode(stmt.test, env)) return execBlock(stmt.then, env);
          if (stmt.alt) return stmt.alt.type === "if" ? execStmt(stmt.alt, env) : execBlock(stmt.alt, env);
          return;
        case "while":
          while (await evalNode(stmt.test, env)) {
            const result = await execBlock(stmt.body, env);
            if (result && result.__return) return result;
          }
          return;
        case "fundef":
          functions[stmt.name] = { __fun: stmt, env };
          return;
        case "return":
          return { __return: true, value: stmt.value ? await evalNode(stmt.value, env) : undefined };
        default:
          return;
      }
    }

    async function runFiber(fn) {
      const alive = generation;
      try {
        await fn();
      } catch (err) {
        if (err !== StopSignal.instance && alive === generation) {
          host.onError(err && err.message ? err.message : String(err));
        }
      }
    }

    async function start(source) {
      stop();
      generation++;
      vars = Object.create(null);
      functions = Object.create(null);
      buttonHandlers = { A: [], B: [] };
      forevers = [];
      leds = emptyLeds();
      motors = { M1: 0, M2: 0, M3: 0, M4: 0 };
      rgb = { on: false, color: "#000000" };
      unsupportedHits = scanUnsupported(source);
      snapshot();
      const ast = parse(source);
      const alive = generation;
      await runFiber(async () => {
        await execBlock(ast, Object.create(null));
        if (alive !== generation) return;
        for (const handler of forevers) {
          runFiber(async () => {
            while (alive === generation) {
              if (handler && handler.__fun) {
                await execBlock(handler.__fun.body, Object.create(handler.env || null));
              }
              await sleep(20, alive);
            }
          });
        }
      });
    }

    function press(button) {
      const alive = generation;
      for (const handler of buttonHandlers[button] || []) {
        runFiber(async () => {
          if (handler && handler.__fun) await execBlock(handler.__fun.body, Object.create(handler.env || null));
          if (alive !== generation) return;
        });
      }
    }

    function stop() {
      generation++;
    }

    return { start, press, stop, snapshot };
  }

  const StopSignal = { instance: { stop: true } };

  root.CarRuntime = { parse, createRuntime, scanUnsupported, ICONS, ARROWS };
})(typeof window !== "undefined" ? window : globalThis);
