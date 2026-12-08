#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  generateCss,
  generateManifest,
  generateMarkdown,
  generateMergeModule,
  resolveStyles,
  TypesailError,
} from "../src/generate.ts";

const [cmd, ...args] = process.argv.slice(2);
const flag = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1]! : dflt;
};

if (cmd !== "generate") {
  console.error("usage: typesail generate [--config typography.config.ts] [--out .]");
  process.exit(2);
}

const configPath = path.resolve(flag("config", "typography.config.ts"));
const out = path.resolve(flag("out", path.dirname(configPath)));
const cfg = (await import(pathToFileURL(configPath).href)).default;

try {
  const styles = resolveStyles(cfg);
  const files: Record<string, string> = {
    "typography.css": generateCss(cfg, styles),
    "typography.md": generateMarkdown(cfg, styles),
    "typography.classes.json": JSON.stringify(generateManifest(cfg, styles), null, 2) + "\n",
    "typography.merge.js": generateMergeModule(cfg, styles),
  };
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(out, name), body);
  console.log(`typesail: ${styles.length} styles → ${Object.keys(files).join(", ")}`);
} catch (e) {
  if (e instanceof TypesailError) {
    console.error(`typesail: ${e.message}`);
    process.exit(1);
  }
  throw e;
}
