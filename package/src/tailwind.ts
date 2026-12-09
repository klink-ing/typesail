/**
 * Asks a project's own Tailwind which of its named classes set the properties typesail
 * owns. Runs at generate time and goes into the manifest, so the lint never loads Tailwind.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { TypesailError } from "./resolve";

/** The properties the lint checks: the type properties and text decoration. */
export const LINT_PROPS = new Set([
  "font-size",
  "line-height",
  "letter-spacing",
  "font-weight",
  "font-family",
  "font-variation-settings",
  "font-style",
  "text-transform",
  "text-decoration",
  "text-decoration-line",
  "text-decoration-style",
  "text-decoration-color",
  "text-decoration-thickness",
  "text-underline-offset",
]);

export interface TailwindClasses {
  /** Named classes that set lint properties, with those properties in declaration order. */
  classes: Record<string, string[]>;
  /** Classes that produce no CSS once typesail's CSS is imported (`tailwind.reset`). */
  removed: string[];
  /** Content hashes of every file Tailwind read, keyed by path relative to `relTo`. */
  files: Record<string, string>;
}

interface DesignSystem {
  getClassList(): [string, unknown][];
  candidatesToCss(classes: string[]): (string | null)[];
}
type LoadDesignSystem = (
  css: string,
  opts: {
    base: string;
    loadStylesheet: (
      id: string,
      base: string,
    ) => Promise<{ path: string; base: string; content: string }>;
    loadModule: (
      id: string,
      base: string,
      hint: "plugin" | "config",
    ) => Promise<{ path: string; base: string; module: unknown }>;
  },
) => Promise<DesignSystem>;

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** A package's directory, found by walking up `node_modules` folders the way Node does. */
function findPackage(name: string, from: string): string | undefined {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", name);
    if (existsSync(path.join(candidate, "package.json"))) return realpathSync(candidate);
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** Splits `@scope/pkg/sub/path` into the package name and the subpath. */
function splitBare(id: string): [string, string] {
  const parts = id.split("/");
  const n = id.startsWith("@") ? 2 : 1;
  return [parts.slice(0, n).join("/"), parts.slice(n).join("/")];
}

/** Picks a file from a package.json `exports` entry, preferring the given conditions. */
function exportTarget(entry: unknown, conditions: string[]): string | undefined {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object") {
    for (const c of conditions) {
      const t = exportTarget((entry as Record<string, unknown>)[c], conditions);
      if (t) return t;
    }
  }
  return undefined;
}

/** Resolves an `@import` the way Tailwind's own loader does: relative files, or a package's `style` export. */
function resolveStylesheet(id: string, base: string): string {
  if (id.startsWith(".") || path.isAbsolute(id)) {
    const p = path.resolve(base, id);
    return !existsSync(p) && existsSync(`${p}.css`) ? `${p}.css` : p;
  }
  const [name, sub] = splitBare(id);
  const dir = findPackage(name, base);
  if (!dir) throw new TypesailError(`tailwind: can't find "${name}" from ${base}`);
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const target = pkg.exports
    ? exportTarget(pkg.exports[sub ? `./${sub}` : "."], ["style", "default"])
    : sub || pkg.style || "index.css";
  if (!target) throw new TypesailError(`tailwind: "${id}" has no stylesheet export`);
  const p = path.join(dir, target);
  return !existsSync(p) && existsSync(`${p}.css`) ? `${p}.css` : p;
}

/** Resolves a `@plugin` or `@config` module to a file Node can import. */
function resolveModule(id: string, base: string): string {
  if (id.startsWith(".") || path.isAbsolute(id)) return path.resolve(base, id);
  const [name, sub] = splitBare(id);
  const dir = findPackage(name, base);
  if (!dir) throw new TypesailError(`tailwind: can't find "${name}" from ${base}`);
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const target = pkg.exports
    ? exportTarget(pkg.exports[sub ? `./${sub}` : "."], ["node", "import", "default"])
    : sub || pkg.main || "index.js";
  if (!target) throw new TypesailError(`tailwind: "${id}" has no importable export`);
  return path.join(dir, target);
}

/** The lint properties in one class's CSS, in declaration order. */
function propsOf(css: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/^\s*([a-z][a-z-]*)\s*:/gm)) {
    if (LINT_PROPS.has(m[1]!) && !out.includes(m[1]!)) out.push(m[1]!);
  }
  return out;
}

/**
 * Loads the project's Tailwind twice: without typesail's CSS, to classify every named
 * class against the full theme, and with it, to see which ones `tailwind.reset` removed.
 */
export async function classifyTailwind(o: {
  /** The project's Tailwind entry CSS. Without it, `@import "tailwindcss"` and the default theme. */
  css?: string | undefined;
  /** typesail's own CSS: where the entry imports it from, and the content about to be written. */
  typesail: { path: string; content: string };
  /** Where to look for `tailwindcss` when there's no entry CSS. */
  base: string;
  /** The directory `files` paths are relative to: the manifest's. */
  relTo: string;
}): Promise<TailwindClasses & { importsTypesail: boolean }> {
  const entryDir = o.css ? path.dirname(o.css) : o.base;
  const twDir = findPackage("tailwindcss", entryDir) ?? findPackage("tailwindcss", process.cwd());
  if (!twDir) {
    throw new TypesailError(
      `can't find tailwindcss from ${entryDir}; typesail needs Tailwind CSS v4 installed`,
    );
  }
  const twPkgPath = path.join(twDir, "package.json");
  const twPkg = JSON.parse(readFileSync(twPkgPath, "utf8"));
  const lib = exportTarget(twPkg.exports?.["."], ["import", "default"]);
  const tw = (await import(pathToFileURL(path.join(twDir, lib ?? "dist/lib.mjs")).href)) as {
    __unstable__loadDesignSystem?: LoadDesignSystem;
  };
  if (typeof tw.__unstable__loadDesignSystem !== "function") {
    throw new TypesailError(`tailwindcss ${twPkg.version} has no design system API; use v4`);
  }

  const files = new Map<string, string>();
  const read = (p: string) => {
    const content = readFileSync(p, "utf8");
    files.set(p, hash(content));
    return content;
  };
  read(twPkgPath);

  const typesailPath = path.resolve(o.typesail.path);
  const typesailReal = existsSync(typesailPath) ? realpathSync(typesailPath) : typesailPath;
  const isTypesail = (p: string) =>
    p === typesailPath || (existsSync(p) && realpathSync(p) === typesailReal);
  let importsTypesail = false;
  const load = async (withTypesail: boolean) => {
    const entry = o.css
      ? read(o.css)
      : `@import "tailwindcss";\n@import ${JSON.stringify(typesailPath)};\n`;
    return tw.__unstable__loadDesignSystem!(entry, {
      base: entryDir,
      loadStylesheet: async (id, base) => {
        // Tailwind's own CSS comes from the same copy as its engine, so the two always match.
        const p =
          splitBare(id)[0] === "tailwindcss"
            ? resolveStylesheet(id, twDir)
            : resolveStylesheet(id, base);
        if (isTypesail(p)) {
          importsTypesail = true;
          return {
            path: p,
            base: path.dirname(p),
            content: withTypesail ? o.typesail.content : "",
          };
        }
        return { path: p, base: path.dirname(p), content: read(p) };
      },
      loadModule: async (id, base) => {
        const p = resolveModule(id, base);
        read(p);
        const mod = (await import(pathToFileURL(p).href)) as { default?: unknown };
        return { path: p, base: path.dirname(p), module: mod.default ?? mod };
      },
    });
  };

  const full = await load(false);
  const names = full.getClassList().map(([name]) => name);
  const css = full.candidatesToCss(names);
  const classes: Record<string, string[]> = {};
  names.forEach((name, i) => {
    const props = css[i] ? propsOf(css[i]) : [];
    if (props.length) classes[name] = props;
  });
  const typed = Object.keys(classes).sort();
  const reset = await load(true);
  const after = reset.candidatesToCss(typed);
  const removed = typed.filter((_, i) => after[i] === null);

  const rel = (p: string) => path.relative(o.relTo, p).split(path.sep).join("/");
  return {
    classes: Object.fromEntries(typed.map((k) => [k, classes[k]!])),
    removed,
    files: Object.fromEntries([...files].map(([p, h]) => [rel(p), h] as const).sort()),
    importsTypesail,
  };
}
