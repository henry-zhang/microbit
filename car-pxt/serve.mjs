import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// Local preview of node_modules/course-build that answers /api/gh/ like nginx-api-gh.conf does on juanjin.icu.
const root = fileURLToPath(new URL("./node_modules/course-build", import.meta.url));
const port = Number(process.argv[2] || 3242);
// Course pages under /microbit/: deploy/portal/microbit in juanjin.icu, the repo root in henry-zhang/microbit.
const course = [new URL("../deploy/portal/microbit/", import.meta.url), new URL("../", import.meta.url)]
  .map((url) => fileURLToPath(url)).find((dir) => existsSync(join(dir, "index.html")));
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
  ".gif": "image/gif", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon", ".woff": "font/woff",
  ".woff2": "font/woff2", ".ttf": "font/ttf", ".wasm": "application/wasm", ".mp3": "audio/mpeg", ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".hex": "application/octet-stream",
};

createServer((req, res) => {
  let path;
  try {
    path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (path.includes("..")) {
    res.writeHead(403).end();
    return;
  }
  let file = path.startsWith("/api/gh/") ? join(root, "microbit/car", path, "index.json") : join(root, path);
  if (course && path.startsWith("/microbit/") && !path.startsWith("/microbit/car/")) file = join(course, path.slice("/microbit/".length));
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith("/")) {
      res.writeHead(301, { Location: path + "/" }).end();
      return;
    }
    file = join(file, "index.html");
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("404");
    return;
  }
  res.writeHead(200, { "Content-Type": types[extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
  if (req.method === "HEAD") res.end();
  else createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/microbit/car/lesson.html`));
