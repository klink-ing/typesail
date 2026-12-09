/**
 * The CSS both targets emit, as selectors and declarations. The Tailwind target writes
 * these as text; the Panda target turns them into style objects. What differs between
 * them is where each piece goes (layers, utilities, text styles), not what it says.
 */
import type { Model, ResolvedPreset, Resolved } from "./resolve";

/** Declarations in order: `[property, value]`. */
export type Decls = [prop: string, value: string][];

/** A rule's own declarations, plus blocks nested under `&<suffix>`. */
export interface Block {
  decls: Decls;
  nested: [suffix: string, decls: Decls][];
}

/** A style's declarations: its own (shared ones through `--type-m-*`) and every per-style variable. */
export function styleBlock(m: Model, r: Resolved): Block {
  const v = m.n.v;
  const decls: Decls = [[v("base"), r.size]];
  const nested = new Map<string, Decls>();
  for (const d of r.own) {
    if (d.sel) {
      const list = nested.get(d.sel) ?? [];
      list.push([d.prop, d.value]);
      nested.set(d.sel, list);
    } else if (m.shared.includes(d.prop)) {
      decls.push([d.prop, `var(${v(`m-${d.prop}`)}, ${d.value})`]);
    } else {
      decls.push([d.prop, d.value]);
    }
  }
  for (const key of m.perStyle) decls.push([v(key), r.context.get(key)!]);
  return { decls, nested: [...nested] };
}

/** Variables to register as non-inheriting: the active size, the mod readers and each mod's values. */
export function registeredVars(m: Model): string[] {
  const v = m.n.v;
  return [
    v("base"),
    ...m.shared.map((p) => v(`m-${p}`)),
    ...m.mods.flatMap((mod) => m.parts.get(mod)!.vars.map((pv) => v(`x-${mod}-${pv.slug}`))),
  ];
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

/** What a mod class sets: its non-inheriting `--type-x-<mod>-*` variables, from the context's values. */
export function modDecls(m: Model, mod: string): Decls {
  const v = m.n.v;
  return m.parts
    .get(mod)!
    .vars.map((pv) => [v(`x-${mod}-${pv.slug}`), `var(${v(`${mod}-${pv.slug}`)})`]);
}

/** `var(--type-x-<last>-…, var(… var(--type-x-<first>-…)))` over the mods setting it. */
function modChain(m: Model, prop: string, sel: string, fallback?: string): string | undefined {
  const v = m.n.v;
  const setters = m.mods.filter((mod) =>
    m.parts.get(mod)!.vars.some((pv) => pv.prop === prop && pv.sel === sel),
  );
  if (!setters.length) return undefined;
  let chain = fallback;
  for (const mod of setters) {
    const pv = m.parts.get(mod)!.vars.find((x) => x.prop === prop && x.sel === sel)!;
    chain =
      chain === undefined
        ? `var(${v(`x-${mod}-${pv.slug}`)})`
        : `var(${v(`x-${mod}-${pv.slug}`)}, ${chain})`;
  }
  return chain;
}

/**
 * The mod reader: for each property the given mods set, which mod wins (declared later
 * wins), applied to the element. Shared type properties go through `--type-m-*`, so a
 * style class on the same element reads the mod's value. A property no applied mod sets
 * falls back with `revert-layer` to the layer below the reader.
 *
 * Grouped by nesting suffix; `""` is the element itself.
 */
export function readerBlocks(m: Model, mods: string[] = m.mods): [suffix: string, Decls][] {
  const v = m.n.v;
  const bySel = new Map<string, Set<string>>();
  for (const mod of mods) {
    for (const pv of m.parts.get(mod)!.vars) {
      const set = bySel.get(pv.sel) ?? new Set();
      set.add(pv.prop);
      bySel.set(pv.sel, set);
    }
  }
  const out: [string, Decls][] = [];
  for (const [s, props] of bySel) {
    const decls: Decls = [];
    for (const p of [...props].sort()) {
      if (!s && m.shared.includes(p)) {
        decls.push([v(`m-${p}`), modChain(m, p, s)!], [p, `var(${v(`m-${p}`)}, revert-layer)`]);
      } else {
        decls.push([p, modChain(m, p, s, "revert-layer")!]);
      }
    }
    out.push([s, decls]);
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
): RichRules {
  const { cfg } = m;
  const plain = (decls: Decls): Block => ({ decls, nested: [] });
  // Selectors relative to the preset element.
  const rules: [string, Block][] = [
    [
      ":where(p, ul, ol, blockquote, pre, table, figure, hr, h1, h2, h3, h4, h5, h6) + :where(*)",
      plain([["margin-top", p.blockSpacing]]),
    ],
    [
      ":where(ul)",
      plain([
        ["list-style", "disc"],
        ["padding-inline-start", "1.5em"],
      ]),
    ],
    [
      ":where(ol)",
      plain([
        ["list-style", "decimal"],
        ["padding-inline-start", "1.5em"],
      ]),
    ],
    [
      ":where(blockquote)",
      plain([
        ["border-inline-start", "3px solid currentColor"],
        ["padding-inline-start", "1em"],
        ["opacity", "0.8"],
      ]),
    ],
    ...p.headings.map(([h, r]): [string, Block] => [`:where(${h})`, styleBlock(m, r)]),
  ];

  const self = classOf(p);
  const scoping = typeof cfg.scoping === "object" ? cfg.scoping.mode : (cfg.scoping ?? "compat");
  const depth = typeof cfg.scoping === "object" ? (cfg.scoping.depth ?? 1) : 1;
  // Where this preset stops: the boundary, and any other preset nested inside it.
  const others = [classOf("none"), ...m.presets.filter((o) => o !== p).map(classOf)].join(", ");
  const container = styleBlock(m, p.container);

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
    const o = `:is(${others})`;
    return Array.from({ length: depth + 1 }, (_, j) => {
      const chain = [self, ...Array.from({ length: j }, () => `${o} ${self}`)].join(" ");
      return `:where(${chain}) ${sel}:not(:where(${chain} ${o} *))`;
    });
  };
  return {
    rules: [
      { selectors: [self], block: container },
      ...rules.map(([sel, block]) => ({ selectors: selectorsFor(sel), block })),
    ],
  };
}
