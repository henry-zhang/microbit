import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";

const hexDir = existsSync("../deploy/portal/microbit/程序") ? "../deploy/portal/microbit/程序/" : "../程序/";
const files = new Map([["/", readFileSync("lesson.html")]]);
for (const name of ["小飞车避障.hex", "microbit-驱动电机.hex"]) {
  files.set("/" + encodeURIComponent(name), readFileSync(hexDir + name));
}
createServer((req, res) => {
  const path = req.url.split("?")[0];
  res.writeHead(files.has(path) ? 200 : 404, {
    "Content-Type": path === "/" ? "text/html; charset=utf-8" : "text/plain",
  });
  res.end(files.get(path));
}).listen(3241, "127.0.0.1");
