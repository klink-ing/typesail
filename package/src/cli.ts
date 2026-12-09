#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { TypesailError } from "./generate";
import { buildOutputs, staleFiles } from "./outputs";

const [cmd, ...args] = process.argv.slice(2);
const flag = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1]! : dflt;
};

if (cmd !== "generate") {
  console.error(
    "usage: typesail generate [--config typography.config.ts] [--out .] [--target tailwind|panda] [--check]",
  );
  process.exit(2);
}

const target = flag("target", "tailwind");
if (target !== "tailwind" && target !== "panda") {
  console.error(`typesail: --target must be tailwind or panda, got "${target}"`);
  process.exit(2);
}

const configPath = path.resolve(flag("config", "typography.config.ts"));
const out = path.resolve(flag("out", path.dirname(configPath)));
const check = args.includes("--check");
const cfg = (await import(pathToFileURL(configPath).href)).default;

try {
  const { files, model, warnings } = await buildOutputs(cfg, configPath, out, target);
  for (const w of warnings) console.warn(`typesail: warning: ${w}`);
  if (check) {
    const stale = staleFiles(files, out);
    if (stale.length) {
      console.error(`typesail: out of date: ${stale.join(", ")}. Run typesail generate.`);
      process.exit(1);
    }
    console.log("typesail: generated files are up to date");
  } else {
    for (const [name, body] of Object.entries(files)) writeFileSync(path.join(out, name), body);
    console.log(`typesail: ${model.styles.length} styles → ${Object.keys(files).join(", ")}`);
  }
} catch (e) {
  if (e instanceof TypesailError) {
    console.error(`typesail: ${e.message}`);
    process.exit(1);
  }
  throw e;
}
