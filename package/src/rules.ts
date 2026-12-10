/**
 * The CSS both targets emit, as selectors and declarations. The Tailwind target writes
 * these as text; the Panda target turns them into style objects. What differs between
 * them is where each piece goes (layers, utilities, text styles), not what it says.
 */
import type { Decl, Model, ResolvedPreset, Resolved } from "./resolve";

/** Declarations in order: `[property, value]`. */
export type Decls = [prop: string, value: string][];

/** A rule's own declarations, plus blocks nested under `&<suffix>`. */
export interface Block {
  decls: Decls;
  nested: [suffix: string, decls: Decls][];
}

/**
 * A style's declarations: its own, and every per-style variable. With `reader`, the
 * properties mods share go through `--type-m-*`, for a target whose mods reach a style
 * through the reader rule.
 */
export function styleBlock(m: Model, r: Resolved, reader = true): Block {
  const v = m.n.v;
  const decls: Decls = [[v("base"), r.size]];
  const nested = new Map<string, Decls>();
  for (const d of r.own) {
    if (d.sel) {
      const list = nested.get(d.sel) ?? [];
      list.push([d.prop, d.value]);
      nested.set(d.sel, list);
    } else if (reader && m.shared.includes(d.prop)) {
      decls.push([d.prop, `var(${v(`m-${d.prop}`)}, ${d.value})`]);
    } else {
      decls.push([d.prop, d.value]);
    }
  }
  for (const key of m.perStyle) decls.push([v(key), r.context.get(key)!]);
  return { decls, nested: [...nested] };
}

/** Declarations with nesting selectors, grouped into a rule's own and its nested blocks. */
export function declBlock(list: Decl[]): Block {
  const decls: Decls = [];
  const nested = new Map<string, Decls>();
  for (const d of list) {
    if (d.sel) nested.set(d.sel, [...(nested.get(d.sel) ?? []), [d.prop, d.value]]);
    else decls.push([d.prop, d.value]);
  }
  return { decls, nested: [...nested] };
}

/** Context variables nobody overrides, set once on `:root`. */
export function rootDecls(m: Model): Decls {
  return [...m.rootVars].map(([k, val]) => [m.n.v(k), val]);
}

/** One rule per element and nesting suffix: its tags, reading the element's variables. */
export function elementRules(m: Model): { selectors: string[]; decls: Decls }[] {
  const v = m.n.v;
  const out: { selectors: string[]; decls: Decls }[] = [];
  for (const info of m.parts.values()) {
    if (info.kind !== "element") continue;
    const bySel = new Map<string, Decls>();
    for (const pv of info.vars) {
      const list = bySel.get(pv.sel) ?? [];
      list.push([pv.prop, `var(${v(`${info.name}-${pv.slug}`)}, revert-layer)`]);
      bySel.set(pv.sel, list);
    }
    for (const [sel, decls] of bySel) out.push({ selectors: info.tags.map((s) => s + sel), decls });
  }
  return out;
}

/** A rich preset's rules. With `scope`, selectors are relative to `@scope (root) to (limit)`. */
export interface RichRules {
  scope?: { root: string; limit: string };
  rules: { selectors: string[]; block: Block }[];
}

/**
 * A rich-text preset ("prose" in Tailwind's typography plugin). `classOf` gives the
 * selector for a preset's class, or for the `none` boundary, so each target can name
 * them its own way. `scoping` decides how a preset stops at boundaries.
 */
export function richRules(
  m: Model,
  p: ResolvedPreset,
  classOf: (preset: ResolvedPreset | "none") => string,
  reader = true,
): RichRules {
  const { cfg } = m;
  // Selectors relative to the preset element. Block spacing, then the preset's own
  // blocks: typesail writes no block values itself.
  const rules: [string, Block][] = [
    [
      ":where(p, ul, ol, blockquote, pre, table, figure, hr, h1, h2, h3, h4, h5, h6) + :where(*)",
      { decls: [["margin-top", p.blockSpacing]], nested: [] },
    ],
    ...p.blocks.map(([sel, decls]): [string, Block] => [`:where(${sel})`, declBlock(decls)]),
    ...p.headings.map(([h, r]): [string, Block] => [`:where(${h})`, styleBlock(m, r, reader)]),
  ];

  const self = classOf(p);
  const scoping = typeof cfg.scoping === "object" ? cfg.scoping.mode : (cfg.scoping ?? "compat");
  const depth = typeof cfg.scoping === "object" ? (cfg.scoping.depth ?? 1) : 1;
  // Where this preset stops: the boundary, and any other preset nested inside it.
  const others = [classOf("none"), ...m.presets.filter((o) => o !== p).map(classOf)].join(", ");
  const container = styleBlock(m, p.container, reader);

  if (scoping === "native") {
    return {
      scope: { root: self, limit: others },
      rules: [
        { selectors: [":scope"], block: container },
        ...rules.map(([sel, block]) => ({ selectors: [sel], block })),
      ],
    };
  }

  const selectorsFor = (sel: string) => {
    if (scoping === "off") return [`${self} ${sel}`];
    // Apply when the nearest rich ancestor (preset or boundary) is this preset. Read
    // the chain of rich ancestors from the root: it must end in this preset. Selector j
    // matches chains that switch away from this preset and back exactly j times, so
    // j = 0…depth is exact to that depth, and deeper chains fall through unstyled.
    // Like @scope's limit, a boundary or nested preset is itself outside the preset.
    const o = `:is(${others})`;
    return Array.from({ length: depth + 1 }, (_, j) => {
      const chain = [self, ...Array.from({ length: j }, () => `${o} ${self}`)].join(" ");
      return `:where(${chain}) ${sel}:not(:where(${chain} ${o}, ${chain} ${o} *))`;
    });
  };
  return {
    rules: [
      { selectors: [self], block: container },
      ...rules.map(([sel, block]) => ({ selectors: selectorsFor(sel), block })),
    ],
  };
}
