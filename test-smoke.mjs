#!/usr/bin/env node
/**
 * Smoke test: evaluate the built plugin in a bare Node context.
 *
 * The bundle only touches `BdApi`/`document` inside functions, so requiring
 * it exercises every top-level declaration — catching TDZ errors, duplicate
 * const declarations, and syntax that `--check` would let through.
 */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log("  ok   " + name);
  } catch (err) {
    failed++;
    console.error("  FAIL " + name + "\n       " + (err && err.message));
  }
};

console.log("loading dist/Lingua.plugin.js");
const plugin = require(path.join(ROOT, "dist", "Lingua.plugin.js"));

check("module exports a class", () => {
  if (typeof plugin !== "function") throw new Error("expected a constructor, got " + typeof plugin);
});

check("can be constructed with meta", () => {
  const instance = new plugin({ id: "Lingua" });
  if (!instance) throw new Error("constructor returned nothing");
  if (typeof instance.start !== "function") throw new Error("missing start()");
  if (typeof instance.stop !== "function") throw new Error("missing stop()");
  if (typeof instance.getSettingsPanel !== "function") throw new Error("missing getSettingsPanel()");
});

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
