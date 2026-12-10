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
 *   variable. Where a context `keep`s a property, it falls back to what an earlier mod
 *   in the call set, then to the style's own value. For that, a mod another one can fall
 *   back to also has `typeMod<Name>`, one class that records what it set.
 * - A rich preset (`type-rich-prose`) is a `typeRich` value: a class and nothing else.
 *
 * `typesailPreset(config)` is everything those objects rely on: the `typeContext`,
 * `typeMod<Name>` and `typeRich` utilities, and global CSS in Panda's base layer for the
 * `html` default, the element rules and the rich presets. Rich selectors depend on
 * Panda's `separator` and `prefix`, so the preset's plugin writes them once Panda has
 * resolved its config.
 */
import type { Config, PandaPlugin, Preset } from "@pandacss/dev";
import type { TypesailConfig } from "./config";
import {
  resolveConfig,
  TYPE_PROPS,
  TypesailError,
  type Model,
  type PartVar,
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

/** `typeModStrong`: the utility that records what a mod set, for a later mod that keeps it. */
const appliedKey = (mod: string) =>
  `typeMod${mod.replace(/(?:^|-)([a-z0-9])/g, (_, c: string) => c.toUpperCase())}`;

/**
 * What the Panda output needs beyond the model: which properties a mod really sets, and
 * which earlier mods and which of the styles' own values a keeping mod falls back to.
 */
function plan(m: Model) {
  const all = contexts(m);
  const keptIn = (mod: string, slug: string) => (c: Resolved) =>
    c.context.get(`${mod}-${slug}`) === "initial";
  /**
   * Where a mod's variable is `keep` (`initial`): `never` set anywhere, kept in some
   * `style`, kept only in some rich `preset`, or `always` set.
   */
  const sets = (mod: string, slug: string) => {
    const kept = keptIn(mod, slug);
    if (all.every(kept)) return "never";
    if (m.styles.some(kept)) return "style";
    return all.some(kept) ? "preset" : "always";
  };
  // A mod that keeps a property in some context holds its key all the same, so Panda's
  // merge drops whatever an earlier mod in the call set there. Each mod it could drop
  // that way also writes its value to `--type-x-<mod>-<slug>`, under a key of its own,
  // and the keeping mod reads those before the style's own value. `earlier` is that list
  // for one variable, the mod declared last first, since the merged classes don't say
  // which of two earlier mods came later; `applied` is what each mod writes.
  const earlier = new Map<string, string[]>();
  const applied = new Map<string, PartVar[]>();
  for (const mod of m.mods) {
    for (const pv of m.parts.get(mod)!.vars) {
      const kept = keptIn(mod, pv.slug);
      if (all.every(kept) || !all.some(kept)) continue;
      const chain: string[] = [];
      for (const other of m.mods.toReversed()) {
        const ov = m.parts.get(other)!.vars.find((x) => x.sel === pv.sel && x.prop === pv.prop);
        if (other === mod || !ov) continue;
        // Only a mod that sets the property somewhere this one keeps it.
        const otherKept = keptIn(other, ov.slug);
        if (!all.some((c) => kept(c) && !otherKept(c))) continue;
        chain.push(m.n.v(`x-${other}-${ov.slug}`));
        const list = applied.get(other) ?? [];
        if (!list.includes(ov)) list.push(ov);
        applied.set(other, list);
      }
      earlier.set(`${mod}-${pv.slug}`, chain);
    }
  }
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
  return { sets, own, ownVar, earlier, applied, extras: [...extras.values()] };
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
  // A style replaces the mods before it, so a keeping mod after it doesn't read them.
  for (const mod of pl.applied.keys()) out[appliedKey(mod)] = "off";
  return out;
}

/**
 * What a mod's `typeMod…` class writes: with `on`, the values the mod sets in this
 * context; with `off`, nothing, which only matters under a condition that an `on` class
 * outside it doesn't have.
 */
function appliedStyle(m: Model, pl: Plan, mod: string, value: string): TypesailStyle {
  const out: TypesailStyle = {};
  for (const pv of pl.applied.get(mod)!) {
    // Under the mod's own nesting, so a pseudo-element can read it too.
    const target = pv.sel ? ((out[`&${pv.sel}`] ??= {}) as TypesailStyle) : out;
    target[m.n.v(`x-${mod}-${pv.slug}`)] =
      value === "on" ? `var(${m.n.v(`${mod}-${pv.slug}`)})` : "initial";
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
    // to an earlier mod in the call that set it, then to the style's own value on an
    // element with a style, then to the layers below.
    const own =
      sets === "style" && pl.own.has(pv.prop) && !pv.sel
        ? `var(${pl.ownVar(pv.prop)}, revert-layer)`
        : "revert-layer";
    const fallback = (pl.earlier.get(`${mod}-${pv.slug}`) ?? []).reduceRight(
      (rest, v) => `var(${v}, ${rest})`,
      own,
    );
    const target = pv.sel ? ((out[`&${pv.sel}`] ??= {}) as TypesailStyle) : out;
    target[camel(pv.prop)] = sets === "always" ? `var(${name})` : `var(${name}, ${fallback})`;
  }
  if (pl.applied.has(mod)) out[appliedKey(mod)] = "on";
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

function richCss(m: Model, naming: ClassNaming): Record<string, TypesailStyle> {
  const rich = `${naming.prefix ? `${naming.prefix}-` : ""}${m.n.cls(m.n.rich)}`;
  const classOf = (p: ResolvedPreset | "none") =>
    classSelector(`${rich}${naming.separator}${p === "none" ? "none" : p.name}`);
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
          globalCss: { ...resolved.globalCss, ...richCss(m, classNaming(resolved)) },
        } as Config;
      },
    },
  };
  return {
    name: "@klinking/typesail",
    // The style's own values and what a mod set belong to the element that has the
    // class, not its children.
    globalVars: Object.fromEntries(
      [
        m.n.v("base"),
        ...[...pl.own].map(pl.ownVar),
        ...[...pl.applied].flatMap(([mod, vars]) => vars.map((pv) => m.n.v(`x-${mod}-${pv.slug}`))),
      ].map((v) => [v, { syntax: "*", inherits: false }]),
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
        ...Object.fromEntries(
          [...pl.applied.keys()].map((mod) => [
            appliedKey(mod),
            {
              className: `${m.n.cls(m.n.mod)}-${mod}`,
              values: ["on", "off"],
              transform: (value: string) => appliedStyle(m, pl, mod, value),
            },
          ]),
        ),
      },
    },
    plugins: [plugin],
  } as Preset;
}
