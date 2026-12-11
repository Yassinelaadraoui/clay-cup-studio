// Serve dist/ on this computer's local network, so a tablet on the same Wi-Fi can open the studio.
// Nothing is uploaded anywhere: the tablet downloads the app from this PC and keeps projects in its own browser.
//   npm run serve            (port 8417)
//   npm run serve -- 9000    (another port)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const port = Number(process.argv[2]) || 8417;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
};

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = normalize(join(dist, path));
    if (!file.startsWith(dist.replace(/[\\/]$/, "") + sep) && file + sep !== dist) throw 403;
    if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": types[extname(file)] || "application/octet-stream",
      "cache-control": file.endsWith("sw.js") ? "no-cache" : "no-cache",
      "x-content-type-options": "nosniff",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (e) {
    res.writeHead(e === 403 ? 403 : 404, { "content-type": "text/plain" });
    res.end(e === 403 ? "Forbidden" : "Not found");
  }
}).listen(port, "0.0.0.0", () => {
  console.log("Clay Cup Studio is running.");
  console.log("  On this PC:      http://localhost:" + port);
  for (const list of Object.values(networkInterfaces()))
    for (const a of list || [])
      if (a.family === "IPv4" && !a.internal)
        console.log("  On your tablet:  http://" + a.address + ":" + port);
  console.log("Keep this window open while using the tablet. Press Ctrl+C to stop.");
});
