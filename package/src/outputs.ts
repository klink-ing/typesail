/** Builds every generated file in memory, so `generate` can write them and `--check` compare them. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { TypesailConfig } from "./config";
import {
  generateCss,
  generateManifest,
  generateMarkdown,
  generateMergeModule,
  generateMergeTypes,
  resolveConfig,
  TypesailError,
  type Model,
} from "./generate";
import type { Target } from "./resolve";
import { classifyTailwind } from "./tailwind";

/**
 * The files `typesail generate` writes. A Panda project builds its CSS from the preset
 * when Panda loads its config, so only the docs are written for it.
 */
export async function buildOutputs(
  cfg: TypesailConfig,
  configPath: string,
  out: string,
  target: Target = "tailwind",
): Promise<{ files: Record<string, string>; model: Model; warnings: string[] }> {
  if (target === "panda") {
    const model = resolveConfig(cfg, "panda");
    return {
      files: { "typography.md": generateMarkdown(cfg, model) },
      model,
      warnings: [...model.warnings],
    };
  }
  const model = resolveConfig(cfg);
  const css = generateCss(cfg, model);
  const twCss: unknown = cfg.tailwind?.css;
  if (twCss !== undefined && typeof twCss !== "string") {
    throw new TypesailError("tailwind.css must be the path to the project's Tailwind CSS");
  }
  const entry = twCss === undefined ? undefined : path.resolve(path.dirname(configPath), twCss);
  if (entry && !existsSync(entry)) throw new TypesailError(`tailwind.css: ${twCss} doesn't exist`);
  const { importsTypesail, ...tailwind } = await classifyTailwind({
    css: entry,
    typesail: { path: path.join(out, "typography.css"), content: css },
    base: path.dirname(configPath),
    relTo: out,
  });
  const warnings = [...model.warnings];
  if (!importsTypesail) {
    warnings.push(
      `tailwind.css doesn't import ${path.relative(path.dirname(entry!), path.join(out, "typography.css"))}, so the ${model.n.type}-* classes don't exist there`,
    );
  }
  return {
    files: {
      "typography.css": css,
      "typography.md": generateMarkdown(cfg, model),
      "typography.classes.json":
        JSON.stringify(generateManifest(cfg, model, tailwind), null, 2) + "\n",
      "typography.merge.js": generateMergeModule(cfg, model),
      "typography.merge.d.ts": generateMergeTypes(),
    },
    model,
    warnings,
  };
}

/** The outputs whose file on disk is missing or differs from what generate would write. */
export function staleFiles(files: Record<string, string>, out: string): string[] {
  return Object.entries(files)
    .filter(([name, body]) => {
      const p = path.join(out, name);
      return !existsSync(p) || readFileSync(p, "utf8") !== body;
    })
    .map(([name]) => name);
}

/** Writes the outputs into `out`, creating it when it doesn't exist. */
export function writeOutputs(files: Record<string, string>, out: string) {
  mkdirSync(out, { recursive: true });
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(out, name), body);
}
