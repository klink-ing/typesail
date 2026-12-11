// How a tally's project styles the inline tags in its text now, by typesail element: the project's own
// CSS rules for the element's tags, the classes on those tags in the markup, and how many have no class.
import { usesOf } from "./css-lib.mjs";

/** typesail's built-in elements, their default tags, and how each looks with no style of the project's. */
export const ELEMENTS = [
  { name: "strong", tags: ["b", "strong"], unstyled: "the browser's bolder weight" },
  { name: "em", tags: ["i", "em"], unstyled: "the browser's italic" },
  { name: "link", tags: ["a"], unstyled: "preflight's: the text's own color, no underline" },
  {
    name: "code",
    tags: ["code", "kbd", "samp"],
    unstyled: "preflight's: the mono family at the text's size",
  },
  { name: "small", tags: ["small"], unstyled: "the browser's 80% size" },
  { name: "mark", tags: ["mark"], unstyled: "the browser's yellow highlight" },
  { name: "u", tags: ["u"], unstyled: "the browser's underline" },
];

/** One row per element whose tags the markup uses or the project's CSS styles, built-ins first. */
export function elements(tally) {
  const inline = tally.inline ?? [];
  const tagRules = tally.tagRules ?? [];
  const others = [...new Set(inline.map((i) => i.tag))]
    .filter((tag) => !ELEMENTS.some((e) => e.tags.includes(tag)))
    .sort()
    .map((tag) => ({ tags: [tag], unstyled: "the browser's own style" }));
  const rows = [];
  for (const e of [...ELEMENTS, ...others]) {
    const on = (tag) => e.tags.includes(tag);
    const uses = inline.filter((i) => on(i.tag));
    const rules = tagRules.filter((r) => r.tags.some(on));
    if (!uses.length && !rules.length) continue;
    const combos = [];
    for (const c of [...tally.combinations, ...(tally.treatments ?? [])]) {
      const n = usesOf(c.sites.filter((s) => on(s.tag)));
      if (n) combos.push({ classes: c.classes, uses: n });
    }
    combos.sort((a, b) => b.uses - a.uses);
    rows.push({
      name: e.name,
      tags: e.tags,
      uses: uses.length,
      rules,
      combos,
      unclassed: uses.filter((i) => !i.classed).length,
      unstyled: rules.length ? "the rule above" : e.unstyled,
    });
  }
  return rows;
}
