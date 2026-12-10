/**
 * The README's examples, run the way a project runs them. The quick start's config
 * generates with the documented command, and each lint config loads the plugin by its
 * package name and reports on a component.
 *
 * The fixture sits inside this package and has no package.json of its own, so
 * `@klinking/typesail` resolves to this package by name, through its `exports`, to the
 * built files. The tests build the package first.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { assert, beforeAll, test } from "vitest";

const pkg = path.resolve(import.meta.dirname, "..");
const readme = readFileSync(path.join(pkg, "../README.md"), "utf8");
const dir = path.join(pkg, "tests/.tmp/readme");
const bin = (name: string) => path.join(pkg, "node_modules/.bin", name);

interface Block {
  lang: string;
  body: string;
}

/** The fenced code blocks in a piece of Markdown. */
function blocks(md: string): Block[] {
  return [...md.matchAll(/^```(\S*)[^\n]*\n([\s\S]*?)^```$/gm)].map((m) => ({
    lang: m[1]!,
    body: m[2]!,
  }));
}

/** A README section, from its `## ` heading to the next one. */
function section(title: string): string {
  const start = readme.indexOf(`\n## ${title}\n`);
  assert.isAtLeast(start, 0, `README has no "## ${title}" section`);
  const end = readme.indexOf("\n## ", start + 1);
  return readme.slice(start, end < 0 ? undefined : end);
}

/** The README block whose first line is a comment naming a file, as a project saves it. */
function file(name: string): string {
  const hits = blocks(readme).filter((b) => /^(?:\/\/|\/\*) (\S+)/.exec(b.body)?.[1] === name);
  assert.lengthOf(hits, 1, `README needs one code block that starts with a comment naming ${name}`);
  return hits[0]!.body;
}

/** Writes a file into the fixture, creating its directory. */
function put(name: string, body: string) {
  mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  writeFileSync(path.join(dir, name), body);
}

beforeAll(() => {
  execFileSync(bin("vp"), ["pack"], { cwd: pkg, stdio: "pipe" });
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}, 120_000);

/**
 * Sets up the quick start in the fixture and runs `typesail generate` with its arguments,
 * once: its output and warnings.
 */
let generated: { stdout: string; stderr: string } | undefined;
function generate(): { stdout: string; stderr: string } {
  if (generated) return generated;
  // A Tailwind project already has its entry CSS.
  put("src/app.css", file("src/app.css"));
  put("typography.config.ts", file("typography.config.ts"));
  const command = blocks(section("Quick start"))
    .filter((b) => b.lang === "sh")
    .flatMap((b) => b.body.split("\n"))
    .find((l) => / typesail generate\b/.test(l));
  assert.ok(command, "the quick start runs typesail generate");
  const args = command.split(/\s+/).filter(Boolean);
  const at = args.indexOf("typesail");
  const run = spawnSync(process.execPath, [path.join(pkg, "dist/cli.mjs"), ...args.slice(at + 1)], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  generated = run;
  return run;
}

test("the quick start's config generates with the documented command", () => {
  const { stdout, stderr } = generate();
  assert.match(stdout, /typesail: \d+ styles →/);
  assert.equal(stderr, "", "no warnings");
}, 60_000);

test("the quick start's classes exist once its CSS is imported as shown", () => {
  generate();
  const html = blocks(section("Quick start")).find((b) => b.lang === "html");
  assert.ok(html, "the quick start shows the classes in use");
  put("src/index.html", html.body);
  // Tailwind skips gitignored files when it looks for classes, and this fixture is one.
  put("src/input.css", `${file("src/app.css")}@source "./index.html";\n`);
  execFileSync(bin("tailwindcss"), ["-i", "src/input.css", "-o", "out.css"], {
    cwd: dir,
    stdio: "pipe",
  });
  const css = readFileSync(path.join(dir, "out.css"), "utf8");
  const classes = [...html.body.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1]!.split(" "));
  assert.isNotEmpty(classes);
  for (const c of classes) assert.include(css, `.${c} {`, `${c} has CSS`);
  assert.match(css, /^\s*b,\s*strong \{/m, "<strong> is styled");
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

/** Runs a linter's CLI on the component: the rules it reported, and what it printed. */
function lint(script: string, args: string[], parse: (out: string) => string[]) {
  generate();
  put("src/App.jsx", COMPONENT);
  // The file is named: oxlint skips gitignored folders like this fixture's when it walks one.
  const run = spawnSync(process.execPath, [script, ...args, "src/App.jsx"], {
    cwd: dir,
    env,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  return { rules: [...new Set(parse(run.stdout))].sort(), stderr: run.stderr };
}

const eslintRules = (out: string) =>
  (JSON.parse(out) as { messages: { ruleId: string }[] }[]).flatMap((r) =>
    r.messages.map((m) => m.ruleId),
  );
const oxlintRules = (out: string) =>
  (JSON.parse(out) as { diagnostics: { code: string }[] }).diagnostics.map((d) =>
    d.code.replace(/^(\w+)\((.+)\)$/, "$1/$2"),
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
      put("eslint.config.js", file("eslint.config.js"));
      return lint(
        path.join(pkg, "node_modules", name, "bin/eslint.js"),
        ["-f", "json"],
        eslintRules,
      );
    },
  ]);
}
for (const name of ["oxlint", "oxlint-floor"]) {
  const oxlint = path.join(pkg, "node_modules", name, "bin/oxlint");
  configs.push(
    [
      `oxlint.config.ts on oxlint ${installed(name)}`,
      () => {
        const config = `${name}.config.ts`;
        put(config, file("oxlint.config.ts").replace('from "oxlint"', `from "${name}"`));
        return lint(oxlint, ["-c", config, "-f", "json"], oxlintRules);
      },
    ],
    [
      `.oxlintrc.json on oxlint ${installed(name)}`,
      () => {
        put(".oxlintrc.json", file(".oxlintrc.json"));
        return lint(oxlint, ["-c", ".oxlintrc.json", "-f", "json"], oxlintRules);
      },
    ],
  );
}

test.each(configs)(
  "%s loads the plugin by its package name and reports",
  (_, run) => {
    const { rules, stderr } = run();
    assert.deepEqual(rules, ["typesail/heading-needs-style", "typesail/no-raw-type-utilities"]);
    // A manifest generated where the lint reads it is current, so the lint has nothing to say.
    assert.notInclude(stderr, "typesail:");
  },
  60_000,
);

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
