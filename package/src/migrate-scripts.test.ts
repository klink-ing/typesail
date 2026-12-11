/**
 * typesail-migrate's scripts, run as the skill runs them, against a small Tailwind v4 project
 * written to a temporary folder. The project links this package's node_modules, so its
 * Tailwind is the one this package installs, found the way pnpm lays it out. The local
 * plugin stands in for a package such as @tailwindcss/typography, outside the folder
 * Tailwind scans. The same markup on Tailwind v3, with its theme in tailwind.config.js, runs
 * at the end.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, assert, beforeAll, describe, test } from "vitest";

const pkg = path.resolve(import.meta.dirname, "..");
const scripts = path.join(pkg, "../skills/typesail-migrate/scripts");

const files: Record<string, string> = {
  "src/app.css": `@import "tailwindcss";
@plugin "../../plugin/prose.mjs";

@theme {
  --text-sm--line-height: 1.5;
  --text-lg: 1.1875rem;
  --tracking-label: 0.08em;
}

@utility meta-text {
  font-size: 12px;
  line-height: 1.4;
}

@layer components {
  .eyebrow {
    @apply text-xs font-semibold uppercase tracking-label text-gray-500;
  }
  .unused-title {
    @apply text-5xl font-bold;
  }
}

.legacy-caption {
  font-size: 13px;
  line-height: 18px;
}

@layer base {
  code {
    @apply font-mono text-[0.9em];
  }
}
`,
  "src/styles.ts": `export const captionClass = "text-[13px] leading-[1.35]";\n`,
  "src/App.tsx": `import { clsx } from "clsx";
import { cva } from "class-variance-authority";
import { captionClass } from "./styles";

const button = cva("font-medium", {
  variants: { size: { sm: "text-sm", md: "text-[15px]" } },
  defaultVariants: { size: "md" },
});
const badgeSizes = { sm: "text-[11px]", md: "text-xs" };

export function App({ size, active }: { size: "sm" | "md"; active: boolean }) {
  return (
    <main>
      <p className="eyebrow">Eyebrow</p>
      <h1 className="text-2xl md:text-4xl font-bold">Title</h1>
      <p className="text-sm">
        Body with <strong className="font-semibold">bold</strong>, <a className="text-blue-600 underline" href="#">a link</a>{" "}
        and <code>code</code>
      </p>
      <p className="text-sm">Body <em>again</em></p>
      <h2 className="text-3xl md:text-5xl font-semibold uppercase">Section</h2>
      <h2 className="text-3xl md:text-5xl font-semibold uppercase">Section</h2>
      <span className="text-gray-500">Muted</span>
      <p className={clsx("text-sm", active && "font-semibold")}>Toggle</p>
      <span className={\`inline-flex \${badgeSizes[size]} uppercase\`}>Badge</span>
      <button className={button({ size })}>Go</button>
      <p className={captionClass}>Caption</p>
      <p className="legacy-caption">Old caption</p>
      <p className="meta-text text-gray-500">Meta</p>
      <div className="prose prose-lg" dangerouslySetInnerHTML={{ __html: "" }} />
      <section dangerouslySetInnerHTML={{ __html: "" }} />
      <Note textSize="text-[22px]" />
    </main>
  );
}

function Note({ textSize }: { textSize: string }) {
  return <aside className={textSize}>Note</aside>;
}
`,
  "index.html": `<!doctype html>
<html>
  <body class="text-gray-900">
    <footer class="text-xs md:text-sm">Footer <small>fine print</small></footer>
  </body>
</html>
`,
};

const plugin = `export default function ({ addComponents }) {
  addComponents({
    ".prose": {
      fontSize: "1rem",
      lineHeight: "1.75",
      maxWidth: "65ch",
      "& h2": { fontSize: "1.5em", fontWeight: "700" },
      "& ul": { listStyleType: "disc", paddingInlineStart: "1.625em" },
      "& a": { textDecoration: "underline" },
    },
    ".prose-lg": { fontSize: "1.125rem", lineHeight: "1.7777778" },
  });
}
`;

interface Site {
  file: string;
  line: number;
  tag?: string;
  component?: string;
  /** The option a site renders, `size=lg`, and the calls that pick it, or the agent's mark. */
  option?: string;
  renders?: boolean;
  n?: number;
  optional?: boolean;
  via?: string;
  unattributed?: string | true;
}
interface Px {
  css: string;
  px?: number;
  ratio?: number;
  em?: number;
}
interface Combination {
  key: string;
  classes: string[];
  resolved: Record<string, Record<string, Px>>;
  uses: number;
  sites: Site[];
}
interface ScaleSize {
  utility?: string;
  resolved: Combination["resolved"];
}
interface Tally {
  meta: { tailwind: string; entry: string };
  theme: { name: string; value: string; source: string; uses: number }[];
  classes: { class: string; definition: { kind: string }; uses: number }[];
  combinations: Combination[];
  treatments: Combination[];
  unread: { what: string }[];
}
/** sha256 of every file in the project, node_modules aside. */
function hash(dir: string): string {
  const h = createHash("sha256");
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (e.name === "node_modules") continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else h.update(`${path.relative(dir, p)}\0`).update(readFileSync(p));
    }
  };
  walk(dir);
  return h.digest("hex");
}
const run = (script: string, ...args: string[]) =>
  execFileSync(process.execPath, [path.join(scripts, script), ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 1 << 26,
  });

interface Fixture {
  /** The project, `<dir>/app`. */
  root: string;
  /** The hash of the project before the scripts ran. */
  untouched: string;
  /** The tally's path, for more runs of draft.mjs and system.mjs. */
  tallyPath: string;
  tally: Tally;
  draft: string;
}
const fixtureDirs: string[] = [];
afterAll(() => {
  for (const d of fixtureDirs) rmSync(d, { recursive: true, force: true });
});

/**
 * Write a project to a temporary folder, as `<dir>/app` with `files` in it and `outside` beside it
 * (`<dir>/plugin/…`), and run inventory, tally and draft on it as the skill does. Its node_modules is
 * this package's, or on Tailwind v3 holds only the workspace's tailwindcss-v3 as tailwindcss.
 */
function fixtureProject(
  files: Record<string, string>,
  { outside = {}, tailwind = 4 }: { outside?: Record<string, string>; tailwind?: 3 | 4 } = {},
): Fixture {
  const dir = mkdtempSync(path.join(tmpdir(), "typesail-migrate-"));
  fixtureDirs.push(dir);
  const root = path.join(dir, "app");
  for (const [f, body] of [
    ...Object.entries(files).map(([f, b]) => [path.join(root, f), b] as const),
    ...Object.entries(outside).map(([f, b]) => [path.join(dir, f), b] as const),
  ]) {
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, body);
  }
  if (tailwind === 3) {
    mkdirSync(path.join(root, "node_modules"));
    symlinkSync(
      path.join(pkg, "../node_modules/tailwindcss-v3"),
      path.join(root, "node_modules/tailwindcss"),
    );
  } else symlinkSync(path.join(pkg, "node_modules"), path.join(root, "node_modules"));
  const untouched = hash(root);
  writeFileSync(
    path.join(dir, "inventory.jsonl"),
    run("inventory.mjs", root, path.join(root, "src/app.css")),
  );
  const tallyPath = path.join(dir, "tally.json");
  writeFileSync(tallyPath, run("tally.mjs", path.join(dir, "inventory.jsonl")));
  return {
    root,
    untouched,
    tallyPath,
    tally: JSON.parse(readFileSync(tallyPath, "utf8")),
    draft: run("draft.mjs", tallyPath),
  };
}

/** The combination of `classes` in a tally. */
const comboIn = (t: Tally, classes: string) => {
  const key = classes.split(" ").sort().join(" ");
  const c = t.combinations.find((c) => c.key === key);
  assert.isDefined(c, `no combination ${classes}`);
  return c!;
};
/** Its values with no variant. */
const baseIn = (t: Tally, classes: string) => comboIn(t, classes).resolved["base"]!;

/** The text under a heading, up to the next heading at its level or above. */
const sectionOf = (md: string, heading: string) => {
  const level = heading.indexOf(" ");
  const body = md.split(`\n${heading}\n`)[1];
  assert.isDefined(body, `no ${heading}`);
  return body!.split(new RegExp(`\\n#{1,${level}} `))[0]!;
};
/** The tables in a piece of Markdown, each as its rows of cells, header and rule left out. */
const tablesIn = (md: string) =>
  md
    .split(/\n(?!\|)/)
    .map((block) => block.split("\n").filter((l) => l.startsWith("| ")))
    .filter((lines) => lines.length > 1)
    .map((lines) => lines.slice(2).map((l) => l.slice(2, -2).split(" | ")));
/** The rows of the first table under a heading. */
const rowsUnder = (md: string, heading: string) => tablesIn(sectionOf(md, heading))[0] ?? [];

let main: Fixture;
let tally: Tally;
let draft: string;
beforeAll(() => {
  main = fixtureProject(files, { outside: { "plugin/prose.mjs": plugin } });
  ({ tally, draft } = main);
}, 60_000);

const combo = (classes: string) => comboIn(tally, classes);
const base = (classes: string) => baseIn(tally, classes);

test("the scripts install the oxc-parser the tests run them with", () => {
  const catalog = /^\s+oxc-parser: (\S+)$/m.exec(
    readFileSync(path.join(pkg, "../pnpm-workspace.yaml"), "utf8"),
  )?.[1];
  const own = JSON.parse(readFileSync(path.join(scripts, "package.json"), "utf8")).dependencies[
    "oxc-parser"
  ];
  assert.isDefined(catalog);
  assert.strictEqual(own, catalog);
});

test("the scripts write nothing in the project", () => {
  assert.strictEqual(hash(main.root), main.untouched);
});

test("values resolve through the project's own theme", () => {
  assert.strictEqual(
    tally.meta.tailwind,
    JSON.parse(readFileSync(path.join(pkg, "node_modules/tailwindcss/package.json"), "utf8"))
      .version,
  );
  // The theme sets text-sm's leading to 1.5, where Tailwind's default is 1.4286.
  assert.strictEqual(base("text-sm")["font-size"]?.px, 14);
  assert.strictEqual(base("text-sm")["line-height"]?.ratio, 1.5);
  const heading = combo("text-2xl md:text-4xl font-bold").resolved;
  assert.strictEqual(heading["base"]?.["font-size"]?.px, 24);
  assert.strictEqual(heading["md"]?.["font-size"]?.px, 36);
  // Classes the project defines resolve too: @apply, @utility, plain CSS and a plugin's.
  assert.strictEqual(base("eyebrow")["letter-spacing"]?.em, 0.08);
  assert.strictEqual(base("meta-text text-gray-500")["font-size"]?.px, 12);
  assert.strictEqual(base("legacy-caption")["line-height"]?.px, 18);
  assert.strictEqual(base("prose prose-lg")["font-size"]?.px, 18);
  // An arbitrary size with no leading leaves leading to the parent.
  assert.isUndefined(base("text-[22px]")["line-height"]);
});

test("each combination counts its uses, with the tag and component of each", () => {
  const uses = (classes: string) => combo(classes).uses;
  assert.strictEqual(uses("text-sm"), 3);
  const sites = combo("text-sm").sites.map((s) => `${s.tag} ${s.component}`);
  assert.deepEqual(sites, ["p App", "p App", "p App"]);
  assert.strictEqual(combo("text-xs md:text-sm").sites[0]?.tag, "footer");
  // An optional class that sets type makes a combination of its own, and the site's own combination
  // isn't one of several options.
  assert.isTrue(combo("text-sm font-semibold").sites[0]?.optional);
  assert.isTrue(combo("text-sm").sites.every((s) => !s.option));
  // cva variants and map values are each one option at the use site, not at the definition, named by
  // the prop that picks it. No call to App is found, so each counts one use until the agent reads its
  // callers.
  for (const [c, option] of [
    ["font-medium text-sm", "size=sm"],
    ["font-medium text-[15px]", "size=md"],
    ["text-[11px] uppercase", "size=sm"],
    ["text-xs uppercase", "size=md"],
  ]) {
    assert.strictEqual(uses(c!), 1, c);
    assert.strictEqual(combo(c!).sites[0]?.option, option, c);
  }
  assert.strictEqual(combo("font-medium text-sm").sites[0]?.tag, "button");
  assert.strictEqual(combo("text-xs uppercase").sites[0]?.tag, "span");
  // A constant imported from another file counts where it's used.
  const caption = combo("text-[13px] leading-[1.35]");
  assert.strictEqual(caption.uses, 1);
  assert.match(caption.sites[0]!.via!, /^captionClass \(src\/styles\.ts\)$/);
  assert.strictEqual(caption.sites[0]!.tag, "p");
  // Classes in a prop the lint doesn't read come from Tailwind's own scanner.
  const loose = combo("text-[22px]").sites[0]!;
  assert.deepEqual([loose.tag, loose.component, loose.unattributed], ["Note", "App", "textSize"]);
  // A color alone is no type combination; a map's values alone aren't either, as they're used joined.
  assert.isUndefined(tally.combinations.find((c) => c.key === "text-gray-900"));
  assert.isUndefined(tally.combinations.find((c) => c.key === "text-[11px]"));
});

test("the project's type classes list their kind and uses, unused ones too", () => {
  const classes = Object.fromEntries(
    tally.classes.map((c) => [c.class, [c.definition.kind, c.uses]]),
  );
  assert.deepEqual(classes, {
    eyebrow: ["@apply", 1],
    "legacy-caption": ["css", 1],
    "meta-text": ["@utility", 1],
    prose: ["plugin", 1],
    "prose-lg": ["plugin", 1],
    "unused-title": ["@apply", 0],
  });
});

test("the theme lists what the project sets and what the markup uses", () => {
  const theme = Object.fromEntries(tally.theme.map((t) => [t.name, [t.source, t.uses]]));
  // text-sm's sites: two <p>s, the clsx <p>, the button's sm option and the footer's md:text-sm.
  assert.deepEqual(theme["--text-sm--line-height"], ["project", 5]);
  assert.deepEqual(theme["--text-lg"], ["project", 0]);
  assert.deepEqual(theme["--tracking-label"], ["project", 1]);
  assert.deepEqual(theme["--text-2xl"], ["default", 1]);
  assert.isUndefined(theme["--text-9xl"]);
});

test("the draft pairs near-duplicates, keeps the more-used side, and leaves each decision to the user", () => {
  const rows = rowsUnder(draft, "## Merges");
  const pair = (property: string, a: string, b: string) =>
    rows.find(
      (r) => r[1]!.startsWith(property) && [r[2], r[3]].includes(a) && [r[2], r[3]].includes(b),
    );
  // 14px: text-sm three times, the optional font-semibold, the button's sm option and the footer's md.
  assert.deepEqual(pair("font-size", "14px", "13px")?.slice(2, 6), [
    "14px",
    "13px",
    "1px",
    "6 / 2",
  ]);
  // 12px: eyebrow, the badge's md option, the footer's text-xs and meta-text.
  assert.deepEqual(pair("font-size", "12px", "11px")?.slice(2, 6), [
    "12px",
    "11px",
    "1px",
    "4 / 1",
  ]);
  assert.isDefined(pair("font-size", "14px", "15px"));
  assert.isUndefined(pair("font-size", "15px", "18px"));
  // 13px is near both 12px and 14px, and goes to the more-used 14px only.
  assert.strictEqual(pair("font-size", "14px", "13px")?.[7], "merge");
  assert.match(pair("font-size", "12px", "13px")![7]!, /^keep both: 13px goes to 14px \(M\d+\)$/);
  assert.isTrue(rows.every((r) => r.at(-1) === "pending"));
  assert.strictEqual(draft.split("\n").filter((l) => l.startsWith("Thresholds:")).length, 1);
  const outliers = draft.split("## Outliers")[1]!.split("## Mapping")[0]!;
  assert.match(outliers, /\| font-size: 22px \| 1 \| .* \| 24px \| 2px \| \? \|/);
});

test("a value near two equally used values goes to the larger, and the pair kept apart says it was a tie", async () => {
  const { consolidate } = await import(path.join(scripts, "consolidate.mjs"));
  const combo = (px: number, uses: number) => ({
    key: `text-[${px}px]`,
    classes: [`text-[${px}px]`],
    uses,
    resolved: { base: { "font-size": { px } } },
  });
  const { candidates } = consolidate([combo(12, 2), combo(13, 1), combo(14, 2)]);
  const of = (a: string, b: string) =>
    candidates.find((c: { keep: string; merge: string }) => c.keep === a && c.merge === b);
  assert.strictEqual(of("14px", "13px")?.proposal, "merge");
  assert.deepEqual(of("12px", "13px")?.goesTo, [
    "13px goes to 14px (M2): 14px and 12px tie on uses, and the larger takes it",
  ]);
});

test("with defined values, a value goes to the nearest defined one, then the more-used, then the larger, and a defined value is always kept", async () => {
  const { consolidate } = await import(path.join(scripts, "consolidate.mjs"));
  const combo = (px: number, uses: number) => ({
    key: `text-[${px}px]`,
    classes: [`text-[${px}px]`],
    uses,
    resolved: { base: { "font-size": { px } } },
  });
  const merged = (combos: ReturnType<typeof combo>[], defined: number[], size = 1) =>
    (
      consolidate(
        combos,
        { size, leading: 0.1, tracking: 0.01 },
        defined.map((px) => ({ size: px })),
      ).candidates as { keep: string; merge: string; proposal: string; goesTo: string[] }[]
    ).map((c) => `${c.keep} ← ${c.merge}: ${c.proposal}${c.goesTo.length ? ` (${c.goesTo})` : ""}`);
  // The nearer defined value takes it, though the other is used more.
  assert.deepEqual(merged([combo(12, 9), combo(14, 1), combo(15, 1)], [12, 15], 2), [
    "12px ← 14px: keep both (14px goes to 15px (M2))",
    "15px ← 14px: merge",
  ]);
  // Equally near and equally used: the larger takes it, and the pair kept apart says it was a tie.
  assert.deepEqual(merged([combo(12, 2), combo(13, 1), combo(14, 2)], [12, 14]), [
    "12px ← 13px: keep both (13px goes to 14px (M2): 14px and 12px tie on uses, and the larger takes it)",
    "14px ← 13px: merge",
  ]);
  // A defined value used less, or not at all, is still the one kept.
  assert.deepEqual(merged([combo(13, 1), combo(14, 9)], [13, 20]), ["13px ← 14px: merge"]);
  assert.deepEqual(merged([combo(14, 9)], [13]), ["13px ← 14px: merge"]);
});

test("the draft maps every combination, and drafts a legacy entry for each class the markup uses", () => {
  const mapping = draft.split("## Mapping")[1]!.split("## Legacy map")[0]!;
  for (const c of tally.combinations)
    assert.include(mapping, `| \`${c.classes.join(" ")}\` |`, c.key);
  assert.include(mapping, "| `meta-text text-gray-500` | 12px / 1.4 | ? | `text-gray-500` | 1 |");
  // A project class's own color stays beside its new style, for the agent to name as a utility.
  assert.match(
    mapping,
    /\| `eyebrow` \| [^|]* \| \? \| \? `eyebrow` also sets color: `text-gray-500` \| 1 \|/,
  );
  const legacy = draft.split("## Legacy map")[1]!.split("## Inventory")[0]!;
  for (const c of ["eyebrow", "legacy-caption", "meta-text", "prose", "prose-lg"])
    assert.include(legacy, `| \`${c}\` |`);
  assert.notInclude(legacy.split("Unused")[0]!, "unused-title");
  assert.match(legacy, /Unused, so no entry \(dead CSS\): `unused-title`/);
});

test("Styles by size gives each row an id, for the Takes in of the step that takes it in", () => {
  assert.match(
    sectionOf(draft, "### Styles by size"),
    /\n\| # \| Size \| Leading \| Tracking \| Family \|/,
  );
  const ids = rowsUnder(draft, "### Styles by size").map((r) => r[0]);
  assert.isAbove(ids.length, 5);
  assert.deepEqual(
    ids,
    ids.map((_, i) => `S${i + 1}`),
  );
});

test("an option site and a prop string leave their render marks for the agent to fill", () => {
  const sitesOf = (classes: string) =>
    rowsUnder(draft, "## Mapping").find(
      (r) => r[0] === `\`${combo(classes).classes.join(" ")}\``,
    )![5]!;
  // Which options render, and the tag each renders in, depend on the callers: the agent reads them.
  assert.match(
    sitesOf("font-medium text-sm"),
    /^src\/App\.tsx:\d+ `<button>` App \(size=sm: \?, no call found\)$/,
  );
  assert.match(
    sitesOf("text-[11px] uppercase"),
    /^src\/App\.tsx:\d+ `<span>` App \(size=sm: \?, no call found\)$/,
  );
  // A string in a prop renders in the component's own element.
  assert.match(
    sitesOf("text-[22px]"),
    /`<Note>` App \(in `textSize`, which the lint doesn't read; renders in \?\)$/,
  );
});

test("each Not read line leaves where its classes come from for the agent to fill", () => {
  const notRead = draft
    .split("\n### Not read\n")[1]!
    .split("\n")
    .filter((l) => l.startsWith("- "));
  assert.deepEqual(notRead, ["- src/App.tsx:38 `<aside>` Note: `textSize`, not read. From: ?"]);
});

test("a responsive pair used at two sites is drafted as a fluid size over the breakpoint's range", () => {
  const rows = rowsUnder(draft, "## Fluid sizes");
  const pair = (text: string) => rows.find((r) => r[1] === text);
  // The theme's md is 48rem. 30px is 1.875rem and 48px is 3rem.
  assert.deepEqual(pair("30px → 48px at md (48rem)")?.slice(2), [
    "2",
    "`text-3xl md:text-5xl font-semibold uppercase` (2)",
    "`fluid(1.875, 3)`",
    // The only fluid size writes its range inline: a named range is for ranges several share.
    "`{ from: 20, to: 48 }`",
    "pending",
  ]);
  // A pair used once keeps its breakpoints.
  assert.match(pair("12px → 14px at md (48rem)")![4]!, /^keep the breakpoints: used once$/);
  assert.match(pair("24px → 36px at md (48rem)")![4]!, /^keep the breakpoints: used once$/);
  assert.notInclude(draft.split("## Fluid sizes")[1]!.split(/\n## /)[0]!, "| Range | From |");
});

test("fluid sizes that share a range share a name: the most-used is default, others take their breakpoint's", async () => {
  const { fluidSizes } = await import(path.join(scripts, "fluid.mjs"));
  const combo = (key: string, uses: number, base: number, cond: string, px: number) => ({
    key,
    classes: key.split(" "),
    uses,
    resolved: { base: { "font-size": { px: base } }, [cond]: { "font-size": { px } } },
  });
  const breakpoints = [
    { name: "md", rem: 48 },
    { name: "lg", rem: 64 },
    { name: "xl", rem: 80 },
  ];
  const { pairs, ranges } = fluidSizes(
    [
      combo("a", 2, 24, "md", 36),
      combo("b", 3, 20, "md", 24),
      combo("c", 2, 30, "lg", 48),
      combo("d", 2, 16, "lg", 18),
      combo("e", 2, 40, "xl", 64),
      combo("f", 1, 12, "md", 14),
    ],
    breakpoints,
  );
  const byKey = (k: string) =>
    pairs.find((p: { usedBy: { classes: string[] }[] }) => p.usedBy[0]!.classes[0] === k);
  assert.deepEqual(
    ["a", "b", "c", "d", "e", "f"].map((k) => byKey(k).range),
    ["default", "default", "lg", "lg", "{ from: 20, to: 80 }", undefined],
  );
  assert.deepEqual(
    ranges.map((r: { name: string; from: number; to: number }) => [r.name, r.from, r.to]),
    [
      ["default", 20, 48],
      ["lg", 20, 64],
    ],
  );
  assert.strictEqual(byKey("a").fluid, "fluid(1.5, 2.25)");
});

test("treatments other than size that recur are listed for mods, without inline tags, containers or <body>", () => {
  const rows = rowsUnder(draft, "## Mods");
  const row = (treatment: string) => rows.find((r) => r[1] === treatment);
  // uppercase: the eyebrow's @apply, both badge options and the two h2s.
  const caps = row("`uppercase`")!;
  assert.strictEqual(caps[2], "5");
  for (const u of [
    "`text-3xl md:text-5xl font-semibold uppercase` 30px (2)",
    "`eyebrow` 12px, 0.08em (1)",
    "`uppercase text-[11px]` 11px (1)",
    "`uppercase text-xs` 12px (1)",
  ])
    assert.include(caps[3]!.split("<br>"), u);
  // A color: the eyebrow's own, meta-text's and a span's, whose size it inherits.
  const muted = row("`text-gray-500`")!;
  assert.strictEqual(muted[2], "3");
  assert.sameMembers(muted[3]!.split("<br>"), [
    "`eyebrow` 12px (1)",
    "`meta-text text-gray-500` 12px (1)",
    "`text-gray-500` inherited size (1)",
  ]);
  assert.deepEqual(caps.slice(4), ["?", "?", "?"]);
  // The link's color and underline belong to the link element; <body>'s color is the page's.
  for (const r of rows) assert.notMatch(r[1]!, /blue-600|underline|gray-900/);
});

test("each element whose tags the markup uses lists how the project styles those tags now", () => {
  const rows = rowsUnder(draft, "## Elements");
  const row = (name: string) => rows.find((r) => r[0] === `\`${name}\``)?.slice(1);
  assert.deepEqual(row("strong"), ["`b`, `strong`", "1", "`font-semibold` (1)", "?"]);
  // A tag with no class looks as the browser and Tailwind's preflight leave it.
  assert.deepEqual(row("em"), ["`i`, `em`", "1", "no class (1): the browser's italic", "?"]);
  assert.deepEqual(row("link"), ["`a`", "1", "`text-blue-600 underline` (1)", "?"]);
  // The project's own rule for a tag, from its CSS source.
  const code = row("code")!;
  assert.deepEqual(code.slice(0, 2), ["`code`, `kbd`, `samp`", "1"]);
  assert.match(
    code[2]!,
    /^src\/app\.css:\d+ `code \{ @apply font-mono text-\[0\.9em\]; \}`<br>no class \(1\): the rule above$/,
  );
  // Tags in HTML files count too.
  assert.deepEqual(row("small"), ["`small`", "1", "no class (1): the browser's 80% size", "?"]);
  // Elements whose tags the markup doesn't use have no row.
  assert.isUndefined(row("mark"));
});

test("classes that set no type property get a Mapping row, so they can map to an element or a mod", () => {
  const mapping = rowsUnder(draft, "## Mapping");
  const link = mapping.find((r) => r[0] === "`text-blue-600 underline`");
  assert.deepEqual(link?.slice(1, 5), [
    "no type property: color, text-decoration-line",
    "?",
    "`text-blue-600 underline`",
    "1",
  ]);
  assert.match(link![5]!, /^src\/App\.tsx:\d+ `<a>` App$/);
  // A treatment on other tags, such as the muted `<span>`, has a row too, for a mod or a note.
  assert.match(
    mapping.find((r) => r[0] === "`text-gray-500`")![5]!,
    /^src\/App\.tsx:\d+ `<span>` App/,
  );
});

/** The `### ` subsections of a `## ` section: [title, body]. */
const subsectionsUnder = (heading: string) =>
  sectionOf(draft, heading)
    .split(/\n(?=### )/)
    .filter((s) => s.startsWith("### "))
    .map((s) => [s.split("\n")[0]!.slice(4), s] as const);
/** A rich preset's parts: part → [now, proposal]. */
const partsOf = (body: string) =>
  Object.fromEntries(
    tablesIn(body)[0]!.map(([part, now, proposal]) => [part!.replace(/`/g, ""), [now, proposal]]),
  );

test("each area that renders rich text is a preset to draft, with its parts as they render now", () => {
  const areas = subsectionsUnder("## Rich presets");
  // A container class, on an element that renders HTML it's given.
  const [title, body] = areas.find(([t]) => t.includes("prose prose-lg"))!;
  assert.strictEqual(title, "P1: `prose prose-lg`");
  assert.match(
    body,
    /\nSites: src\/App\.tsx:\d+ `<div>` App, renders HTML \(`dangerouslySetInnerHTML`\)\n/,
  );
  assert.match(body, /\nPreset: \?\n/);
  const parts = partsOf(body);
  // The container's own CSS beside its type, for the preset's `style`.
  assert.deepEqual(parts["base"], ["18px / 1.7778; max-width: 65ch", "?"]);
  // The plugin's h2 is 1.5em of the container's 18px.
  assert.deepEqual(parts["h2"], ["27px / 1.7778, 700", "?"]);
  assert.deepEqual(parts["ul"], ["list-style-type: disc; padding-inline-start: 1.625em", "?"]);
  assert.deepEqual(parts["a"], ["text-decoration: underline", "?"]);
  // An element that renders HTML with no container class: preflight styles what's inside it.
  const [, plain] = areas.find(([t]) => t.includes("<section>"))!;
  assert.match(
    plain,
    /\nSites: src\/App\.tsx:\d+ `<section>` App, renders HTML \(`dangerouslySetInnerHTML`\)\n/,
  );
  const plainParts = partsOf(plain);
  assert.deepEqual(plainParts["base"]![0], "no type class: the text around it");
  assert.match(
    plainParts["h1–h6"]![0]!,
    /^no rule: preflight gives them the base's size and weight$/,
  );
  // Its inline tags look as the browser and preflight leave them, until the elements are declared.
  assert.strictEqual(
    plainParts["inline tags"]![0],
    "no rule: the browser's and preflight's, which the elements' values replace unless the preset sets them to `keep`",
  );
  assert.strictEqual(areas.length, 2);
});

test("a container's own size joins the merges, and the headings inside it don't", () => {
  // prose-lg's 18px is a style like any other: one use, at the container's site.
  const styles = draft.split("### Styles by size")[1]!.split("### Not read")[0]!;
  assert.match(styles, /\| 18px \| 1\.7778 \| .* \| 1 \| `prose prose-lg` \|/);
  assert.match(
    draft.split("## Outliers")[1]!.split("## Mapping")[0]!,
    /\| font-size: 18px \| 1 \| `prose prose-lg` \(1\) \|/,
  );
  // Its h2, 27px, has no uses to count: the content decides how many there are.
  assert.notMatch(styles, /\| 27px \|/);
});

test("a color the page itself sets is marked as the page's", async () => {
  const { treatments } = await import(path.join(scripts, "treatments.mjs"));
  const site = (tag: string) => ({ file: "a.tsx", line: 1, tag });
  const gray = { color: { css: "#111" } };
  const list = treatments({
    combinations: [],
    treatments: [
      { classes: ["text-gray-900"], uses: 1, sites: [site("body")], resolved: { base: gray } },
      {
        classes: ["text-gray-900"],
        uses: 2,
        sites: [site("p"), site("h2")],
        resolved: { base: gray },
      },
    ],
    sets: { "text-gray-900": ["color"] },
  });
  assert.deepEqual(
    list.map((g: { treatment: string; uses: number; page?: string }) => [
      g.treatment,
      g.uses,
      g.page,
    ]),
    [["text-gray-900", 2, "body"]],
  );
});

/**
 * A project with a type system of its own: a scale in `@theme`, a `Text` component whose variants
 * use it, and drift around it. `--text-lg` overrides one of Tailwind's own names, which makes it no
 * part of the scale.
 */
const systemFiles: Record<string, string> = {
  "src/app.css": `@import "tailwindcss";

@theme {
  --text-lg: 1.1875rem;
  --text-heading-1: 2.25rem;
  --text-heading-1--line-height: 1.2;
  --text-heading-2: 1.75rem;
  --text-heading-2--line-height: 1.25;
  --text-body-lg: 1.125rem;
  --text-body-lg--line-height: 1.6;
  --text-body: 1rem;
  --text-body--line-height: 1.5;
  --text-control-medium: 0.9375rem;
  --text-control-medium--line-height: 1.4;
  --text-caption: 0.8125rem;
  --text-caption--line-height: 1.35;
}
`,
  "src/Text.tsx": `import { cva } from "class-variance-authority";

const textVariants = cva("", {
  variants: {
    variant: {
      h1: "text-heading-1 font-bold",
      h2: "text-heading-2 font-bold",
      lead: "text-body-lg",
      body: "text-body",
      caption: "text-caption text-gray-500",
      fine: "text-[11px] leading-4",
    },
  },
  defaultVariants: { variant: "body" },
});
const button = cva("px-4 text-control-medium font-medium", {
  variants: { tone: { primary: "bg-blue-600 text-white", ghost: "text-blue-600" } },
  defaultVariants: { tone: "primary" },
});

export function Text({ variant, children }: { variant?: "h1" | "body"; children: string }) {
  return <p className={textVariants({ variant })}>{children}</p>;
}
export function Button({ tone }: { tone?: "primary" | "ghost" }) {
  return <button className={button({ tone })}>Go</button>;
}
`,
  "src/Page.tsx": `export function Page() {
  return (
    <main>
      <span className="text-caption text-gray-500">a</span>
      <span className="text-caption text-gray-500">b</span>
      <p className="text-sm text-gray-500">c</p>
      <p className="text-sm text-gray-500">d</p>
      <p className="text-sm text-gray-500">e</p>
      <p className="text-sm text-gray-500">f</p>
      <p className="text-base">g</p>
      <p className="text-body leading-7">h</p>
      <h2 className="text-xl font-semibold">i</h2>
      <h3 className="text-[21px] font-semibold">j</h3>
      <p className="text-lg">k</p>
    </main>
  );
}
`,
};

describe("a project with a type system of its own", () => {
  let report: string;
  let sysDraft: string;
  let plainDraft: string;

  beforeAll(() => {
    const sys = fixtureProject(systemFiles);
    report = run("system.mjs", sys.tallyPath);
    sysDraft = run("draft.mjs", sys.tallyPath, "--system", "scale,Text");
    plainDraft = sys.draft;
  }, 60_000);

  test("system.mjs finds the scale the theme names itself, and the text component on it", () => {
    for (const cls of [
      "text-heading-1",
      "text-heading-2",
      "text-body-lg",
      "text-body",
      "text-control-medium",
      "text-caption",
    ])
      assert.match(report, new RegExp(`^- \`${cls}\`: `, "m"), cls);
    // A Tailwind name the project only overrides isn't part of its scale.
    assert.notMatch(report.split("Text components")[0]!, /^- `text-lg`/m);
    assert.match(report, /`text-heading-1`: 36px \/ 1\.2, defined at src\/app\.css:5, 1 use/);
    assert.match(report, /`text-caption`: 13px \/ 1\.35, defined at src\/app\.css:15, 3 uses/);
    // Text's variant sets a size in every option; the button's tone sets none, so it's no text component.
    assert.match(report, /^- Text \(src\/Text\.tsx:22, `textVariants\.variant`\): 6 options/m);
    assert.match(report, /`h1` → `text-heading-1`/);
    assert.match(report, /`fine` → its own style/);
    assert.notMatch(report, /^- Button/m);
    // The share of the markup's type that goes through them: every combination but the drift.
    assert.match(
      report,
      /^Uses with a size: 19, 11 through the scale, a type class or a text component, 8 not:/m,
    );
    assert.match(report, /^- `text-sm text-gray-500` \(4\)/m);
  });

  test("with --system, each defined style gets one role and step, under its own name where the rules allow", () => {
    const system = Object.fromEntries(
      rowsUnder(sysDraft, "## System").map((r) => [r[0], r.slice(4)]),
    );
    assert.deepEqual(Object.keys(system), [
      "`text-heading-1`",
      "`text-heading-2`",
      "`text-body-lg`",
      "`text-body`",
      "`text-control-medium`",
      "`text-caption`",
      "Text `fine`",
    ]);
    assert.deepEqual(system["`text-heading-1`"], ["heading", "1", "`type-heading-1`", "—"]);
    assert.deepEqual(system["`text-heading-2`"]!.slice(0, 3), ["heading", "2", "`type-heading-2`"]);
    assert.deepEqual(system["`text-body`"]!.slice(0, 3), ["body", "100", "`type-body-100`"]);
    assert.deepEqual(system["`text-body-lg`"]!.slice(0, 3), ["body", "200", "`type-body-200`"]);
    assert.match(system["`text-body-lg`"]![3]!, /`lg` becomes 200/);
    assert.deepEqual(system["`text-control-medium`"]!.slice(0, 3), [
      "control",
      "100",
      "`type-control-100`",
    ]);
    assert.match(system["`text-control-medium`"]![3]!, /can't end in a weight/);
    assert.match(system["`text-caption`"]![3]!, /needs a step number/);
    // An option on no scale size is a defined style of its own, named from its key.
    assert.deepEqual(system["Text `fine`"]!.slice(0, 3), ["fine", "100", "`type-fine-100`"]);
    // Where each is defined, its values and its uses.
    assert.include(
      sysDraft,
      "| `text-caption` | `--text-caption` (src/app.css:15); Text `caption` (src/Text.tsx:22) | 13px / 1.35 | 3 |",
    );
    assert.notInclude(plainDraft, "## System");
    assert.notInclude(draft, "## System");
  });

  test("names are kept where typesail's naming rules allow, and otherwise take the closest legal name, with the reason", async () => {
    const { nameStyles } = await import(path.join(scripts, "system.mjs"));
    const named = (...styles: [string, number][]) =>
      (
        nameStyles(styles.map(([name, px]) => ({ name, px }))) as {
          style: string;
          reason: string;
        }[]
      ).map((n) => [n.style, n.reason]);
    // A number is a step, in the project's own order.
    assert.deepEqual(named(["heading-1", 36], ["heading-2", 28]), [
      ["heading-1", ""],
      ["heading-2", ""],
    ]);
    // A size word or a missing step becomes a step in hundreds, smallest first.
    const body = named(["body", 16], ["body-sm", 14], ["body-lg", 18], ["caption", 13]);
    assert.deepEqual(
      body.map(([s]) => s),
      ["body-200", "body-100", "body-300", "caption-100"],
    );
    assert.match(body[2]![1]!, /`lg` becomes 300, in size order/);
    assert.match(body[3]![1]!, /needs a step number: 100/);
    // A role can't end in a weight: Material's `-medium` is a size; a weight beside a style of the same
    // size is that step's weight class, and alone it's the step's default face.
    const label = named(["label-small", 12], ["label-medium", 14], ["label-large", 16]);
    assert.deepEqual(
      label.map(([s]) => s),
      ["label-100", "label-200", "label-300"],
    );
    assert.match(label[1]![1]!, /can't end in a weight/);
    assert.deepEqual(named(["body", 16], ["body-bold", 16])[1], [
      "body-100-bold",
      "a role can't end in a weight: `bold` becomes a weight of `body-100`",
    ]);
    assert.match(
      named(["title-bold", 24])[0]![1]!,
      /`bold` becomes the default face of `title-100`/,
    );
    // Kebab-case, a letter first, and never the mod or rich prefix word.
    assert.deepEqual(
      named(["bodyLarge", 18], ["mod", 12], ["2xl", 24]).map(([s]) => s),
      ["body-100", "mod-text-100", "text-2xl-100"],
    );
  });

  test("with --system, only a value near a defined one is a merge candidate, and the defined value is kept", () => {
    const merges = rowsUnder(sysDraft, "## Merges");
    const pair = (property: string, a: string, b: string) =>
      merges.find((r) => r[1]!.startsWith(property) && r[2] === a && r[3] === b);
    // 14px is used more than the caption's 13px, and still merges into it; it's as near 15px, which fewer use.
    assert.deepEqual(pair("font-size", "13px", "14px")?.slice(4, 6), ["1px", "3 / 4"]);
    assert.strictEqual(pair("font-size", "13px", "14px")?.[7], "merge");
    assert.match(pair("font-size", "15px", "14px")![7]!, /^keep both: 14px goes to 13px \(M1\)$/);
    assert.strictEqual(pair("font-size", "18px", "19px")?.[7], "merge");
    assert.strictEqual(pair("line-height at 13–14px", "1.35", "1.4286")?.[7], "merge");
    assert.strictEqual(pair("line-height at 18–19px", "1.6", "1.5556")?.[7], "merge");
    // Two defined values (15px and 16px) are never a pair, nor two values outside the system (19, 20, 21px).
    const defined = ["11px", "13px", "15px", "16px", "18px", "28px", "36px"];
    for (const r of merges.filter((r) => r[1] === "font-size")) {
      assert.include(defined, r[2], r.join(" | "));
      assert.notInclude(defined, r[3], r.join(" | "));
    }
    assert.strictEqual(merges.length, 5);
    // Values outside the system that no merge takes are outliers, whatever their uses.
    const outliers = sysDraft.split("## Outliers")[1]!.split("## Mapping")[0]!;
    assert.match(outliers, /\| font-size: 20px \| 1 \| .* \| 18px \| 2px \| \? \|/);
    assert.match(outliers, /\| font-size: 21px \| 1 \| .* \| 18px \| 3px \| \? \|/);
    assert.match(outliers, /\| line-height at 16px: 1\.75 \| 1 \| .* \| 1\.5 \| 0\.25 \| \? \|/);
    assert.notMatch(outliers, /\| font-size: (11|28|36)px/);
  });

  test("with --system, the drift is listed with the merges and outliers that take it, and the scale gets legacy entries", () => {
    const drift = Object.fromEntries(
      rowsUnder(sysDraft, "### Drift").map((r) => [r[0], [r[2], r[3]]]),
    );
    assert.deepEqual(drift, {
      "`text-sm text-gray-500`": ["4", "M1, M4"],
      "`text-lg`": ["1", "M3, M5"],
      "`text-base`": ["1", "none: the same values as `type-body-100`"],
      "`text-body leading-7`": ["1", "outlier: line-height at 16px: 1.75"],
      "`text-xl font-semibold`": ["1", "outlier: font-size: 20px"],
      "`text-[21px] font-semibold`": ["1", "outlier: font-size: 21px"],
    });
    const legacy = sysDraft.split("## Legacy map")[1]!.split("## Inventory")[0]!;
    for (const [cls, line, uses] of [
      ["text-heading-1", 5, 1],
      ["text-body", 11, 2],
      // The button's two tones are one site.
      ["text-control-medium", 13, 1],
      ["text-caption", 15, 3],
    ])
      assert.include(legacy, `| \`${cls}\` | src/app.css:${line} (theme) | ${uses} | ? | ? |`);
    assert.notInclude(legacy, "`text-lg`");
  });
});

const optionFiles: Record<string, string> = {
  "src/app.css": `@import "tailwindcss";\n`,
  "src/Big.tsx": `import { cva } from "class-variance-authority";

const big = cva("", {
  variants: {
    size: { a: "text-xs", b: "text-sm", c: "text-base", d: "text-lg" },
    weight: { a: "font-light", b: "font-normal", c: "font-medium", d: "font-bold" },
    track: { a: "tracking-tight", b: "tracking-normal", c: "tracking-wide" },
  },
});

export function Big(props: { size?: "a"; weight?: "a"; track?: "a" }) {
  return <p className={big(props)}>Big</p>;
}
`,
  "src/Button.tsx": `import { cva } from "class-variance-authority";

const buttonVariants = cva("font-medium", {
  variants: { size: { sm: "text-[13px]", md: "text-sm", lg: "text-base" } },
  defaultVariants: { size: "md" },
});

export function Button({ size, children }: { size?: "sm" | "md" | "lg"; children?: string }) {
  return <button className={buttonVariants({ size })}>{children}</button>;
}
`,
  "src/Card.tsx": `export function Card({ highlight = false }: { highlight?: boolean }) {
  return <div className={highlight ? "text-xl font-semibold" : "text-[17px]"}>Card</div>;
}
`,
  "src/Heading.tsx": `const levelSizes = { 1: "text-4xl", 2: "text-2xl", 3: "text-3xl" };

export function Heading({ level }: { level: 1 | 2 | 3 }) {
  return <h2 className={levelSizes[level]}>Heading</h2>;
}
`,
  "src/Badge.tsx": `const badgeSizes = { sm: "text-[10px] uppercase", md: "text-[12px] uppercase" };

export function Badge({ size }: { size: "sm" | "md" }) {
  return <span className={badgeSizes[size]}>Badge</span>;
}
`,
  "src/Text.tsx": `import { cva } from "class-variance-authority";

const text = cva("", {
  variants: {
    variant: {
      body: "text-[15px] leading-6",
      caption: "text-[11px] leading-4",
      overline: "text-xs uppercase tracking-widest",
    },
  },
  defaultVariants: { variant: "body" },
});

export function Text({ variant }: { variant?: "body" | "caption" | "overline" }) {
  return <p className={text({ variant })}>Text</p>;
}
`,
  "src/Links.tsx": `export function Links() {
  return (
    <footer>
      <p className="text-gray-500">Muted</p>
      <a className="text-blue-600 underline" href="#">Link</a>
      <button className="text-blue-600 underline">Act</button>
    </footer>
  );
}
`,
  "src/Notes.tsx": `const tones = { warn: "text-amber-600 italic", fine: "text-green-700 italic" };
const linkTones = { quiet: "text-gray-600", loud: "text-blue-700 font-bold" };

export function Note({ tone }: { tone: "warn" | "fine" }) {
  return <p className={tones[tone]}>Note</p>;
}
export function NoteLink({ tone }: { tone: "quiet" | "loud" }) {
  return <a className={linkTones[tone]} href="#">Link</a>;
}
export function Notes() {
  return (
    <section>
      <Note tone="warn" />
      <Note tone="warn" />
      <Note tone="warn" />
      <NoteLink tone="quiet" />
      <NoteLink tone="quiet" />
    </section>
  );
}
`,
  "src/Home.tsx": `import { Badge } from "./Badge";
import { Button } from "./Button";
import { Card } from "./Card";
import { Heading } from "./Heading";
import { Text } from "./Text";

export function Home({ size }: { size: "sm" | "md" }) {
  return (
    <main>
      <Button size="lg">A</Button>
      <Button size="lg">B</Button>
      <Button>C</Button>
      <Card highlight />
      <Card />
      <Heading level={2} />
      <Badge size={size} />
      <Text />
      <Text variant="body" />
      <Text variant="body" />
      <Text variant="caption" />
      <Text variant="overline" />
    </main>
  );
}
`,
};

describe("a component's options", () => {
  let opt: Fixture;
  beforeAll(() => {
    opt = fixtureProject(optionFiles);
  }, 60_000);

  test("a cva with too many combinations to list gives each variant's options rows of their own, and says so under Not read", () => {
    const listed = new Set(opt.tally.combinations.flatMap((c) => c.classes));
    for (const cls of [
      "text-xs",
      "text-sm",
      "text-base",
      "text-lg",
      "font-light",
      "font-normal",
      "font-medium",
      "font-bold",
      "tracking-tight",
      "tracking-normal",
      "tracking-wide",
    ])
      assert.isTrue(listed.has(cls), cls);
    const notRead = sectionOf(opt.draft, "### Not read");
    assert.match(
      notRead,
      /^- src\/Big\.tsx:\d+ `<p>` Big: `big\.size × big\.weight × big\.track`, 100 combinations/m,
    );
  });

  const sitesIn = (md: string, classes: string) =>
    rowsUnder(md, "## Mapping").find(
      (r) => r[0] === `\`${comboIn(opt.tally, classes).classes.join(" ")}\``,
    )![5]!;

  test("an option's uses are the calls that pick it, by prop, its default, or its absence", () => {
    const uses = (classes: string) => comboIn(opt.tally, classes).uses;
    // A cva variant: two calls pass lg, and one leaves size out, so takes the default, md.
    assert.strictEqual(uses("font-medium text-base"), 2);
    assert.strictEqual(uses("font-medium text-sm"), 1);
    // A condition on a prop: one call sets it, one leaves it at its default, false.
    assert.strictEqual(uses("text-xl font-semibold"), 1);
    assert.strictEqual(uses("text-[17px]"), 1);
    // A map indexed by a prop: one call passes 2.
    assert.strictEqual(uses("text-2xl"), 1);
    // Each site names its option and the calls that pick it.
    assert.strictEqual(
      sitesIn(opt.draft, "font-medium text-base"),
      "src/Button.tsx:9 `<button>` Button (size=lg, called at src/Home.tsx:10, 11)",
    );
    assert.strictEqual(
      sitesIn(opt.draft, "text-xl font-semibold"),
      "src/Card.tsx:2 `<div>` Card (highlight=true, called at src/Home.tsx:13)",
    );
  });

  test("a treatment's and an element's uses are the calls that pick each option", () => {
    const mods = rowsUnder(opt.draft, "## Mods");
    const mod = (treatment: string) => mods.find((r) => r[1] === `\`${treatment}\``);
    // Three calls pick warn, and none picks fine: italic has three uses, not one a site.
    assert.strictEqual(mod("italic")?.[2], "3");
    assert.strictEqual(mod("text-amber-600")?.[2], "3");
    assert.isUndefined(mod("text-green-700"));
    // Two calls pick the quiet link, and none the loud one.
    const link = rowsUnder(opt.draft, "## Elements").find((r) => r[0] === "`link`")!;
    assert.include(link[3]!.split("<br>"), "`text-gray-600` (2)");
    assert.notInclude(link[3]!, "text-blue-700");
  });

  test("an option no call picks keeps its row and site, with no use, out of the merges and outliers", () => {
    for (const classes of ["font-medium text-[13px]", "text-4xl", "text-3xl"]) {
      const c = comboIn(opt.tally, classes);
      assert.strictEqual(c.uses, 0, classes);
      assert.lengthOf(c.sites, 1, classes);
    }
    assert.strictEqual(
      sitesIn(opt.draft, "font-medium text-[13px]"),
      "src/Button.tsx:9 `<button>` Button (size=sm: doesn't render, no call picks it)",
    );
    // 13px is only the option no call picks: no merge, outlier or style has it.
    for (const heading of ["## Merges", "## Outliers", "### Styles by size"])
      assert.notInclude(sectionOf(opt.draft, heading), "13px", heading);
  });

  test("an option a call may pick, through a value the scripts can't read, is left for the agent, who marks it in a renders file", () => {
    assert.strictEqual(
      sitesIn(opt.draft, "text-[10px] uppercase"),
      "src/Badge.tsx:4 `<span>` Badge (size=sm: ?, maybe at src/Home.tsx:16)",
    );
    const dir = path.dirname(opt.tallyPath);
    writeFileSync(
      path.join(dir, "renders.txt"),
      [
        "src/Badge.tsx:4 size=sm: renders, src/Home.tsx:16 passes the page's size, always sm",
        "src/Badge.tsx:4 size=md: doesn't render, the page's size is always sm",
      ].join("\n"),
    );
    const marked = path.join(dir, "marked.json");
    writeFileSync(
      marked,
      run(
        "tally.mjs",
        path.join(dir, "inventory.jsonl"),
        "--renders",
        path.join(dir, "renders.txt"),
      ),
    );
    const t: Tally = JSON.parse(readFileSync(marked, "utf8"));
    assert.strictEqual(comboIn(t, "text-[10px] uppercase").uses, 1);
    assert.strictEqual(comboIn(t, "text-[12px] uppercase").uses, 0);
    const md = run("draft.mjs", marked);
    const site = (classes: string) =>
      rowsUnder(md, "## Mapping").find(
        (r) => r[0] === `\`${comboIn(t, classes).classes.join(" ")}\``,
      )![5]!;
    assert.strictEqual(
      site("text-[10px] uppercase"),
      "src/Badge.tsx:4 `<span>` Badge (size=sm: renders, src/Home.tsx:16 passes the page's size, always sm)",
    );
    assert.strictEqual(
      site("text-[12px] uppercase"),
      "src/Badge.tsx:4 `<span>` Badge (size=md: doesn't render, the page's size is always sm)",
    );
  });

  test("classes that set only a color or decoration get a Mapping row wherever they're used", () => {
    const rows = rowsUnder(opt.draft, "## Mapping");
    const row = (classes: string) => rows.find((r) => r[0] === `\`${classes}\``);
    assert.match(row("text-gray-500")?.[5] ?? "", /^src\/Links\.tsx:4 `<p>` Links$/);
    assert.strictEqual(row("text-gray-500")?.[1], "no type property: color");
    // On an <a>, the link element may give it; on a <button>, a mod or the classes themselves.
    assert.match(
      row("text-blue-600 underline")?.[5] ?? "",
      /^src\/Links\.tsx:5 `<a>` Links<br>src\/Links\.tsx:6 `<button>` Links$/,
    );
  });

  test("a variant key that's also a Tailwind utility is no use of the utility: the draft lists it, to rename", () => {
    // Tailwind's scanner reads `variant="overline"` as the overline utility.
    assert.isUndefined(opt.tally.treatments.find((c) => c.key === "overline"));
    assert.notInclude(sectionOf(opt.draft, "## Mods"), "`overline`");
    assert.include(
      sectionOf(opt.draft, "### Variant keys that are utilities"),
      "- Text's `variant` key `overline` is the `overline` utility (src/Home.tsx:21): rename it, such as to `overline-text`, in the variant and its calls.",
    );
  });

  test("system.mjs lists only components whose variant sizes text: not a control's, nor one keyed by sizes alone", () => {
    const report = run("system.mjs", opt.tallyPath);
    const listed = [...report.matchAll(/^- (\w+) \(/gm)].map((m) => m[1]);
    // Button sizes a <button>, Badge's sm and md size a badge, and Card's condition toggles one card's
    // size; Text's kinds of text and Heading's levels size text.
    assert.includeMembers(listed, ["Text", "Heading"]);
    for (const name of ["Button", "Badge", "Card"]) assert.notInclude(listed, name);
  });

  test("system.mjs counts a text component's options by the calls that pick each", () => {
    const report = run("system.mjs", opt.tallyPath);
    assert.match(
      report,
      /^- Text \(src\/Text\.tsx:15, `text\.variant`\): 3 options: `body` → its own style \(3 calls\), `caption` → its own style \(1 call\), `overline` → its own style \(1 call\)\.$/m,
    );
  });
});

const classSystemFiles: Record<string, string> = {
  "src/app.css": `@import "tailwindcss";

@theme {
  --text-*: initial;
  --text-sm: 0.875rem;
  --text-sm--line-height: 1.4;
  --text-lg: 1.25rem;
  --text-lg--line-height: 1.3;
}

@utility text-title {
  font-size: 1.75rem;
  line-height: 1.2;
  font-weight: 600;
}

.body-copy {
  @apply text-sm leading-relaxed;
}
`,
  "src/Page.tsx": `export function Page() {
  return (
    <main>
      <h1 className="text-title">Title</h1>
      <p className="body-copy">Body</p>
      <p className="body-copy">Body</p>
      <p className="text-sm">Small</p>
      <p className="text-lg">Large</p>
    </main>
  );
}
`,
};

describe("a type system of the project's own classes, or of Tailwind's names", () => {
  let cls: Fixture;
  let report: string;
  beforeAll(() => {
    cls = fixtureProject(classSystemFiles);
    report = run("system.mjs", cls.tallyPath);
  }, 60_000);

  test("a theme that resets Tailwind's sizes makes every size the project's own scale", () => {
    assert.match(
      report,
      /^Scale: the theme's sizes, which replace Tailwind's \(`--text-\*: initial`\)\./m,
    );
    assert.match(report, /^- `text-sm`: 14px \/ 1\.4/m);
    assert.match(report, /^- `text-lg`: 20px \/ 1\.3/m);
  });

  test("the project's own classes that set a size, through @utility or @apply, are its type classes", () => {
    const own = Object.fromEntries(cls.tally.classes.map((c) => [c.class, c.definition.kind]));
    assert.deepEqual(own, { "body-copy": "@apply", "text-title": "@utility" });
    assert.match(
      report,
      /^- `text-title` \(@utility, src\/app\.css:11\): 28px \/ 1\.2, 600, 1 use$/m,
    );
    assert.match(report, /^- `body-copy` \(@apply, src\/app\.css:17\): 14px \/ 1\.625, 2 uses$/m);
    assert.match(report, /^Uses with a size: 5, 5 through/m);
  });

  test("with --system classes, each class is a defined style", () => {
    const md = run("draft.mjs", cls.tallyPath, "--system", "scale,classes");
    const defined = rowsUnder(md, "## System").map((r) => [r[0], r[6]]);
    assert.deepEqual(defined, [
      ["`text-sm`", "`type-sm-100`"],
      ["`text-lg`", "`type-lg-100`"],
      ["`body-copy`", "`type-body-copy-100`"],
      ["`text-title`", "`type-text-title-100`"],
    ]);
  });
});

describe("Tailwind v3", () => {
  // The markup above, with v3's directives, @layer rules for @utility, and the theme and plugin in
  // tailwind.config.js. A file outside the config's content globs isn't read.
  const v3: Record<string, string> = {
    ...files,
    "src/app.css": `@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  code {
    @apply font-mono text-[0.9em];
  }
}

@layer utilities {
  .meta-text {
    font-size: 12px;
    line-height: 1.4;
  }
}

@layer components {
  .eyebrow {
    @apply text-xs font-semibold uppercase tracking-label text-gray-500;
  }
  .unused-title {
    @apply text-5xl font-bold;
  }
}

.legacy-caption {
  font-size: 13px;
  line-height: 18px;
}
`,
    "tailwind.config.js": `import prose from "../plugin/prose.js";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontSize: {
        sm: ["0.875rem", { lineHeight: "1.5" }],
        lg: ["1.1875rem", { lineHeight: "1.75rem" }],
        caption: ["0.8125rem", { lineHeight: "1.35" }],
      },
      letterSpacing: { label: "0.08em" },
    },
  },
  plugins: [prose],
};
`,
    "stories/Ignored.tsx": `export const Ignored = () => <p className="text-[99px]">Outside content</p>;\n`,
  };
  const v3Plugin = `export default function ({ addComponents }) {
  addComponents({
    ".prose": { fontSize: "1rem", lineHeight: "1.75", "& h2": { fontSize: "1.5em" } },
    ".prose-lg": { fontSize: "1.125rem", lineHeight: "1.7777778" },
  });
}
`;
  let v3Project: Fixture;
  let t3: Tally;
  let draft3: string;

  beforeAll(() => {
    v3Project = fixtureProject(v3, { outside: { "plugin/prose.js": v3Plugin }, tailwind: 3 });
    ({ tally: t3, draft: draft3 } = v3Project);
  }, 60_000);

  test("values resolve through the project's v3 and its tailwind.config.js", () => {
    assert.strictEqual(t3.meta.tailwind, "3.4.19");
    // The config sets text-sm's leading to 1.5 and text-lg to 19px on a 1.75rem leading.
    assert.strictEqual(baseIn(t3, "text-sm")["font-size"]?.px, 14);
    assert.strictEqual(baseIn(t3, "text-sm")["line-height"]?.ratio, 1.5);
    // v3's own scale: text-2xl is 1.5rem on a 2rem leading, md:text-4xl 2.25rem on 2.5rem.
    const heading = comboIn(t3, "text-2xl md:text-4xl font-bold").resolved;
    assert.strictEqual(heading["base"]?.["font-size"]?.px, 24);
    assert.strictEqual(heading["base"]?.["line-height"]?.px, 32);
    assert.strictEqual(heading["md"]?.["font-size"]?.px, 36);
    assert.strictEqual(heading["md"]?.["line-height"]?.px, 40);
    // The project's classes: @apply through the config's tracking, @layer utilities, plain CSS, a plugin's.
    assert.strictEqual(baseIn(t3, "eyebrow")["letter-spacing"]?.em, 0.08);
    assert.strictEqual(baseIn(t3, "eyebrow")["color"]?.css, "rgb(107 114 128 / 1)");
    assert.strictEqual(baseIn(t3, "meta-text text-gray-500")["font-size"]?.px, 12);
    assert.strictEqual(baseIn(t3, "legacy-caption")["line-height"]?.px, 18);
    assert.strictEqual(baseIn(t3, "prose prose-lg")["font-size"]?.px, 18);
    assert.isUndefined(baseIn(t3, "text-[22px]")["line-height"]);
  });

  test("the scripts write nothing in the project", () => {
    assert.strictEqual(hash(v3Project.root), v3Project.untouched);
  });

  test("the class sites come from the config's content globs, through v3's own extractor", () => {
    assert.strictEqual(comboIn(t3, "text-sm").uses, 3);
    assert.strictEqual(comboIn(t3, "text-xs md:text-sm").sites[0]?.tag, "footer");
    assert.strictEqual(comboIn(t3, "font-medium text-sm").sites[0]?.option, "size=sm");
    const caption = comboIn(t3, "text-[13px] leading-[1.35]");
    assert.match(caption.sites[0]!.via!, /^captionClass \(src\/styles\.ts\)$/);
    // A prop the lint doesn't read: v3's extractor finds its classes.
    const loose = comboIn(t3, "text-[22px]").sites[0]!;
    assert.deepEqual([loose.tag, loose.component, loose.unattributed], ["Note", "App", "textSize"]);
    // stories/ is outside the content globs.
    assert.isUndefined(t3.combinations.find((c) => c.key === "text-[99px]"));
  });

  test("the project's type classes are its CSS and the config's plugins, not Tailwind's utilities", () => {
    const classes = Object.fromEntries(
      t3.classes.map((c) => [c.class, [c.definition.kind, c.uses]]),
    );
    assert.deepEqual(classes, {
      eyebrow: ["@apply", 1],
      "legacy-caption": ["css", 1],
      "meta-text": ["css", 1],
      prose: ["plugin", 1],
      "prose-lg": ["plugin", 1],
      "unused-title": ["@apply", 0],
    });
    assert.include(draft3, "`../plugin/prose.js` (tailwind.config.js:15)");
  });

  test("the theme is tailwind.config.js's, each value marked as the project's or Tailwind's", () => {
    const theme = Object.fromEntries(t3.theme.map((t) => [t.name, [t.value, t.source, t.uses]]));
    // The config replaces text-sm's leading, not its size. eyebrow @applies text-xs and tracking-label.
    assert.deepEqual(theme["fontSize.sm"], ["0.875rem", "default", 5]);
    assert.deepEqual(theme["fontSize.sm.lineHeight"], ["1.5", "project", 5]);
    assert.deepEqual(theme["fontSize.lg"], ["1.1875rem", "project", 0]);
    assert.deepEqual(theme["letterSpacing.label"], ["0.08em", "project", 1]);
    assert.deepEqual(theme["fontSize.xs"], ["0.75rem", "default", 3]);
    assert.isUndefined(theme["fontSize.9xl"]);
    assert.include(
      draft3,
      "| `letterSpacing.label` | 0.08em | project (tailwind.config.js:12) | 1 |",
    );
  });

  test("a size the config names itself is a step of the project's scale, which system.mjs lists", () => {
    const theme = (t3.theme as (Tally["theme"][number] & ScaleSize)[]).filter((t) => t.utility);
    // text-lg is Tailwind's own name, with a value of the project's: not the project's scale.
    assert.deepEqual(
      theme.map((t) => [t.name, t.utility]),
      [["fontSize.caption", "text-caption"]],
    );
    assert.strictEqual(theme[0]!.resolved["base"]?.["font-size"]?.px, 13);
    assert.strictEqual(theme[0]!.resolved["base"]?.["line-height"]?.ratio, 1.35);
    assert.include(
      run("system.mjs", v3Project.tallyPath),
      "- `text-caption`: 13px / 1.35, defined at tailwind.config.js:10, 0 uses",
    );
  });

  test("the draft names the config, and says typesail-init needs Tailwind v4 first", () => {
    const head = draft3.split("## Roles")[0]!;
    assert.include(
      head,
      "Read with Tailwind 3.4.19, through `src/app.css` and `tailwind.config.js`.",
    );
    assert.match(head, /`typesail-init` needs Tailwind v4/);
    assert.notMatch(draft.split("## Roles")[0]!, /needs Tailwind v4/);
  });

  test("mods, elements, rich presets and fluid sizes come from v3 as from v4", () => {
    const section = (heading: string) => rowsUnder(draft3, heading);
    const mods = section("## Mods");
    assert.strictEqual(mods.find((r) => r[1] === "`uppercase`")?.[2], "5");
    assert.strictEqual(mods.find((r) => r[1] === "`text-gray-500`")?.[2], "3");
    const elements = section("## Elements");
    assert.deepEqual(elements.find((r) => r[0] === "`link`")?.slice(2, 4), [
      "1",
      "`text-blue-600 underline` (1)",
    ]);
    // The config's screens are v3's breakpoints: md is 768px, 48rem.
    const fluid = section("## Fluid sizes");
    assert.deepEqual(fluid.find((r) => r[1] === "30px → 48px at md (48rem)")?.slice(4, 6), [
      "`fluid(1.875, 3)`",
      "`{ from: 20, to: 48 }`",
    ]);
    // The project's own rule for `code`, from its CSS, and the prose plugin's h2 at 1.5em of 18px.
    assert.match(
      elements.find((r) => r[0] === "`code`")![3]!,
      /^src\/app\.css:\d+ `code \{ @apply font-mono text-\[0\.9em\]; \}`/,
    );
    const presets = draft3.split("\n## Rich presets\n")[1]!.split(/\n## /)[0]!;
    assert.include(presets, "### P1: `prose prose-lg`");
    assert.match(presets, /\| `h2` \| 27px \/ 1\.7778 \| \? \|/);
  });

  test("resolve.mjs resolves a combination through v3", () => {
    const resolve = (input: string) =>
      execFileSync(
        process.execPath,
        [path.join(scripts, "resolve.mjs"), path.join(v3Project.root, "src/app.css")],
        { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] },
      )
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
    const [combo] = resolve("text-lg tracking-label\n");
    assert.strictEqual(combo.resolved.base["font-size"].px, 19);
    assert.strictEqual(combo.resolved.base["line-height"].px, 28);
    assert.strictEqual(combo.resolved.base["letter-spacing"].em, 0.08);
  });
});
