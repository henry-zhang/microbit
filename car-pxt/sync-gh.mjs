import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// Builds the /api/gh answers MakeCode needs straight from GitHub with git (no API quota, no makecode.com).
// Unpinned extensions move to their latest version the way pxt picks it: newest semver tag, otherwise HEAD.
// A repo that fails or times out keeps its local snapshot in gh/.
// `node sync-gh.mjs owner/repo[#ref] ...` adds an extension a new lesson needs.
const gh = fileURLToPath(new URL("./gh", import.meta.url));
const timeout = Number(process.env.CAR_GH_TIMEOUT_MS || 30000);
const git = (args, cwd) => promisify(execFile)("git", args, { cwd, timeout, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).then((r) => r.stdout);

const save = (path, value) => {
  mkdirSync(`${gh}/${path}`, { recursive: true });
  writeFileSync(`${gh}/${path}/index.json`, JSON.stringify(value));
};

const semver = (tag) => tag.replace(/^v/, "").split(".").map(Number);
const latest = (refs) => Object.keys(refs)
  .filter((ref) => /^refs\/tags\/v?\d+\.\d+\.\d+$/.test(ref))
  .map((ref) => ref.slice("refs/tags/".length))
  .sort((a, b) => {
    const [x, y] = [semver(a), semver(b)];
    return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
  })[0] || refs.HEAD;

async function remote(slug) {
  const out = await git(["ls-remote", "--symref", `https://github.com/${slug}`]);
  const refs = {};
  let defaultBranch = "master";
  for (const line of out.trim().split("\n")) {
    const [sha, ref] = line.split("\t");
    if (sha.startsWith("ref: ")) defaultBranch = sha.slice("ref: refs/heads/".length);
    else if (ref.endsWith("^{}")) refs[ref.slice(0, -3)] = sha;
    else refs[ref] ??= sha;
  }
  return { refs, defaultBranch };
}

async function packageText(slug, ref) {
  const dir = mkdtempSync(`${tmpdir()}/car-gh-`);
  try {
    await git(["init", "-q"], dir);
    await git(["fetch", "-q", "--depth", "1", `https://github.com/${slug}`, ref], dir);
    await git(["checkout", "-q", "FETCH_HEAD"], dir);
    const config = JSON.parse(readFileSync(`${dir}/pxt.json`, "utf8"));
    const text = {};
    for (const file of ["pxt.json", ...(config.files || []), ...(config.testFiles || [])]) {
      if (existsSync(`${dir}/${file}`)) text[file] = readFileSync(`${dir}/${file}`, "utf8");
    }
    return { config, text };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function sync(slug, pinned) {
  const { refs, defaultBranch } = await remote(slug);
  const version = pinned || latest(refs);
  if (!version) throw Error("没有版本");
  const { config, text } = await packageText(slug, version);
  save(`${slug}/${version}/text`, text);
  if (!pinned) {
    save(slug, { kind: "script", id: `gh/${slug}`, name: config.name, description: config.description || "", version: config.version, defaultBranch });
    save(`${slug}/refs`, { refs });
  }
  return version;
}

const run = (jobs) => Promise.all(jobs.map(async ([slug, pinned]) => {
  try {
    console.log(`扩展 ${slug}${pinned ? "#" + pinned : ""} → ${await sync(slug, pinned)}`);
  } catch (error) {
    const why = error.killed || error.signal === "SIGTERM" ? "超时" : String(error.stderr || error.message).trim().split("\n")[0];
    console.warn(`扩展 ${slug}${pinned ? "#" + pinned : ""} 从 GitHub 获取失败（${why}），使用本地快照`);
  }
}));
const repos = () => readdirSync(gh).flatMap((owner) => readdirSync(`${gh}/${owner}`).map((repo) => `${owner}/${repo}`));
const direct = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (process.env.CAR_GH_OFFLINE) {
  console.log("扩展：离线构建，使用本地快照");
} else {
  const added = (direct ? process.argv.slice(2) : []).map((arg) => arg.toLowerCase().split("#"));
  await run([...repos().filter((repo) => existsSync(`${gh}/${repo}/refs/index.json`)).map((repo) => [repo]), ...added.filter(([, ref]) => !ref)]);
  await run([
    ...repos().flatMap((repo) => readdirSync(`${gh}/${repo}`)
      .filter((ref) => ref !== "refs" && ref !== "index.json" && !existsSync(`${gh}/${repo}/${ref}/text/index.json`))
      .map((ref) => [repo, ref])),
    ...added.filter(([slug, ref]) => ref && !existsSync(`${gh}/${slug}/${ref}/text/index.json`)),
  ]);
}
