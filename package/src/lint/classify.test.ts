import { readFileSync } from "node:fs";
import path from "node:path";
import { __unstable__loadDesignSystem } from "tailwindcss";
import { assert, test } from "vitest";
import { LINT_PROPS } from "../manifest";
import { classifyTailwind } from "../tailwind";
import { classify, parseClass, withBase } from "./classify";

test("parseClass splits variants and important markers, outside brackets", () => {
  assert.deepEqual(parseClass("md:hover:text-sm"), {
    variants: "md:hover:",
    base: "text-sm",
    important: "",
  });
  assert.deepEqual(parseClass("text-sm!"), { variants: "", base: "text-sm", important: "suffix" });
  assert.deepEqual(parseClass("md:!text-sm"), {
    variants: "md:",
    base: "text-sm",
    important: "prefix",
  });
  // Colons inside an arbitrary variant or property don't split.
  assert.deepEqual(parseClass("[&:hover]:[font-size:13px]"), {
    variants: "[&:hover]:",
    base: "[font-size:13px]",
    important: "",
  });
  assert.equal(withBase(parseClass("md:old!"), "new"), "md:new!");
  assert.equal(withBase(parseClass("md:!old"), "new"), "md:!new");
});

test("classify: the manifest's table first, modifiers stripped", () => {
  const table = { "text-sm": ["font-size", "line-height"], "font-heading": ["font-family"] };
  assert.deepEqual(classify("text-sm", table), ["font-size", "line-height"]);
  assert.deepEqual(classify("text-sm/6", table), ["font-size", "line-height"]);
  assert.deepEqual(classify("font-heading", table), ["font-family"]);
  // Not in the table, and not a form Tailwind infers: a color, a custom utility.
  assert.equal(classify("text-red-500", table), undefined);
  assert.equal(classify("text-link", table), undefined);
  assert.equal(classify("text-trim-cap", table), undefined);
});

/**
 * Every class the lint has to infer, grouped by the branch of the copy it takes, with what
 * the installed Tailwind sets for it: its properties in order, or null for no CSS at all.
 */
const INFERRED: Record<string, string[] | null> = {
  // text-[…]: a size for lengths, percentages and size keywords; anything else a color.
  "text-[13px]": ["font-size"],
  "text-[0.7rem]": ["font-size"],
  "text-[10dvmin]": ["font-size"],
  "text-[1Q]": ["font-size"],
  "text-[1e3px]": ["font-size"],
  "text-[120%]": ["font-size"],
  "text-[x-large]": ["font-size"],
  "text-[larger]": ["font-size"],
  "text-[calc(1rem+2px)]": ["font-size"],
  "text-[round(1.3rem,1px)]": ["font-size"],
  "text-[--spacing(4)]": ["font-size"],
  "text-[0]": ["color"],
  "text-[1.5]": ["color"],
  "text-[#333]": ["color"],
  "text-[rgb(calc(1)_0_0)]": ["color"],
  "text-[var(--x)]": ["color"],
  "text-[--x]": ["color"],
  "text-(--brand)": ["color"],
  // text- type hints: the size types are sizes, any other hint a color.
  "text-[length:var(--x)]": ["font-size"],
  "text-(length:--x)": ["font-size"],
  "text-[size:13px]": ["font-size"],
  "text-[percentage:50%]": ["font-size"],
  "text-[absolute-size:large]": ["font-size"],
  "text-[relative-size:larger]": ["font-size"],
  "text-[color:red]": ["color"],
  "text-[number:2]": ["color"],
  // A modifier on a size sets the line height too; on a color, the opacity.
  "text-[13px]/6": ["font-size", "line-height"],
  "text-[13px]/[1.2]": ["font-size", "line-height"],
  "text-[13px]/tight": ["font-size", "line-height"],
  "text-[13px]/none": ["font-size", "line-height"],
  "text-(length:--x)/(--l)": ["font-size", "line-height"],
  "text-[13px]/1.3": null,
  "text-[#333]/50": ["color"],
  // Forms Tailwind doesn't accept: (…) without a variable, a negative, a bare number.
  "text-(13px)": null,
  "-text-[13px]": null,
  "text-13": null,
  // font-[…]: a family for family names, a weight for anything else, variables included.
  "font-[Inter]": ["font-family"],
  "font-[Inter,_sans-serif]": ["font-family"],
  "font-[serif]": ["font-family"],
  "font-[--w]": ["font-family"],
  "font-[650]": ["font-weight"],
  "font-[1e2]": ["font-weight"],
  "font-[calc(100*7)]": ["font-weight"],
  "font-[1px]": ["font-weight"],
  "font-[700_Inter]": ["font-weight"],
  "font-[var(--w)]": ["font-weight"],
  "font-[var(--a),serif]": ["font-weight"],
  "font-(--w)": ["font-weight"],
  // font- type hints: the name types are families, any other hint a weight.
  "font-[family-name:var(--f)]": ["font-family"],
  "font-(family-name:--f)": ["font-family"],
  "font-[generic-name:x]": ["font-family"],
  "font-[number:var(--w)]": ["font-weight"],
  "font-[weight:600]": ["font-weight"],
  "font-[length:2px]": ["font-weight"],
  // font- takes no modifier and no negative; (…) holds a variable; bare numbers aren't weights.
  "font-[650]/50": null,
  "-font-[650]": null,
  "font-(Inter)": null,
  "font-700": null,
  // leading-: any value; bare numbers are spacing multiples of 0.25; no negative.
  "leading-[1.2]": ["line-height"],
  "leading-(--x)": ["line-height"],
  "leading-[length:2px]": ["line-height"],
  "leading-13": ["line-height"],
  "leading-1.5": ["line-height"],
  "leading-1.3": null,
  "leading-01": null,
  "leading-trim": null,
  "-leading-3": null,
  "-leading-[1.2]": null,
  "leading-[1.2]/2": null,
  "leading-3/2": null,
  // tracking-: any value, negatives too; no bare numbers.
  "tracking-[0.1em]": ["letter-spacing"],
  "-tracking-[0.1em]": ["letter-spacing"],
  "tracking-(--x)": ["letter-spacing"],
  "tracking-[color:red]": ["letter-spacing"],
  "tracking-13": null,
  "-tracking-13": null,
  "tracking-[0.1em]/2": null,
  // underline-offset-: any value, negatives too; bare numbers are whole pixels.
  "underline-offset-[3px]": ["text-underline-offset"],
  "-underline-offset-[3px]": ["text-underline-offset"],
  "underline-offset-(--x)": ["text-underline-offset"],
  "underline-offset-[color:red]": ["text-underline-offset"],
  "underline-offset-3": ["text-underline-offset"],
  "-underline-offset-3": ["text-underline-offset"],
  "underline-offset-1.5": null,
  "underline-offset-03": null,
  "underline-offset-foo": null,
  "underline-offset-[3px]/2": null,
  "underline-offset-3/2": null,
  // decoration-[…]: a thickness for lengths and percentages, anything else a color.
  "decoration-[0.1em]": ["text-decoration-thickness"],
  "decoration-[10%]": ["text-decoration-thickness"],
  "decoration-[calc(1px+1px)]": ["text-decoration-thickness"],
  "decoration-[0]": ["text-decoration-color"],
  "decoration-[from-font]": ["text-decoration-color"],
  "decoration-[auto]": ["text-decoration-color"],
  "decoration-[#f00]": ["text-decoration-color"],
  "decoration-[--x]": ["text-decoration-color"],
  "decoration-(--x)": ["text-decoration-color"],
  // decoration- type hints: length and percentage are thicknesses, any other hint a color.
  "decoration-[length:2px]": ["text-decoration-thickness"],
  "decoration-(length:--x)": ["text-decoration-thickness"],
  "decoration-[percentage:10%]": ["text-decoration-thickness"],
  "decoration-[number:2]": ["text-decoration-color"],
  // Bare numbers are whole pixels; a modifier is a color's opacity; no negative.
  "decoration-3": ["text-decoration-thickness"],
  "decoration-1.5": null,
  "decoration-3/50": null,
  "decoration-[0.1em]/50": null,
  "decoration-[#f00]/50": ["text-decoration-color"],
  "-decoration-3": null,
  "-decoration-[2px]": null,
  // Arbitrary properties set the property they name, modifier or not; no negative.
  "[font-size:13px]": ["font-size"],
  "[text-transform:uppercase]": ["text-transform"],
  '[font-variation-settings:"wght"_600]': ["font-variation-settings"],
  "[color:red]": ["color"],
  "[font-size:13px]/50": ["font-size"],
  "-[font-size:13px]": null,
};

const twDir = path.resolve(import.meta.dirname, "../../node_modules/tailwindcss");

/** What the installed Tailwind writes for each class, with its default theme. */
async function tailwindCss(classes: string[]) {
  const ds = await __unstable__loadDesignSystem('@import "tailwindcss";', {
    base: twDir,
    loadStylesheet: async (id, base) => {
      const p = id === "tailwindcss" ? path.join(twDir, "index.css") : path.resolve(base, id);
      return { path: p, base: path.dirname(p), content: readFileSync(p, "utf8") };
    },
  });
  return ds.candidatesToCss(classes);
}

/** The properties a class's CSS declares, in order, leaving out custom properties and `@property`. */
function declared(css: string): string[] {
  const out: string[] = [];
  for (const m of css.split("@property")[0]!.matchAll(/^\s*([a-z][a-z-]*)\s*:/gm)) {
    if (!out.includes(m[1]!)) out.push(m[1]!);
  }
  return out;
}

test("classify: arbitrary values and unlisted numbers read as Tailwind's design system reads them", async () => {
  const classes = Object.keys(INFERRED);
  const css = await tailwindCss(classes);
  const tailwind = Object.fromEntries(
    classes.map((c, i) => [c, css[i] == null ? null : declared(css[i])]),
  );
  // The lint answers with the type properties only: a color and no CSS both read as none.
  const typeProps = Object.fromEntries(
    classes.map((c) => [c, (tailwind[c] ?? []).filter((p) => LINT_PROPS.has(p))]),
  );
  const lint = Object.fromEntries(classes.map((c) => [c, classify(c, {}) ?? []]));
  assert.deepEqual(lint, typeProps, "the lint reads a class differently from Tailwind");
  assert.deepEqual(tailwind, INFERRED, "Tailwind no longer reads a class as INFERRED records");
});

/**
 * Classes with a `/` modifier on a class in the manifest's table, or on an arbitrary text
 * size, with what Tailwind's default theme sets for each: only text sizes and colors take
 * a modifier, and a size's named modifier must be a `--leading-*` theme value.
 */
const MODIFIED: Record<string, string[] | null> = {
  "text-sm/6": ["font-size", "line-height"],
  "text-sm/tight": ["font-size", "line-height"],
  "text-sm/none": ["font-size", "line-height"],
  "text-sm/[1.2]": ["font-size", "line-height"],
  "text-sm/(--x)": ["font-size", "line-height"],
  "text-sm/foo": null,
  "text-sm/1.3": null,
  "text-[13px]/foo": null,
  "decoration-red-500/50": ["text-decoration-color"],
  "font-bold/50": null,
  "font-sans/50": null,
  "leading-6/2": null,
  "leading-tight/2": null,
  "tracking-wide/2": null,
  "italic/50": null,
  "uppercase/50": null,
  "underline/50": null,
  "decoration-2/50": null,
  "underline-offset-2/50": null,
};

test("classify: a modifier counts only where Tailwind's default theme accepts it", async () => {
  const theme = await classifyTailwind({
    typesail: { path: path.join(twDir, "typography.css"), content: "" },
    base: twDir,
    relTo: twDir,
  });
  const classes = Object.keys(MODIFIED);
  const css = await tailwindCss(classes);
  const tailwind = Object.fromEntries(
    classes.map((c, i) => [c, css[i] == null ? null : declared(css[i])]),
  );
  const typeProps = Object.fromEntries(
    classes.map((c) => [c, (tailwind[c] ?? []).filter((p) => LINT_PROPS.has(p))]),
  );
  const leading = new Set(theme.leading);
  const lint = Object.fromEntries(
    classes.map((c) => [c, classify(c, theme.classes, leading) ?? []]),
  );
  assert.deepEqual(lint, typeProps, "the lint reads a class differently from Tailwind");
  assert.deepEqual(tailwind, MODIFIED, "Tailwind no longer reads a class as MODIFIED records");
}, 30_000);
