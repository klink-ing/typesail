// Find the near-duplicates and one-off values among a tally's combinations.
//
// Each combination gives a reading for its base values, and one for each variant that changes a type
// property (`md:text-4xl`). Two values no further apart than the threshold are a near pair. The proposal
// merges each value into at most one more-used value, so no merge forks or chains, and lists every near
// pair with what it proposes. Sizes pair up first. Leading and tracking pair up among the readings whose
// sizes go to the same size. A value used once that stays as it is, and takes no other, is an outlier.
//
// With an existing system, its defined values are fixed: a value outside them goes to the nearest one
// within the threshold, and each near pair joins a value outside the system to a defined one, which is
// always kept. Any value outside the system that no merge takes is an outlier, however often it's used.
import { round, TYPE } from "./css-lib.mjs";

export const DEFAULT_THRESHOLDS = { size: 1, leading: 0.1, tracking: 0.01 };
const EPS = 1e-6;
/** A merge's or outlier's property, with the sizes its leading or tracking is at: `line-height at 13–14px`. */
export const scoped = (o) => `${o.property}${o.scope ? ` ${o.scope}` : ""}`;

/** One reading per combination and condition: { size, leading, tracking, family, weight, transform, style, cond, uses, key }. */
export function readings(combinations) {
  const out = [];
  for (const c of combinations) {
    if (!c.uses) continue;
    const base = c.resolved?.base ?? {};
    const conds = Object.keys(c.resolved ?? {}).filter((k) => k !== "base");
    const variants = [["", base]];
    for (const cond of conds) {
      const changed = c.resolved[cond];
      if (Object.keys(changed).some((p) => TYPE.includes(p)))
        variants.push([cond, { ...base, ...changed }]);
    }
    for (const [cond, v] of variants) {
      const size = v["font-size"]?.px;
      if (size === undefined) continue;
      out.push({
        size,
        leading: v["line-height"]?.ratio,
        leadingPx: v["line-height"]?.px,
        tracking: v["letter-spacing"]?.em ?? 0,
        trackingSet: v["letter-spacing"] !== undefined,
        family: v["font-family"]?.css,
        weight: v["font-weight"]?.css,
        transform: v["text-transform"]?.css,
        style: v["font-style"]?.css,
        cond,
        uses: c.uses,
        key: c.key,
        classes: c.classes,
      });
    }
  }
  return out;
}

/**
 * Near pairs of values within `limit`, and the value each one goes to: the most-used values take the
 * values near them first (on a tie, the larger value goes first), so each value goes to at most one
 * other, and a value that takes others goes nowhere. The pairs are each value with its neighbour, plus
 * each value with the one it goes to.
 */
function near(counts, limit) {
  const sorted = [...counts.keys()].sort((a, b) => a - b);
  const group = new Map();
  for (const v of [...sorted].sort((a, b) => counts.get(b) - counts.get(a) || b - a)) {
    if (group.has(v)) continue;
    group.set(v, v);
    for (const o of sorted) if (!group.has(o) && Math.abs(o - v) <= limit + EPS) group.set(o, v);
  }
  const pairs = new Map();
  const add = (a, b) =>
    pairs.set(`${Math.min(a, b)}|${Math.max(a, b)}`, [Math.min(a, b), Math.max(a, b)]);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] <= limit + EPS) add(sorted[i - 1], sorted[i]);
  }
  for (const [v, to] of group) if (v !== to) add(v, to);
  return { sorted, pairs: [...pairs.values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]), group };
}

/**
 * Near pairs with fixed values: each other value goes to the nearest fixed value within `limit` (on a
 * tie, the more-used, then the larger), and the pairs are each other value with each fixed value near it.
 */
function nearFixed(counts, fixed, limit) {
  const sorted = [...counts.keys()].sort((a, b) => a - b);
  const group = new Map();
  const pairs = [];
  for (const v of sorted) {
    if (fixed.has(v)) {
      group.set(v, v);
      continue;
    }
    const near = [...fixed]
      .filter((f) => Math.abs(f - v) <= limit + EPS)
      .sort((a, b) => Math.abs(a - v) - Math.abs(b - v) || counts.get(b) - counts.get(a) || b - a);
    group.set(v, near[0] ?? v);
    for (const f of near) pairs.push([Math.min(v, f), Math.max(v, f)]);
  }
  return { sorted, pairs: pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]), group };
}

const tally = (rs, value) => {
  const m = new Map();
  for (const r of rs) {
    const v = value(r);
    if (v === undefined) continue;
    m.set(v, (m.get(v) ?? 0) + r.uses);
  }
  return m;
};
const usedBy = (rs, test) => {
  const m = new Map();
  for (const r of rs) if (test(r)) m.set(r.key, { classes: r.classes, uses: r.uses, cond: r.cond });
  return [...m.values()];
};
const span = (vals, unit) => {
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  return lo === hi ? `${round(lo)}${unit}` : `${round(lo)}–${round(hi)}${unit}`;
};

/**
 * `defined`, for a project with a type system of its own, lists its defined styles' values:
 * [{ size, leading, tracking }] in px, ratio and em.
 */
export function consolidate(combinations, thresholds = DEFAULT_THRESHOLDS, defined) {
  const rs = readings(combinations);
  const candidates = [];
  const outliers = [];
  const pairUp = (rs, property, value, limit, unit, scope, fixed) => {
    const counts = tally(rs, value);
    // A defined value counts even where the markup doesn't use it.
    for (const v of fixed ?? []) if (!counts.has(v)) counts.set(v, 0);
    const { sorted, pairs, group } = fixed ? nearFixed(counts, fixed, limit) : near(counts, limit);
    const fmt = (v) => `${round(v)}${unit}`;
    for (const [a, b] of pairs) {
      // A pair whose values go to each other is a proposed merge. Any other pair is kept apart, because
      // one of its values goes to a third value, or takes others itself.
      const into = group.get(a) === b ? [b, a] : group.get(b) === a ? [a, b] : undefined;
      const [keep, merge] =
        into ??
        (fixed
          ? fixed.has(a)
            ? [a, b]
            : [b, a]
          : counts.get(a) > counts.get(b) || (counts.get(a) === counts.get(b) && a > b)
            ? [a, b]
            : [b, a]);
      candidates.push({
        property,
        scope,
        keep: fmt(keep),
        merge: fmt(merge),
        difference: fmt(Math.abs(b - a)),
        uses: [counts.get(keep), counts.get(merge)],
        tie: !fixed && counts.get(a) === counts.get(b),
        mergeUsedBy: usedBy(rs, (r) => value(r) === merge),
        proposal: into ? "merge" : "keep both",
        // Each value that goes elsewhere, and the pair's other value when it lost to that one on a tie.
        goesTo: into
          ? []
          : [a, b]
              .filter((v) => group.get(v) !== v)
              .map((v) => {
                const to = group.get(v);
                const other = v === a ? b : a;
                const tie =
                  group.get(other) === other &&
                  counts.get(other) === counts.get(to) &&
                  (!fixed || Math.abs(Math.abs(other - v) - Math.abs(to - v)) < EPS);
                return [fmt(v), fmt(to), tie ? fmt(other) : undefined];
              }),
      });
    }
    // A value used once that keeps its own place and takes no other is an outlier; with a system, any
    // value outside it that no merge takes is one, and its nearest values are the defined ones.
    const kept = sorted.filter((v) => group.get(v) === v);
    for (const v of kept) {
      if (
        fixed
          ? fixed.has(v)
          : counts.get(v) !== 1 || sorted.some((o) => o !== v && group.get(o) === v)
      )
        continue;
      const others = fixed ? [...fixed] : kept.filter((o) => o !== v);
      if (!others.length) continue;
      const d = Math.min(...others.map((o) => Math.abs(o - v)));
      outliers.push({
        property,
        scope,
        value: fmt(v),
        uses: counts.get(v),
        nearest: others.filter((o) => Math.abs(Math.abs(o - v) - d) < EPS).map(fmt),
        difference: fmt(d),
        usedBy: usedBy(rs, (r) => value(r) === v),
      });
    }
    return group;
  };

  // Sizes, then leading and tracking within each group of near sizes. With a system, only the groups
  // around a defined size, against the leading and tracking defined at it.
  const fixedOf = (pick, list = defined) =>
    list && new Set(list.map(pick).filter((v) => v !== undefined));
  const sizeGroup = pairUp(
    rs,
    "font-size",
    (r) => r.size,
    thresholds.size,
    "px",
    undefined,
    fixedOf((d) => d.size),
  );
  const bySize = Map.groupBy(rs, (r) => sizeGroup.get(r.size));
  for (const [size, group] of bySize) {
    const at = defined?.filter((d) => d.size === size);
    if (at && !at.length) continue;
    const scope = span([...(at ? [size] : []), ...group.map((r) => r.size)], "px");
    const leading = fixedOf((d) => d.leading, at);
    if (!leading || leading.size)
      pairUp(
        group,
        "line-height",
        (r) => r.leading,
        thresholds.leading,
        "",
        `at ${scope}`,
        leading,
      );
    pairUp(
      group,
      "letter-spacing",
      (r) => r.tracking,
      thresholds.tracking,
      "em",
      `at ${scope}`,
      fixedOf((d) => d.tracking, at),
    );
  }

  // A pair kept apart names the merge that takes its value elsewhere.
  candidates.forEach((c, i) => {
    c.id = `M${i + 1}`;
  });
  for (const c of candidates) {
    c.goesTo = c.goesTo.map(([v, to, tie]) => {
      const m = candidates.find(
        (o) =>
          o.proposal === "merge" &&
          o.property === c.property &&
          o.scope === c.scope &&
          o.merge === v &&
          o.keep === to,
      );
      return `${v} goes to ${to}${m ? ` (${m.id})` : ""}${tie ? `: ${to} and ${tie} tie on uses, and the larger takes it` : ""}`;
    });
  }

  // Styles: size, then leading, tracking and family, with the weights and transforms used at each.
  const styles = new Map();
  for (const r of rs) {
    const key = [
      r.size,
      r.leading ?? "inherited",
      r.trackingSet ? r.tracking : "-",
      r.family ?? "-",
    ].join("|");
    const s = styles.get(key) ?? {
      size: r.size,
      leading: r.leading,
      leadingPx: r.leadingPx,
      tracking: r.trackingSet ? r.tracking : undefined,
      family: r.family,
      weights: {},
      transforms: {},
      uses: 0,
      combinations: [],
    };
    s.uses += r.uses;
    const w = r.weight ?? "unset";
    s.weights[w] = (s.weights[w] ?? 0) + r.uses;
    if (r.transform) s.transforms[r.transform] = (s.transforms[r.transform] ?? 0) + r.uses;
    if (r.style) s.transforms[r.style] = (s.transforms[r.style] ?? 0) + r.uses;
    s.combinations.push({ classes: r.classes, cond: r.cond, uses: r.uses });
    styles.set(key, s);
  }
  const sorted = [...styles.values()].sort(
    (a, b) =>
      a.size - b.size ||
      (a.leading ?? 0) - (b.leading ?? 0) ||
      (a.tracking ?? 0) - (b.tracking ?? 0),
  );
  return { readings: rs, styles: sorted, candidates, outliers };
}
