/**
 * Runs a real Panda build (`panda codegen`, then `panda cssgen`) on a fixture project
 * that uses typesail's preset, for the unit and browser tests.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { TypesailConfig } from "../src/config";

const pkg = path.resolve(import.meta.dirname, "..");
const panda = path.join(pkg, "node_modules/.bin/panda");

/** A config as TypeScript source, keeping `keep` and `fluid()` (symbols) intact. */
function source(v: unknown): string {
  if (typeof v === "symbol") return `Symbol.for(${JSON.stringify(Symbol.keyFor(v))})`;
  if (Array.isArray(v)) return `[${v.map(source).join(", ")}]`;
  if (typeof v === "object" && v !== null) {
    const entries = [
      ...Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${source(x)}`),
      ...Object.getOwnPropertySymbols(v).map(
        (k) => `[${source(k)}]: ${source((v as Record<symbol, unknown>)[k])}`,
      ),
    ];
    return `{ ${entries.join(", ")} }`;
  }
  return v === undefined ? "undefined" : JSON.stringify(v);
}

export interface PandaBuildOptions {
  /** The typesail config; defaults to the example config. */
  typesail?: TypesailConfig;
  /** Extra Panda config fields, as TypeScript source. */
  config?: string;
  /** Arguments to `css()`, by name: one style object, or several to merge. */
  calls?: Record<string, object | object[]>;
}

const args = (v: object | object[]) => (Array.isArray(v) ? v : [v]);

export interface PandaBuild {
  css: string;
  /** The project's generated `css()`. */
  runtime: (...styles: object[]) => string;
  /** The class names `css()` returns for each call. */
  classes: Record<string, string>;
}

/** Builds the fixture; throws with Panda's output when the build fails. */
export async function pandaBuild(name: string, o: PandaBuildOptions = {}): Promise<PandaBuild> {
  const dir = path.join(pkg, "tests/.tmp/panda", name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, "src"), { recursive: true });
  const rel = (p: string) => JSON.stringify(path.relative(dir, path.join(pkg, p)));
  writeFileSync(
    path.join(dir, "panda.config.ts"),
    `import { defineConfig } from "@pandacss/dev";
import { typesailPreset } from ${rel("src/panda.ts")};
import example from ${rel("../example/typography.config.ts")};

export default defineConfig({
  presets: ["@pandacss/preset-base", typesailPreset(${o.typesail ? source(o.typesail) : "example"})],
  theme: { extend: { breakpoints: { md: "48rem" } } },
  include: ["./src/**/*.ts"],
  outdir: "styled-system",
  // So the tests can import css() from Node.
  outExtension: "mjs",
  forceImportExtension: true,
  preflight: true,
  ${o.config ?? ""}
});
`,
  );
  const calls = Object.entries(o.calls ?? {});
  writeFileSync(
    path.join(dir, "src/calls.ts"),
    `import { css } from "../styled-system/css";\n` +
      calls
        .map(
          ([k, v]) =>
            `export const ${k} = css(${args(v)
              .map((a) => JSON.stringify(a))
              .join(", ")});\n`,
        )
        .join(""),
  );
  const run = (...args: string[]) => {
    try {
      execFileSync(panda, args, { cwd: dir, encoding: "utf8", stdio: "pipe" });
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string };
      throw new Error(`panda ${args[0]} failed:\n${err.stdout ?? ""}${err.stderr ?? ""}`);
    }
  };
  run("codegen");
  run("cssgen", "--outfile", "out.css");
  const { css } = (await import(
    pathToFileURL(path.join(dir, "styled-system/css/index.mjs")).href
  )) as {
    css: (...s: object[]) => string;
  };
  return {
    css: readFileSync(path.join(dir, "out.css"), "utf8"),
    runtime: css,
    classes: Object.fromEntries(calls.map(([k, v]) => [k, css(...args(v))])),
  };
}
