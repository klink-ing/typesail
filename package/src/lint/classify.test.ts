import { assert, test } from "vitest";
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

test("classify: arbitrary values and unlisted numbers follow Tailwind's inference", () => {
  const c = (s: string) => classify(s, {});
  // text-*: a size only for sizes; colors and variables are colors.
  assert.deepEqual(c("text-[13px]"), ["font-size"]);
  assert.deepEqual(c("text-[0.7rem]"), ["font-size"]);
  assert.deepEqual(c("text-[10dvmin]"), ["font-size"]);
  assert.deepEqual(c("text-[120%]"), ["font-size"]);
  assert.deepEqual(c("text-[calc(1rem+2px)]"), ["font-size"]);
  assert.deepEqual(c("text-[length:var(--x)]"), ["font-size"]);
  assert.deepEqual(c("text-(length:--x)"), ["font-size"]);
  assert.equal(c("text-[#333]"), undefined);
  assert.equal(c("text-(--brand)"), undefined);
  assert.equal(c("text-[var(--x)]"), undefined);
  // font-*: numbers and variables are weights, anything else a family.
  assert.deepEqual(c("font-[650]"), ["font-weight"]);
  assert.deepEqual(c("font-(--w)"), ["font-weight"]);
  assert.deepEqual(c("font-[Inter]"), ["font-family"]);
  assert.deepEqual(c("font-[family-name:var(--f)]"), ["font-family"]);
  assert.equal(c("font-700"), undefined);
  // Roots that always set one property.
  assert.deepEqual(c("leading-13"), ["line-height"]);
  assert.deepEqual(c("leading-[1.2]"), ["line-height"]);
  assert.deepEqual(c("tracking-[0.1em]"), ["letter-spacing"]);
  assert.deepEqual(c("-tracking-[0.1em]"), ["letter-spacing"]);
  assert.deepEqual(c("underline-offset-3"), ["text-underline-offset"]);
  assert.deepEqual(c("decoration-3"), ["text-decoration-thickness"]);
  assert.deepEqual(c("decoration-[0.1em]"), ["text-decoration-thickness"]);
  assert.deepEqual(c("decoration-[#f00]"), ["text-decoration-color"]);
  // Arbitrary properties go by the property.
  assert.deepEqual(c("[font-size:13px]"), ["font-size"]);
  assert.deepEqual(c("[text-transform:uppercase]"), ["text-transform"]);
  assert.equal(c("[color:red]"), undefined);
  // Unlisted names that aren't numbers mean nothing.
  assert.equal(c("leading-trim"), undefined);
});
