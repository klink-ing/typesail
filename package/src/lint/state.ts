/**
 * Reads `settings.typesail` and the manifest it points to, once per manifest version, and
 * derives what the rules look up: which classes are styles, which properties typesail
 * owns, and what to suggest instead.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { WEIGHTS } from "../config";
import { LINT_PROPS, MANIFEST_FORMAT, type Manifest } from "../manifest";

export const DEFAULT_ATTRIBUTES = ["class", "classlist", "*classname"];
export const DEFAULT_CALLEES = ["cn", "cx", "clsx", "twMerge", "twJoin", "cva", "tv"];
export const DEFAULT_VARIABLES = ["*class*"];

/** A name test from patterns where `*` matches any run of characters, ignoring case. */
export type Matcher = (name: string) => boolean;
export function matcher(patterns: string[]): Matcher {
  const res = patterns.map(
    (p) =>
      new RegExp(
        `^${p
          .split("*")
          .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*")}$`,
        "i",
      ),
  );
  return (name) => res.some((r) => r.test(name));
}

export interface State {
  manifestPath: string;
  manifest: Manifest;
  attributes: Matcher;
  callees: Matcher;
  variables: Matcher;
  styles: Set<string>;
  rich: Set<string>;
  boundaries: Set<string>;
  removed: Set<string>;
  table: Record<string, string[]>;
  /** The theme's `--leading-*` names, when the manifest records them. */
  leading: Set<string> | undefined;
  /** By property: the tags and classes (`<em>`, `type-mod-em`) of elements and mods that set it. */
  setters: Map<string, string[]>;
  /** By tag or class from `setters`: every type property it sets. */
  setterProps: Map<string, Set<string>>;
  /** Whether any element or mod sets a decoration property, which turns on that group. */
  ownsDecoration: boolean;
  /** The class prefix (`prefix.type`), read off the style names: `type` in `type-body-300`. */
  prefix: string;
  /** The style classes the rich presets give each heading level, for messages. */
  headings: Record<string, string[]>;
  /** Example classes for messages. */
  exampleStyle: string;
  exampleWeight: string | undefined;
}

const loaded = new Map<string, { stamp: string; manifest: Manifest }>();
const states = new Map<string, State>();

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Warns once per manifest version when the Tailwind CSS it was generated from changed. */
function checkFresh(file: string, m: Manifest) {
  const changed = Object.entries(m.tailwind?.files ?? {})
    .filter(([rel, h]) => {
      const p = path.resolve(path.dirname(file), rel);
      return !existsSync(p) || hash(readFileSync(p, "utf8")) !== h;
    })
    .map(([rel]) => rel);
  if (changed.length) {
    console.warn(
      `typesail: ${changed.join(", ")} changed since typesail generate wrote ${path.basename(file)}; run typesail generate so the lint sees the current Tailwind classes.`,
    );
  }
}

function readManifest(file: string): Manifest {
  if (!existsSync(file)) {
    throw new Error(
      `typesail: no manifest at ${file}; run typesail generate, or fix settings.typesail.manifest`,
    );
  }
  const st = statSync(file);
  const stamp = `${st.mtimeMs}:${st.size}`;
  const hit = loaded.get(file);
  if (hit?.stamp === stamp) return hit.manifest;
  const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
  if (manifest.format !== MANIFEST_FORMAT) {
    throw new Error(
      `typesail: ${file} has manifest format ${manifest.format ?? "none"}, and this lint reads format ${MANIFEST_FORMAT}; run typesail generate with the installed version`,
    );
  }
  checkFresh(file, manifest);
  loaded.set(file, { stamp, manifest });
  return manifest;
}

function list(v: unknown, key: string, dflt: string[]): string[] {
  if (v === undefined) return dflt;
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) {
    throw new Error(`typesail: settings.typesail.${key} must be a list of names`);
  }
  return v as string[];
}

/** The leading element name of a tag selector: `code:not(pre *)` → `code`. */
const tagName = (sel: string) => /^[a-zA-Z][a-zA-Z0-9-]*/.exec(sel.trim())?.[0].toLowerCase();

function derive(manifestPath: string, manifest: Manifest, s: Record<string, unknown>): State {
  const setters = new Map<string, string[]>();
  const setterProps = new Map<string, Set<string>>();
  const add = (labels: string[], properties: string[]) => {
    // `&:hover text-decoration-color` sets text-decoration-color.
    const props = properties.map((p) => p.replace(/^&\S*\s+/, "")).filter((p) => LINT_PROPS.has(p));
    for (const l of labels) {
      for (const p of props) {
        const list = setters.get(p) ?? [];
        if (!list.includes(l)) list.push(l);
        setters.set(p, list);
        setterProps.set(l, (setterProps.get(l) ?? new Set()).add(p));
      }
    }
  };
  for (const e of manifest.elements) {
    const labels = [
      ...new Set(
        e.tags
          .map(tagName)
          .filter(Boolean)
          .map((t) => `<${t}>`),
      ),
    ];
    if (e.class) labels.push(e.class);
    add(labels, e.properties);
  }
  for (const m of manifest.mods) add([m.class], m.properties);
  const weightSuffix = new RegExp(`-(${WEIGHTS.join("|")})$`);
  // `prefix.type` is letters and digits, so it ends at a style name's first hyphen.
  const prefix = manifest.styles[0]?.split("-")[0] ?? "type";
  return {
    manifestPath,
    manifest,
    attributes: matcher(list(s["attributes"], "attributes", DEFAULT_ATTRIBUTES)),
    callees: matcher(list(s["callees"], "callees", DEFAULT_CALLEES)),
    variables: matcher(list(s["variables"], "variables", DEFAULT_VARIABLES)),
    styles: new Set(manifest.styles),
    rich: new Set(manifest.rich),
    boundaries: new Set(manifest.boundaries),
    removed: new Set(manifest.tailwind?.removed ?? []),
    table: manifest.tailwind?.classes ?? {},
    leading: manifest.tailwind?.leading && new Set(manifest.tailwind.leading),
    setters,
    setterProps,
    ownsDecoration: [...setters.keys()].some(
      (p) => p.startsWith("text-decoration") || p === "text-underline-offset",
    ),
    prefix,
    headings: manifest.headings ?? {},
    exampleStyle:
      manifest.styles.find((c) => !weightSuffix.test(c)) ?? manifest.styles[0] ?? `${prefix}-*`,
    exampleWeight: manifest.styles.find((c) => weightSuffix.test(c)),
  };
}

/** The state for a file, from its settings. Throws a readable error when settings are wrong. */
export function stateFor(settings: Readonly<Record<string, unknown>>, cwd: string): State {
  const s = settings["typesail"] as Record<string, unknown> | undefined;
  if (!s || typeof s["manifest"] !== "string") {
    throw new Error(
      "typesail: set settings.typesail.manifest to the path of typography.classes.json",
    );
  }
  const file = path.resolve(cwd, s["manifest"]);
  const manifest = readManifest(file);
  const key = `${file}\0${JSON.stringify([s["attributes"], s["callees"], s["variables"]])}`;
  const hit = states.get(key);
  if (hit?.manifest === manifest) return hit;
  const state = derive(file, manifest, s);
  states.set(key, state);
  return state;
}
