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

const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)$/;
const LENGTH =
  /^-?(?:\d+\.?\d*|\.\d+)(?:px|r?em|ex|r?ch|r?cap|r?ic|r?lh|[sdl]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max)|cm|mm|q|in|pt|pc)$/;
const MATH = /^(?:calc|min|max|clamp)\(/;
const PERCENT = /^-?(?:\d+\.?\d*|\.\d+)%$/;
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
const isLength = (v: string) => LENGTH.test(v) || MATH.test(v) || v === "0";
const isSize = (v: string) => isLength(v) || PERCENT.test(v) || SIZE_KEYWORDS.has(v);

/**
 * Tailwind's reading of `text-[…]`, `font-(…)` and friends, for values its class list
 * can't name. Mirrors Tailwind 4.3: `text-*` is a color unless the value is a size,
 * `font-*` is a weight for numbers and variables and a family otherwise.
 */
function infer(base: string): string[] | undefined {
  const m = /^-?(text|font|leading|tracking|decoration|underline-offset)-(.+)$/.exec(base);
  if (!m) return undefined;
  const [, root, raw] = m as unknown as [string, string, string];
  const arb = /^\[(.+)\]$/.exec(raw) ?? /^\((.+)\)$/.exec(raw);
  if (!arb) {
    // Bare values outside the class list: only plain numbers mean anything here.
    if (!NUMBER.test(raw)) return undefined;
    if (root === "leading") return ["line-height"];
    if (root === "underline-offset") return ["text-underline-offset"];
    if (root === "decoration") return ["text-decoration-thickness"];
    return undefined;
  }
  let value = arb[1]!.replaceAll("_", " ");
  let hint = "";
  const h = /^([a-z-]+):(.+)$/.exec(value);
  if (h && !value.startsWith("var(")) [, hint, value] = h as unknown as [string, string, string];
  const isVar = value.startsWith("--") || value.startsWith("var(");
  switch (root) {
    case "leading":
      return ["line-height"];
    case "tracking":
      return ["letter-spacing"];
    case "underline-offset":
      return ["text-underline-offset"];
    case "text":
      if (hint)
        return /^(length|percentage|absolute-size|relative-size)$/.test(hint)
          ? ["font-size"]
          : undefined;
      return !isVar && isSize(value) ? ["font-size"] : undefined;
    case "font":
      if (hint) {
        if (/^(number|weight)$/.test(hint)) return ["font-weight"];
        if (/^(family-name|generic-name)$/.test(hint)) return ["font-family"];
        return undefined;
      }
      return isVar || NUMBER.test(value) ? ["font-weight"] : ["font-family"];
    case "decoration":
      if (hint)
        return /^(length|percentage)$/.test(hint)
          ? ["text-decoration-thickness"]
          : ["text-decoration-color"];
      return !isVar &&
        (isLength(value) || PERCENT.test(value) || value === "from-font" || value === "auto")
        ? ["text-decoration-thickness"]
        : ["text-decoration-color"];
  }
  return undefined;
}

/** The lint properties a utility sets, in declaration order, or undefined for none. */
export function classify(base: string, table: Record<string, string[]>): string[] | undefined {
  const hit = table[base];
  if (hit) return hit;
  const slash = modifierAt(base);
  if (slash > 0) {
    const bare = table[base.slice(0, slash)];
    if (bare) return bare;
  }
  const prop = /^\[([a-z-]+):.+\]$/.exec(base)?.[1];
  if (prop) return LINT_PROPS.has(prop) ? [prop] : undefined;
  return infer(slash > 0 ? base.slice(0, slash) : base);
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
