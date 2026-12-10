/**
 * typesail-migrate's scripts, run as the skill runs them, against a small Tailwind v4 project
 * written to a temporary folder. The project links this package's node_modules, so its
 * Tailwind is the one this package installs, found the way pnpm lays it out. The local
 * plugin stands in for a package such as @tailwindcss/typography, outside the folder
 * Tailwind scans.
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
      <p className="text-sm">Body</p>
      <p className="text-sm">Body</p>
      <p className={clsx("text-sm", active && "font-semibold")}>Toggle</p>
      <span className={\`inline-flex \${badgeSizes[size]} uppercase\`}>Badge</span>
      <button className={button({ size })}>Go</button>
      <p className={captionClass}>Caption</p>
      <p className="legacy-caption">Old caption</p>
      <p className="meta-text text-gray-500">Meta</p>
      <div className="prose prose-lg" />
      <Note textSize="text-[22px]" />
    </main>
  );
}
`,
  "index.html": `<!doctype html>
<html>
  <body class="text-gray-900">
    <footer class="text-xs md:text-sm">Footer</footer>
  </body>
</html>
`,
};

const plugin = `export default function ({ addComponents }) {
  addComponents({
    ".prose": { fontSize: "1rem", lineHeight: "1.75", "& h2": { fontSize: "1.5em" } },
    ".prose-lg": { fontSize: "1.125rem", lineHeight: "1.7777778" },
  });
}
`;

let tmp: string;
let root: string;
let before: string;
interface Site {
  file: string;
  line: number;
  tag?: string;
  component?: string;
  option?: boolean;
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
interface Tally {
  meta: { tailwind: string; entry: string };
  theme: { name: string; value: string; source: string; uses: number }[];
  classes: { class: string; definition: { kind: string }; uses: number }[];
  combinations: Combination[];
  unread: { what: string }[];
}
let tally: Tally;
let draft: string;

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

beforeAll(() => {
  tmp = mkdtempSync(path.join(tmpdir(), "typesail-migrate-"));
  root = path.join(tmp, "app");
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    writeFileSync(path.join(root, f), body);
  }
  mkdirSync(path.join(tmp, "plugin"));
  writeFileSync(path.join(tmp, "plugin/prose.mjs"), plugin);
  symlinkSync(path.join(pkg, "node_modules"), path.join(root, "node_modules"));
  before = hash(root);
  const inventory = run("inventory.mjs", root, path.join(root, "src/app.css"));
  writeFileSync(path.join(tmp, "inventory.jsonl"), inventory);
  const tallied = run("tally.mjs", path.join(tmp, "inventory.jsonl"));
  writeFileSync(path.join(tmp, "tally.json"), tallied);
  tally = JSON.parse(tallied);
  draft = run("draft.mjs", path.join(tmp, "tally.json"));
}, 60_000);

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const combo = (classes: string) => {
  const key = classes.split(" ").sort().join(" ");
  const c = tally.combinations.find((c) => c.key === key);
  assert.isDefined(c, `no combination ${classes}`);
  return c!;
};
const base = (classes: string) => combo(classes).resolved["base"]!;

test("the scripts write nothing in the project", () => {
  assert.strictEqual(hash(root), before);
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
  // cva variants and map values are each one option at the use site, not at the definition.
  for (const c of [
    "font-medium text-sm",
    "font-medium text-[15px]",
    "text-[11px] uppercase",
    "text-xs uppercase",
  ]) {
    assert.strictEqual(uses(c), 1, c);
    assert.isTrue(combo(c).sites[0]?.option, c);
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
  const rows = draft
    .split("## Merges")[1]!
    .split("## Outliers")[0]!
    .split("\n")
    .filter((l) => /^\| M\d+ /.test(l))
    .map((l) => l.split(" | ").map((c) => c.replace(/^\| /, "").replace(/ \|$/, "")));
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
  let sysTmp: string;
  let sysTally: string;
  let report: string;
  let sysDraft: string;
  let plainDraft: string;

  beforeAll(() => {
    sysTmp = mkdtempSync(path.join(tmpdir(), "typesail-migrate-system-"));
    const app = path.join(sysTmp, "app");
    for (const [f, body] of Object.entries(systemFiles)) {
      mkdirSync(path.dirname(path.join(app, f)), { recursive: true });
      writeFileSync(path.join(app, f), body);
    }
    symlinkSync(path.join(pkg, "node_modules"), path.join(app, "node_modules"));
    writeFileSync(
      path.join(sysTmp, "inventory.jsonl"),
      run("inventory.mjs", app, path.join(app, "src/app.css")),
    );
    sysTally = path.join(sysTmp, "tally.json");
    writeFileSync(sysTally, run("tally.mjs", path.join(sysTmp, "inventory.jsonl")));
    report = run("system.mjs", sysTally);
    sysDraft = run("draft.mjs", sysTally, "--system", "scale,Text");
    plainDraft = run("draft.mjs", sysTally);
  }, 60_000);

  afterAll(() => rmSync(sysTmp, { recursive: true, force: true }));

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
      /^Uses with a size: 19, 11 through the scale or a text component, 8 not:/m,
    );
    assert.match(report, /^- `text-sm text-gray-500` \(4\)/m);
  });

  /** A table's rows in one section of a draft, as cells. */
  const rows = (md: string, from: string, to: string, first = /^\| /) =>
    md
      .split(from)[1]!
      .split(to)[0]!
      .split("\n")
      .filter((l) => first.test(l) && !/^\| (---|#|Defined style|Combination|Class|Value) /.test(l))
      .map((l) => l.slice(2, -2).split(" | "));

  test("with --system, each defined style gets one role and step, under its own name where the rules allow", () => {
    const system = Object.fromEntries(
      rows(sysDraft, "## System", "### Drift").map((r) => [r[0], r.slice(4)]),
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
    const merges = rows(sysDraft, "## Merges", "## Outliers", /^\| M\d+ /);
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
      rows(sysDraft, "### Drift", "## Roles").map((r) => [r[0], [r[2], r[3]]]),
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
