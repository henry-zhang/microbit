import "./sync-gh.mjs";
import "./prepare.mjs";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
const require = createRequire(import.meta.url);
const root = resolve("node_modules/pxt-microbit");
// staticpkg wipes its output first; build beside the served folder and swap at the end so the preview never 404s.
const served = resolve("node_modules/course-build");
const output = resolve("node_modules/course-build-next");
mkdirSync(`${root}/node_modules`, { recursive: true });
mkdirSync(`${root}/public`, { recursive: true });
const core = resolve("node_modules/pxt-core");
if (!existsSync(`${root}/node_modules/pxt-core`)) symlinkSync(core, `${root}/node_modules/pxt-core`);
// The npm target ships compiled bundles, not the target's TypeScript source.
const cli = readFileSync(`${core}/built/pxt.js`, "utf8");
const rebuild = "await internalBuildTargetAsync({ packaged: true });";
if (!cli.includes(rebuild)) throw Error("Unexpected staticpkg implementation");
writeFileSync(`${core}/built/course-cli.js`, cli.replace(rebuild, "").replace(
  ".then(() => renderDocs(builtPackaged, localDir))", ""
).replace(
  'if (!targetUsedImages[fn]',
  'if (!fs.existsSync(fp)) return "https://makecode.microbit.org"+fn;\nif (!targetUsedImages[fn]'
));
process.chdir(root);
process.argv = [process.execPath, "pxt", "staticpkg", "--route", "microbit/car", "--output", output, "--no-appcache"];
require(`${core}/built/course-cli.js`).mainCli(root);
process.once("exit", code => {
  if (code) return;
  const dir = `${output}/microbit/car`;
  const src = resolve(root, "../..");
  writeFileSync(`${dir}/LICENSE.txt`, ["pxt-core/LICENSE", "pxt-common-packages/LICENSE", "pxt-microbit/LICENSE.txt"]
    .map(file => `${file}\n${readFileSync(`${src}/node_modules/${file}`, "utf8")}`).join("\n\n"));
  // Downloaded once from makecode.microbit.org, then reused so later builds need no network.
  const assetCache = `${src}/node_modules/.makecode-assets`;
  const isImage = (file) => ["89504e47", "47494638"].includes(file.toString("hex", 0, 4));
  const remoteAsset = (rel) => {
    const cached = `${assetCache}/${rel}`;
    let file = existsSync(cached) ? readFileSync(cached) : null;
    if (!file || !isImage(file)) {
      file = execFileSync("curl", ["-fsSL", "--max-time", "20", `https://makecode.microbit.org/${rel}`]);
      if (!isImage(file)) throw Error(`Invalid asset ${rel}`);
      mkdirSync(cached.replace(/\/[^/]+$/, ""), { recursive: true });
      writeFileSync(cached, file);
    }
    mkdirSync(`${dir}/${rel}`.replace(/\/[^/]+$/, ""), { recursive: true });
    writeFileSync(`${dir}/${rel}`, file);
  };
  for (const name of ["transfer.png", "connect-microbit.gif", "full-reset.gif", "selecting-microbit.gif", "successfully-paired.png", "incompatible.png", "device-forgotten.gif", "browser-unpair-image.gif"]) {
    remoteAsset(`static/download/${name}`);
  }
  for (const name of ["Microsoft_logo_rgb_W-white_D-square.png", "Microsoft_logo_rgb_W-white_D.png", "logo.portrait.white.svg", "logo.portrait.black.svg", "logo.square.white.svg", "logo_texture.png", "favicon.png"]) {
    writeFileSync(`${dir}/static/${name}`, readFileSync(`${root}/docs/static/${name}`));
  }
  const remoteAssets = [
    "static/herogallery/hero-banner.png",
    "static/icons/apple-touch-icon.png",
    "static/profile/microbit-cloud.png",
    "static/winapp.PNG",
  ];
  for (const rel of remoteAssets) remoteAsset(rel);
  // Home galleries fetch these markdown files. The static package step skips doc rendering.
  for (const from of [`${src}/node_modules/pxt-core/common-docs`, `${root}/docs`]) {
    if (existsSync(from)) cpSync(from, `${dir}/docs`, { recursive: true });
  }
  const docFiles = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const file = `${folder}/${name}`;
      if (statSync(file).isDirectory()) walk(file);
      else if (file.endsWith(".md") || file.endsWith(".html")) docFiles.push(file);
    }
  };
  if (existsSync(`${dir}/docs`)) walk(`${dir}/docs`);
  const refs = new Set();
  for (const file of docFiles) {
    for (const ref of readFileSync(file, "utf8").matchAll(/\/static\/[A-Za-z0-9_./@-]+\.(?:png|gif|jpg|jpeg|svg|webp)/g)) refs.add(ref[0]);
  }
  const cache = `${src}/node_modules/.makecode-docs-static`;
  mkdirSync(cache, { recursive: true });
  writeFileSync(`${cache}/refs.txt`, [...refs].sort().join("\n"));
  execFileSync("python3", ["-c", `
import concurrent.futures, pathlib, subprocess, sys
cache = pathlib.Path(sys.argv[1])
refs = [line.strip() for line in (cache / "refs.txt").read_text().splitlines() if line.strip()]
def fetch(ref):
    dest = cache / ref.lstrip("/")
    if dest.exists() and dest.stat().st_size > 0:
        return ref, True
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = "https://raw.githubusercontent.com/microsoft/pxt-microbit/v9.1.3/docs" + ref
    result = subprocess.run(["curl", "-fsSL", "--max-time", "30", "-o", str(dest), url])
    if result.returncode or not dest.exists() or dest.stat().st_size == 0:
        dest.unlink(missing_ok=True)
        return ref, False
    return ref, True
missing = []
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    for ref, ok in pool.map(fetch, refs):
        if not ok:
            missing.append(ref)
print("docs images", len(refs) - len(missing), "missing", len(missing))
if missing:
    print("\\n".join(missing[:20]))
`, cache], { stdio: "inherit" });
  for (const ref of refs) {
    const cached = `${cache}/${ref.replace(/^\//, "")}`;
    if (!existsSync(cached)) continue;
    const dest = `${dir}/docs${ref}`;
    mkdirSync(dest.replace(/\/[^/]+$/, ""), { recursive: true });
    writeFileSync(dest, readFileSync(cached));
  }
  for (const file of docFiles) {
    const text = readFileSync(file, "utf8");
    const next = text
      .replaceAll('"/static/', '"/microbit/car/docs/static/')
      .replaceAll("'/static/", "'/microbit/car/docs/static/")
      .replaceAll("(/static/", "(/microbit/car/docs/static/")
      .replaceAll(": /static/", ": /microbit/car/docs/static/");
    if (next !== text) writeFileSync(file, next);
  }
  for (const name of ["index.html", "teachertool.html"]) {
    const file = `${dir}/${name}`;
    if (!existsSync(file)) continue;
    writeFileSync(file, readFileSync(file, "utf8").replaceAll(
      "https://makecode.microbit.org./static/icons/apple-touch-icon.png",
      "/microbit/car/static/icons/apple-touch-icon.png",
    ));
  }
  for (const name of ["target.js", "targetlight.js"]) {
    const file = `${dir}/${name}`;
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("/static/logo_texture.png", "/microbit/car/static/logo_texture.png"));
  }
  const index = `${dir}/index.html`;
  writeFileSync(index, readFileSync(index, "utf8").replace("</body>", `<script>
(() => {
  const car = new URLSearchParams(location.search).get("car");
  const label = car === "new" ? "新建项目" : car === "import" ? "导入" : "";
  if (!label) return;
  let n = 0;
  const timer = setInterval(() => {
    const el = [...document.querySelectorAll("button,a,.ui.button,[role=button]")].find((node) => node.textContent.trim() === label);
    if (el) { el.click(); clearInterval(timer); }
    if (++n > 80) clearInterval(timer);
  }, 200);
})();
</script></body>`));
  writeFileSync(`${dir}/lesson.html`, readFileSync(`${src}/lesson.html`, "utf8")
    .replace('"http://localhost:3232"', "location.origin")
    .replaceAll('origin + "/index.html', 'origin + "/microbit/car/index.html'));
  // Course HEX files live in ../deploy/portal/microbit/程序 here and in ../程序 in the public microbit repo.
  const hexDir = [`${src}/../deploy/portal/microbit/程序`, `${src}/../程序`].find((path) => existsSync(path));
  if (!hexDir) throw Error("找不到课程程序目录 程序/");
  const catalog = JSON.parse(readFileSync(`${src}/course-projects.json`, "utf8")).map((item) => {
    const path = `${hexDir}/${item.file}`;
    if (!existsSync(path)) throw Error(`缺少课程程序 ${item.file}`);
    writeFileSync(`${dir}/${item.file}`, readFileSync(path));
    const size = statSync(path).size;
    return { ...item, size, sizeLabel: `${Math.round(size / 1024)} KB` };
  });
  // 「我的项目」 follows the course page: lessons in link order, then each lesson's HEX links in order.
  // The course pages sit in ../deploy/portal/microbit here and at the root of the public microbit repo.
  const portal = [`${src}/../deploy/portal/microbit`, `${src}/..`].find((path) => existsSync(`${path}/index.html`));
  const rank = new Map();
  const course = portal ? readFileSync(`${portal}/index.html`, "utf8") : "";
  for (const page of course.matchAll(/<a href="((?:\d\d-|进阶\/)[^"]+\.html)"/g)) {
    for (const hex of readFileSync(`${portal}/${page[1]}`, "utf8").matchAll(/(?:程序\/|lesson\.html\?hex=)([^"&]+\.hex)/g)) {
      if (!rank.has(hex[1])) rank.set(hex[1], rank.size);
    }
  }
  const unranked = catalog.filter((item) => !rank.has(item.file)).map((item) => item.file);
  if (course && unranked.length) console.warn(`课程页没有链接这些程序，排在最后：${unranked.join("、")}`);
  catalog.sort((a, b) => (rank.get(a.file) ?? Infinity) - (rank.get(b.file) ?? Infinity));
  writeFileSync(`${dir}/course-projects.json`, JSON.stringify(catalog));
  writeFileSync(`${dir}/sim.webmanifest`, JSON.stringify({
    name: "小飞车 · MakeCode", short_name: "小飞车", start_url: "/microbit/car/lesson.html", display: "browser",
    icons: [{ src: "/microbit/car/static/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  }));
  if (!existsSync(`${src}/gh`)) throw Error("缺少扩展快照 gh/，先运行 node sync-gh.mjs");
  cpSync(`${src}/gh`, `${dir}/api/gh`, { recursive: true });
  // Serve UI translations and extension lookups from this site instead of makecode.com, also on localhost.
  cpSync(`${src}/translations`, `${dir}/translations`, { recursive: true });
  const patches = [
    [/pxt\.BrowserUtils\.isLocalHost\(\)\s*\|\|\s*pxt\.webConfig\.isStatic\s*\?\s*"https:\/\/makecode\.com\/api\/"\s*:\s*""/g, '"/microbit/car/translations/"'],
    [/\$\{(\w+)\}translations\?lang=\$\{encodeURIComponent\((\w+)\)\}&filename=\$\{encodeURIComponent\((\w+)\)\}&approved=true/g, "$${$1}$${$2}/$${$3}"],
    [/\(?\w+\.BrowserUtils\.isLocalHost\(\)\s*\|\|\s*(\w+)\.isNodeJS\)?\s*\?\s*"https:\/\/www\.makecode\.com\/api\/"/g, '$1.isNodeJS ? "https://www.makecode.com/api/"'],
  ];
  let patched = 0;
  for (const name of readdirSync(dir).filter((name) => name.endsWith(".js"))) {
    const file = `${dir}/${name}`;
    if (!statSync(file).isFile()) continue;
    const text = readFileSync(file, "utf8");
    if (!text.includes("translations?lang=") && !text.includes("www.makecode.com/api/")) continue;
    const next = patches.reduce((out, [from, to]) => out.replace(from, to), text);
    if (/https:\/\/makecode\.com\/api\/(?!kiosk\/)|isLocalHost\(\)\s*\|\|\s*\w+\.isNodeJS/.test(next)) throw Error(`${name} 仍指向 makecode.com`);
    if (next !== text) { writeFileSync(file, next); patched++; }
  }
  if (patched < 4) throw Error(`只改到 ${patched} 个脚本，PXT 的翻译或接口地址代码变了`);
  for (const name of readdirSync(dir).filter((name) => name.endsWith(".html"))) {
    const file = `${dir}/${name}`;
    const text = readFileSync(file, "utf8");
    if (text.includes('instrumentationKey:"')) writeFileSync(file, text.replace('instrumentationKey:"', 'disableTelemetry: true,\n                instrumentationKey:"'));
  }
  // CDN may keep the previous sim.js. A content hash makes the simulator load this build.
  const simVersion = createHash("sha1").update(readFileSync(`${dir}/sim.js`)).digest("hex").slice(0, 10);
  for (const name of ["simulator.html", "siminstructions.html"]) {
    const file = `${dir}/${name}`;
    writeFileSync(file, readFileSync(file, "utf8").replaceAll("/microbit/car/sim.js", `/microbit/car/sim.js?v=${simVersion}`));
  }
  const old = `${served}-old`;
  rmSync(old, { recursive: true, force: true });
  if (existsSync(served)) renameSync(served, old);
  renameSync(output, served);
  rmSync(old, { recursive: true, force: true });
});
