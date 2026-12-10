#!/usr/bin/env node
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { TypesailError } from "./generate";
import { buildOutputs, staleFiles, writeOutputs } from "./outputs";

const USAGE =
  "usage: typesail generate [--config typography.config.ts] [--out .] [--target tailwind|panda] [--check]";

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: "string" },
      out: { type: "string" },
      target: { type: "string" },
      check: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
} catch (e) {
  // An unknown flag, or a flag without its value.
  console.error(`typesail: ${(e as Error).message}\n${USAGE}`);
  process.exit(2);
}
const { values, positionals } = parsed;
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (positionals.length !== 1 || positionals[0] !== "generate") {
  console.error(USAGE);
  process.exit(2);
}

const target = values.target ?? "tailwind";
if (target !== "tailwind" && target !== "panda") {
  console.error(`typesail: --target must be tailwind or panda, got "${target}"`);
  process.exit(2);
}

const configPath = path.resolve(values.config ?? "typography.config.ts");
const out = path.resolve(values.out ?? path.dirname(configPath));
const check = values.check === true;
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
    writeOutputs(files, out);
    console.log(`typesail: ${model.styles.length} styles → ${Object.keys(files).join(", ")}`);
  }
} catch (e) {
  if (e instanceof TypesailError) {
    console.error(`typesail: ${e.message}`);
    process.exit(1);
  }
  throw e;
}
