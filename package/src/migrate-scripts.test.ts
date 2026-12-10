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
import { afterAll, assert, beforeAll, test } from "vitest";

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
