/**
 * Config nodes: parsing the two node forms, applying snippets, and merging layers.
 * Nothing here knows about typography; it works on property bags.
 */
import {
  isFluid,
  keep,
  type CSSProperties,
  type ElementKeys,
  type Faces,
  type FluidSize,
  type Keep,
  type LayerKeys,
  type PartKeys,
  type RichKeys,
  type SizeKeys,
  type RoleConfig,
  type WeightKeys,
  type WeightName,
} from "./config";

export class TypesailError extends Error {}

/** A value in a style block: CSS text, a number, `keep`, or a `fluid()` size. */
export type Val = string | number | Keep | FluidSize;
/** A style block with camelCase keys, `--custom` keys and `&…` nested blocks. */
export interface Block {
  [key: string]: Val | Block;
}

/**
 * The config node or snippet that set each value, by `face` or by entry key:
 * `elements.code`, `roles.title.sizes.400`, `snippets.display` …
 */
export type From = Record<string, string>;

/** One version of an element or mod. `tags` and `mod` exist at the top level only. */
export interface PartV {
  face?: WeightName | Keep | undefined;
  style: Block;
  from: From;
  tags?: unknown;
  mod?: unknown;
}

/**
 * The node kinds of a part: an element or mod at the top level, or an override of one in
 * another layer. (resolve.ts's `PartKind` is only where a part is declared.)
 */
export type PartNodeKind = "element" | "mod" | "element override" | "mod override";

/** A resolved layer: a role, size, weight, snippet or rich preset, with snippets applied. */
export interface Layer {
  face?: WeightName | undefined;
  faces: Faces;
  fluid?: string | undefined;
  style: Block;
  elements: Record<string, PartV>;
  mods: Record<string, PartV>;
  /** Where `face` and each `style` entry came from, for parts that extend a snippet. */
  from: From;
  /** The node or snippet that set `fluid`. */
  fluidFrom?: string | undefined;
  /** The node or snippet that set each entry of `faces`. */
  facesFrom: Partial<Record<WeightName, string>>;
}

/** A node type's keys as an object, so `satisfies` keeps each list in step with config.ts. */
type KeysOf<T> = Record<keyof T, 0>;
const LAYER = {
  extends: 0,
  face: 0,
  faces: 0,
  fluid: 0,
  elements: 0,
  mods: 0,
  style: 0,
} satisfies KeysOf<LayerKeys>;
const LAYER_NO_FACE = {
  extends: 0,
  faces: 0,
  fluid: 0,
  elements: 0,
  mods: 0,
  style: 0,
} satisfies KeysOf<WeightKeys>;
const PART = { extends: 0, face: 0, style: 0 } satisfies KeysOf<PartKeys>;

/** Each kind of node and the instruction keys it takes. Everything else in a node is CSS. */
const NODE_KEYS = {
  snippet: LAYER,
  role: { ...LAYER, purpose: 0, offers: 0, sizes: 0 } satisfies Record<
    Exclude<keyof RoleConfig, keyof CSSProperties>,
    0
  >,
  size: { ...LAYER, weights: 0 } satisfies KeysOf<SizeKeys>,
  weight: LAYER_NO_FACE,
  "rich preset": {
    ...LAYER_NO_FACE,
    base: 0,
    headings: 0,
    blockSpacing: 0,
    plain: 0,
    blocks: 0,
  } satisfies KeysOf<RichKeys>,
  element: { ...PART, tags: 0, mod: 0 } satisfies KeysOf<ElementKeys>,
  mod: PART,
  "element override": PART,
  "mod override": PART,
};

export type NodeKind = keyof typeof NODE_KEYS;

/** Every instruction key, so a key in the wrong node isn't mistaken for CSS. */
const INSTRUCTION_KEYS = new Set(Object.values(NODE_KEYS).flatMap((k) => Object.keys(k)));

/** Why a key that belongs elsewhere isn't taken here, when the list of keys doesn't say. */
const WHY: Record<string, string> = {
  "weight.face": "a weight's face is its name",
  "rich preset.face": "a preset's weight comes from its base style",
  "mod.tags":
    "mods only make a class, so they take no tags or mod; move it to elements to style tags",
  "element override.tags": "tags and mod are set on the top-level element only",
  "mod override.tags": "tags and mod are set on the top-level element only",
};
for (const k of ["mod", "element override", "mod override"]) WHY[`${k}.mod`] = WHY[`${k}.tags`]!;

export const isBlock = (v: unknown): v is Block =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !isFluid(v);

/** A node's instruction keys, unchecked. */
export interface RawNode {
  extends?: unknown;
  face?: unknown;
  faces?: unknown;
  fluid?: unknown;
  style?: unknown;
  elements?: unknown;
  mods?: unknown;
  sizes?: unknown;
  offers?: unknown;
  weights?: unknown;
  tags?: unknown;
  mod?: unknown;
  [key: string]: unknown;
}

/**
 * A node in its long form. A bare style becomes `{ style }`; mixing the forms, or an
 * instruction key this kind of node doesn't take, throws.
 */
export function nodeForm(raw: unknown, kind: NodeKind, where: string): RawNode {
  if (!isBlock(raw)) throw new TypesailError(`${where}: expected an object`);
  const all = Object.keys(raw);
  const config = all.filter((k) => INSTRUCTION_KEYS.has(k));
  const css = all.filter((k) => !INSTRUCTION_KEYS.has(k));
  const keys = Object.keys(NODE_KEYS[kind]);
  for (const k of config) {
    if (keys.includes(k) || raw[k] === undefined) continue;
    const a = kind.startsWith("element") ? "an" : "a";
    throw new TypesailError(
      `${where}: "${k}" isn't ${a} ${kind} key; ${WHY[`${kind}.${k}`] ?? `${a} ${kind} takes ${keys.join(", ")}`}`,
    );
  }
  if (config.length && css.length) {
    throw new TypesailError(
      `${where}: mixes config keys (${config.join(", ")}) with CSS (${css.join(", ")}); move the CSS into \`style\``,
    );
  }
  return css.length ? { style: raw } : raw;
}

/** Checks a style block's keys and drops undefined values. */
export function block(raw: unknown, where: string): Block {
  if (raw === undefined) return {};
  if (!isBlock(raw)) throw new TypesailError(`${where}: style must be an object`);
  const out: Block = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue;
    if (k.startsWith("&")) {
      out[k] = block(v, `${where}["${k}"]`);
    } else if (k.startsWith("--") || /^[a-zA-Z]+$/.test(k)) {
      if (isBlock(v)) throw new TypesailError(`${where}.${k}: expected a value`);
      if (typeof v !== "string" && typeof v !== "number" && v !== keep && !isFluid(v)) {
        throw new TypesailError(`${where}.${k}: unsupported value`);
      }
      out[k] = v as Val;
    } else {
      throw new TypesailError(
        `${where}: "${k}" isn't a camelCase CSS property, a --custom property or an &-selector`,
      );
    }
  }
  return out;
}

export function mergeBlock(a: Block, b: Block): Block {
  const out: Block = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k];
    out[k] = isBlock(prev) && isBlock(v) ? mergeBlock(prev, v) : v;
  }
  return out;
}

export function mergePart(a: PartV | undefined, b: PartV): PartV {
  if (!a) return b;
  return {
    face: b.face !== undefined ? b.face : a.face,
    style: mergeBlock(a.style, b.style),
    from: { ...a.from, ...b.from },
  };
}

/** `source` as where a face and every entry of a style block came from. */
function fromNode(source: string, face: unknown, style: Block): From {
  const out: From = {};
  if (face !== undefined) out["face"] = source;
  for (const e of flatten(style)) out[entryKey(e)] = source;
  return out;
}

function mergeParts(a: Record<string, PartV>, b: Record<string, PartV>): Record<string, PartV> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = mergePart(out[k], v);
  return out;
}

export function mergeLayer(a: Layer, b: Layer): Layer {
  return {
    face: b.face ?? a.face,
    faces: { ...a.faces, ...b.faces },
    fluid: b.fluid ?? a.fluid,
    style: mergeBlock(a.style, b.style),
    elements: mergeParts(a.elements, b.elements),
    mods: mergeParts(a.mods, b.mods),
    from: { ...a.from, ...b.from },
    fluidFrom: b.fluid !== undefined ? b.fluidFrom : a.fluidFrom,
    facesFrom: { ...a.facesFrom, ...b.facesFrom },
  };
}

export const emptyLayer = (): Layer => ({
  faces: {},
  style: {},
  elements: {},
  mods: {},
  from: {},
  facesFrom: {},
});

/** Applies snippets (`extends`) to layers and parts, caching each snippet once. */
export class Snippets {
  private cache = new Map<string, Layer>();
  constructor(private raw: Record<string, unknown> = {}) {}

  private get(name: string, stack: string[], where: string): Layer {
    if (stack.includes(name)) {
      throw new TypesailError(`snippet cycle: ${[...stack, name].join(" → ")}`);
    }
    const cached = this.cache.get(name);
    if (cached) return cached;
    const raw = this.raw[name];
    if (raw === undefined) throw new TypesailError(`${where}: unknown snippet "${name}"`);
    const layer = this.layer(raw, "snippet", `snippets.${name}`, [...stack, name]);
    this.cache.set(name, layer);
    return layer;
  }

  /** Parses every snippet, so a mistake in one nobody extends still fails. */
  checkAll() {
    for (const name of Object.keys(this.raw)) this.get(name, [], "snippets");
  }

  private extendsOf(node: RawNode, where: string): string[] {
    const ext = node.extends ?? [];
    if (!Array.isArray(ext) || ext.some((e) => typeof e !== "string")) {
      throw new TypesailError(`${where}.extends must be a list of snippet names`);
    }
    return ext as string[];
  }

  /** A layer node, with its snippets merged in before its own fields. */
  layer(raw: unknown, kind: NodeKind, where: string, stack: string[] = []): Layer {
    const node = nodeForm(raw, kind, where);
    let acc = emptyLayer();
    for (const name of this.extendsOf(node, where)) {
      acc = mergeLayer(acc, this.get(name, stack, where));
    }
    const parts = (v: unknown, key: "elements" | "mods") => {
      const out: Record<string, PartV> = {};
      if (v === undefined) return out;
      if (!isBlock(v)) throw new TypesailError(`${where}.${key} must be an object`);
      for (const [k, p] of Object.entries(v)) {
        if (p === undefined) continue;
        const pk = key === "elements" ? "element override" : "mod override";
        out[k] = this.part(p, pk, `${where}.${key}.${k}`, stack, where);
      }
      return out;
    };
    const style = block(node.style, `${where}.style`);
    const faces = (node.faces as Faces | undefined) ?? {};
    return mergeLayer(acc, {
      face: node.face as WeightName | undefined,
      faces,
      fluid: node.fluid as string | undefined,
      style,
      elements: parts(node.elements, "elements"),
      mods: parts(node.mods, "mods"),
      from: fromNode(where, node.face, style),
      fluidFrom: where,
      facesFrom: Object.fromEntries(Object.keys(faces).map((w) => [w, where])),
    });
  }

  /**
   * An element or mod version. Its snippets may only carry `face` and `style`. `source`
   * is the role, size, weight, snippet or preset it sits in, or `where` at the top level.
   */
  part(
    raw: unknown,
    kind: PartNodeKind,
    where: string,
    stack: string[] = [],
    source = where,
  ): PartV {
    const node = nodeForm(raw, kind, where);
    let acc: PartV = { style: {}, from: {} };
    for (const name of this.extendsOf(node, where)) {
      const s = this.get(name, stack, where);
      if (Object.keys(s.elements).length || Object.keys(s.mods).length) {
        throw new TypesailError(
          `${where}: snippet "${name}" carries elements or mods, so it can't style an element or mod`,
        );
      }
      acc = mergePart(acc, { face: s.face, style: s.style, from: s.from });
    }
    const style = block(node.style, `${where}.style`);
    const own = mergePart(acc, {
      face: node.face as WeightName | Keep | undefined,
      style,
      from: fromNode(source, node.face, style),
    });
    if (own.face === undefined && !flatten(own.style).length) {
      throw new TypesailError(`${where}: sets nothing; give it properties or remove it`);
    }
    return kind === "element" ? { ...own, tags: node.tags, mod: node.mod } : own;
  }
}

/** A flattened declaration: `sel` is "" or the nesting suffix (":hover"), `prop` camelCase. */
export interface Entry {
  sel: string;
  prop: string;
  value: Val;
}

export function flatten(b: Block, sel = ""): Entry[] {
  const out: Entry[] = [];
  for (const [k, v] of Object.entries(b)) {
    if (isBlock(v)) out.push(...flatten(v, sel + k.slice(1)));
    else out.push({ sel, prop: k, value: v });
  }
  return out;
}

/** camelCase (or `--custom`) to the CSS property name. */
export function kebab(prop: string): string {
  if (prop.startsWith("--")) return prop;
  const k = prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  return /^(webkit|moz|ms|o)-/.test(k) ? `-${k}` : k;
}

/** A variable-name fragment for an entry: `color`, `hover-color`. */
export function slug(e: { sel: string; prop: string }): string {
  const p = kebab(e.prop).replace(/^-+/, "");
  const s = e.sel
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return s ? `${s}-${p}` : p;
}

export const entryKey = (e: { sel: string; prop: string }) => `${e.sel}\u0000${e.prop}`;
