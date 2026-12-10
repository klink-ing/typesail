// Resolve Tailwind class combinations to type values through a project's own Tailwind.
// Run from any folder; reads the project, writes nothing.
//
//   node resolve.mjs <css-entry> < combos.txt              one combination per line
//   node resolve.mjs <css-entry> --theme                   the theme's type tokens
//   node resolve.mjs <css-entry> --custom                  plain-CSS classes that set type properties
//   node resolve.mjs <css-entry> --rich < containers.txt   rich-text containers (`prose prose-lg`), descendants in px
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { findPackage, richPx } from "./css-lib.mjs";

/** The project's Tailwind major version, from the `tailwindcss` its entry resolves. */
export function tailwindVersion(entry) {
  const tw = findPackage("tailwindcss", path.dirname(realpathSync(path.resolve(entry))));
  return tw ? JSON.parse(readFileSync(path.join(tw, "package.json"), "utf8")).version : undefined;
}

export async function load(entry) {
  const version = tailwindVersion(entry);
  if (!version)
    throw new Error(
      `no tailwindcss installed above ${entry}; install the project's dependencies first`,
    );
  if (Number(version.split(".")[0]) < 4) {
    throw new Error(`tailwindcss ${version}: these scripts read Tailwind v4 only`);
  }
  return (await import("./tw4.mjs")).loadTw4(entry);
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [entry, mode] = process.argv.slice(2);
  if (!entry)
    throw new Error("usage: node resolve.mjs <css-entry> [--theme|--custom|--rich] < lines");
  const tw = await load(entry);
  const lines = () =>
    readFileSync(0, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  if (mode === "--theme") {
    for (const t of tw.themeTokens()) console.log(JSON.stringify(t));
  } else if (mode === "--custom") {
    for (const c of tw.customClasses()) console.log(JSON.stringify(c));
  } else {
    for (const line of lines()) {
      const r = tw.resolveCombo(line.split(/\s+/));
      if (mode === "--rich") {
        console.log(
          JSON.stringify({ container: line, base: r.resolved.base, descendants: richPx(r) }),
        );
      } else {
        const { descendants: _descendants, ...rest } = r;
        console.log(JSON.stringify(rest));
      }
    }
  }
}
