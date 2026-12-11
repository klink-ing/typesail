/**
 * The README's code blocks, run the way a project runs them. The quick start's config
 * generates with the documented command and its classes exist; the configuration
 * examples typecheck and generate as one config; each lint config loads the plugin by its
 * package name and reports on a component; and the other blocks match the package. Each
 * block is taken by one of these checks, and the last test fails on a block none takes.
 *
 * The fixtures sit inside this package and have no package.json of their own, so
 * `@klinking/typesail` resolves to this package by name, through its `exports`, to the
 * built files. The tests build the package first.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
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
import { assert, beforeAll, test } from "vitest";
import { DEFAULT_ATTRIBUTES, DEFAULT_CALLEES, DEFAULT_VARIABLES } from "./lint/state";

const pkg = path.resolve(import.meta.dirname, "..");
const pkgName: string = JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8")).name;
const readme = readFileSync(path.join(pkg, "../README.md"), "utf8");
/** The quick start's project, which the lint configs also lint. */
const dir = path.join(pkg, "tests/.tmp/readme");
/** The configuration examples' project. */
const configDir = path.join(pkg, "tests/.tmp/readme-config");
const bin = (name: string) => path.join(pkg, "node_modules/.bin", name);
const cli = path.join(pkg, "dist/cli.mjs");

interface CodeBlock {
  lang: string;
  body: string;
  /** The `## ` and `### ` headings it sits under. */
  section: string;
  subsection: string;
  /** The line of its opening fence. */
  line: number;
}

/** The fenced code blocks in a piece of Markdown, with the headings each sits under. */
function codeBlocks(md: string): CodeBlock[] {
  const out: CodeBlock[] = [];
  const lines = md.split("\n");
  let section = "";
  let subsection = "";
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.startsWith("## ")) [section, subsection] = [l.slice(3), ""];
    else if (l.startsWith("### ")) subsection = l.slice(4);
    else if (l.startsWith("```")) {
      const end = lines.indexOf("```", i + 1);
      const body = `${lines.slice(i + 1, end).join("\n")}\n`;
      out.push({ lang: l.slice(3).trim(), body, section, subsection, line: i + 1 });
      i = end;
    }
  }
  return out;
}

const all = codeBlocks(readme);
const checked = new Set<CodeBlock>();

/** The blocks a check runs, which the last test then counts as checked. */
function take(what: string, pick: (b: CodeBlock) => boolean): CodeBlock[] {
  const hits = all.filter(pick);
  if (!hits.length) throw new Error(`README has no code block for ${what}`);
  for (const b of hits) checked.add(b);
  return hits;
}

/** The one block a check runs. */
function one(what: string, pick: (b: CodeBlock) => boolean): CodeBlock {
  const hits = take(what, pick);
  if (hits.length > 1) throw new Error(`README has ${hits.length} code blocks for ${what}`);
  return hits[0]!;
}

/** The block whose first line is a comment naming a file, as a project saves it. */
const file = (name: string) =>
  one(name, (b) => /^(?:\/\/|\/\*) (\S+)/.exec(b.body)?.[1] === name).body;

const INSTALL = one("the install", (b) => b.lang === "sh" && /^\w+ add /.test(b.body));
const GENERATE = one(
  "the quick start's generate",
  (b) => b.section === "Quick start" && b.lang === "sh" && / typesail generate\b/.test(b.body),
);
const QUICK_CONFIG = file("typography.config.ts");
const APP_CSS = file("src/app.css");
const QUICK_HTML = one("the quick start's classes", (b) => {
  return b.section === "Quick start" && b.lang === "html";
});
const RICH_HTML = take("the rich text class", (b) => b.section === "Concepts" && b.lang === "html");
const IMPORT = one(
  "the config import",
  (b) => b.section === "Configuration" && b.body.startsWith("import "),
);
/** Fragments of one config, which refer to roles and elements declared elsewhere. */
const FRAGMENTS = take(
  "the configuration examples",
  (b) => b.section === "Configuration" && b.lang === "ts" && b !== IMPORT,
);
const SYNOPSIS = one("the generate synopsis", (b) => b.section === "Generated files");
const MERGE = one("the tailwind-merge setup", (b) => b.section === "tailwind-merge");
const ESLINT = file("eslint.config.js");
const OXLINT_TS = file("oxlint.config.ts");
const OXLINTRC = file(".oxlintrc.json");
const SETTINGS = one("the lint settings", (b) => b.subsection === "Settings");
const MESSAGE = one("the sample message", (b) => b.subsection === "Rules" && b.lang === "");
const ALLOW = one("the allow option", (b) => b.subsection === "Rules" && b.lang === "js");

/** Writes a file into a fixture, creating its directory. */
function put(name: string, body: string, root = dir) {
  mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  writeFileSync(path.join(root, name), body);
}

/** Runs the built `typesail` CLI. */
const typesail = (args: string[], cwd: string) =>
  spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });

beforeAll(() => {
  execFileSync(bin("vp"), ["pack"], { cwd: pkg, stdio: "pipe" });
  for (const d of [dir, configDir]) {
    rmSync(d, { recursive: true, force: true });
    mkdirSync(d, { recursive: true });
  }
}, 120_000);

test("the install adds this package", () => {
  assert.include(INSTALL.body, ` ${pkgName}@`);
});

/**
 * Sets up the quick start in the fixture and runs `typesail generate` with its arguments,
 * once: its output and warnings.
 */
let generated: { stdout: string; stderr: string } | undefined;
function generate(): { stdout: string; stderr: string } {
  if (generated) return generated;
  // A Tailwind project already has its entry CSS.
  put("src/app.css", APP_CSS);
  put("typography.config.ts", QUICK_CONFIG);
  const command = GENERATE.body.split("\n").find((l) => / typesail generate\b/.test(l))!;
  const args = command.split(/\s+/).filter(Boolean);
  const run = typesail(args.slice(args.indexOf("typesail") + 1), dir);
  assert.equal(run.status, 0, run.stderr);
  generated = run;
  return run;
}

test("the quick start's config generates with the documented command", () => {
  const { stdout, stderr } = generate();
  assert.match(stdout, /typesail: \d+ styles →/);
  assert.equal(stderr, "", "no warnings");
}, 60_000);

/** The classes in a block of HTML. */
const classesIn = (html: string) =>
  [...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1]!.split(" "));

test("the quick start's classes exist once its CSS is imported as shown", () => {
  generate();
  put("src/index.html", QUICK_HTML.body);
  // Tailwind skips gitignored files when it looks for classes, and this fixture is one.
  put("src/input.css", `${APP_CSS}@source "./index.html";\n`);
  execFileSync(bin("tailwindcss"), ["-i", "src/input.css", "-o", "out.css"], {
    cwd: dir,
    stdio: "pipe",
  });
  const css = readFileSync(path.join(dir, "out.css"), "utf8");
  const classes = classesIn(QUICK_HTML.body);
  assert.isNotEmpty(classes);
  for (const c of classes) assert.include(css, `.${c} {`, `${c} has CSS`);
  assert.match(css, /^\s*b,\s*strong \{/m, "<strong> is styled");
}, 60_000);

test("the quick start's CSS keeps Tailwind from building every class the generated files name", () => {
  generate();
  // Outside a git repo, as a project's own files are, so that Tailwind scans everything under it.
  const scan = mkdtempSync(path.join(tmpdir(), "typesail-readme-"));
  try {
    cpSync(path.join(dir, "src"), path.join(scan, "src"), { recursive: true });
    symlinkSync(path.join(pkg, "node_modules"), path.join(scan, "node_modules"));
    execFileSync(bin("tailwindcss"), ["-i", "src/app.css", "-o", "out.css"], {
      cwd: scan,
      stdio: "pipe",
    });
    const css = readFileSync(path.join(scan, "out.css"), "utf8");
    // The manifest names Tailwind's type utilities, such as text-sm; the markup uses none of them.
    assert.include(
      readFileSync(path.join(scan, "src/typography.classes.json"), "utf8"),
      '"text-sm"',
    );
    assert.notInclude(css, ".text-sm {");
  } finally {
    rmSync(scan, { recursive: true, force: true });
  }
}, 60_000);

test("the generate synopsis has the CLI's flags", () => {
  const usage = typesail([], pkg);
  assert.equal(usage.status, 2);
  const flags = (s: string) => [...s.matchAll(/--[a-z]+/g)].map((m) => m[0]).sort();
  assert.match(SYNOPSIS.body, /^typesail generate /);
  assert.deepEqual(flags(SYNOPSIS.body), flags(usage.stderr));
});

test("the CLI takes only the synopsis's flags, and --help writes nothing", () => {
  const cliDir = path.join(pkg, "tests/.tmp/readme-cli");
  rmSync(cliDir, { recursive: true, force: true });
  mkdirSync(cliDir, { recursive: true });
  put("typography.config.ts", QUICK_CONFIG, cliDir);
  const usage = typesail([], pkg).stderr.trim();
  const help = typesail(["generate", "--help"], cliDir);
  assert.equal(help.status, 0, help.stderr);
  assert.equal(help.stdout.trim(), usage);
  for (const args of [
    ["generate", "--outt", "src"],
    ["generate", "--out"],
    ["generate", "src"],
  ]) {
    const run = typesail(args, cliDir);
    assert.equal(run.status, 2, `${args.join(" ")}: ${run.stdout}`);
    assert.include(run.stderr, usage, args.join(" "));
  }
  assert.deepEqual(readdirSync(cliDir), ["typography.config.ts"], "nothing was written");
}, 60_000);

/**
 * The configuration examples as one `typography.config.ts`, under the README's import
 * line. Each example is an object literal checked against the config's types, roles
 * may leave out keys another example sets, and they merge in README order on top of
 * what they refer to. The Nodes example is a single role.
 */
function configExamples(): string {
  const fragments = FRAGMENTS.map((b) => {
    // `…` stands for keys another example sets.
    const body = b.body.replaceAll("…", "");
    const literal = b.subsection === "Nodes" ? `{ roles: {\n${body}} }` : `{\n${body}}`;
    return `  // README line ${b.line}: ${b.subsection}\n  ${literal} satisfies Fragment,\n`;
  });
  return `${IMPORT.body}import type { TypesailConfig, RoleConfig } from "@klinking/typesail";

/** A piece of a config, whose roles may leave out what another piece sets, such as sizes. */
type Fragment = Omit<TypesailConfig, "roles"> & {
  roles?: Record<string, Omit<RoleConfig, "sizes"> & Partial<Pick<RoleConfig, "sizes">>>;
};

/**
 * What the examples refer to and leave to the rest of the config: the sizes the rich
 * presets and \`default\` name, a family for \`stat\`, and the \`link\` element \`rich.chat\` sets.
 */
const elsewhere = {
  roles: {
    body: {
      style: { fontFamily: "var(--font-sans)" },
      sizes: { 200: { fontSize: "0.875rem" }, 300: { fontSize: "1rem" } },
    },
    paragraph: { style: { fontFamily: "var(--font-serif)" }, sizes: { 300: { fontSize: "1.125rem" } } },
    title: { sizes: { 100: { fontSize: "1.125rem" }, 200: { fontSize: "1.25rem" } } },
    stat: { style: { fontFamily: "var(--font-sans)" } },
  },
  elements: { link: { color: "var(--color-blue-600)" } },
} satisfies Fragment;

const fragments: Fragment[] = [
${fragments.join("")}];

/** A plain object: not an array, and not a \`fluid()\` size, which keeps its data under a symbol. */
const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !Object.getOwnPropertySymbols(v).length;

/** Merges plain objects key by key; any other value replaces. */
function merge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const prev = out[k];
    out[k] = isPlain(prev) && isPlain(v) ? merge(prev, v) : v;
  }
  return out;
}

export default defineConfig(fragments.reduce(merge, elsewhere) as unknown as TypesailConfig);
`;
}

/** The configuration examples' project, generated once: what generate printed. */
let configGenerated: { stdout: string; stderr: string } | undefined;
function generateConfig(): { stdout: string; stderr: string } {
  if (configGenerated) return configGenerated;
  put("src/app.css", APP_CSS, configDir);
  put("typography.config.ts", configExamples(), configDir);
  const run = typesail(["generate", "--out", "src"], configDir);
  assert.equal(run.status, 0, run.stderr);
  configGenerated = run;
  return run;
}

test("the configuration examples generate as one config", () => {
  const { stderr } = generateConfig();
  assert.equal(stderr, "", "no warnings");
}, 60_000);

test("the rich text example's class is one the configuration examples make", () => {
  generateConfig();
  const css = readFileSync(path.join(configDir, "src/typography.css"), "utf8");
  for (const b of RICH_HTML) {
    for (const c of classesIn(b.body)) assert.include(css, `.${c} {`, `${c} has CSS`);
  }
}, 60_000);

/** oxlint.config.ts with the allow example added to its rules. */
function allowConfig(): string {
  const rules = "rules: { ...typesail.configs.recommended.rules }";
  assert.include(OXLINT_TS, rules);
  return OXLINT_TS.replace(
    rules,
    `rules: {\n    ...typesail.configs.recommended.rules,\n    ${ALLOW.body.trim()},\n  }`,
  );
}

test("the README's TypeScript typechecks in a strict project", () => {
  generate();
  generateConfig();
  put("oxlint.config.ts", OXLINT_TS);
  put("oxlint-allow.config.ts", allowConfig());
  put("src/merge.ts", MERGE.body);
  const files = [
    "typography.config.ts",
    "src/merge.ts",
    "oxlint.config.ts",
    "oxlint-allow.config.ts",
    path.join(configDir, "typography.config.ts"),
  ];
  put(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        skipLibCheck: true,
        module: "nodenext",
        moduleResolution: "nodenext",
        target: "es2022",
        types: [],
      },
      files,
    }),
  );
  const tsc = path.join(pkg, "node_modules/typescript/bin/tsc");
  const run = spawnSync(process.execPath, [tsc, "-p", "tsconfig.json"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stdout || run.stderr);
}, 60_000);

test("the tailwind-merge setup merges with the generated config", () => {
  generate();
  put("src/merge.ts", MERGE.body);
  const run = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'const { twMerge } = await import("./src/merge.ts"); console.log(twMerge("text-sm font-bold type-body-200"));',
    ],
    { cwd: dir, encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), "type-body-200");
}, 60_000);

/** The version of a package installed in this one's node_modules, aliases included. */
const installed = (name: string): string =>
  JSON.parse(readFileSync(path.join(pkg, "node_modules", name, "package.json"), "utf8")).version;

/** A component with a raw size utility on an unstyled heading. */
const COMPONENT = 'export const App = () => <h1 className="text-sm">Release notes</h1>;\n';

/**
 * The environment a project's linter runs in. Under `vp`, oxlint reads a TypeScript config
 * as a Vite+ config, with its options under `lint`.
 */
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VP_")));

interface Report {
  rule: string;
  message: string;
}

/** Runs a linter's CLI on a component: what it reported, and what it printed. */
function lint(
  script: string,
  args: string[],
  parse: (out: string) => Report[],
  component = COMPONENT,
) {
  generate();
  put("src/App.jsx", component);
  // The file is named: oxlint skips gitignored folders like this fixture's when it walks one.
  const run = spawnSync(process.execPath, [script, ...args, "src/App.jsx"], {
    cwd: dir,
    env,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const reports = parse(run.stdout);
  return { rules: [...new Set(reports.map((r) => r.rule))].sort(), reports, stderr: run.stderr };
}

const eslintReports = (out: string) =>
  (JSON.parse(out) as { messages: { ruleId: string; message: string }[] }[]).flatMap((r) =>
    r.messages.map((m) => ({ rule: m.ruleId, message: m.message })),
  );
const oxlintReports = (out: string) =>
  (JSON.parse(out) as { diagnostics: { code: string; message: string }[] }).diagnostics.map(
    (d) => ({ rule: d.code.replace(/^(\w+)\((.+)\)$/, "$1/$2"), message: d.message }),
  );

/**
 * Each lint config, on the linter's current version and on its floor, the oldest version
 * package.json accepts. In a project, `oxlint` is the installed version, so the floor's
 * TypeScript config imports `defineConfig` from the floor.
 */
const configs: [string, () => ReturnType<typeof lint>][] = [];
for (const name of ["eslint", "eslint-floor"]) {
  configs.push([
    `eslint.config.js on eslint ${installed(name)}`,
    () => {
      put("eslint.config.js", ESLINT);
      return lint(
        path.join(pkg, "node_modules", name, "bin/eslint.js"),
        ["-f", "json"],
        eslintReports,
      );
    },
  ]);
}
const oxlintBin = (name: string) => path.join(pkg, "node_modules", name, "bin/oxlint");
for (const name of ["oxlint", "oxlint-floor"]) {
  configs.push(
    [
      `oxlint.config.ts on oxlint ${installed(name)}`,
      () => {
        const config = `${name}.config.ts`;
        put(config, OXLINT_TS.replace('from "oxlint"', `from "${name}"`));
        return lint(oxlintBin(name), ["-c", config, "-f", "json"], oxlintReports);
      },
    ],
    [
      `.oxlintrc.json on oxlint ${installed(name)}`,
      () => {
        put(".oxlintrc.json", OXLINTRC);
        return lint(oxlintBin(name), ["-c", ".oxlintrc.json", "-f", "json"], oxlintReports);
      },
    ],
  );
}

test.each(configs)(
  "%s loads the plugin by its package name and reports",
  (_, run) => {
    const { rules, reports, stderr } = run();
    assert.deepEqual(rules, ["typesail/heading-needs-style", "typesail/no-raw-type-utilities"]);
    // The README's sample message is the one for the component's `text-sm`.
    const raw = reports.find((r) => r.rule === "typesail/no-raw-type-utilities")!;
    assert.equal(raw.message, MESSAGE.body.trim());
    // A manifest generated where the lint reads it is current, so the lint has nothing to say.
    assert.notInclude(stderr, "typesail:");
  },
  60_000,
);

test("the allow example lets through the groups and classes it names", () => {
  put("oxlint-allow.config.ts", allowConfig());
  const { reports } = lint(
    oxlintBin("oxlint"),
    ["-c", "oxlint-allow.config.ts", "-f", "json"],
    oxlintReports,
    'export const App = () => <p className="uppercase font-mono text-sm">Notes</p>;\n',
  );
  assert.deepEqual(
    reports.map((r) => r.message.split(" ")[0]),
    ["`text-sm`"],
    "only text-sm is reported",
  );
}, 60_000);

test("the settings example shows the defaults and the configs' manifest", () => {
  const { settings } = new Function(`return ({${SETTINGS.body}});`)() as {
    settings: { typesail: Record<string, unknown> };
  };
  // The .oxlintrc.json block, without its comment naming the file.
  const rc = JSON.parse(OXLINTRC.replace(/^\/\/.*\n/, "")) as {
    settings: { typesail: { manifest: string } };
  };
  const { manifest, ...lists } = settings.typesail;
  assert.equal(manifest, rc.settings.typesail.manifest);
  assert.deepEqual(lists, {
    attributes: DEFAULT_ATTRIBUTES,
    callees: DEFAULT_CALLEES,
    variables: DEFAULT_VARIABLES,
  });
});

test("the packed package holds the README and the license", () => {
  // Copies an earlier pack left behind would hide a missing prepack.
  for (const f of ["README.md", "LICENSE"]) rmSync(path.join(pkg, f), { force: true });
  // pnpm publishes the package, so pack with it.
  const out = execFileSync(bin("vp"), ["pm", "pack", "--", "--dry-run", "--json"], {
    cwd: pkg,
    encoding: "utf8",
    stdio: "pipe",
  });
  const files = (JSON.parse(out) as { files: { path: string }[] }).files.map((f) => f.path);
  assert.includeMembers(files, ["README.md", "LICENSE"]);
}, 60_000);

test("every code block in the README is checked", () => {
  const unchecked = all
    .filter((b) => !checked.has(b))
    .map((b) => `line ${b.line}: ${b.body.split("\n")[0]}`);
  assert.deepEqual(unchecked, []);
});
