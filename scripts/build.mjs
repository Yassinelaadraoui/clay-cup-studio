// Build the studio into dist/.
//   dist/index.html + app.js + style.css   the normal app (works from a file or a web server)
//   dist/sw.js + manifest + icons           offline install when served over https or localhost
//   dist/clay-cup-studio.html               one self-contained file, easy to copy to another device
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const pkg = JSON.parse(readFileSync(root + "package.json", "utf8"));
let commit = "";
try {
  commit = execSync("git rev-parse --short HEAD", { cwd: root, stdio: ["ignore", "pipe", "ignore"] })
    .toString()
    .trim();
} catch {
  // not a git checkout
}
const version = pkg.version + (commit ? "+" + commit : "");
const out = root + "dist/";

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [root + "src/main.mjs"],
  bundle: true,
  format: "iife",
  minify: true,
  target: ["es2020", "safari15"],
  legalComments: "eof",
  define: { __APP_VERSION__: JSON.stringify(version) },
  outfile: out + "app.js",
  logLevel: "warning",
});
cpSync(root + "public/", out, { recursive: true });
cpSync(root + "style.css", out + "style.css");

const html = readFileSync(root + "index.html", "utf8");
const v = encodeURIComponent(version);
writeFileSync(
  out + "index.html",
  html.replace('href="style.css"', `href="style.css?v=${v}"`).replace('src="app.js"', `src="app.js?v=${v}"`),
);

const assets = [
  "./",
  "index.html",
  "app.js",
  "style.css",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];
writeFileSync(
  out + "sw.js",
  readFileSync(root + "src/sw.template.js", "utf8")
    .replace("__VERSION__", JSON.stringify(version))
    .replace("__ASSETS__", JSON.stringify(assets)),
);

// Single-file copy: inline CSS and JS, drop the PWA links that need a server.
const js = readFileSync(out + "app.js", "utf8").replace(/<\/script/gi, "<\\/script");
const css = readFileSync(out + "style.css", "utf8");
const single = html
  .replace(/\s*<link rel="manifest"[^>]*>/, "")
  .replace(/\s*<link rel="(apple-touch-)?icon"[^>]*>/g, "")
  .replace('<link rel="stylesheet" href="style.css" />', () => `<style>${css}</style>`)
  .replace('<script defer src="app.js"></script>', "")
  .replace("</body>", () => `<script>${js}</script></body>`);
writeFileSync(out + "clay-cup-studio.html", single);
console.log("Built Clay Cup Studio " + version + " into dist/");
