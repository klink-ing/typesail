/**
 * Which properties a Tailwind class sets: the manifest's table for named classes, and a
 * copy of Tailwind's own inference rules for arbitrary values and unlisted numbers.
 */
import { LINT_PROPS } from "../manifest";

/** A class split into its variant prefixes, the utility, and its important markers. */
export interface ParsedClass {
  /** `md:hover:`, or "" */
  variants: string;
  /** The utility without variants or `!`: `text-sm/6`. */
  base: string;
  /** `!` before the utility (Tailwind v3 style) or after it (v4). */
  important: "" | "prefix" | "suffix";
}

/** Splits at the last `:` outside brackets and parentheses, then strips `!`. */
export function parseClass(token: string): ParsedClass {
  let depth = 0;
  let last = -1;
  for (let i = 0; i < token.length; i++) {
    const c = token[i];
    if (c === "[" || c === "(") depth++;
    else if ((c === "]" || c === ")") && depth > 0) depth--;
    else if (c === ":" && depth === 0) last = i;
  }
  let base = token.slice(last + 1);
  let important: ParsedClass["important"] = "";
  if (base.startsWith("!")) {
    important = "prefix";
    base = base.slice(1);
  } else if (base.endsWith("!")) {
    important = "suffix";
    base = base.slice(0, -1);
  }
  return { variants: token.slice(0, last + 1), base, important };
}

/** Rebuilds a class with another utility, keeping the variants and important marker. */
export function withBase(p: ParsedClass, base: string): string {
  const mark = p.important ? "!" : "";
  return p.important === "prefix" ? `${p.variants}!${base}` : `${p.variants}${base}${mark}`;
}

/** Index of a `/` modifier outside brackets and parentheses, or -1. */
function modifierAt(base: string): number {
  let depth = 0;
  for (let i = base.length - 1; i >= 0; i--) {
    const c = base[i];
    if (c === "]" || c === ")") depth++;
    else if ((c === "[" || c === "(") && depth > 0) depth--;
    else if (c === "/" && depth === 0) return i;
  }
  return -1;
}

// Tailwind's data types (`utils/infer-data-type.ts`), as far as these roots use them.
const NUM = String.raw`[+-]?\d*\.?\d+(?:[eE][+-]?\d+)?`;
const UNITS =
  "cm|mm|Q|in|pc|pt|px|em|ex|ch|cap|ic|rem|rex|rch|rcap|ric|lh|rlh|vw|vh|vmin|vmax|vb|vi|" +
  "svw|svh|svi|svb|svmin|svmax|lvw|lvh|lvi|lvb|lvmin|lvmax|dvw|dvh|dvi|dvb|dvmin|dvmax|" +
  "cqw|cqh|cqi|cqb|cqmin|cqmax";
const LENGTH = new RegExp(`^${NUM}(?:${UNITS})$`);
const PERCENT = new RegExp(`^${NUM}%$`);
const NUMBER = new RegExp(`^${NUM}$`);
const MATH_FNS = [
  "calc",
  "min",
  "max",
  "clamp",
  "mod",
  "rem",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "atan2",
  "pow",
  "sqrt",
  "hypot",
  "log",
  "exp",
  "round",
];
/** Named colors are left out: none of them passes a size check. */
const COLOR_FN = /^(?:rgba?|hsla?|hwb|color|(?:ok)?(?:lab|lch)|light-dark|color-mix|--alpha)\(/i;
const SIZE_KEYWORDS = new Set([
  "xx-small",
  "x-small",
  "small",
  "medium",
  "large",
  "x-large",
  "xx-large",
  "xxx-large",
  "larger",
  "smaller",
]);
/** A math function anywhere in the value makes it a number, a length and a percentage. */
const hasMath = (v: string) => v.includes("(") && MATH_FNS.some((f) => v.includes(`${f}(`));
const isColor = (v: string) => v.startsWith("#") || COLOR_FN.test(v);
const isLength = (v: string) => LENGTH.test(v) || /^--spacing\(/i.test(v) || hasMath(v);
const isPercent = (v: string) => PERCENT.test(v) || hasMath(v);
const isNumber = (v: string) => NUMBER.test(v) || hasMath(v);
/** A family list: no name starts with a digit, and at least one isn't a variable. */
function isFamily(v: string): boolean {
  let names = 0;
  for (const name of splitTop(v, ",")) {
    if (/^\d/.test(name)) return false;
    if (!name.startsWith("var(")) names++;
  }
  return names > 0;
}

/** Splits at `sep` outside brackets and quotes. */
function splitTop(v: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let i = 0; i < v.length; i++) {
    const c = v[i]!;
    if (c === "\\") i++;
    else if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c) && depth > 0) depth--;
    else if (c === sep && depth === 0) {
      out.push(v.slice(from, i));
      from = i + 1;
    }
  }
  out.push(v.slice(from));
  return out;
}

/** Whole pixels: `underline-offset-3`, `decoration-3`. */
const isWhole = (v: string) =>
  Number.isInteger(Number(v)) && Number(v) >= 0 && String(Number(v)) === v;
/** Spacing multipliers: `leading-13`, `text-[…]/6`. */
const isMultiplier = (v: string) =>
  Number(v) >= 0 && Number(v) % 0.25 === 0 && String(Number(v)) === v;

/** The size types `text-[type:…]` takes; any other hint reads as a color. */
const SIZE_HINTS = new Set(["size", "length", "percentage", "absolute-size", "relative-size"]);

/**
 * Whether a text size's modifier resolves a line height: an arbitrary value, a spacing
 * multiple, `none`, or the name of a `--leading-*` theme value. Without the theme's names
 * (`leading`, from a manifest written before they were recorded), any name counts.
 */
function leadingModifier(mod: string, leading: ReadonlySet<string> | undefined): boolean {
  if (/^\[.+\]$/.test(mod) || /^\(.+\)$/.test(mod)) return true;
  if (NUMBER.test(mod)) return isMultiplier(mod);
  return mod === "none" || !leading || leading.has(mod);
}

/**
 * Tailwind's reading of `text-[…]`, `font-(…)` and friends, for values its class list
 * can't name. A copy of Tailwind 4.3's rules, checked against it in `classify.test.ts`:
 * `text-*` is a color unless the value is a size, `font-*` a family only for a family name.
 */
function infer(
  base: string,
  mod: string | undefined,
  leading: ReadonlySet<string> | undefined,
): string[] | undefined {
  const m = /^(-?)(text|font|leading|tracking|decoration|underline-offset)-(.+)$/.exec(base);
  if (!m) return undefined;
  const [, , root, raw] = m as unknown as [string, string, string, string];
  if (m[1] && root !== "tracking" && root !== "underline-offset") return undefined;
  // Only text sizes and colors take a modifier.
  if (mod !== undefined && root !== "text" && root !== "decoration") return undefined;
  const arb = /^\[(.+)\]$/.exec(raw) ?? /^\((.+)\)$/.exec(raw);
  if (!arb) {
    // Bare values outside the class list: only numbers mean anything here.
    if (mod !== undefined) return undefined;
    if (root === "leading") return isMultiplier(raw) ? ["line-height"] : undefined;
    if (!isWhole(raw)) return undefined;
    if (root === "underline-offset") return ["text-underline-offset"];
    if (root === "decoration") return ["text-decoration-thickness"];
    return undefined;
  }
  let value = arb[1]!.replaceAll("_", " ");
  let hint = "";
  const h = /^([a-z-]+):(.+)$/.exec(value);
  if (h) [, hint, value] = h as unknown as [string, string, string];
  if (raw.startsWith("(")) {
    // `(…)` holds a variable and nothing else.
    if (!value.startsWith("--")) return undefined;
    value = `var(${value})`;
  }
  switch (root) {
    case "leading":
      return ["line-height"];
    case "tracking":
      return ["letter-spacing"];
    case "underline-offset":
      return ["text-underline-offset"];
    case "text": {
      const size = hint
        ? SIZE_HINTS.has(hint)
        : !value.startsWith("var(") &&
          !isColor(value) &&
          (isLength(value) || isPercent(value) || SIZE_KEYWORDS.has(value));
      if (!size) return undefined;
      if (mod === undefined) return ["font-size"];
      return leadingModifier(mod, leading) ? ["font-size", "line-height"] : undefined;
    }
    case "font": {
      const family = hint
        ? hint === "family-name" || hint === "generic-name"
        : !value.startsWith("var(") && !isNumber(value) && isFamily(value);
      return family ? ["font-family"] : ["font-weight"];
    }
    case "decoration": {
      const thickness = hint
        ? hint === "length" || hint === "percentage"
        : !value.startsWith("var(") && !isColor(value) && (isLength(value) || isPercent(value));
      if (!thickness) return ["text-decoration-color"];
      return mod === undefined ? ["text-decoration-thickness"] : undefined;
    }
  }
  return undefined;
}

/**
 * A named class from the table with a modifier. As in Tailwind, only text sizes (a line
 * height) and colors (an opacity) take one; on anything else the class writes no CSS.
 */
function modified(
  stem: string,
  props: string[],
  mod: string,
  leading: ReadonlySet<string> | undefined,
): string[] | undefined {
  if (stem.startsWith("text-") && props.includes("font-size")) {
    return leadingModifier(mod, leading) ? ["font-size", "line-height"] : undefined;
  }
  if (props.length === 1 && props[0] === "text-decoration-color") return props;
  return undefined;
}

/**
 * The lint properties a utility sets, in declaration order, or undefined for none.
 * `table` is the manifest's named classes; `leading` its theme's `--leading-*` names.
 */
export function classify(
  base: string,
  table: Record<string, string[]>,
  leading?: ReadonlySet<string>,
): string[] | undefined {
  const hit = table[base];
  if (hit) return hit;
  const slash = modifierAt(base);
  const stem = slash > 0 ? base.slice(0, slash) : base;
  const mod = slash > 0 ? base.slice(slash + 1) : undefined;
  const bare = mod === undefined ? undefined : table[stem];
  if (bare) return modified(stem, bare, mod!, leading);
  const prop = /^\[([a-z-]+):.+\]$/.exec(stem)?.[1];
  if (prop) return LINT_PROPS.has(prop) ? [prop] : undefined;
  return infer(stem, mod, leading);
}

/** The `allow` group of a property. */
export const GROUPS: Record<string, string> = {
  "font-size": "size",
  "line-height": "leading",
  "letter-spacing": "tracking",
  "font-weight": "weight",
  "font-variation-settings": "weight",
  "font-family": "family",
  "font-style": "style",
  "text-transform": "transform",
  "text-decoration": "decoration",
  "text-decoration-line": "decoration",
  "text-decoration-style": "decoration",
  "text-decoration-color": "decoration",
  "text-decoration-thickness": "decoration",
  "text-underline-offset": "decoration",
};
