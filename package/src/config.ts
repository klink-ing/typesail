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

/** A fluid size, interpolated between two widths. Values in rem. */
export interface Fluid {
  min: number;
  max: number;
  /** Width (rem) where `min` applies. Defaults to `fluid.from`. */
  from?: number;
  /** Width (rem) where `max` applies. Defaults to `fluid.to`. */
  to?: number;
  /** `vw` follows the viewport; `cqi` follows the nearest container. */
  unit?: "vw" | "cqi";
}

/** Every field a style can set. Uses set defaults; sizes and weights override them. */
export interface StyleFields {
  family?: string;
  size?: string | Fluid;
  leading?: string | number;
  tracking?: string | number;
  weight?: WeightName;
  /** The weight `<b>`/`<strong>` and `type-mod-strong` resolve to. */
  strong?: WeightName;
  /** What `<i>`/`<em>` and `type-mod-em` do. `false` keeps them upright (e.g. labels). */
  em?: { style?: string; weight?: WeightName } | false;
  transform?: "uppercase" | "lowercase" | "capitalize" | "none";
  /** Overrides for this use's weight faces. */
  faces?: Partial<Record<WeightName, Face>>;
  /** Extra declarations, emitted verbatim. */
  css?: Record<string, string>;
}

export interface SizeConfig extends StyleFields {
  /** Per-weight overrides for this size, e.g. tighter tracking when bold. */
  weights?: Partial<Record<WeightName, StyleFields>>;
}

export interface UseConfig extends StyleFields {
  /** One-line description for the generated docs. */
  purpose?: string;
  /** Weight suffixes this use offers, besides its default weight. */
  offers?: WeightName[];
  sizes: Record<number, SizeConfig>;
}

export type StyleRef = `${string}-${number}` | `${string}-${number}-${WeightName}`;

export interface ElementsConfig {
  link?: {
    color?: string;
    hoverColor?: string;
    decoration?: string;
    hoverDecoration?: string;
    thickness?: string;
    offset?: string;
  };
  underline?: { thickness?: string; offset?: string };
  small?: { size?: string };
  mark?: { background?: string; color?: string; padding?: string };
  code?: {
    family?: string;
    /** Relative to surrounding text, e.g. `0.9em`. */
    size?: string;
    background?: string;
    color?: string;
    padding?: string;
    radius?: string;
  };
}

/**
 * A rich-text preset: what Tailwind's typography plugin calls "prose". It sets a base
 * style on the element (any `type-*` class on the same element overrides it) and
 * styles the elements inside, down to any `type-rich-none` boundary.
 */
export interface RichConfig {
  /** Base style. Defaults to the page default. */
  base?: StyleRef;
  /** Style refs for h1–h6, or `false` when templates class them. */
  headings?: Partial<Record<"h1" | "h2" | "h3" | "h4" | "h5" | "h6", StyleRef>> | false;
  /** Vertical gap between blocks. Defaults to `1em`. */
  gap?: string;
  /** Plain browser `<b>`/`<i>` (bolder/italic) instead of the context's strong/em, e.g. outgoing mail. */
  plain?: boolean;
}

export interface PrefixConfig {
  /** Root of every class and variable. Default `type`. */
  type?: string;
  /** Modifier namespace: `type-mod-strong`. Default `mod`. */
  mod?: string;
  /** Rich-text namespace: `type-rich-article`. Default `rich`. Set it to `prose` if you prefer Tailwind's term. */
  rich?: string;
}

export interface TypesailConfig {
  /** Global weight faces. Defaults to 100–900. */
  faces?: Partial<Record<WeightName, Face>>;
  /** Style applied to `html`. Defaults to `body-300`. */
  default?: StyleRef;
  fluid?: { from: number; to: number };
  elements?: ElementsConfig;
  /** Rich-text presets. The key `default` generates the bare `type-rich` class. */
  rich?: Record<string, RichConfig>;
  /**
   * How rich presets stop at a `type-rich-none` boundary or a nested preset.
   * - `compat` (default): plain selectors that work in every browser. Exact up to
   *   `depth` re-entries of a preset below a boundary or another preset (default 1).
   *   Deeper than that, the preset's rules don't apply and text just inherits.
   *   Each extra level adds one selector per rule.
   * - `native`: CSS `@scope`, exact at any depth. Browsers without it drop the rules entirely.
   * - `off`: no boundaries, for the leanest CSS. Nested presets resolve by source order.
   */
  scoping?: "compat" | "native" | "off" | { mode: "compat"; depth?: number };
  prefix?: PrefixConfig;
  uses: Record<string, UseConfig>;
}

export function defineConfig(config: TypesailConfig): TypesailConfig {
  return config;
}
