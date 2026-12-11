// Resolve Tailwind class combinations to type values through a project's own Tailwind, v3 or v4.
// Run from any folder; reads the project, writes nothing.
//
//   node resolve.mjs <css-entry> < combos.txt    one combination per line
//
// On v3, `--config <tailwind.config.*>` names the config when it's neither the entry's `@config`
// nor the nearest one above the entry.
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { findPackage, tailwindMajor } from "./css-lib.mjs";

/** The project's Tailwind major version, from the `tailwindcss` its entry resolves. */
export function tailwindVersion(entry) {
  const tw = findPackage("tailwindcss", path.dirname(realpathSync(path.resolve(entry))));
  return tw ? JSON.parse(readFileSync(path.join(tw, "package.json"), "utf8")).version : undefined;
}

/**
 * The loader for the project's Tailwind: `tw4.mjs` or `tw3.mjs`, by its major version. Call its
 * `prepare(classes)` with every class before resolving any: v3 builds them in one run.
 */
export async function load(entry, { config } = {}) {
  const version = tailwindVersion(entry);
  if (!version)
    throw new Error(
      `no tailwindcss installed above ${entry}; install the project's dependencies first`,
    );
  const major = tailwindMajor(version);
  if (major === 3) return (await import("./tw3.mjs")).loadTw3(entry, config);
  if (major < 3) {
    throw new Error(`tailwindcss ${version}: these scripts read Tailwind v3 and v4`);
  }
  return (await import("./tw4.mjs")).loadTw4(entry);
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--config");
  const config = at >= 0 ? args.splice(at, 2)[1] : undefined;
  const [entry] = args;
  if (!entry) throw new Error("usage: node resolve.mjs <css-entry> [--config <file>] < lines");
  const tw = await load(entry, { config });
  const combos = readFileSync(0, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  await tw.prepare(combos.flatMap((l) => l.split(/\s+/)));
  for (const line of combos) {
    const { descendants: _descendants, ...rest } = tw.resolveCombo(line.split(/\s+/));
    console.log(JSON.stringify(rest));
  }
}
