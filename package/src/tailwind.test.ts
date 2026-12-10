import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { assert, beforeEach, test, vi } from "vitest";
import { defineConfig, type TypesailConfig } from "./config";
import { generateCss, TypesailError } from "./generate";
import { buildOutputs, staleFiles, writeOutputs } from "./outputs";
import { classifyTailwind } from "./tailwind";

// Every test here loads Tailwind's design system, up to four times, which can take
// longer than the default 5s on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

// Under the package, so the package's own tailwindcss is found walking up.
const dir = path.resolve(import.meta.dirname, "../tests/.tmp/unit-tailwind");
beforeEach(() => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
});

const config = (extra: Partial<TypesailConfig> = {}) =>
  defineConfig({
    roles: { body: { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem" } } } },
    ...extra,
  });

test("without an entry: Tailwind's default theme, and what the reset removes", async () => {
  const cfg = config({ tailwind: { reset: ["text", "fontWeight"] } });
  const tw = await classifyTailwind({
    typesail: { path: path.join(dir, "typography.css"), content: generateCss(cfg) },
    base: dir,
    relTo: dir,
  });
  const c = tw.classes;
  assert.deepEqual(c["text-sm"], ["font-size", "line-height"]);
  assert.deepEqual(c["font-bold"], ["font-weight"]);
  assert.deepEqual(c["font-mono"], ["font-family"]);
  assert.deepEqual(c["leading-6"], ["line-height"]);
  assert.deepEqual(c["tracking-wide"], ["letter-spacing"]);
  assert.deepEqual(c["italic"], ["font-style"]);
  assert.deepEqual(c["uppercase"], ["text-transform"]);
  assert.deepEqual(c["underline"], ["text-decoration-line"]);
  assert.deepEqual(c["decoration-red-500"], ["text-decoration-color"]);
  assert.deepEqual(c["underline-offset-2"], ["text-underline-offset"]);
  // Colors aren't type properties.
  assert.equal(c["text-red-500"], undefined);
  // The reset removed text sizes and weights; spacing-based leading and italic stay.
  assert.include(tw.removed, "text-sm");
  assert.include(tw.removed, "font-bold");
  assert.notInclude(tw.removed, "leading-6");
  assert.notInclude(tw.removed, "italic");
  assert.notInclude(tw.removed, "tracking-wide");
  assert.equal(tw.importsTypesail, true);
  // The theme's leading names, for text-sm/<name>.
  assert.deepEqual(tw.leading, ["tight", "snug", "normal", "relaxed", "loose"]);
  const files = Object.keys(tw.files);
  assert.ok(files.some((f) => f.endsWith("tailwindcss/index.css")));
  assert.ok(files.some((f) => f.endsWith("tailwindcss/package.json")));
});

test("with an entry: the project's own theme and utilities, and every file it read", async () => {
  writeFileSync(path.join(dir, "fonts.css"), "@theme { --font-heading: Georgia, serif; }\n");
  writeFileSync(
    path.join(dir, "app.css"),
    [
      '@import "tailwindcss";',
      '@import "./fonts.css";',
      "@theme { --leading-*: initial; --leading-cozy: 1.4; }",
      "@utility text-trim-cap { text-box-trim: trim-both; }",
    ].join("\n"),
  );
  const tw = await classifyTailwind({
    css: path.join(dir, "app.css"),
    typesail: { path: path.join(dir, "typography.css"), content: "" },
    base: dir,
    relTo: dir,
  });
  assert.deepEqual(tw.classes["font-heading"], ["font-family"]);
  assert.deepEqual(tw.leading, ["cozy"]);
  // A custom text-* utility that sets none of the type properties.
  assert.equal(tw.classes["text-trim-cap"], undefined);
  assert.equal(tw.importsTypesail, false);
  assert.deepEqual(tw.removed, []);
  assert.includeMembers(Object.keys(tw.files), ["app.css", "fonts.css"]);
});

test("generate --check finds missing and changed outputs", async () => {
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n@import "./typography.css";\n');
  const configPath = path.join(dir, "typography.config.ts");
  const cfg = config({ tailwind: { css: "./app.css" } });
  const { files, warnings } = await buildOutputs(cfg, configPath, dir);
  assert.deepEqual(warnings, []);
  assert.deepEqual(staleFiles(files, dir).sort(), Object.keys(files).sort());
  for (const [name, body] of Object.entries(files)) writeFileSync(path.join(dir, name), body);
  assert.deepEqual(staleFiles(files, dir), []);
  // Same inputs, same bytes: nothing in the outputs depends on time or machine.
  assert.deepEqual((await buildOutputs(cfg, configPath, dir)).files, files);
  writeFileSync(path.join(dir, "typography.md"), "edited");
  assert.deepEqual(staleFiles(files, dir), ["typography.md"]);
});

test("generate writes into an --out directory that doesn't exist yet", async () => {
  const out = path.join(dir, "src/styles");
  const configPath = path.join(dir, "typography.config.ts");
  const { files } = await buildOutputs(config(), configPath, out);
  writeOutputs(files, out);
  assert.deepEqual(staleFiles(files, out), []);
});

test("tailwind.css must exist, and an entry without typesail's CSS gets a warning", async () => {
  const configPath = path.join(dir, "typography.config.ts");
  try {
    await buildOutputs(config({ tailwind: { css: "./nope.css" } }), configPath, dir);
    assert.fail("expected an error");
  } catch (e) {
    assert.instanceOf(e, TypesailError);
    assert.match((e as Error).message, /tailwind\.css: \.\/nope\.css doesn't exist/);
  }
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  const { warnings } = await buildOutputs(
    config({ tailwind: { css: "./app.css" } }),
    configPath,
    dir,
  );
  assert.deepEqual(warnings, [
    "tailwind.css doesn't import typography.css, so the type-* classes don't exist there",
  ]);
});

test("generate warnings name a custom type prefix", async () => {
  writeFileSync(path.join(dir, "app.css"), '@import "tailwindcss";\n');
  const { warnings } = await buildOutputs(
    config({ prefix: { type: "ts" }, tailwind: { css: "./app.css" } }),
    path.join(dir, "typography.config.ts"),
    dir,
  );
  assert.deepEqual(warnings, [
    "tailwind.css doesn't import typography.css, so the ts-* classes don't exist there",
  ]);
});
