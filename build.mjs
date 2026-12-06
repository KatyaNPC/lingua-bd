#!/usr/bin/env node
/**
 * Lingua build script — zero dependencies.
 *
 * Concatenates every src/*.js file (sorted by filename) into a single
 * BetterDiscord plugin file: dist/Lingua.plugin.js
 *
 * Every source file shares one IIFE scope, so they can use each other's
 * top-level const/function declarations directly. Keep names unique.
 *
 * Usage:
 *   node build.mjs                  build only
 *   node build.mjs --install        build + copy into the BetterDiscord plugins dir
 *   node build.mjs --check-only     syntax-check the existing dist file
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");
const OUT_FILE = path.join(DIST, "Lingua.plugin.js");

const args = new Set(process.argv.slice(2));
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const pluginName = (pkg.bd && pkg.bd.name) || "Lingua";

function syntaxCheck(file) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
    return true;
  } catch (err) {
    const out = (err.stderr || err.stdout || Buffer.from("")).toString();
    console.error("Syntax check FAILED:\n" + out);
    return false;
  }
}

if (args.has("--check-only")) {
  if (!fs.existsSync(OUT_FILE)) {
    console.error("No build at " + OUT_FILE);
    process.exit(1);
  }
  process.exit(syntaxCheck(OUT_FILE) ? 0 : 1);
}

const files = fs
  .readdirSync(SRC)
  .filter((f) => f.endsWith(".js"))
  .sort();

if (!files.length) {
  console.error("No source files in " + SRC);
  process.exit(1);
}

// The icon travels inside the file: raw.githubusercontent is unreliable on
// some networks, and a plugin that needs the network to draw its own logo is
// a plugin with a missing logo. 64px keeps the header small.
const ICON_FILE = path.join(ROOT, "promo", "logo", "lingua-icon-64.png");
let iconUri = "";
if (fs.existsSync(ICON_FILE)) {
  iconUri = `data:image/png;base64,${fs.readFileSync(ICON_FILE).toString("base64")}`;
} else {
  console.warn("build: promo/logo/lingua-icon-64.png missing, the icon will be blank");
}

const header = `/**
 * @name ${pluginName}
 * @author ${pkg.author}
 * @description ${pkg.description}
 * @version ${pkg.version}
 * @source ${pkg.repository}
 * @license ${pkg.license}
${iconUri ? ` * @icon ${iconUri}` : ""}
 */
`;

const chunks = files.map((f) => {
  const body = fs.readFileSync(path.join(SRC, f), "utf8");
  return `\n/* ===================== src/${f} ===================== */\n${body.trim()}\n`;
});

const bundled = `${header}
"use strict";
module.exports = (() => {
${chunks.join("")}
return LinguaPlugin;
})();
`.replace('const PLUGIN_VERSION = "__VERSION__";', `const PLUGIN_VERSION = ${JSON.stringify(pkg.version)};`)
  .replace('const PLUGIN_ICON = "__ICON_URI__";', `const PLUGIN_ICON = ${JSON.stringify(iconUri)};`);

if (bundled.includes('"__VERSION__"') || bundled.includes('"__ICON_URI__"')) {
  console.error("build: a placeholder was not replaced");
  process.exit(1);
}

fs.mkdirSync(DIST, { recursive: true });
fs.writeFileSync(OUT_FILE, bundled, "utf8");
// The bundle is CommonJS (module.exports). The repo package.json declares
// "type": "module" for the build scripts, so mark dist/ explicitly or Node
// would refuse to require the plugin during tests.
fs.writeFileSync(path.join(DIST, "package.json"), JSON.stringify({ type: "commonjs" }, null, 2) + "\n", "utf8");

const bytes = Buffer.byteLength(bundled, "utf8");
console.log(`built ${path.relative(ROOT, OUT_FILE)}  (${files.length} modules, ${(bytes / 1024).toFixed(1)} KiB)`);

if (!syntaxCheck(OUT_FILE)) process.exit(1);

if (args.has("--install")) {
  const candidates = [
    process.env.APPDATA && path.join(process.env.APPDATA, "BetterDiscord", "plugins"),
    path.join(os.homedir(), "Library", "Application Support", "BetterDiscord", "plugins"),
    path.join(os.homedir(), ".config", "BetterDiscord", "plugins"),
  ].filter(Boolean);

  const targetDir = candidates.find((p) => {
    try {
      return fs.statSync(p).isDirectory();
    } catch {
      return false;
    }
  });

  if (!targetDir) {
    console.error("Could not find a BetterDiscord plugins directory. Copy dist/Lingua.plugin.js manually.");
    process.exit(1);
  }

  const dest = path.join(targetDir, `${pluginName}.plugin.js`);
  fs.copyFileSync(OUT_FILE, dest);
  console.log(`installed -> ${dest}`);
  console.log("Reload Discord (Ctrl+R) or toggle the plugin in BetterDiscord settings.");
}
