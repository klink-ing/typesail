#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  generateCss,
  generateManifest,
  generateMarkdown,
  generateMergeModule,
  resolveConfig,
  TypesailError,
} from "./generate";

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
  const model = resolveConfig(cfg);
  const files: Record<string, string> = {
    "typography.css": generateCss(cfg, model),
    "typography.md": generateMarkdown(cfg, model),
    "typography.classes.json": JSON.stringify(generateManifest(cfg, model), null, 2) + "\n",
    "typography.merge.js": generateMergeModule(cfg, model),
  };
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(out, name), body);
  for (const w of model.warnings) console.warn(`typesail: warning: ${w}`);
  console.log(`typesail: ${model.styles.length} styles → ${Object.keys(files).join(", ")}`);
} catch (e) {
  if (e instanceof TypesailError) {
    console.error(`typesail: ${e.message}`);
    process.exit(1);
  }
  throw e;
}
