import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

// One-off refresh of the editor's Chinese UI strings into translations/; builds serve them from our own site.
// Only Crowdin via makecode.com has them, so this is the single step that still talks to makecode.com.
const require = createRequire(import.meta.url);
const lang = "zh-CN";
const packages = Object.keys(require("./node_modules/pxt-microbit/built/target.json").bundledpkgs);
const files = ["strings.json", "microbit/target-strings.json", "microbit/sim-strings.json", "microbit/bundled-strings.json",
  ...packages.flatMap((name) => [`microbit/${name}-strings.json`, `microbit/${name}-jsdoc-strings.json`])];
for (const file of files) {
  const res = await fetch(`https://makecode.com/api/translations?lang=${lang}&filename=${encodeURIComponent(file)}&approved=true`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw Error(`${res.status} ${file}`);
  const body = await res.text();
  JSON.parse(body);
  const path = `translations/${lang}/${file}`;
  mkdirSync(path.replace(/\/[^/]+$/, ""), { recursive: true });
  writeFileSync(path, body);
}
console.log(`${files.length} 个翻译文件已保存到 translations/${lang}`);
