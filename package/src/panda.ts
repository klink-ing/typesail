/**
 * The Panda target: `typesailPreset(config)` builds a Panda preset from a typesail
 * config when Panda loads its own config, so there's no generated file to check in.
 *
 * - Styles are text styles under the `type` prefix: `type.<use>.<step>[-<weight>]`.
 * - Elements, the `html` default and the `:root` variables are global CSS, in Panda's
 *   base layer.
 * - Each mod is its own utility, `typeModStrong: "strong"` (`type-mod_strong`), so one
 *   `css()` call can apply several. Each sets its variables and, in a `typesail`
 *   sub-layer of Panda's utilities layer, the reader for the properties it sets. That puts the reader where Tailwind's components layer
 *   puts it: above the element rules, below text styles and atomic utilities.
 * - Rich presets are values of a `typeRich` utility that emits nothing itself: its class
 *   (`type-rich_prose`) is the hook for the preset's global CSS. The class names depend
 *   on Panda's `separator` and `prefix`, so the preset's plugin writes those rules once
 *   Panda has resolved its config.
 * - The plugin also patches Panda's generated `css()` merge to follow the rules of
 *   typesail's tailwind-merge config: see `panda-merge.ts`.
 */
import type { Config, PandaPlugin, Preset } from "@pandacss/dev";
import type { TypesailConfig } from "./config";
import { mergeRules, modKey, patchCssRuntime } from "./panda-merge";
import { resolveConfig, TypesailError, type Model, type ResolvedPreset } from "./resolve";
import {
  elementRules,
  modDecls,
  readerBlocks,
  registeredVars,
  richRules,
  rootDecls,
  styleBlock,
  type Block,
  type Decls,
} from "./rules";

export { TypesailError };

/** A Panda style object: properties, and nested selectors or at-rules. */
type Style = { [key: string]: string | Style };

/** The sub-layer of Panda's `utilities` layer that holds the mod reader. */
const READER_LAYER = "typesail";

/** `font-size` → `fontSize`; custom properties stay as written. */
const camel = (prop: string) =>
  prop.startsWith("--") ? prop : prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

const toStyle = (decls: Decls): Style => Object.fromEntries(decls.map(([p, v]) => [camel(p), v]));

function blockStyle(block: Block): Style {
  const style = toStyle(block.decls);
  for (const [suffix, decls] of block.nested) style[`&${suffix}`] = toStyle(decls);
  return style;
}

/** A class name as a CSS selector: `.type-rich_prose`, `.type-rich\=prose`. */
const classSelector = (name: string) => `.${name.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`)}`;

/** `type.<use>.<step>[-<weight>]`, with the step and weight as one key. */
function textStyles(m: Model) {
  const uses: Record<string, Record<string, { value: Style }>> = {};
  for (const s of m.styles) {
    const key = s.isDefaultWeight ? String(s.step) : `${s.step}-${s.weightName}`;
    (uses[s.use] ??= {})[key] = { value: blockStyle(styleBlock(m, s)) };
  }
  return { [m.n.type]: uses };
}

function globalCss(m: Model): Record<string, Style> {
  const css: Record<string, Style> = {};
  const root = rootDecls(m);
  if (root.length) css[":root"] = toStyle(root);
  css["html"] = blockStyle(styleBlock(m, m.defaultStyle));
  for (const { selectors, decls } of elementRules(m)) css[selectors.join(", ")] = toStyle(decls);
  return css;
}

/** What `type-mod_<name>` sets: its variables, and the reader for its properties. */
function modStyle(m: Model, mod: string): Style {
  const reader: Style = {};
  for (const [suffix, decls] of readerBlocks(m, [mod])) reader[`&${suffix}`] = toStyle(decls);
  return { ...toStyle(modDecls(m, mod)), [`@layer ${READER_LAYER}`]: reader };
}

interface ClassNaming {
  prefix: string;
  separator: string;
}

function richCss(m: Model, naming: ClassNaming): Record<string, Style> {
  const rich = `${naming.prefix ? `${naming.prefix}-` : ""}${m.n.cls(m.n.rich)}`;
  const classOf = (p: ResolvedPreset | "none") =>
    classSelector(`${rich}${naming.separator}${p === "none" ? "none" : p.name}`);
  const css: Record<string, Style> = {};
  for (const p of m.presets) {
    const { scope, rules } = richRules(m, p, classOf);
    const target: Record<string, Style> = scope ? {} : css;
    for (const r of rules) target[r.selectors.join(", ")] = blockStyle(r.block);
    if (scope) css[`@scope (${scope.root}) to (${scope.limit})`] = target;
  }
  return css;
}

/** The class-name settings Panda resolved, or an error when typesail can't predict them. */
function classNaming(config: { hash?: unknown; prefix?: unknown; separator?: unknown }) {
  const hash = config.hash;
  if (
    hash === true ||
    (typeof hash === "object" && hash !== null && "className" in hash && hash.className)
  ) {
    throw new TypesailError(
      "Panda's hash option makes class names opaque, and typesail's rich presets need to know theirs (type-rich_prose); turn hash off, or set hash: { cssVar: true, className: false }",
    );
  }
  const prefix = config.prefix;
  return {
    prefix:
      (typeof prefix === "object" && prefix !== null
        ? (prefix as { className?: string }).className
        : (prefix as string | undefined)) ?? "",
    separator: (config.separator as string | undefined) ?? "_",
  };
}

/**
 * A Panda preset for a typesail config. Validates the config when Panda loads, and
 * fails the build when Panda hashes class names.
 */
export function typesailPreset(config: TypesailConfig): Preset {
  const m = resolveConfig(config, "panda");
  const plugin: PandaPlugin = {
    name: "@klinking/typesail",
    hooks: {
      "config:resolved": ({ config: resolved }) => {
        const naming = classNaming(resolved);
        if (!m.presets.length) return;
        return {
          ...resolved,
          globalCss: { ...resolved.globalCss, ...richCss(m, naming) },
        } as Config;
      },
      "codegen:prepare": ({ artifacts }) => {
        const rules = mergeRules(m);
        return artifacts.map((a) => ({
          ...a,
          files: a.files.map((f) =>
            /(^|\/)css\/css\.m?js$/.test(f.path)
              ? { ...f, code: patchCssRuntime(f.code, rules) }
              : f,
          ),
        }));
      },
    },
  };
  const scoping = typeof config.scoping === "object" ? config.scoping.mode : config.scoping;
  const rich = [
    ...m.presets.map((p) => p.name),
    ...(m.presets.length && scoping !== "off" ? ["none"] : []),
  ];
  return {
    name: "@klinking/typesail",
    globalVars: Object.fromEntries(
      registeredVars(m).map((v) => [v, { syntax: "*", inherits: false }]),
    ),
    globalCss: globalCss(m),
    theme: { extend: { textStyles: textStyles(m) } },
    utilities: {
      extend: {
        // One utility per mod, so Panda's merge keeps several in one css() call. The
        // value is the mod's name, which keeps the class type-mod_<name>.
        ...Object.fromEntries(
          m.mods.map((mod) => [
            modKey(m, mod),
            {
              className: m.n.cls(m.n.mod),
              values: [mod],
              transform: (value: string) => (value === mod ? modStyle(m, mod) : {}),
            },
          ]),
        ),
        typeRich: {
          className: m.n.cls(m.n.rich),
          values: rich,
          // The class alone is the hook for the preset's global CSS.
          transform: () => ({}),
        },
      },
    },
    plugins: [plugin],
  } as Preset;
}
