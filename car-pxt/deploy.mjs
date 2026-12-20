import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Build (refreshing extensions from GitHub) and upload the car editor to juanjin.icu/microbit/car.
const here = fileURLToPath(new URL(".", import.meta.url));
// SSH_IP / SSH_USER / SSH_PASS come from the environment or a .env next to this folder; never commit .env.
const env = { ...process.env };
for (const path of [`${here}../.env`, `${here}.env`]) {
  if (!existsSync(path)) continue;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}
const [ip, user, pass] = ["SSH_IP", "SSH_USER", "SSH_PASS"].map((key) => env[key]);
if (!ip || !user || !pass) throw Error("缺少 SSH_IP / SSH_USER / SSH_PASS");
const site = "https://juanjin.icu";

if (!process.argv.includes("--no-build")) execFileSync(process.execPath, ["build.mjs"], { cwd: here, stdio: "inherit" });
const dir = `${here}node_modules/course-build/microbit/car/`;
const dry = !process.argv.includes("--publish");
const args = ["-e", "rsync", "-az", "--checksum", "--stats", ...(dry ? ["--dry-run"] : []), dir, `${user}@${ip}:/var/www/apps/microbit/car/`];
let stats;
try {
  stats = execFileSync("sshpass", args, { cwd: here, env: { ...process.env, SSHPASS: pass }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (error) {
  // The default error repeats the command line, which names the server and user.
  throw Error(`上传失败（rsync 退出码 ${error.status}）：${String(error.stderr).trim().split("\n").at(-1)}`);
}
console.log(stats.split("\n").filter((line) => /files transferred|total size/.test(line)).join("\n"));
if (dry) {
  console.log("试跑完成，确认后加 --publish 上传");
  process.exit(0);
}

const local = readFileSync(`${dir}simulator.html`, "utf8").match(/sim\.js\?v=\w+/)?.[0];
const live = await (await fetch(`${site}/microbit/car/simulator.html`, { cache: "no-store" })).text();
if (!local || !live.includes(local)) throw Error(`线上模拟器版本不一致：本地 ${local}`);
const refs = await fetch(`${site}/api/gh/lzty634158/pxt-neopixel/refs`);
if (!refs.ok) throw Error(`线上扩展快照不可用：${refs.status}，检查 nginx-api-gh.conf 是否已 include`);
console.log(`已发布 ${site}/microbit/car/lesson.html（${local}）`);
