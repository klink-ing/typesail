/**
 * The typography preset: resolves a config into every target the CSS needs (style
 * classes, the html default, rich presets and their headings), each with its own
 * declarations and its element and mod context values.
 */
import {
  WEIGHTS,
  base,
  fluidArgs,
  isFluid,
  keep,
  type ElementName,
  type Face,
  type Faces,
  type FluidRange,
  type Keep,
  type RichKeys,
  type TypesailConfig,
  type WeightName,
} from "./config";
import {
  Snippets,
  TypesailError,
  block,
  nodeForm,
  emptyLayer,
  entryKey,
  flatten,
  isBlock,
  kebab,
  mergeLayer,
  slug,
  type Layer,
  type PartV,
  type Val,
} from "./nodes";

export { TypesailError };

const DEFAULT_WEIGHT_NUMBERS: Record<WeightName, number> = {
  thin: 100,
  xlight: 200,
  light: 300,
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  xbold: 800,
  black: 900,
};

export const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

/** The type properties every style class sets, so mods reach them through variables. */
export const TYPE_PROPS = [
  "font-family",
  "font-size",
  "line-height",
  "letter-spacing",
  "font-weight",
  "font-variation-settings",
  "font-style",
  "text-transform",
];

/**
 * Names that would collide with typesail's own variables: `--type-base`, Tailwind's
 * `--type-m-*` and `--type-x-*`, Panda's `--type-base-*`.
 */
const RESERVED_PARTS = new Set<string>(["base", "m", "x"]);

/** Every top-level key. `satisfies` keeps the list in step with TypesailConfig. */
const TOP_KEYS = Object.keys({
  faces: 0,
  default: 0,
  fluid: 0,
  scoping: 0,
  prefix: 0,
  elements: 0,
  mods: 0,
  snippets: 0,
  rich: 0,
  roles: 0,
  legacy: 0,
  tailwind: 0,
} satisfies Record<keyof TypesailConfig, 0>);
const FACE_PROPS = ["fontFamily", "fontWeight", "fontVariationSettings"];

/** The tags each built-in element styles unless its `tags` say otherwise. */
export const BUILTIN_TAGS: Record<ElementName, string[]> = {
  strong: ["b", "strong"],
  em: ["i", "em"],
  link: ["a"],
  code: ["code:not(pre *)", "kbd:not(pre *)", "samp:not(pre *)"],
  small: ["small"],
  mark: ["mark"],
  u: ["u"],
};

/**
 * Tailwind v4's theme namespaces (tailwindcss.com/docs/theme, and `text-shadow` from the
 * default theme). Variables under them would replace theme values.
 */
const TAILWIND_NAMESPACES = new Set([
  "color",
  "font",
  "text",
  "font-weight",
  "tracking",
  "leading",
  "tab-size",
  "breakpoint",
  "container",
  "spacing",
  "radius",
  "shadow",
  "inset-shadow",
  "drop-shadow",
  "text-shadow",
  "blur",
  "perspective",
  "zoom",
  "aspect",
  "ease",
  "animate",
]);

/**
 * Panda's token variable namespaces (`--fonts-*`, `--font-sizes-*` …), one per token
 * category. Variables under them would replace token values.
 */
const PANDA_NAMESPACES = new Set([
  "colors",
  "gradients",
  "sizes",
  "spacing",
  "fonts",
  "font-sizes",
  "font-weights",
  "letter-spacings",
  "line-heights",
  "radii",
  "borders",
  "border-widths",
  "durations",
  "easings",
  "animations",
  "blurs",
  "shadows",
  "assets",
  "z-index",
  "opacity",
  "aspect-ratios",
  "cursor",
  "breakpoints",
]);

/** Which CSS framework the output is for. */
export type Target = "tailwind" | "panda";

/** The configurable prefixes, and helpers built on them. */
export interface Names {
  type: string;
  mod: string;
  rich: string;
  var: string;
  cls: (rest: string) => string;
  v: (rest: string) => string;
}

export function names(cfg: TypesailConfig, target: Target = "tailwind"): Names {
  const type = cfg.prefix?.type ?? "type";
  const mod = cfg.prefix?.mod ?? "mod";
  const rich = cfg.prefix?.rich ?? "rich";
  for (const [k, val] of Object.entries({ type, mod, rich })) {
    if (!/^[a-z][a-z0-9]*$/.test(val)) {
      throw new TypesailError(`prefix.${k} "${val}" must be lowercase letters and digits`);
    }
  }
  const vars = cfg.prefix?.var ?? type;
  const key = cfg.prefix?.var === undefined ? "type" : "var";
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(vars)) {
    throw new TypesailError(`prefix.var "${vars}" must be kebab-case`);
  }
  if ((target === "panda" ? PANDA_NAMESPACES : TAILWIND_NAMESPACES).has(vars)) {
    const where = target === "panda" ? "Panda's" : "Tailwind's";
    const what = target === "panda" ? "token" : "theme";
    throw new TypesailError(
      `prefix.${key} "${vars}" puts variables like --${vars}-base in ${where} --${vars}-* ${what} namespace, where they'd replace ${what} values; set prefix.var to something else`,
    );
  }
  return {
    type,
    mod,
    rich,
    var: vars,
    cls: (r) => `${type}-${r}`,
    v: (r) => `--${vars}-${r}`,
  };
}

export interface ResolvedFace {
  weight: number;
  family?: string;
  variation?: string;
}

/** A context variable of an element or mod: `--type-<part>-<slug>`. */
export interface PartVar {
  slug: string;
  /** "" or a nesting suffix like ":hover". */
  sel: string;
  /** The CSS property it feeds. */
  prop: string;
  /** The config key it comes from. */
  camel: string;
}

/** Declared under top-level `elements` (styles tags) or `mods` (class only). */
export type PartKind = "element" | "mod";

/** The top-level config key a part is declared under. */
const keyOf = (kind: PartKind) => (kind === "element" ? "elements" : "mods");

export interface PartInfo {
  name: string;
  kind: PartKind;
  vars: PartVar[];
  hasFace: boolean;
  /** The selectors an element styles. */
  tags: string[];
  /** Whether it makes a `type-mod-*` class. */
  hasMod: boolean;
  /** The top-level version, which fixes the property set. */
  root: PartV;
}

/**
 * An element or mod value: its `face`, or one style entry (`sel` is "" or a nesting
 * suffix, `prop` camelCase), with the config node or snippet that set it.
 */
export type PartValue = {
  part: string;
  /** `elements.code` for a top-level value; else `roles.title.sizes.400`, `snippets.display` … */
  from: string;
  /**
   * What a target renders the value through, where that differs from the top level: the
   * fluid range of a `fluid()` without its own, or how a face's weight name renders. `from`
   * is the key that set it: `roles.stat.fluid`, `roles.title.faces.black`.
   */
  via?: { range: string; from: string } | { face: ResolvedFace; from: string };
} & ({ face: WeightName | Keep } | { sel: string; prop: string; value: Val });

/** A face a node set explicitly, and the node or snippet that set it. */
interface SetFace {
  face: WeightName;
  from: string;
}

/** A part version's values. `face` replaces the version's own, as for `<strong>`. */
function valuesOf(name: string, v: PartV, face?: PartValue): PartValue[] {
  const out: PartValue[] = [];
  if (face) out.push(face);
  else if (v.face !== undefined) out.push({ part: name, face: v.face, from: v.from["face"]! });
  for (const e of flatten(v.style)) {
    out.push({ part: name, sel: e.sel, prop: e.prop, value: e.value, from: v.from[entryKey(e)]! });
  }
  return out;
}

/** A declaration: `sel` is "" or a nesting suffix. */
export interface Decl {
  sel: string;
  prop: string;
  value: string;
}

/** Anything the CSS writes a full style for: a style class, a preset or a preset heading. */
export interface Resolved {
  label: string;
  faceName: WeightName;
  face: ResolvedFace;
  /** `<strong>`'s face here, when strong sets `face` at the top level. */
  strongName?: WeightName | undefined;
  strong?: ResolvedFace | undefined;
  size: string;
  leading: string;
  tracking: string;
  /** The target's own declarations, kebab-case. */
  own: Decl[];
  /** Context values by variable suffix (`code-font-size`), `initial` for `keep`. */
  context: Map<string, string>;
  /**
   * The element and mod values in effect, as configured, with where each came from.
   * `<strong>`'s face is the top-level one unless a node set it explicitly; a `plain`
   * preset resets strong and em on top of these.
   */
  parts: PartValue[];
}

export interface ResolvedStyle extends Resolved {
  className: string;
  role: string;
  step: number;
  weightName: WeightName;
  isDefaultWeight: boolean;
}

export interface ResolvedPreset {
  name: string;
  className: string;
  blockSpacing: string;
  plain: boolean;
  baseRef: string;
  headingRefs: [string, string][];
  container: Resolved;
  headings: [string, Resolved][];
  /** Block selectors and their declarations, from the preset's `blocks`. */
  blocks: [string, Decl[]][];
}

export interface Model {
  cfg: TypesailConfig;
  target: Target;
  n: Names;
  styles: ResolvedStyle[];
  defaultStyle: ResolvedStyle;
  presets: ResolvedPreset[];
  /** Elements, then mods, as declared. */
  parts: Map<string, PartInfo>;
  /** The top-level element and mod values, which roles differ from. */
  globals: PartValue[];
  /** Names with a `type-mod-*` class, in precedence order: later wins. */
  mods: string[];
  /** Properties style classes read through `--type-m-*`, kebab-case. */
  shared: string[];
  /** Context variables every style writes; the rest go on `:root` once. */
  perStyle: Set<string>;
  rootVars: Map<string, string>;
  warnings: string[];
}

const rank = (w: WeightName) => WEIGHTS.indexOf(w);
const isWeight = (w: unknown): w is WeightName => WEIGHTS.includes(w as WeightName);

function resolveFace(name: WeightName, faces: Faces): ResolvedFace {
  const norm = (f: Face | undefined): Partial<ResolvedFace> =>
    f === undefined ? {} : typeof f === "number" ? { weight: f } : f;
  return { weight: DEFAULT_WEIGHT_NUMBERS[name], ...norm(faces[name]) };
}

const sameFace = (a: ResolvedFace, b: ResolvedFace) =>
  a.weight === b.weight && a.family === b.family && a.variation === b.variation;

/** CSS text with each `base` written as the nearest style's size variable. */
export const withBaseVar = (n: Names, text: string) =>
  text.replaceAll(base, `var(${n.v("base")}, 1em)`);

/** Keywords a custom property captures for itself, so they can't reach the real property. */
const CSS_WIDE = new Set(["inherit", "initial", "unset", "revert", "revert-layer"]);

/** Element and mod values travel in variables, where CSS-wide keywords don't work. */
function checkVarValue(e: { sel: string; prop: string; value: Val }, where: string) {
  if (typeof e.value !== "string" || !CSS_WIDE.has(e.value.trim().toLowerCase())) return;
  const hint =
    e.prop === "color" && e.value.trim() === "inherit"
      ? "; use currentColor for the surrounding text's color"
      : e.prop === "fontSize" && e.value.trim() === "inherit"
        ? "; use 1em for the surrounding text's size"
        : "";
  throw new TypesailError(
    `${where}: ${e.sel ? `"&${e.sel}" ` : ""}${e.prop} "${e.value}" would apply to the variable that carries it, not to ${kebab(e.prop)}; use \`keep\` for the browser's own style${hint}`,
  );
}

/** A fluid range, checked where it's defined, used or not. `at` starts the message. */
function checkRange(r: FluidRange, at: string) {
  if (!isBlock(r)) throw new TypesailError(`${at} must be { from, to, unit? }`);
  if (typeof r.from !== "number" || typeof r.to !== "number" || !(r.from < r.to)) {
    throw new TypesailError(`${at} from ${String(r.from)} must be below to ${String(r.to)}`);
  }
  if (r.unit !== undefined && r.unit !== "vw" && r.unit !== "cqi") {
    throw new TypesailError(`${at} unit "${String(r.unit)}" must be vw or cqi`);
  }
}

class Resolver {
  n: Names;
  snippets: Snippets;
  warnings: string[] = [];
  parts = new Map<string, PartInfo>();
  root: Layer;
  /** The top-level strong face, which `<strong>` auto-raises from; unset without `face`. */
  rootStrong: WeightName | undefined;

  constructor(
    public cfg: TypesailConfig,
    target: Target,
  ) {
    // Plain JavaScript configs skip type checking; a misspelled or old key would
    // otherwise generate nothing without a word.
    for (const k of Object.keys(cfg)) {
      if (!TOP_KEYS.includes(k)) {
        throw new TypesailError(
          `config: unknown key "${k}"; the top-level keys are ${TOP_KEYS.join(", ")}`,
        );
      }
    }
    this.n = names(cfg, target);
    for (const [name, r] of Object.entries(cfg.fluid ?? {})) checkRange(r, `fluid.${name}:`);
    this.snippets = new Snippets(cfg.snippets as Record<string, unknown> | undefined);
    this.snippets.checkAll();
    // `tailwind` configures the Tailwind target only.
    if (target === "tailwind") this.checkThemeReset();
    this.root = this.rootLayer();
    const strong = this.parts.get("strong");
    if (strong?.hasFace) {
      if (!isWeight(strong.root.face)) {
        throw new TypesailError(`${keyOf(strong.kind)}.strong.face must be a weight name`);
      }
      this.rootStrong = strong.root.face;
    }
  }

  /** The top-level elements and mods: only these exist, and they fix the property sets. */
  private rootLayer(): Layer {
    const layer = emptyLayer();
    for (const [key, kind] of [
      ["elements", "element"],
      ["mods", "mod"],
    ] as const) {
      const group = this.cfg[key] ?? {};
      if (!isBlock(group)) throw new TypesailError(`${key} must be an object`);
      for (const [name, raw] of Object.entries(group)) {
        if (raw === undefined) continue;
        const where = `${key}.${name}`;
        if (
          !/^[a-z][a-z0-9-]*$/.test(name) ||
          RESERVED_PARTS.has(name) ||
          /^(base|m|x)-/.test(name)
        ) {
          throw new TypesailError(
            `${where}: names are kebab-case, can't be base, m or x, and can't start with base-, m- or x-`,
          );
        }
        const other = this.parts.get(name);
        if (other) {
          throw new TypesailError(
            `${where}: "${name}" is already in elements; a name goes in one of them`,
          );
        }
        const part = this.snippets.part(raw, kind, where);
        (kind === "element" ? layer.elements : layer.mods)[name] = part;
        this.parts.set(name, this.partInfo(name, kind, part));
      }
    }
    // Each HTML element belongs to one config element.
    const owner = new Map<string, string>();
    for (const info of this.parts.values()) {
      for (const sel of info.tags) {
        const el = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(sel.trim())?.[0].toLowerCase();
        if (!el) continue;
        const prev = owner.get(el);
        if (prev !== undefined && prev !== info.name) {
          throw new TypesailError(
            `elements.${info.name}: <${el}> is also in elements.${prev}'s tags; remove it from one of them`,
          );
        }
        owner.set(el, info.name);
      }
    }
    return layer;
  }

  private partInfo(name: string, kind: PartKind, root: PartV): PartInfo {
    const where = `${keyOf(kind)}.${name}`;
    const entries = flatten(root.style);
    const hasFace = root.face !== undefined;
    if (root.mod !== undefined && typeof root.mod !== "boolean") {
      throw new TypesailError(`${where}.mod must be true or false`);
    }
    const hasMod = kind === "mod" || root.mod !== false;
    let tags: string[] = [];
    if (kind === "element") {
      const t = root.tags ?? BUILTIN_TAGS[name as ElementName];
      if (t === undefined) {
        throw new TypesailError(
          `${where}: needs tags, the selectors it styles; a class-only mod goes in mods`,
        );
      }
      if (!Array.isArray(t) || !t.length || t.some((s) => typeof s !== "string" || !s.trim())) {
        throw new TypesailError(`${where}.tags must be a non-empty list of selectors`);
      }
      tags = t as string[];
    }
    for (const e of entries) {
      if (e.prop === "fontWeight")
        throw new TypesailError(`${where}: use \`face\`, not fontWeight`);
      checkVarValue(e, where);
      if (hasFace && FACE_PROPS.includes(e.prop)) {
        throw new TypesailError(`${where}: ${e.prop} comes from \`face\`; set one or the other`);
      }
      if (e.sel && hasMod && TYPE_PROPS.includes(kebab(e.prop))) {
        throw new TypesailError(
          `${where}: mods can't set type properties under "&${e.sel}" (${e.prop})`,
        );
      }
    }
    const vars: PartVar[] = entries.map((e) => ({
      slug: slug(e),
      sel: e.sel,
      prop: kebab(e.prop),
      camel: e.prop,
    }));
    if (hasFace) {
      for (const p of FACE_PROPS) vars.push({ slug: kebab(p), sel: "", prop: kebab(p), camel: p });
    }
    const seen = new Set<string>();
    for (const v of vars) {
      if (seen.has(v.slug)) throw new TypesailError(`${where}: two properties map to "${v.slug}"`);
      seen.add(v.slug);
    }
    return { name, kind, vars, hasFace, tags, hasMod, root };
  }

  /** `tailwind.reset` deletes theme variables; nothing may refer to them. */
  private checkThemeReset() {
    const reset = this.cfg.tailwind?.reset ?? [];
    if (!reset.length) return;
    const ns: Record<string, RegExp> = {
      text: /var\(\s*--text-/,
      leading: /var\(\s*--leading-/,
      tracking: /var\(\s*--tracking-/,
      fontWeight: /var\(\s*--font-weight-/,
      font: /var\(\s*--font-(?!weight-)/,
    };
    const walk = (v: unknown, where: string) => {
      if (typeof v === "string") {
        for (const r of reset) {
          const m = v.match(ns[r]!);
          if (m) {
            throw new TypesailError(
              `${where}: "${v}" refers to a variable that tailwind.reset ["${r}"] deletes; define it in :root instead`,
            );
          }
        }
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`));
      else if (isBlock(v)) for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
    };
    const { tailwind: _t, legacy: _l, ...rest } = this.cfg;
    walk(rest, "config");
  }

  /** A fluid size as `clamp()`. */
  private fluidSize(v: Val, rangeName: string | undefined, where: string): string {
    const { min, max, range } = fluidArgs(v as never);
    let r: FluidRange | undefined;
    if (typeof range === "object") r = range;
    else {
      const name = range ?? rangeName ?? "default";
      r = this.cfg.fluid?.[name];
      if (!r) throw new TypesailError(`${where}: no fluid range "${name}"`);
    }
    if (!(min <= max)) throw new TypesailError(`${where}: fluid min ${min} is above max ${max}`);
    if (typeof range === "object") checkRange(r, `${where}: fluid range`);
    if (max / min > 2.5) {
      this.warnings.push(
        `${where}: fluid size ${min}–${max}rem spans ×${(max / min).toFixed(2)}; above ×2.5, text may not reach 200% under browser zoom (WCAG 1.4.4)`,
      );
    }
    const unit = r.unit ?? "vw";
    const slope = (max - min) / (r.to - r.from);
    const intercept = min - slope * r.from;
    const rd = (x: number) => Math.round(x * 10000) / 10000;
    const sign = intercept < 0 ? "-" : "+";
    return `clamp(${rd(min)}rem, calc(${rd(slope * 100)}${unit} ${sign} ${rd(Math.abs(intercept))}rem), ${rd(max)}rem)`;
  }

  /**
   * A part value with the fluid range or face it renders through in a target whose merged
   * layers are `m`, where that differs from the top level's.
   */
  private via(pv: PartValue, m: Layer, faces: Faces): PartValue {
    if ("face" in pv) {
      // <strong> steps up from the text's weight; the tables give its face per class.
      if (pv.part === "strong" || !isWeight(pv.face)) return pv;
      const face = resolveFace(pv.face, faces);
      if (sameFace(face, resolveFace(pv.face, this.cfg.faces ?? {}))) return pv;
      return { ...pv, via: { face, from: `${m.facesFrom[pv.face]}.faces.${pv.face}` } };
    }
    if (!isFluid(pv.value) || fluidArgs(pv.value).range !== undefined) return pv;
    if (m.fluid === undefined || m.fluid === "default") return pv;
    return { ...pv, via: { range: m.fluid, from: `${m.fluidFrom}.fluid` } };
  }

  /** A value as CSS. */
  css(v: Val, fluidRange: string | undefined, where: string): string {
    if (v === keep) return "initial";
    if (isFluid(v)) return this.fluidSize(v, fluidRange, where);
    if (typeof v === "number") return String(v);
    return withBaseVar(this.n, v as string);
  }

  /**
   * Resolves one target (a style, a preset container or a heading) from its layers, on
   * top of the root layer. `explicitStrong` is a strong face set on its own layers.
   */
  resolve(
    layers: Layer[],
    o: {
      faceName: WeightName;
      explicitStrong: SetFace | undefined;
      label: string;
      plain?: boolean;
    },
  ): Resolved {
    const where = o.label;
    const m = layers.reduce(mergeLayer, this.root);
    for (const k of Object.keys(m.elements)) {
      const p = this.parts.get(k);
      if (p?.kind === "element") continue;
      throw new TypesailError(
        p
          ? `${where}: "${k}" is declared in mods; set its values under mods`
          : `${where}: unknown element "${k}"; declare it in the top-level elements`,
      );
    }
    for (const k of Object.keys(m.mods)) {
      const p = this.parts.get(k);
      if (p?.kind === "mod") continue;
      throw new TypesailError(
        p
          ? `${where}: "${k}" is declared in elements; set its values under elements`
          : `${where}: unknown mod "${k}"; declare it in the top-level mods`,
      );
    }
    const faces = { ...this.cfg.faces, ...m.faces };
    const face = resolveFace(o.faceName, faces);

    // The element's own block.
    const entries = flatten(m.style);
    const top = new Map<string, Val>();
    for (const e of entries) {
      if (e.prop === "fontWeight")
        throw new TypesailError(`${where}: use \`face\`, not fontWeight`);
      if (e.value === keep) {
        throw new TypesailError(`${where}: \`keep\` is for elements and mods, not styles`);
      }
      if (!e.sel) top.set(e.prop, e.value);
    }
    const family = face.family ?? (top.get("fontFamily") as string | undefined);
    if (family === undefined) throw new TypesailError(`${where}: no fontFamily`);
    const sizeVal = top.get("fontSize");
    if (sizeVal === undefined) throw new TypesailError(`${where}: no fontSize`);
    if (typeof sizeVal === "string" && sizeVal.includes(base)) {
      throw new TypesailError(
        `${where}: \`base\` and \`scale()\` are the style's own size, so a style can't size itself with them`,
      );
    }
    if (face.variation !== undefined && top.has("fontVariationSettings")) {
      throw new TypesailError(
        `${where}: font-variation-settings comes from the "${o.faceName}" face; set one or the other`,
      );
    }
    const css = (v: Val, w = where) => this.css(v, m.fluid, w);
    const size = css(sizeVal, `${where}.fontSize`);
    const typeValues: Record<string, string> = {
      "font-family": family,
      "font-size": size,
      "line-height": top.has("lineHeight") ? css(top.get("lineHeight")!) : "normal",
      "letter-spacing": top.has("letterSpacing") ? css(top.get("letterSpacing")!) : "normal",
      "font-weight": String(face.weight),
      "font-variation-settings":
        face.variation ??
        (top.has("fontVariationSettings") ? css(top.get("fontVariationSettings")!) : "normal"),
      "font-style": top.has("fontStyle") ? css(top.get("fontStyle")!) : "normal",
      "text-transform": top.has("textTransform") ? css(top.get("textTransform")!) : "none",
    };
    const own: Decl[] = TYPE_PROPS.map((p) => ({ sel: "", prop: p, value: typeValues[p]! }));
    for (const e of entries) {
      if (!e.sel && TYPE_PROPS.includes(kebab(e.prop))) continue;
      own.push({ sel: e.sel, prop: kebab(e.prop), value: css(e.value) });
    }

    // <strong>: one step above the text unless set explicitly, and never lighter. Only
    // when strong has a face; otherwise typesail leaves its weight to the browser.
    let strongName: WeightName | undefined;
    if (this.rootStrong === undefined) {
      strongName = undefined;
    } else if (o.explicitStrong !== undefined) {
      if (rank(o.explicitStrong.face) < rank(o.faceName)) {
        throw new TypesailError(
          `${where}: strong "${o.explicitStrong.face}" is lighter than the text weight "${o.faceName}"`,
        );
      }
      strongName = o.explicitStrong.face;
    } else {
      strongName =
        rank(this.rootStrong) > rank(o.faceName)
          ? this.rootStrong
          : WEIGHTS[Math.min(rank(o.faceName) + 1, WEIGHTS.length - 1)]!;
    }
    const strong = strongName === undefined ? undefined : resolveFace(strongName, faces);

    // Context values for every element and mod.
    const context = new Map<string, string>();
    const parts: PartValue[] = [];
    for (const info of this.parts.values()) {
      const version = (info.kind === "element" ? m.elements : m.mods)[info.name]!;
      const pw = `${where} ${keyOf(info.kind)}.${info.name}`;
      // <strong>'s face is explicit or follows the top-level one, whatever the layers say.
      const strongFace: PartValue | undefined =
        info.name === "strong" && strong
          ? {
              part: info.name,
              ...(o.explicitStrong ?? { face: info.root.face!, from: info.root.from["face"]! }),
            }
          : undefined;
      parts.push(...valuesOf(info.name, version, strongFace).map((pv) => this.via(pv, m, faces)));
      const values = new Map<string, Val>();
      for (const e of flatten(version.style)) values.set(entryKey(e), e.value);
      const allowed = new Set(flatten(info.root.style).map(entryKey));
      for (const e of flatten(version.style)) {
        if (!allowed.has(entryKey(e))) {
          throw new TypesailError(
            `${pw}: ${e.sel ? `"&${e.sel}" ` : ""}${e.prop} isn't in its property set; add it to the top-level ${keyOf(info.kind)}.${info.name} first`,
          );
        }
        if (e.prop === "fontWeight") throw new TypesailError(`${pw}: use \`face\`, not fontWeight`);
        checkVarValue(e, pw);
      }
      if (version.face !== undefined && !info.hasFace) {
        throw new TypesailError(
          `${pw}: face isn't in its property set; add it to the top-level definition first`,
        );
      }
      let pf: ResolvedFace | undefined;
      if (info.name === "strong" && strong) pf = strong;
      else if (isWeight(version.face)) pf = resolveFace(version.face, faces);
      for (const v of info.vars) {
        let value: string;
        if (info.hasFace && !v.sel && FACE_PROPS.includes(v.camel)) {
          if (!pf) value = "initial";
          // A face without a family leaves it to the text around it: <code>'s, inside code.
          else if (v.prop === "font-family") value = pf.family ?? "initial";
          else if (v.prop === "font-weight") value = String(pf.weight);
          else value = pf.variation ?? "normal";
        } else {
          const raw = values.get(entryKey({ sel: v.sel, prop: v.camel }));
          value = raw === undefined ? "initial" : this.css(raw, m.fluid, pw);
        }
        if (o.plain && (info.name === "strong" || info.name === "em") && info.kind === "element") {
          value = "initial";
        }
        context.set(`${info.name}-${v.slug}`, value);
      }
    }

    // Fixed leading or tracking doesn't follow elements and mods that resize text.
    const fixed = /-?\d*\.?\d+(px|rem|pt|pc|in|cm|mm|q)\b/;
    const resizes = [...this.parts.values()].some((info) =>
      info.vars.some(
        (v) => v.prop === "font-size" && context.get(`${info.name}-${v.slug}`) !== "initial",
      ),
    );
    if (resizes) {
      for (const [p, label] of [
        ["line-height", "lineHeight"],
        ["letter-spacing", "letterSpacing"],
      ] as const) {
        if (fixed.test(typeValues[p]!)) {
          this.warnings.push(
            `${where}: ${label} ${typeValues[p]} is a fixed length, so <small>, <code> and mods that resize text keep it; prefer ${p === "line-height" ? "a unitless lineHeight" : "letterSpacing in em"}`,
          );
        }
      }
    }

    return {
      label: where,
      faceName: o.faceName,
      face,
      strongName,
      strong,
      size,
      leading: typeValues["line-height"]!,
      tracking: typeValues["letter-spacing"]!,
      own,
      context,
      parts,
    };
  }
}

function explicitStrongOf(layers: Layer[], where: string): SetFace | undefined {
  let f: unknown;
  let from = "";
  for (const l of layers) {
    const strong = l.elements["strong"] ?? l.mods["strong"];
    if (strong?.face !== undefined) {
      f = strong.face;
      from = strong.from["face"]!;
    }
  }
  if (f === undefined) return undefined;
  if (!isWeight(f)) throw new TypesailError(`${where}: strong's face must be a weight name`);
  return { face: f, from };
}

/** A rich preset's `blocks`: plain CSS the project owns, by block selector. */
function presetBlocks(
  r: Resolver,
  raw: unknown,
  fluidRange: string | undefined,
  where: string,
): [string, Decl[]][] {
  if (raw !== undefined && !isBlock(raw)) {
    throw new TypesailError(`${where}.blocks must be an object of selectors and style blocks`);
  }
  return Object.entries(raw ?? {}).map(([sel, rawBlock]) => {
    const bw = `${where}.blocks["${sel}"]`;
    const entries = flatten(block(rawBlock, bw));
    if (!entries.length) {
      throw new TypesailError(`${bw}: sets nothing; give it properties or remove it`);
    }
    const decls = entries.map((e) => {
      if (e.value === keep) {
        throw new TypesailError(
          `${bw}: \`keep\` is for elements and mods; leave the property out to keep the browser's style`,
        );
      }
      return { sel: e.sel, prop: kebab(e.prop), value: r.css(e.value, fluidRange, bw) };
    });
    return [sel, decls];
  });
}

export function resolveConfig(cfg: TypesailConfig, target: Target = "tailwind"): Model {
  const r = new Resolver(cfg, target);
  const n = r.n;
  const styles: ResolvedStyle[] = [];
  const layersOf = new Map<
    string,
    { layers: Layer[]; faceName: WeightName; explicitStrong: SetFace | undefined }
  >();

  for (const [roleName, rawRole] of Object.entries(cfg.roles)) {
    if (!/^[a-z][a-z0-9-]*$/.test(roleName) || WEIGHTS.some((w) => roleName.endsWith(`-${w}`))) {
      throw new TypesailError(`role name "${roleName}" must be kebab-case and not end in a weight`);
    }
    if (roleName === n.mod || roleName === n.rich) {
      throw new TypesailError(
        `role name "${roleName}" is reserved by prefix.${roleName === n.mod ? "mod" : "rich"}`,
      );
    }
    const roleLayer = r.snippets.layer(rawRole, "role", `roles.${roleName}`);
    const role = nodeForm(rawRole, "role", `roles.${roleName}`);
    const sizes = role.sizes;
    if (!isBlock(sizes) || !Object.keys(sizes).length) {
      throw new TypesailError(
        `roles.${roleName}: needs sizes; a role without them generates no classes`,
      );
    }
    const offers = (role.offers as WeightName[] | undefined) ?? [];
    for (const [stepKey, rawSize] of Object.entries(sizes)) {
      const step = Number(stepKey);
      const sw = `roles.${roleName}.sizes.${stepKey}`;
      if (!Number.isInteger(step) || step <= 0)
        throw new TypesailError(`${sw}: steps are whole numbers`);
      const sizeLayer = r.snippets.layer(rawSize, "size", sw);
      const weights = nodeForm(rawSize, "size", sw).weights as Record<string, unknown> | undefined;
      const defaultFace = mergeLayer(roleLayer, sizeLayer).face ?? "regular";
      if (!isWeight(defaultFace)) throw new TypesailError(`${sw}: unknown face "${defaultFace}"`);
      const variants: WeightName[] = [defaultFace, ...offers.filter((w) => w !== defaultFace)];
      for (const w of Object.keys(weights ?? {})) {
        if (!variants.includes(w as WeightName) || w === defaultFace) {
          throw new TypesailError(`${sw}.weights.${w}: "${w}" isn't one of the role's offers`);
        }
      }
      for (const weightName of variants) {
        const isDefault = weightName === defaultFace;
        const ref = `${roleName}-${step}${isDefault ? "" : `-${weightName}`}`;
        const layers = [roleLayer, sizeLayer];
        if (!isDefault && weights?.[weightName] !== undefined) {
          const wl = r.snippets.layer(weights[weightName], "weight", `${sw}.weights.${weightName}`);
          if (wl.face !== undefined) {
            throw new TypesailError(`${sw}.weights.${weightName}: a weight's face is its name`);
          }
          layers.push(wl);
        }
        const explicitStrong = explicitStrongOf(isDefault ? layers : layers.slice(2), ref);
        const res = r.resolve(layers, { faceName: weightName, explicitStrong, label: ref });
        layersOf.set(ref, { layers, faceName: weightName, explicitStrong });
        styles.push({
          ...res,
          className: n.cls(ref),
          role: roleName,
          step,
          weightName,
          isDefaultWeight: isDefault,
        });
      }
    }
  }

  const find = (ref: string, where: string) => {
    const s = layersOf.get(ref);
    if (!s) throw new TypesailError(`${where}: unknown style "${ref}"`);
    return s;
  };
  const defaultRef = cfg.default ?? "body-300";
  find(defaultRef, "default");
  const defaultStyle = styles.find((s) => s.className === n.cls(defaultRef))!;

  if (typeof cfg.scoping === "object") {
    const depth = cfg.scoping.depth ?? 1;
    if (!Number.isInteger(depth) || depth < 0) {
      throw new TypesailError(`scoping.depth must be a whole number ≥ 0, got ${depth}`);
    }
  }

  // Rich presets: the base style with the preset's fields on top.
  const presets: ResolvedPreset[] = [];
  for (const [name, raw] of Object.entries(cfg.rich ?? {})) {
    const where = `rich.${name}`;
    if (name === "none" || !/^[a-z][a-z0-9-]*$/.test(name)) {
      throw new TypesailError(`rich preset "${name}" must be kebab-case and not "none"`);
    }
    const layer = r.snippets.layer(raw, "rich preset", where);
    const node = nodeForm(raw, "rich preset", where) as RichKeys;
    if (layer.face !== undefined) {
      throw new TypesailError(`${where}: a preset's weight comes from its base style`);
    }
    const baseRef = node.base ?? defaultRef;
    const b = find(baseRef, `${where}.base`);
    const plain = node.plain === true;
    if (
      plain &&
      r.parts.get("strong")?.kind !== "element" &&
      r.parts.get("em")?.kind !== "element"
    ) {
      throw new TypesailError(
        `${where}: plain resets <strong> and <em>, but neither is in the top-level elements`,
      );
    }
    // A strong face set on the preset counts as explicit, over the base style's own.
    const explicit = (style: { explicitStrong: SetFace | undefined }) =>
      explicitStrongOf([layer], where) ?? style.explicitStrong;
    const container = r.resolve([...b.layers, layer], {
      faceName: b.faceName,
      explicitStrong: explicit(b),
      label: where,
      plain,
    });
    // Headings keep their own style and take only the preset's elements and mods.
    const partsOnly: Layer = { ...emptyLayer(), elements: layer.elements, mods: layer.mods };
    const headingRefs: [string, string][] = [];
    const headings: [string, Resolved][] = [];
    if (node.headings) {
      for (const h of HEADINGS) {
        const ref = node.headings[h];
        if (!ref) continue;
        const hs = find(ref, `${where}.headings.${h}`);
        headingRefs.push([h, ref]);
        headings.push([
          h,
          r.resolve([...hs.layers, partsOnly], {
            faceName: hs.faceName,
            explicitStrong: explicit(hs),
            label: `${where}.headings.${h}`,
            plain,
          }),
        ]);
      }
    }
    // `fluid()` sizes in blocks use the preset's range.
    const fluidRange = [...b.layers, layer].reduce(mergeLayer, emptyLayer()).fluid;
    const blocks = presetBlocks(r, node.blocks, fluidRange, where);
    presets.push({
      name,
      className: name === "default" ? n.cls(n.rich) : `${n.cls(n.rich)}-${name}`,
      blockSpacing: node.blockSpacing ?? "1em",
      plain,
      baseRef,
      headingRefs,
      container,
      headings,
      blocks,
    });
  }

  // Mods, and the properties style classes read through variables.
  const mods = [...r.parts.values()].filter((p) => p.hasMod).map((p) => p.name);
  const modProps = new Set(
    mods.flatMap((m) =>
      r.parts
        .get(m)!
        .vars.filter((v) => !v.sel)
        .map((v) => v.prop),
    ),
  );
  const styleProps = new Set(styles.flatMap((s) => s.own.filter((d) => !d.sel).map((d) => d.prop)));
  const shared = [
    ...TYPE_PROPS,
    ...[...styleProps].filter((p) => !TYPE_PROPS.includes(p) && modProps.has(p)).sort(),
  ];

  // A variable some element changes, or that refers to `base`, is written by every element.
  const all: Resolved[] = [
    ...styles,
    ...presets.flatMap((p) => [p.container, ...p.headings.map(([, h]) => h)]),
  ];
  const perStyle = new Set<string>();
  const rootVars = new Map<string, string>();
  const baseVar = `var(${n.v("base")}`;
  for (const key of all[0]?.context.keys() ?? []) {
    const values = new Set(all.map((s) => s.context.get(key)!));
    const first = all[0]!.context.get(key)!;
    if (values.size > 1 || first.includes(baseVar)) perStyle.add(key);
    else rootVars.set(key, first);
  }

  // Legacy names can't be classes the system generates.
  const generated = new Set<string>([
    ...styles.map((s) => s.className),
    ...mods.map((m) => `${n.cls(n.mod)}-${m}`),
    ...presets.map((p) => p.className),
    `${n.cls(n.rich)}-none`,
  ]);
  for (const [old, to] of Object.entries(cfg.legacy ?? {})) {
    if (generated.has(old)) {
      throw new TypesailError(`legacy.${old}: "${old}" is a class typesail generates`);
    }
    if (typeof to !== "string" && !(isBlock(to) && typeof to.message === "string")) {
      throw new TypesailError(`legacy.${old}: expected a replacement or { message }`);
    }
  }

  return {
    cfg,
    target,
    n,
    styles,
    defaultStyle,
    presets,
    parts: r.parts,
    globals: [...r.parts.values()].flatMap((p) => valuesOf(p.name, p.root)),
    mods,
    shared,
    perStyle,
    rootVars,
    warnings: r.warnings,
  };
}
