/**
 * Panda's `css()` merges style objects by key: a later key replaces an earlier one, and
 * nothing else is removed. typesail's tailwind-merge config does more, and the Panda
 * target matches it by patching the generated `css()` runtime:
 *
 * - Each mod has its own key (`typeModStrong`), so mods never remove each other.
 * - A later mod removes earlier keys for the properties it sets, under the same
 *   conditions. A later raw key keeps the mod, and wins in CSS for its own property.
 * - A later typesail text style removes earlier raw font keys. A later raw key keeps it.
 * - Text styles replace each other, and so do rich presets: one key each, as Panda does.
 */
import type { Model } from "./resolve";

/** The properties a typesail style replaces, as in the tailwind-merge config. */
const STYLE_PROPS = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "letterSpacing",
  "textTransform",
];

/**
 * Keys a mod setting a shorthand also removes: the ones the shorthand fully covers, as
 * tailwind-merge's padding groups do. Anything else removes only its own key.
 */
const COVERS: Record<string, string[]> = {
  padding: [
    "paddingInline",
    "paddingBlock",
    "paddingInlineStart",
    "paddingInlineEnd",
    "paddingTop",
    "paddingRight",
    "paddingBottom",
    "paddingLeft",
  ],
  paddingInline: ["paddingInlineStart", "paddingInlineEnd"],
  paddingBlock: ["paddingTop", "paddingBottom"],
};

const camel = (prop: string) => prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** `typeModStrong`, `typeModCapsLock`: the style-object key for a mod. */
export const modKey = (m: Model, mod: string) => camel(`${m.n.type}-${m.n.mod}-${mod}`);

/** What a later key removes from earlier styles. */
export function mergeRules(m: Model) {
  const mods: Record<string, string[]> = {};
  for (const mod of m.mods) {
    const props = m.parts
      .get(mod)!
      .vars.filter((pv) => !pv.sel)
      .map((pv) => camel(pv.prop));
    mods[modKey(m, mod)] = [...new Set(props.flatMap((p) => [p, ...(COVERS[p] ?? [])]))];
  }
  return { mods, style: STYLE_PROPS, styleGroup: `${m.n.type}.` };
}

const MERGE_ANCHOR = "export const mergeCss = /* @__PURE__ */ createMergeCss(cssContext)";

/**
 * Replaces `mergeCss` in Panda's generated `css/css.mjs` (or `.js`). Throws when the file
 * doesn't look like Panda 2.6's, so a Panda upgrade can't drop the rules without notice.
 */
export function patchCssRuntime(code: string, rules: ReturnType<typeof mergeRules>): string {
  const helpers = /from '(\.\.\/helpers[^']*)'/.exec(code)?.[1];
  if (!helpers || code.split(MERGE_ANCHOR).length !== 2) {
    throw new Error(
      "@klinking/typesail: Panda's generated css() changed shape, so typesail can't add its merge rules; this typesail version supports Panda 2.6",
    );
  }
  const runtime = `import { filterBaseConditions as typesailBase, isObject as typesailIsObject, mergeProps as typesailMergeProps, resolveStyleArgs as typesailResolve, walkObject as typesailWalk } from '${helpers}';

// typesail: later mods and styles remove earlier keys they replace, as in tailwind-merge.
const typesailRules = ${JSON.stringify(rules)}
const typesailLeaf = (paths) => {
  const [prop, ...conds] = sortConditions(paths)
  return [prop, typesailBase(conds).join(":")]
}
function typesailRemoves(style) {
  const out = []
  typesailWalk(style, (value, paths) => {
    if (value == null) return
    const [prop, cond] = typesailLeaf(paths)
    const props =
      prop === "textStyle"
        ? typeof value === "string" && value.startsWith(typesailRules.styleGroup) ? typesailRules.style : undefined
        : typesailRules.mods[prop]
    if (props) out.push([cond, props])
  })
  return out
}
function typesailPrune(obj, removes, path) {
  const out = {}
  for (const key in obj) {
    const value = obj[key]
    const p = [...path, key]
    if (typesailIsObject(value)) {
      const kept = typesailPrune(value, removes, p)
      if (Object.keys(kept).length) out[key] = kept
      continue
    }
    const [prop, cond] = typesailLeaf(p)
    if (!removes.some(([c, props]) => c === cond && props.includes(prop))) out[key] = value
  }
  return out
}
export const mergeCss = function mergeCss() {
  let out = {}
  for (const style of typesailResolve(arguments, cssContext)) {
    const removes = typesailRemoves(style)
    out = typesailMergeProps(removes.length ? typesailPrune(out, removes, []) : out, style)
  }
  return out
}`;
  return code.replace(MERGE_ANCHOR, runtime);
}
