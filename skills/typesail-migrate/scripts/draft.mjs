// Write the first draft of typography.proposal.md from a tally: the thresholds, the merges and outliers,
// the mapping table, the legacy map and the inventory. Cells for the agent to fill hold `?`.
//
//   node draft.mjs tally.json [--size 1] [--leading 0.1] [--tracking 0.01] [--system scale,Text] > typography.proposal.md
//
// --system names the parts of the project's own type system to keep, from system.mjs's report: `scale`,
// and each text component by name. Its styles become defined styles, and only the values near them merge.
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  code,
  describe,
  evalLength,
  firstFamily,
  INLINE_TAGS,
  round,
  tailwindMajor,
} from "./css-lib.mjs";
import { consolidate, DEFAULT_THRESHOLDS, scoped } from "./consolidate.mjs";
import { fluidSizes, FROM_REM } from "./fluid.mjs";
import { treatments } from "./treatments.mjs";
import { elements } from "./elements.mjs";
import { presets } from "./presets.mjs";
import { defineSystem, inSystem } from "./system.mjs";

const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
const row = (cells) => `| ${cells.map(cell).join(" | ")} |`;
const tableOf = (head, rows) =>
  [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");

/** `file:line` places, grouped by file: `src/Home.tsx:10, 11, src/Post.tsx:4`. */
const places = (list) =>
  [...Map.groupBy(list, (p) => p.replace(/:\d+$/, "")).entries()]
    .map(([file, ps]) => `${file}:${ps.map((p) => p.split(":").at(-1)).join(", ")}`)
    .join(", ");
/** An option site's note: the option, and the calls that pick it, or why it doesn't render, or `?`. */
function optionNote(s) {
  if (s.renders === true)
    return s.why ? `${s.option}: renders, ${s.why}` : `${s.option}, called at ${places(s.calls)}`;
  if (s.renders === false) return `${s.option}: doesn't render, ${s.why ?? "no call picks it"}`;
  return [
    `${s.option}: ?`,
    s.calls?.length ? `called at ${places(s.calls)}` : "",
    s.maybe?.length ? `maybe at ${places(s.maybe)}` : "",
    s.calls && !s.calls.length && !s.maybe.length ? "no call found" : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Sites grouped by file, tag and component: `src/a.tsx:3, 9 <h1> Home`. An option's site names its
 * option and the calls that pick it. One the scripts can't settle, and a string in a prop, leave a `?`
 * for the agent: whether the option renders, and the tag the prop's string renders in.
 */
export function sites(list) {
  const groups = new Map();
  for (const s of list) {
    const notes = [
      s.option ? optionNote(s) : "",
      s.optional ? "when its optional classes apply" : "",
      s.also ? `with \`${s.also.join(" ")}\` when its condition holds` : "",
      s.via ? `via ${s.via}` : "",
      s.unattributed
        ? `in ${s.unattributed === true ? "a string" : `\`${s.unattributed}\``}, which the lint doesn't read`
        : "",
      typeof s.unattributed === "string" ? "renders in ?" : "",
    ].filter(Boolean);
    const key = [s.file, s.tag ?? "", s.component ?? "", notes.join("; ")].join("\0");
    const g = groups.get(key) ?? { ...s, lines: [], notes };
    g.lines.push(s.line);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) =>
      [
        `${g.file}:${g.lines.join(", ")}`,
        g.tag ? code(`<${g.tag}>`) : "",
        g.component ?? "",
        g.notes.length ? `(${g.notes.join("; ")})` : "",
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join("<br>");
}

const kindName = { "@apply": "@apply", css: "CSS", "@utility": "@utility", plugin: "plugin" };
function definedIn(d) {
  if (!d) return "?";
  if (d.kind === "plugin") {
    return d.plugins?.length
      ? d.plugins
          .map((p) => `${code(p.text ?? `@plugin "${p.name}"`)} (${p.file}:${p.line})`)
          .join(", ")
      : "a plugin";
  }
  return d.file ? `${d.file}:${d.line}` : "?";
}
const leftover = (c) => {
  const rest = c.classes.filter((cls) => !c.typeClasses.includes(cls));
  const extras = (c.extras ?? []).map(
    (e) => `? ${code(e.class)} also sets ${e.property}: ${code(e.utility)}`,
  );
  return [...(rest.length ? [code(rest.join(" "))] : []), ...extras].join("<br>") || "—";
};
const usedBy = (list) =>
  list
    .map((u) => `${code(u.classes.join(" "))}${u.cond ? ` at ${u.cond}` : ""} (${u.uses})`)
    .join("<br>");
function themeValue(v) {
  const l = /calc\(/.test(v) ? evalLength(v) : undefined;
  return l ? `${v} = ${round(l.n)}${l.unit}` : v;
}

/** The treatments other than size that recur, for the agent to make mods of. */
function modsSection(tally) {
  const list = treatments(tally);
  const use = (u) =>
    `${code(u.classes.join(" "))} ${u.size !== undefined ? `${u.size}px` : "inherited size"}${u.tracking !== undefined ? `, ${u.tracking}em` : ""} (${u.uses})`;
  return [
    "## Mods",
    "",
    "Each treatment other than size that two or more uses in the markup have: a text transform, italic, a text color or a decoration. Inline tags are under Elements, rich text containers under Rich presets, and `<html>` and `<body>` set the page's own color, so none of them count here. A treatment that recurs in two or more roles becomes a mod.",
    "",
    list.length
      ? tableOf(
          ["#", "Treatment", "Uses", "Used by", "Mod", "Values", "Roles"],
          list.map((g) => [
            g.id,
            `${code(g.treatment)}${g.page ? ` (the page's own color, on \`<${g.page}>\`)` : ""}`,
            g.uses,
            g.usedBy.map(use).join("<br>"),
            "?",
            "?",
            "?",
          ]),
        )
      : "No treatment other than size recurs.",
    "",
  ];
}

/** The System section: each defined style with its role and step, then the drift around them. */
function systemSection(tally, system, candidates, outliers) {
  const kept = [
    system.picks.includes("scale") ? "its scale, the theme's sizes under names of its own" : "",
    system.picks.includes("classes") ? "its type classes" : "",
    ...system.picks
      .filter((p) => p !== "scale" && p !== "classes")
      .map((p) => `the variants of ${code(p)}`),
  ].filter(Boolean);
  const option = (o) => `${o.component} ${code(o.key)}`;
  const same = (a, b) =>
    a?.["font-size"]?.px === b?.["font-size"]?.px &&
    a?.["line-height"]?.ratio === b?.["line-height"]?.ratio &&
    (a?.["letter-spacing"]?.em ?? 0) === (b?.["letter-spacing"]?.em ?? 0);
  const takes = (c) => {
    const key = c.classes.join(" ");
    const hit = (list) => list.some((u) => u.classes.join(" ") === key);
    const ids = [
      ...candidates.filter((m) => m.proposal === "merge" && hit(m.mergeUsedBy)).map((m) => m.id),
      ...outliers.filter((o) => hit(o.usedBy)).map((o) => `outlier: ${scoped(o)}: ${o.value}`),
    ];
    if (ids.length) return ids.join(", ");
    const base = c.resolved?.base;
    const match =
      system.styles.find((s) => same(s.resolved?.base, base)) ??
      system.styles.find((s) => s.resolved?.base?.["font-size"]?.px === base?.["font-size"]?.px);
    if (!match) return "none";
    return `none: the same ${same(match.resolved?.base, base) ? "values" : "size"} as ${code(`type-${match.style}`)}`;
  };
  const drift = tally.combinations.filter(
    (c) =>
      c.uses &&
      Object.values(c.resolved ?? {}).some((v) => v["font-size"]) &&
      (!inSystem(system, c) || !takes(c).startsWith("none")),
  );
  return [
    "## System",
    "",
    `The project's own type system: ${kept.join(", and ")}. Each defined style becomes one role and step, under its own name where typesail's naming rules allow ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights)), and otherwise under the closest legal name, with the reason. Only a value near a defined style's is a merge candidate.`,
    "",
    tableOf(
      ["Defined style", "Defined in", "Values", "Uses", "Role", "Step", "Style", "Reason"],
      system.styles.map((s) => [
        s.kind === "component" ? option(s.options[0]) : code(s.utility),
        [
          ...(s.kind === "scale" ? [`${code(s.token)} (${s.file}:${s.line})`] : []),
          ...(s.kind === "class" ? [`${s.how}${s.file ? ` (${s.file}:${s.line})` : ""}`] : []),
          ...s.options.map((o) => `${option(o)} (${o.file}:${o.line})`),
        ].join("; "),
        describe(s.resolved),
        s.uses,
        s.role,
        s.step,
        code(`type-${s.style}`),
        s.reason || "—",
      ]),
    ),
    "",
    "### Drift",
    "",
    "The combinations that set type outside the system, or change one of its values, and the merges and outliers that take each.",
    "",
    drift.length
      ? tableOf(
          ["Combination", "Resolves to", "Uses", "Merges and outliers"],
          drift.map((c) => [code(c.classes.join(" ")), describe(c.resolved), c.uses, takes(c)]),
        )
      : "None: the markup sets all its type through the system.",
    "",
  ];
}

/** How the project styles each element's tags now, for the agent to give the element its values. */
function elementsSection(tally) {
  const rows = elements(tally);
  const styledBy = (e) =>
    [
      ...e.rules.map((r) => `${r.file}:${r.line} ${code(`${r.selector} { ${r.body} }`)}`),
      ...e.combos.map((c) => `${code(c.classes.join(" "))} (${c.uses})`),
      ...(e.unclassed ? [`no class (${e.unclassed}): ${e.unstyled}`] : []),
    ].join("<br>");
  return [
    "## Elements",
    "",
    "How the project styles the inline tags in its text now: its own CSS rules for them, and the classes on them in the markup. A row for each element whose tags the markup uses.",
    "",
    rows.length
      ? tableOf(
          ["Element", "Tags", "Uses", "Styled now by", "Values"],
          rows.map((e) => [
            e.name ? code(e.name) : "?",
            e.tags.map(code).join(", "),
            e.uses,
            styledBy(e),
            "?",
          ]),
        )
      : "The markup has no inline tags.",
    "",
  ];
}

/** Each area that renders rich text, with its parts as they render now, for the agent to make a preset of. */
function presetsSection(tally) {
  const areas = presets(tally);
  const site = (s) =>
    [`${s.file}:${s.line}`, s.tag ? code(`<${s.tag}>`) : "", s.component ?? ""]
      .filter(Boolean)
      .join(" ") +
    (s.how ? `, renders ${s.how.startsWith("<") ? "Markdown" : "HTML"} (${code(s.how)})` : "");
  const out = [
    "## Rich presets",
    "",
    "Each area that renders rich text: an element whose classes style the elements inside it, such as `prose`, or one that renders HTML or Markdown it's given. Now is how each part renders: sizes in px, other values as the CSS writes them.",
    "",
  ];
  if (!areas.length) return [...out, "No area renders rich text.", ""];
  for (const a of areas) {
    out.push(
      `### ${a.id}: ${a.container ? code(a.title) : `${a.title} ${a.sites[0].tag ? code(`<${a.sites[0].tag}>`) : ""} ${a.sites[0].component ?? ""}`.trim()}`,
      "",
      `Sites: ${a.sites.map(site).join("; ")}`,
      "",
      "Preset: ?",
      "",
      tableOf(
        ["Part", "Now", "Proposal"],
        a.parts.map((p) => [
          p.tag ? code(p.part) : p.part,
          p.selectors ? p.now.split(", ").map(code).join(", ") : p.now,
          "?",
        ]),
      ),
      "",
    );
  }
  return out;
}

/** The responsive size pairs, each drafted as a fluid size or kept, and the ranges they share. */
function fluidSection(tally) {
  const { pairs, ranges } = fluidSizes(tally.combinations, tally.breakpoints ?? []);
  return [
    "## Fluid sizes",
    "",
    `Each responsive size pair in the markup: a size, and a larger one from a breakpoint up. A pair used at two or more sites is drafted as a \`fluid()\` size that reaches its larger size at the breakpoint, as now, and its smaller size at ${FROM_REM}rem (320px), the narrowest width WCAG's reflow criterion tests, growing in between. A pair used once keeps its breakpoints. Fluid sizes whose ranges match share a named one. Each decision is \`pending\` until the user makes it.`,
    "",
    pairs.length
      ? tableOf(
          ["#", "Pair", "Uses", "Used by", "Proposal", "Range", "Decision"],
          pairs.map((p) => [
            p.id,
            p.text,
            p.uses,
            usedBy(p.usedBy),
            p.fluid
              ? `${code(p.fluid)}${p.max > 2.5 * p.min ? ": its max is over 2.5 times its min, which typesail warns about" : ""}`
              : `keep the breakpoints: ${p.keep}`,
            p.range ? code(p.range) : "—",
            "pending",
          ]),
        )
      : "No responsive size pairs.",
    "",
    ...(ranges.length
      ? [
          tableOf(
            ["Range", "From", "To", "Unit", "Used by"],
            ranges.map((r) => [
              code(r.name),
              r.from,
              r.to,
              r.unit,
              r.pairs
                .map((p) => p.id)
                .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
                .join(", "),
            ]),
          ),
          "",
        ]
      : []),
  ];
}

/** `system`, from defineSystem(), keeps a project's own type system: see system.mjs. */
export function draft(tally, thresholds = DEFAULT_THRESHOLDS, system) {
  const { styles, candidates, outliers } = consolidate(
    tally.combinations,
    thresholds,
    system?.values,
  );
  const out = [];
  out.push(
    "# Typography proposal",
    "",
    "Status: draft",
    "",
    `Read with Tailwind ${tally.meta.tailwind}, through ${code(tally.meta.entry)}${tally.meta.config ? ` and ${code(tally.meta.config)}` : ""}.`,
    "",
    ...(tailwindMajor(tally.meta.tailwind) < 4
      ? [
          "`typesail-init` needs Tailwind v4: upgrade the project to v4 before it builds the config from this proposal.",
          "",
        ]
      : []),
    `Thresholds: sizes within ${thresholds.size}px, unitless leading within ${thresholds.leading} and tracking within ${thresholds.tracking}em are near-duplicates, and each such pair is a merge below.`,
    "",
    ...(system ? systemSection(tally, system, candidates, outliers) : []),
    "## Roles",
    "",
    "?",
    "",
    ...modsSection(tally),
    ...elementsSection(tally),
    ...presetsSection(tally),
    ...fluidSection(tally),
    "## Merges",
    "",
    system
      ? "Every pair of a value outside the system and a defined style's value near it. Keep is always the defined value. A value near two defined values goes to the nearer, or on a tie the more-used, then the larger, so a pair whose value goes elsewhere is kept apart. Two defined values are never a pair, and nor are two values outside the system. Each decision is `pending` until the user makes it."
      : "Every pair of near-duplicate values. Keep is the side more of the markup uses, or on a tie the larger value. The proposal merges each value into at most one other, so the merges don't chain: a pair whose value goes elsewhere is kept apart. Each decision is `pending` until the user makes it.",
    "",
    candidates.length
      ? tableOf(
          [
            "#",
            "Property",
            "Keep",
            "Merge",
            "Difference",
            "Uses (keep / merge)",
            "Merge side used by",
            "Proposal",
            "Decision",
          ],
          candidates.map((c) => [
            c.id,
            scoped(c),
            c.keep,
            c.merge,
            c.difference,
            `${c.uses[0]} / ${c.uses[1]}${c.tie ? " (tie)" : ""}`,
            usedBy(c.mergeUsedBy),
            c.proposal === "merge"
              ? "merge"
              : `keep both: ${c.goesTo.join(", ") || "neither goes to the other"}`,
            "pending",
          ]),
        )
      : "No near-duplicates.",
    "",
    "## Outliers",
    "",
    ...(system
      ? [
          "The values outside the system that no merge takes, however often they're used, each with the nearest defined value.",
          "",
        ]
      : []),
    outliers.length
      ? tableOf(
          ["Value", "Uses", "Used by", "Nearest", "Difference", "Proposal"],
          outliers.map((o) => [
            `${scoped(o)}: ${o.value}`,
            o.uses,
            usedBy(o.usedBy),
            o.nearest.join(" or "),
            o.difference,
            "?",
          ]),
        )
      : "No outliers.",
    "",
    "## Mapping",
    "",
    "Every combination of type classes in the markup, and of classes that set only a color or decoration, and the style each becomes.",
    "",
    tableOf(
      ["Current", "Resolves to", "New style", "Leftover", "Uses", "Sites"],
      [
        ...tally.combinations.map((c) => [
          code(c.classes.join(" ")),
          describe(c.resolved),
          "?",
          leftover(c),
          c.uses,
          sites(
            c.sites.length
              ? c.sites
              : c.definitions.map((d) => ({ ...d, component: `${d.name}, defined but not used` })),
          ),
        ]),
        // Classes that set only a color or decoration: an element may now give them, or a mod.
        ...(tally.treatments ?? [])
          .filter((c) => c.sites.length)
          .map((c) => [
            code(c.classes.join(" ")),
            `no type property: ${[...new Set(c.classes.flatMap((cls) => tally.sets?.[cls] ?? []))].join(", ")}`,
            "?",
            code(c.classes.join(" ")),
            c.uses,
            sites(c.sites),
          ]),
      ],
    ),
    "",
    "## Legacy map",
    "",
  );
  const usedClasses = tally.classes.filter((c) => c.uses > 0);
  const unused = tally.classes.filter((c) => c.uses === 0);
  // A kept scale's utilities are the project's own type classes too.
  const scaleClasses = (system?.styles ?? []).filter((s) => s.kind === "scale" && s.uses > 0);
  out.push(
    usedClasses.length || scaleClasses.length
      ? tableOf(
          ["Class", "Defined in", "Uses", "Entry", "Why"],
          [
            ...usedClasses.map((c) => [
              code(c.class),
              `${definedIn(c.definition)} (${kindName[c.definition?.kind] ?? "?"})`,
              c.uses,
              "?",
              "?",
            ]),
            ...scaleClasses.map((s) => [
              code(s.utility),
              `${s.file}:${s.line} (theme)`,
              s.uses,
              "?",
              "?",
            ]),
          ],
        )
      : "The markup uses none of the project's own type classes.",
    "",
  );
  if (unused.length) {
    out.push(
      `Unused, so no entry (dead CSS): ${unused.map((c) => `${code(c.class)} (${definedIn(c.definition)})`).join(", ")}.`,
      "",
    );
  }
  out.push(
    "## Inventory",
    "",
    "### Theme",
    "",
    "The theme's type values that the project sets or the markup uses.",
    "",
    tableOf(
      ["Variable", "Value", "Source", "Uses"],
      tally.theme.map((v) => [
        code(v.name),
        themeValue(v.value),
        v.source === "project"
          ? `project (${v.file}${v.line ? `:${v.line}` : ""})`
          : "Tailwind default",
        v.uses,
      ]),
    ),
    "",
    "### Type classes",
    "",
    "The classes the project defines that set a type property, and how often the markup uses each.",
    "",
    tally.classes.length
      ? tableOf(
          ["Class", "Kind", "Defined in", "Sets", "Uses", "Sites"],
          tally.classes.map((c) => [
            code(c.class),
            kindName[c.definition?.kind] ?? "?",
            definedIn(c.definition),
            c.sets.join(", "),
            c.uses,
            sites(c.sites) || "—",
          ]),
        )
      : "None.",
    "",
    "### Styles by size",
    "",
    "Each distinct size, leading, tracking and family the combinations above resolve to, with the weights and transforms used at it. Each row's id names it in the Takes in of the step that takes it in.",
    "",
    tableOf(
      [
        "#",
        "Size",
        "Leading",
        "Tracking",
        "Family",
        "Weights (uses)",
        "Transform (uses)",
        "Uses",
        "From",
      ],
      styles.map((s, i) => [
        `S${i + 1}`,
        `${s.size}px`,
        s.leading === undefined
          ? "inherited"
          : `${s.leading}${s.leadingPx !== undefined ? ` (${s.leadingPx}px)` : ""}`,
        s.tracking === undefined ? "—" : `${s.tracking}em`,
        s.family ? firstFamily(s.family) : "—",
        Object.entries(s.weights)
          .map(([w, n]) => `${w} (${n})`)
          .join(", "),
        Object.entries(s.transforms)
          .map(([w, n]) => `${w} (${n})`)
          .join(", ") || "—",
        s.uses,
        s.combinations
          .map((c) => `${code(c.classes.join(" "))}${c.cond ? ` at ${c.cond}` : ""}`)
          .join("<br>"),
      ]),
    ),
    "",
    "### Not read",
    "",
    tally.unread.length
      ? tally.unread
          .map(
            (u) =>
              `- ${u.file}${u.line ? `:${u.line}` : ""}${u.tag ? ` ${code(`<${u.tag}>`)}` : ""}${u.component ? ` ${u.component}` : ""}: ${code(u.what)}, ${u.note}. From: ?`,
          )
          .join("\n")
      : "Every class site was read.",
    "",
  );
  if (tally.utilityKeys?.length) {
    out.push(
      "### Variant keys that are utilities",
      "",
      "A variant key that's also a Tailwind utility: Tailwind's scanner reads each call that passes it as that class, and builds its CSS. The counts above leave these out.",
      "",
      ...tally.utilityKeys.map(
        (k) =>
          `- ${k.component}'s ${code(k.prop)} key ${code(k.key)} is the ${code(k.key)} utility${k.sites.length ? ` (${k.sites.join(", ")})` : ""}: rename it, such as to ${code(`${k.key}-text`)}, in the variant and its calls.`,
      ),
      "",
    );
  }
  return out.join("\n");
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const thresholds = { ...DEFAULT_THRESHOLDS };
  for (const k of Object.keys(thresholds)) {
    const i = args.indexOf(`--${k}`);
    if (i >= 0) thresholds[k] = Number(args.splice(i, 2)[1]);
  }
  const s = args.indexOf("--system");
  const picks = s >= 0 ? args.splice(s, 2)[1]?.split(",").filter(Boolean) : undefined;
  if (!args[0] || (picks && !picks.length))
    throw new Error(
      "usage: node draft.mjs tally.json [--size n] [--leading n] [--tracking n] [--system scale,classes,<component>]",
    );
  const tally = JSON.parse(readFileSync(args[0], "utf8"));
  process.stdout.write(draft(tally, thresholds, picks && defineSystem(tally, picks)));
}
