// Write the first draft of typography.proposal.md from a tally: the thresholds, the merges and outliers,
// the mapping table, the legacy map and the inventory. Cells for the agent to fill hold `?`.
//
//   node draft.mjs tally.json [--size 1] [--leading 0.1] [--tracking 0.01] > typography.proposal.md
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { evalLength, TYPE } from "./css-lib.mjs";
import { consolidate, DEFAULT_THRESHOLDS } from "./consolidate.mjs";

const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
const code = (s) => `\`${s}\``;
const row = (cells) => `| ${cells.map(cell).join(" | ")} |`;
const tableOf = (head, rows) =>
  [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");
const round = (n) => Math.round(n * 10000) / 10000;
const firstFamily = (css) =>
  css
    .split(",")[0]
    .trim()
    .replace(/^["']|["']$/g, "");

/** `13px / 1.35, 600, uppercase`, then `md: 36px / 1.1111` for each variant that changes type. */
export function describe(resolved) {
  const one = (v) => {
    const parts = [];
    const size = v["font-size"];
    const lh = v["line-height"];
    const leading = lh
      ? lh.ratio !== undefined
        ? `${lh.ratio}${lh.px !== undefined ? ` (${lh.px}px)` : ""}`
        : lh.css
      : undefined;
    if (size)
      parts.push(
        `${size.px !== undefined ? `${size.px}px` : size.css}${leading ? ` / ${leading}` : " / inherited leading"}`,
      );
    else if (leading) parts.push(`leading ${leading}`);
    if (v["font-weight"]) parts.push(v["font-weight"].css);
    if (v["letter-spacing"])
      parts.push(
        v["letter-spacing"].em !== undefined
          ? `${v["letter-spacing"].em}em`
          : v["letter-spacing"].css,
      );
    for (const p of ["text-transform", "font-style"]) if (v[p]) parts.push(v[p].css);
    if (v["font-family"]) parts.push(firstFamily(v["font-family"].css));
    if (v["font-variation-settings"]) parts.push(`variation ${v["font-variation-settings"].css}`);
    return parts.join(", ");
  };
  const base = one(resolved?.base ?? {});
  const conds = Object.entries(resolved ?? {})
    .filter(([k, v]) => k !== "base" && Object.keys(v).some((p) => TYPE.includes(p)))
    .map(([k, v]) => `${k}: ${one(v)}`);
  return [base || "sets no type property", ...conds].join("<br>");
}

/** Sites grouped by file, tag and component: `src/a.tsx:3, 9 <h1> Home`. */
export function sites(list) {
  const groups = new Map();
  for (const s of list) {
    const notes = [
      s.option ? "one option" : "",
      s.optional ? "when its optional classes apply" : "",
      s.also ? `with \`${s.also.join(" ")}\` when its condition holds` : "",
      s.via ? `via ${s.via}` : "",
      s.unattributed
        ? `in ${s.unattributed === true ? "a string" : `\`${s.unattributed}\``}, which the lint doesn't read`
        : "",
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

export function draft(t, thresholds = DEFAULT_THRESHOLDS) {
  const { styles, candidates, outliers } = consolidate(t.combinations, thresholds);
  const out = [];
  out.push(
    "# Typography proposal",
    "",
    "Status: draft",
    "",
    `Read with Tailwind ${t.meta.tailwind}, through ${code(t.meta.entry)}${t.meta.config ? ` and ${code(t.meta.config)}` : ""}.`,
    "",
    ...(/^[0-3]\./.test(t.meta.tailwind ?? "")
      ? [
          "`typesail-init` needs Tailwind v4: upgrade the project to v4 before it builds the config from this proposal.",
          "",
        ]
      : []),
    `Thresholds: sizes within ${thresholds.size}px, unitless leading within ${thresholds.leading} and tracking within ${thresholds.tracking}em are near-duplicates, and each such pair is a merge below.`,
    "",
    "## Roles",
    "",
    "?",
    "",
    "## Merges",
    "",
    "Every pair of near-duplicate values. Keep is the side more of the markup uses, or on a tie the larger value. The proposal merges each value into at most one other, so the merges don't chain: a pair whose value goes elsewhere is kept apart. Each decision is `pending` until the user makes it.",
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
            `${c.property}${c.scope ? ` ${c.scope}` : ""}`,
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
    outliers.length
      ? tableOf(
          ["Value", "Uses", "Used by", "Nearest", "Difference", "Proposal"],
          outliers.map((o) => [
            `${o.property}${o.scope ? ` ${o.scope}` : ""}: ${o.value}`,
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
    "Every combination of type classes in the markup, and the style it becomes.",
    "",
    tableOf(
      ["Current", "Resolves to", "New style", "Leftover", "Uses", "Sites"],
      t.combinations.map((c) => [
        code(c.classes.join(" ")),
        describe(c.resolved),
        "?",
        leftover(c),
        c.uses,
        sites(
          c.uses
            ? c.sites
            : c.definitions.map((d) => ({ ...d, component: `${d.name}, defined but not used` })),
        ),
      ]),
    ),
    "",
    "## Legacy map",
    "",
  );
  const usedClasses = t.classes.filter((c) => c.uses > 0);
  const unused = t.classes.filter((c) => c.uses === 0);
  out.push(
    usedClasses.length
      ? tableOf(
          ["Class", "Defined in", "Uses", "Entry", "Why"],
          usedClasses.map((c) => [
            code(c.class),
            `${definedIn(c.definition)} (${kindName[c.definition?.kind] ?? "?"})`,
            c.uses,
            "?",
            "?",
          ]),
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
      t.theme.map((v) => [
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
    t.classes.length
      ? tableOf(
          ["Class", "Kind", "Defined in", "Sets", "Uses", "Sites"],
          t.classes.map((c) => [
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
    "Each distinct size, leading, tracking and family the combinations above resolve to, with the weights and transforms used at it.",
    "",
    tableOf(
      [
        "Size",
        "Leading",
        "Tracking",
        "Family",
        "Weights (uses)",
        "Transform (uses)",
        "Uses",
        "From",
      ],
      styles.map((s) => [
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
    t.unread.length
      ? t.unread
          .map(
            (u) =>
              `- ${u.file}${u.line ? `:${u.line}` : ""}${u.tag ? ` ${code(`<${u.tag}>`)}` : ""}${u.component ? ` ${u.component}` : ""}: ${code(u.what)}, ${u.note}. ?`,
          )
          .join("\n")
      : "Every class site was read.",
    "",
  );
  return out.join("\n");
}

if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const thresholds = { ...DEFAULT_THRESHOLDS };
  for (const k of Object.keys(thresholds)) {
    const i = args.indexOf(`--${k}`);
    if (i >= 0) thresholds[k] = Number(args.splice(i, 2)[1]);
  }
  if (!args[0])
    throw new Error("usage: node draft.mjs tally.json [--size n] [--leading n] [--tracking n]");
  process.stdout.write(draft(JSON.parse(readFileSync(args[0], "utf8")), thresholds));
}
