import type * as CSS from "csstype";

export const WEIGHTS = [
  "thin",
  "xlight",
  "light",
  "regular",
  "medium",
  "semibold",
  "bold",
  "xbold",
  "black",
] as const;

export type WeightName = (typeof WEIGHTS)[number];

/**
 * "This version leaves the property alone." In a mod, the element keeps its own value
 * (a title keeps the title's tracking); in an element, the built-in default or the
 * browser's own style applies.
 */
export const keep: unique symbol = Symbol.for("@klinking/typesail/keep");
export type Keep = typeof keep;

/**
 * The size of the nearest element with a style class, itself included. Only for mod and
 * element font sizes: `` fontSize: `max(${base} * 0.8, 0.75rem)` ``.
 */
export const base = "var(--typesail-base)";

/** `calc(base * n)`: n times the active style's size. */
export function scale(n: number): string {
  return `calc(${base} * ${n})`;
}

/** A fluid range: sizes interpolate between `from` and `to` (rem) of the unit's box. */
export interface FluidRange {
  from: number;
  to: number;
  /** `vw` follows the viewport; `cqi` the nearest container. Default `vw`. */
  unit?: "vw" | "cqi";
}

const FLUID = Symbol.for("@klinking/typesail/fluid");

/** A fluid font size, from `fluid()`. */
export interface FluidSize {
  readonly [FLUID]: { min: number; max: number; range: string | FluidRange | undefined };
}

/**
 * A `clamp()` font size from `min` to `max` rem over a fluid range: the named range,
 * a one-off `{ from, to, unit }`, or (left out) the node's `fluid` range or `default`.
 */
export function fluid(min: number, max: number, range?: string | FluidRange): FluidSize {
  return { [FLUID]: { min, max, range } };
}

export function isFluid(v: unknown): v is FluidSize {
  return typeof v === "object" && v !== null && FLUID in v;
}

export function fluidArgs(v: FluidSize): FluidSize[typeof FLUID] {
  return v[FLUID];
}

type Value<T> = T | Keep;
type Props = CSS.Properties;

/** camelCase CSS properties, typed by csstype. */
export type CSSProperties = {
  [K in Exclude<keyof Props, "fontSize">]?: Value<Props[K]>;
} & { fontSize?: Value<Props["fontSize"] | FluidSize> };

/** A CSS declaration block: properties, `--custom` properties and `&…` nesting. */
export type StyleBlock = CSSProperties & {
  [custom: `--${string}`]: Value<string | number> | undefined;
} & { [nested: `&${string}`]: StyleBlock | undefined };

type NoCSS = { [K in keyof CSSProperties]?: never };
type NoKeys<T> = { [K in keyof T]?: never };

/**
 * Every node keeps instruction keys outside and CSS in `style`. A node with only CSS
 * can be written bare, without `style`. The two forms can't mix.
 */
export type Node<T> = (T & NoCSS) | (StyleBlock & NoKeys<T>);

/** How a weight name renders. A number is shorthand for `{ weight: n }`. */
export type Face =
  | number
  | {
      weight?: number;
      /** Switch family for this weight, e.g. a font sold as one file per weight. */
      family?: string;
      /** `font-variation-settings` for this weight. */
      variation?: string;
    };

export type Faces = Partial<Record<WeightName, Face>>;

/** An element or mod version. */
export interface PartKeys {
  /** Snippets to start from. */
  extends?: string[];
  /** A weight face: sets font-family, font-weight and font-variation-settings. */
  face?: WeightName | Keep;
  style?: StyleBlock;
}
export type Part = Node<PartKeys>;

/** Elements with default tags: listing one under `elements` enables it. */
export const ELEMENTS = ["strong", "em", "link", "code", "small", "mark", "u"] as const;
export type ElementName = (typeof ELEMENTS)[number];

/** A top-level element: the tags it styles, and whether it also makes a class. */
export interface ElementKeys extends PartKeys {
  /**
   * CSS selectors the element styles, used as written. Built-ins have defaults (strong:
   * `b`, `strong`; code: `code:not(pre *)`, `kbd:not(pre *)`, `samp:not(pre *)` …);
   * other names must list theirs.
   */
  tags?: string[];
  /** `false` styles the tags without making a `type-mod-*` class. */
  mod?: boolean;
}

/** Top-level elements. Only the ones listed are generated. */
export type ElementsConfig = { [K in ElementName]?: Node<ElementKeys> } & Record<
  string,
  Node<ElementKeys>
>;

/** Per-context values for elements declared at the top level. */
export type ElementValues = { [K in ElementName]?: Part } & Record<string, Part>;

/** Class-only mods, or per-context values for them. Built-in names work here too. */
export type ModsConfig = { [K in ElementName]?: Part } & Record<string, Part>;

/**
 * The keys every layer shares: roles, sizes, weights, snippets and rich presets. Weights
 * and rich presets take no `face`.
 */
export interface LayerKeys {
  /** Snippets to merge in, left to right, before this layer's own fields. */
  extends?: string[];
  /** The default weight face. */
  face?: WeightName;
  /** Overrides for the weight faces. */
  faces?: Faces;
  /** The fluid range `fluid()` sizes use here. */
  fluid?: string;
  elements?: ElementValues;
  mods?: ModsConfig;
  style?: StyleBlock;
}

/** A weight's face is its name, so a weight takes a layer's other keys. */
export type WeightKeys = Omit<LayerKeys, "face">;

export interface SizeKeys extends LayerKeys {
  /** Per-weight overrides for this size, e.g. tighter tracking when bold. */
  weights?: Partial<Record<WeightName, Node<WeightKeys>>>;
}

export type RoleConfig = LayerKeys &
  NoCSS & {
    /** One-line description for the generated docs. */
    purpose?: string;
    /** Weight suffixes this role offers, besides its default face. */
    offers?: WeightName[];
    sizes: Record<number, Node<SizeKeys>>;
  };

export type StyleRef = `${string}-${number}` | `${string}-${number}-${WeightName}`;

/** A preset's weight comes from its `base` style, so a preset takes no `face`. */
export interface RichKeys extends Omit<LayerKeys, "face"> {
  /** Base style. Defaults to the page default. */
  base?: StyleRef;
  /** Style refs for h1–h6, or `false` when templates class them. */
  headings?: Partial<Record<"h1" | "h2" | "h3" | "h4" | "h5" | "h6", StyleRef>> | false;
  /** Vertical space between blocks. Default `1em`. */
  blockSpacing?: string;
  /** Plain browser `<b>`/`<i>` (bolder/italic) instead of the context's strong/em, e.g. outgoing mail. */
  plain?: boolean;
  /**
   * Styles for blocks inside the preset, keyed by selector (`ul`, `ol`, `blockquote`,
   * `dl dt` …). They stop where the preset stops. typesail writes no block values of its
   * own: without this, lists and quotes keep the browser's and Tailwind's preflight styles.
   */
  blocks?: Record<string, StyleBlock>;
}

/**
 * A rich-text preset: what Tailwind's typography plugin calls "prose". It sets a base
 * style on the element (any `type-*` class on the same element overrides it) and styles
 * the elements inside, down to any `type-rich-none` boundary.
 */
export type RichConfig = Node<RichKeys>;

export interface PrefixConfig {
  /** Root of every class and variable. Default `type`. */
  type?: string;
  /** Modifier namespace: `type-mod-strong`. Default `mod`. */
  mod?: string;
  /** Rich-text namespace: `type-rich-article`. Default `rich`. Set it to `prose` if you prefer Tailwind's term. */
  rich?: string;
  /** Root of every CSS variable: `--type-base`. Kebab-case. Defaults to the `type` prefix. */
  var?: string;
}

export type ThemeNamespace = "text" | "leading" | "tracking" | "fontWeight" | "font";

export interface TypesailConfig {
  /** Global weight faces. Defaults to 100–900. */
  faces?: Faces;
  /** Style applied to `html`. Defaults to `body-300`. */
  default?: StyleRef;
  /** Named fluid ranges. `default` is the page-wide one. */
  fluid?: Record<string, FluidRange>;
  /**
   * How rich presets stop at a `type-rich-none` boundary or a nested preset.
   * - `compat` (default): plain selectors that work in every browser. Exact up to
   *   `depth` re-entries of a preset below a boundary or another preset (default 1).
   *   Deeper than that, the preset's rules don't apply and text just inherits.
   * - `native`: CSS `@scope`, exact at any depth. Browsers without it drop the rules entirely.
   * - `off`: no boundaries, for the leanest CSS. Nested presets resolve by source order.
   */
  scoping?: "compat" | "native" | "off" | { mode: "compat"; depth?: number };
  prefix?: PrefixConfig;
  /**
   * Text-level elements: each styles its tags and makes a `type-mod-<name>` class
   * (unless `mod: false`), from one set of values. Fixes each element's property set.
   */
  elements?: ElementsConfig;
  /**
   * Class-only mods. Fixes each mod's property set. Where mods overlap, the later one
   * wins: `elements` as written, then `mods` as written.
   */
  mods?: ModsConfig;
  /** Reusable pieces of config, applied with `extends`. They make no CSS of their own. */
  snippets?: Record<string, Node<LayerKeys>>;
  /** Rich-text presets. The key `default` generates the bare `type-rich` class. */
  rich?: Record<string, RichConfig>;
  roles: Record<string, RoleConfig>;
  /** Old class names the lint flags: a replacement (autofixed) or a message. */
  legacy?: Record<string, string | { message: string }>;
  tailwind?: {
    /**
     * The project's Tailwind entry CSS, relative to this file. Generate reads it to learn
     * which Tailwind classes set type properties, for the lint. Without it, the lint goes
     * by Tailwind's default theme.
     */
    css?: string;
    /** Tailwind theme namespaces to reset, removing their utilities (`text-sm`, `font-bold` …). */
    reset?: ThemeNamespace[];
  };
}

export function defineConfig(config: TypesailConfig): TypesailConfig {
  return config;
}
