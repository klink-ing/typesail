// Find the treatments other than size that recur in a tally's markup: a text transform, italic, a text
// color or a decoration, each with the combinations that have it, for the proposal's mods.
//
// Inline tags (`<a>`, `<strong>`, …) are left out, since their look goes to elements, and so are rich
// text containers (their look goes to presets) and `<html>` and `<body>`, whose color is the page's.
import { INLINE_TAGS } from "./css-lib.mjs";

const PAGE_TAGS = new Set(["html", "body"]);
const PROPERTIES = ["text-transform", "font-style", "color", "text-decoration-line"];
const plain = (cls) => !/:/.test(cls.replace(/\[[^\]]*\]/g, ""));

/** The utility that gives a combination its value for `property`. */
function utilityOf(c, property, value, sets) {
  if (property !== "color") return value === "italic" ? "italic" : value;
  const own = (c.extras ?? []).find((e) => e.property === property);
  if (own) return own.utility;
  return c.classes.findLast((cls) => plain(cls) && sets[cls]?.includes(property)) ?? value;
}

/**
 * Each treatment with two or more uses: { treatment, property, value, uses, usedBy, page }. `page` is
 * set on a color that `<html>` or `<body>` also sets, which the text already has.
 */
export function treatments(tally) {
  const containers = new Set(tally.containers ?? []);
  const sets = tally.sets ?? {};
  const groups = new Map();
  const pageColors = new Map();
  for (const c of [...tally.combinations, ...(tally.treatments ?? [])]) {
    const page = c.sites.find((s) => PAGE_TAGS.has(s.tag));
    const color = c.resolved?.base?.color?.css;
    if (page && color) pageColors.set(color, page.tag);
  }
  for (const c of [...tally.combinations, ...(tally.treatments ?? [])]) {
    if (c.classes.some((cls) => containers.has(cls))) continue;
    const sites = c.sites.filter((s) => !INLINE_TAGS.has(s.tag) && !PAGE_TAGS.has(s.tag));
    if (!sites.length) continue;
    const base = c.resolved?.base ?? {};
    for (const property of PROPERTIES) {
      const value = base[property]?.css;
      if (!value || value === "none" || value === "normal") continue;
      const treatment = utilityOf(c, property, value, sets);
      const key = `${property}\0${value}`;
      const g = groups.get(key) ?? { treatment, property, value, uses: 0, usedBy: [] };
      g.uses += sites.length;
      g.usedBy.push({
        classes: c.classes,
        uses: sites.length,
        size: base["font-size"]?.px,
        ...(property === "text-transform" && base["letter-spacing"]
          ? { tracking: base["letter-spacing"].em }
          : {}),
      });
      groups.set(key, g);
    }
  }
  const list = [...groups.values()].filter((g) => g.uses >= 2);
  for (const g of list)
    if (g.property === "color" && pageColors.has(g.value)) g.page = pageColors.get(g.value);
  for (const g of list) g.usedBy.sort((a, b) => b.uses - a.uses || (a.size ?? 0) - (b.size ?? 0));
  list.sort((a, b) => b.uses - a.uses || a.treatment.localeCompare(b.treatment));
  list.forEach((g, i) => {
    g.id = `T${i + 1}`;
  });
  return list;
}
