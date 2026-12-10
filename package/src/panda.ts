/**
 * The Panda target. Panda merges style objects by key, in call order, so this target
 * hands every typesail name to `css()` as plain properties and lets that merge decide:
 * whatever comes later in the call wins, as with any other Panda property.
 *
 * `typesailStyles(config)` is the map from name to style object, for whatever lowers the
 * names (bearbones' shorthand plugin):
 *
 * - A style (`type-body-300`) is its type properties, every other property some style
 *   sets (`revert-layer` where this one doesn't, so one style fully replaces another),
 *   and `typeContext`, one class that carries the style's element and mod variables.
 * - A mod (`type-mod-strong`) is the properties it sets, each reading its context
 *   variable. Where a context `keep`s a property, it falls back to the style's own value.
 * - A rich preset (`type-rich-prose`) is a `typeRich` value: a class and nothing else.
 *
 * `typesailPreset(config)` is everything those objects rely on: the `typeContext` and
 * `typeRich` utilities, and global CSS in Panda's base layer for the `html` default, the
 * element rules and the rich presets. Rich selectors depend on Panda's `separator` and
 * `prefix`, so the preset's plugin writes them once Panda has resolved its config.
 */
import type { Config, PandaPlugin, Preset } from "@pandacss/dev";
import type { TypesailConfig } from "./config";
import {
  resolveConfig,
  TYPE_PROPS,
  TypesailError,
  type Model,
  type Resolved,
  type ResolvedPreset,
  type ResolvedStyle,
} from "./resolve";
import { elementRules, richRules, rootDecls, styleBlock, type Block, type Decls } from "./rules";

export { TypesailError };

/** A Panda style object: properties, and nested selectors or at-rules. */
export type TypesailStyle = { [key: string]: string | TypesailStyle };

const CSS_WIDE = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

/** The type properties Panda has a token category for. */
const TOKEN_PROPS = new Set([
  "font-family",
  "font-size",
  "line-height",
  "letter-spacing",
  "font-weight",
]);

/**
 * A keyword Panda can't read as a token. preset-panda has a line-height token named
 * `normal` (1.5), and Panda resolves a matching name even inside its `[…]` escape. Token
 * names are case-sensitive and CSS keywords aren't, so `Normal` reaches the CSS as written.
 */
const raw = (prop: string, value: string) =>
  TOKEN_PROPS.has(prop) && /^[a-z][\w-]*$/.test(value) && !CSS_WIDE.has(value)
    ? value[0]!.toUpperCase() + value.slice(1)
    : value;

/** `font-size` → `fontSize`; custom properties stay as written. */
const camel = (prop: string) =>
  prop.startsWith("--") ? prop : prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

const entry = (prop: string, value: string): [string, string] =>
  prop.startsWith("--") ? [prop, value] : [camel(prop), raw(prop, value)];

const toStyle = (decls: Decls): TypesailStyle =>
  Object.fromEntries(decls.map(([p, v]) => entry(p, v)));

function blockStyle(block: Block): TypesailStyle {
  const style = toStyle(block.decls);
  for (const [suffix, decls] of block.nested) style[`&${suffix}`] = toStyle(decls);
  return style;
}

/** A class name as a CSS selector: `.type-rich_prose`, `.type-rich\=prose`. */
const classSelector = (name: string) => `.${name.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`)}`;

/** Every context that writes element and mod variables. */
const contexts = (m: Model): Resolved[] => [
  ...m.styles,
  ...m.presets.flatMap((p) => [p.container, ...p.headings.map(([, h]) => h)]),
];

/** `body-300`, `title-400-bold`: a style without the type prefix. */
const refOf = (m: Model, s: ResolvedStyle) => s.className.slice(m.n.type.length + 1);

/**
 * What the Panda output needs beyond the model: which properties a mod really sets, and
 * which of the styles' own values a keeping mod falls back to.
 */
function plan(m: Model) {
  const all = contexts(m);
  /**
   * Where a mod's variable is `keep` (`initial`): `never` set anywhere, kept in some
   * `style`, kept only in some rich `preset`, or `always` set.
   */
  const sets = (mod: string, slug: string) => {
    const kept = (c: Resolved) => c.context.get(`${mod}-${slug}`) === "initial";
    if (all.every(kept)) return "never";
    if (m.styles.some(kept)) return "style";
    return all.some(kept) ? "preset" : "always";
  };
  // The style's own values a mod can fall back to, as `--type-base-<prop>`. The size
  // already has one: `--type-base`.
  const own = new Set<string>();
  for (const mod of m.mods) {
    for (const pv of m.parts.get(mod)!.vars) {
      if (!pv.sel && m.shared.includes(pv.prop) && sets(mod, pv.slug) === "style") {
        own.add(pv.prop);
      }
    }
  }
  const ownVar = (prop: string) => m.n.v(prop === "font-size" ? "base" : `base-${prop}`);
  // Every property some style sets besides the type properties, so each style can set
  // them all and replace another style completely.
  const extras = new Map<string, { sel: string; prop: string }>();
  for (const s of m.styles) {
    for (const d of s.own) {
      if (!d.sel && TYPE_PROPS.includes(d.prop)) continue;
      extras.set(`${d.sel} ${d.prop}`, { sel: d.sel, prop: d.prop });
    }
  }
  return { sets, own, ownVar, extras: [...extras.values()] };
}

type Plan = ReturnType<typeof plan>;

/** The `typeContext` class of a style: its size, element and mod variables, and own values. */
function contextStyle(m: Model, pl: Plan, s: ResolvedStyle): TypesailStyle {
  const style: TypesailStyle = { [m.n.v("base")]: s.size };
  for (const key of m.perStyle) style[m.n.v(key)] = s.context.get(key)!;
  for (const prop of pl.own) {
    if (prop === "font-size") continue;
    const d = s.own.find((x) => !x.sel && x.prop === prop);
    if (d) style[pl.ownVar(prop)] = d.value;
  }
  return style;
}

/**
 * A style as properties: `typeContext`, the type properties, then everything else any
 * style sets, in one order for every style.
 */
function styleObject(m: Model, pl: Plan, s: ResolvedStyle): TypesailStyle {
  const out: TypesailStyle = { typeContext: refOf(m, s) };
  const value = (sel: string, prop: string) =>
    s.own.find((d) => d.sel === sel && d.prop === prop)?.value;
  for (const prop of TYPE_PROPS) out[camel(prop)] = raw(prop, value("", prop)!);
  for (const { sel, prop } of pl.extras) {
    const target = sel ? ((out[`&${sel}`] ??= {}) as TypesailStyle) : out;
    const [k, v] = entry(prop, value(sel, prop) ?? "revert-layer");
    target[k] = v;
  }
  return out;
}

/** A mod as properties, each reading the context's variable for it. */
function modObject(m: Model, pl: Plan, mod: string): TypesailStyle {
  const out: TypesailStyle = {};
  for (const pv of m.parts.get(mod)!.vars) {
    const sets = pl.sets(mod, pv.slug);
    // Kept in every context: the mod never sets it, so it doesn't take the key either.
    if (sets === "never") continue;
    const name = m.n.v(`${mod}-${pv.slug}`);
    // Where a context keeps the property, the mod still holds its key, and falls back:
    // to the style's own value on an element with a style, to the layers below elsewhere.
    const fallback =
      sets === "style" && pl.own.has(pv.prop) && !pv.sel
        ? `var(${pl.ownVar(pv.prop)}, revert-layer)`
        : "revert-layer";
    const target = pv.sel ? ((out[`&${pv.sel}`] ??= {}) as TypesailStyle) : out;
    target[camel(pv.prop)] = sets === "always" ? `var(${name})` : `var(${name}, ${fallback})`;
  }
  return out;
}

const richNames = (m: Model) => {
  const scoping = typeof m.cfg.scoping === "object" ? m.cfg.scoping.mode : m.cfg.scoping;
  return [
    ...m.presets.map((p) => p.name),
    ...(m.presets.length && scoping !== "off" ? ["none"] : []),
  ];
};

function styleMap(m: Model, pl: Plan): Record<string, TypesailStyle> {
  const { n } = m;
  const map: Record<string, TypesailStyle> = {};
  for (const s of m.styles) map[s.className] = styleObject(m, pl, s);
  for (const mod of m.mods) map[`${n.cls(n.mod)}-${mod}`] = modObject(m, pl, mod);
  for (const name of richNames(m)) {
    map[name === "default" ? n.cls(n.rich) : `${n.cls(n.rich)}-${name}`] = { typeRich: name };
  }
  return map;
}

function globalCss(m: Model): Record<string, TypesailStyle> {
  const css: Record<string, TypesailStyle> = {};
  const root = rootDecls(m);
  if (root.length) css[":root"] = toStyle(root);
  css["html"] = blockStyle(styleBlock(m, m.defaultStyle, false));
  for (const { selectors, decls } of elementRules(m)) css[selectors.join(", ")] = toStyle(decls);
  return css;
}

interface ClassNaming {
  prefix: string;
  separator: string;
}

/** The class Panda gives a rich preset or the boundary: `type-rich_prose`, `pd-type-rich=prose`. */
const richClass = (m: Model, naming: ClassNaming, name: string) =>
  `${naming.prefix ? `${naming.prefix}-` : ""}${m.n.cls(m.n.rich)}${naming.separator}${name}`;

function richCss(m: Model, naming: ClassNaming): Record<string, TypesailStyle> {
  const classOf = (p: ResolvedPreset | "none") =>
    classSelector(richClass(m, naming, p === "none" ? "none" : p.name));
  const css: Record<string, TypesailStyle> = {};
  for (const p of m.presets) {
    const { scope, rules } = richRules(m, p, classOf, false);
    const target: Record<string, TypesailStyle> = scope ? {} : css;
    for (const r of rules) target[r.selectors.join(", ")] = blockStyle(r.block);
    if (scope) css[`@scope (${scope.root}) to (${scope.limit})`] = target;
  }
  return css;
}

/** The class-name settings Panda resolved, or an error when typesail can't predict them. */
function classNaming(
  m: Model,
  config: { hash?: unknown; prefix?: unknown; separator?: unknown },
): ClassNaming {
  const prefix = config.prefix;
  const naming = {
    prefix:
      (typeof prefix === "object" && prefix !== null
        ? (prefix as { className?: string }).className
        : (prefix as string | undefined)) ?? "",
    separator: (config.separator as string | undefined) ?? "_",
  };
  const hash = config.hash;
  if (
    hash === true ||
    (typeof hash === "object" && hash !== null && "className" in hash && hash.className)
  ) {
    throw new TypesailError(
      `Panda's hash option makes class names opaque, and typesail's rich presets need to know theirs (${richClass(m, naming, m.presets[0]!.name)}); turn hash off, or set hash: { cssVar: true, className: false }`,
    );
  }
  return naming;
}

/**
 * Every typesail name as the style object `css()` takes: `type-body-300`,
 * `type-mod-strong`, `type-rich-prose`. Panda only generates CSS for style objects it
 * can read at the call site, so these are for a build step that writes them there, not
 * for spreading at runtime.
 */
export function typesailStyles(config: TypesailConfig): Record<string, TypesailStyle> {
  const m = resolveConfig(config, "panda");
  return styleMap(m, plan(m));
}

/**
 * A Panda preset for a typesail config. Validates the config when Panda loads. With rich
 * presets, fails the build when Panda hashes class names.
 */
export function typesailPreset(config: TypesailConfig): Preset {
  const m = resolveConfig(config, "panda");
  const pl = plan(m);
  const byRef = new Map(m.styles.map((s) => [refOf(m, s), s]));
  const plugin: PandaPlugin = {
    name: "@klinking/typesail",
    hooks: {
      "config:resolved": ({ config: resolved }) => {
        if (!m.presets.length) return;
        return {
          ...resolved,
          globalCss: { ...resolved.globalCss, ...richCss(m, classNaming(m, resolved)) },
        } as Config;
      },
    },
  };
  return {
    name: "@klinking/typesail",
    // The style's own values belong to the element that has the style, not its children.
    globalVars: Object.fromEntries(
      [m.n.v("base"), ...[...pl.own].map(pl.ownVar)].map((v) => [
        v,
        { syntax: "*", inherits: false },
      ]),
    ),
    globalCss: globalCss(m),
    utilities: {
      extend: {
        typeContext: {
          className: m.n.type,
          values: [...byRef.keys()],
          transform: (ref: string) => {
            const s = byRef.get(ref);
            return s ? contextStyle(m, pl, s) : {};
          },
        },
        typeRich: {
          className: m.n.cls(m.n.rich),
          values: richNames(m),
          // The class alone is the hook for the preset's global CSS.
          transform: () => ({}),
        },
      },
    },
    plugins: [plugin],
  } as Preset;
}
