// The areas of a tally's markup that render rich text, for the proposal's rich presets: each combination
// with a container class such as `prose`, and each element that renders HTML or Markdown it's given
// with no container class. Each area lists its parts (its own text, headings, blocks and inline tags)
// as they render now.
import { INLINE_TAGS } from "./css-lib.mjs";

const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"];
const BLOCKS = [
  "p",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "hr",
  "table",
  "thead",
  "th",
  "td",
  "figure",
  "figcaption",
  "img",
  "video",
  "dl",
  "dt",
  "dd",
];
const round = (n) => Math.round(n * 10000) / 10000;
const firstFamily = (css) =>
  css
    .split(",")[0]
    .trim()
    .replace(/^["']|["']$/g, "");

/** CSS declarations as written, with long decimals rounded and theme colors named. */
function cssText(decls, colors) {
  return Object.entries(decls)
    .map(([p, v]) => {
      const value = colors[v] ?? v.replace(/-?\d*\.\d{5,}/g, (n) => String(round(Number(n))));
      return `${p}: ${value}`;
    })
    .join("; ");
}

/** A heading as it renders: `48px / 1, 800, Inter Display, gray-900`, then its other declarations. */
function headingText(px, raw, containerLeading, colors) {
  const type = [
    `${px.fontPx}px / ${px["line-height"] ?? containerLeading ?? "inherited leading"}`,
    px["font-weight"],
    px["font-family"] && firstFamily(px["font-family"]),
    px.color && (colors[px.color] ?? px.color),
  ].filter(Boolean);
  const own = ["font-size", "line-height", "font-weight", "font-family", "color"];
  const rest = Object.fromEntries(Object.entries(raw ?? {}).filter(([p]) => !own.includes(p)));
  return [type.join(", "), ...(Object.keys(rest).length ? [cssText(rest, colors)] : [])].join("; ");
}

/** Each area: { title, combination?, sites, parts: [{ part, now }] }. */
export function presets(t) {
  const containers = new Set(t.containers ?? []);
  const html = t.html ?? [];
  const taken = new Set();
  const atSite = (s) => html.find((h) => h.file === s.file && h.classLine === s.line);
  const areas = [];

  for (const c of t.combinations) {
    if (!c.uses || !c.classes.some((cls) => containers.has(cls))) continue;
    const r = (t.rich ?? []).find((x) => x.key === c.key) ?? {
      descendants: {},
      px: {},
      colors: {},
    };
    const colors = r.colors ?? {};
    const base = c.resolved?.base ?? {};
    const leading = base["line-height"]?.ratio;
    const parts = [
      {
        part: "base",
        now:
          [
            `${base["font-size"]?.px ?? "inherited "}px / ${leading ?? "inherited leading"}`,
            base.color && (colors[base.color.css] ?? base.color.css),
          ]
            .filter(Boolean)
            .join(", ")
            .replace("inherited px", "inherited size") +
          (Object.keys(r.style ?? {}).length ? `; ${cssText(r.style, colors)}` : ""),
      },
    ];
    const keys = Object.keys(r.descendants);
    for (const h of HEADINGS.filter((h) => r.px[h]))
      parts.push({
        part: h,
        tag: true,
        now: headingText(r.px[h], r.descendants[h], leading, colors),
      });
    for (const b of [...BLOCKS, ...INLINE_TAGS].filter((k) => r.descendants[k]))
      parts.push({ part: b, tag: true, now: cssText(r.descendants[b], colors) });
    const listed = new Set(parts.map((p) => p.part));
    const others = keys.filter((k) => !listed.has(k));
    if (others.length) parts.push({ part: "other rules", now: others.join(", "), selectors: true });
    areas.push({
      title: c.classes.join(" "),
      container: true,
      sites: c.sites.map((s) => {
        const h = atSite(s);
        if (h) taken.add(h);
        return { ...s, ...(h ? { how: h.how } : {}) };
      }),
      parts,
    });
  }

  for (const h of html) {
    if (taken.has(h)) continue;
    const c =
      h.classLine &&
      t.combinations.find((c) => c.sites.some((s) => s.file === h.file && s.line === h.classLine));
    const base = c?.resolved?.base;
    areas.push({
      title: `${h.file}:${h.line}`,
      sites: [h],
      parts: [
        {
          part: "base",
          now: base?.["font-size"]
            ? `${base["font-size"].px}px / ${base["line-height"]?.ratio ?? "inherited leading"} (${c.classes.join(" ")})`
            : "no type class: the text around it",
        },
        { part: "h1–h6", now: "no rule: preflight gives them the base's size and weight" },
        { part: "blocks", now: "no rule: preflight's, with no margins and no list markers" },
        {
          part: "inline tags",
          now: "no rule: the browser's and preflight's, which the elements' values replace unless the preset sets them to `keep`",
        },
      ],
    });
  }
  areas.forEach((a, i) => {
    a.id = `P${i + 1}`;
  });
  return areas;
}
