// Find the responsive size pairs among a tally's combinations (`text-2xl md:text-4xl`) and draft a
// fluid() size for each one the markup uses at two or more sites.
//
// A fluid size reaches the pair's larger size at its breakpoint, as the pair does now, and its smaller
// size at FROM_REM (320px, the narrowest width WCAG's reflow criterion tests), growing in between.
// Pairs whose ranges match share one: the range the most fluid sizes use is `default`, which fluid()
// uses with no range of its own, another shared range takes its breakpoint's name, and a range only one
// fluid size uses is written inline.

import { ROOT_PX, round } from "./css-lib.mjs";

export const FROM_REM = 20;
const rem = (px) => round(px / ROOT_PX);

/** A condition's breakpoint width in rem: a theme breakpoint (`md`) or `min-[900px]`. */
function widthOf(cond, breakpoints) {
  const named = breakpoints.find((b) => b.name === cond);
  if (named) return named.rem;
  const m = /^min-\[(\d*\.?\d+)(px|rem)\]$/.exec(cond);
  return m ? (m[2] === "px" ? +m[1] / ROOT_PX : +m[1]) : undefined;
}

/**
 * The pairs, each with its sizes, uses, the combinations that use it and its proposal, and the named
 * ranges the fluid ones share.
 */
export function fluidSizes(combinations, breakpoints) {
  const pairs = new Map();
  for (const c of combinations) {
    if (!c.uses) continue;
    const base = c.resolved?.base?.["font-size"]?.px;
    if (base === undefined) continue;
    const steps = Object.entries(c.resolved)
      .filter(([cond, v]) => cond !== "base" && v["font-size"]?.px !== undefined)
      .map(([cond, v]) => ({ cond, px: v["font-size"].px, rem: widthOf(cond, breakpoints) }))
      .filter((s) => s.rem !== undefined)
      .sort((a, b) => a.rem - b.rem);
    if (!steps.length) continue;
    const key = [base, ...steps.map((s) => `${s.cond}:${s.px}`)].join("|");
    const p = pairs.get(key) ?? {
      text: [`${base}px`, ...steps.map((s) => `${s.px}px at ${s.cond} (${s.rem}rem)`)].join(" → "),
      min: base,
      max: steps.at(-1).px,
      to: steps.at(-1).rem,
      grows: steps.every((s, i) => s.px > (i ? steps[i - 1].px : base)),
      uses: 0,
      usedBy: [],
    };
    p.uses += c.uses;
    p.usedBy.push({ classes: c.classes, uses: c.uses });
    pairs.set(key, p);
  }

  const list = [...pairs.values()];
  for (const p of list) {
    if (!p.grows) p.keep = "it doesn't grow at each breakpoint";
    else if (p.uses < 2) p.keep = "used once";
    else p.fluid = `fluid(${rem(p.min)}, ${rem(p.max)})`;
  }
  // Ranges: one per `to`, shared by the fluid sizes that end there.
  const byTo = Map.groupBy(
    list.filter((p) => p.fluid),
    (p) => p.to,
  );
  const ranked = [...byTo.entries()].sort(
    ([toA, a], [toB, b]) =>
      b.length - a.length ||
      b.reduce((n, p) => n + p.uses, 0) - a.reduce((n, p) => n + p.uses, 0) ||
      toA - toB,
  );
  const ranges = [];
  ranked.forEach(([to, ps], i) => {
    const bp = breakpoints.find((b) => b.rem === to)?.name;
    const name =
      i === 0 && ps.length > 1 ? "default" : ps.length > 1 ? (bp ?? `w${to}`) : undefined;
    for (const p of ps) p.range = name ?? `{ from: ${FROM_REM}, to: ${to} }`;
    if (name) ranges.push({ name, from: FROM_REM, to, unit: "vw", pairs: ps });
  });
  list.sort((a, b) => b.max - a.max || b.min - a.min);
  list.forEach((p, i) => {
    p.id = `F${i + 1}`;
  });
  return { pairs: list, ranges };
}
