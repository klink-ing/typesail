/**
 * Config nodes: parsing the two node forms, applying snippets, and merging layers.
 * Nothing here knows about typography; it works on property bags.
 */
import { isFluid, keep, type Faces, type FluidSize, type Keep, type WeightName } from "./config";

export class TypesailError extends Error {}

/** A value in a style block: CSS text, a number, `keep`, or a `fluid()` size. */
export type Val = string | number | Keep | FluidSize;
/** A style block with camelCase keys, `--custom` keys and `&…` nested blocks. */
export interface Block {
  [key: string]: Val | Block;
}

/**
 * The config node or snippet that set each value, by `face` or by entry key:
 * `elements.code`, `uses.title.sizes.400`, `snippets.display` …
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

/** Where a part sits: top-level `elements`, top-level `mods`, or any other layer. */
export type PartPlace = "elements" | "mods" | "layer";

/** A resolved layer: a use, size, weight, snippet or rich preset, with snippets applied. */
export interface Layer {
  face?: WeightName | undefined;
  faces: Faces;
  fluid?: string | undefined;
  style: Block;
  elements: Record<string, PartV>;
  mods: Record<string, PartV>;
  /** Where `face` and each `style` entry came from, for parts that extend a snippet. */
  from: From;
}

const LAYER_KEYS = new Set([
  "extends",
  "face",
  "faces",
  "fluid",
  "elements",
  "mods",
  "style",
  "purpose",
  "offers",
  "sizes",
  "weights",
  "base",
  "headings",
  "blockSpacing",
  "plain",
  "blocks",
]);
const PART_KEYS = new Set(["extends", "face", "style", "tags", "mod"]);

export { LAYER_KEYS };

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

/** A node in its long form. A bare style becomes `{ style }`; mixing the forms throws. */
export function nodeForm(raw: unknown, keys: Set<string>, where: string): RawNode {
  if (!isBlock(raw)) throw new TypesailError(`${where}: expected an object`);
  const all = Object.keys(raw);
  const config = all.filter((k) => keys.has(k));
  const css = all.filter((k) => !keys.has(k));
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
  };
}

export const emptyLayer = (): Layer => ({
  faces: {},
  style: {},
  elements: {},
  mods: {},
  from: {},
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
    const layer = this.layer(raw, `snippets.${name}`, [...stack, name]);
    this.cache.set(name, layer);
    return layer;
  }

  private extendsOf(node: RawNode, where: string): string[] {
    const ext = node.extends ?? [];
    if (!Array.isArray(ext) || ext.some((e) => typeof e !== "string")) {
      throw new TypesailError(`${where}.extends must be a list of snippet names`);
    }
    return ext as string[];
  }

  /** A layer node, with its snippets merged in before its own fields. */
  layer(raw: unknown, where: string, stack: string[] = []): Layer {
    const node = nodeForm(raw, LAYER_KEYS, where);
    let acc = emptyLayer();
    for (const name of this.extendsOf(node, where)) {
      acc = mergeLayer(acc, this.get(name, stack, where));
    }
    const parts = (v: unknown, kind: string) => {
      const out: Record<string, PartV> = {};
      if (v === undefined) return out;
      if (!isBlock(v)) throw new TypesailError(`${where}.${kind} must be an object`);
      for (const [k, p] of Object.entries(v)) {
        if (p !== undefined) out[k] = this.part(p, `${where}.${kind}.${k}`, stack, "layer", where);
      }
      return out;
    };
    const style = block(node.style, `${where}.style`);
    return mergeLayer(acc, {
      face: node.face as WeightName | undefined,
      faces: (node.faces as Faces | undefined) ?? {},
      fluid: node.fluid as string | undefined,
      style,
      elements: parts(node.elements, "elements"),
      mods: parts(node.mods, "mods"),
      from: fromNode(where, node.face, style),
    });
  }

  /**
   * An element or mod version. Its snippets may only carry `face` and `style`. `source`
   * is the use, size, weight, snippet or preset it sits in, or `where` at the top level.
   */
  part(
    raw: unknown,
    where: string,
    stack: string[] = [],
    place: PartPlace = "layer",
    source = where,
  ): PartV {
    const node = nodeForm(raw, PART_KEYS, where);
    if (place !== "elements" && (node.tags !== undefined || node.mod !== undefined)) {
      throw new TypesailError(
        place === "mods"
          ? `${where}: mods only make a class, so they take no tags or mod; move it to elements to style tags`
          : `${where}: tags and mod are set on the top-level element only`,
      );
    }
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
    return place === "elements" ? { ...own, tags: node.tags, mod: node.mod } : own;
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
