import { assert, test } from "vitest";
import example from "../../example/typography.config.ts";
import { pandaBuild } from "../tests/panda-build";
import { defineConfig, type TypesailConfig } from "./config";
import { buildOutputs } from "./outputs";
import { typesailPreset, TypesailError } from "./panda";
import { resolveConfig } from "./resolve";

const small = defineConfig({
  elements: { strong: { face: "bold" } },
  mods: { caps: { textTransform: "uppercase" } },
  rich: { default: {}, prose: { base: "body-300" } },
  uses: {
    body: {
      style: { fontFamily: "sans-serif" },
      offers: ["semibold"],
      sizes: { 300: { fontSize: "1rem" } },
    },
  },
});

/** The part of `css` from `head {` to its closing brace at the same indent. */
const block = (css: string, head: string) => {
  const i = css.indexOf(`${head} {`);
  assert.ok(i >= 0, `no "${head}"`);
  const indent = css.slice(css.lastIndexOf("\n", i) + 1, i);
  return css.slice(i, css.indexOf(`\n${indent}}`, i) + indent.length + 2);
};

test("styles become text styles under the type prefix, with the weight on the step", () => {
  const preset = typesailPreset(example);
  // oxlint-disable-next-line typescript/no-explicit-any -- a deep path into the preset
  const styles: any = (preset.theme as { extend: { textStyles: unknown } }).extend.textStyles;
  assert.deepEqual(Object.keys(styles), ["type"]);
  assert.deepEqual(Object.keys(styles.type.body).sort(), [
    "100",
    "100-medium",
    "100-semibold",
    "200",
    "200-medium",
    "200-semibold",
    "300",
    "300-medium",
    "300-semibold",
  ]);
  const title = styles.type.title["400-bold"].value;
  assert.equal(title.fontWeight, "var(--type-m-font-weight, 700)");
  assert.equal(title.letterSpacing, "var(--type-m-letter-spacing, -0.03em)");
  assert.equal(title["--type-caps-letter-spacing"], "0.12em");
  assert.deepEqual(styles.type.code["300"].value["&::selection"], {
    backgroundColor: "var(--color-sky-200)",
  });
});

test("the preset validates the config when Panda loads it", () => {
  assert.throws(
    () => typesailPreset(defineConfig({ uses: { body: { sizes: {} } } } as TypesailConfig)),
    TypesailError,
    /needs sizes/,
  );
});

test("the var prefix can't be a Panda token namespace; Tailwind's are fine there", () => {
  assert.throws(
    () => typesailPreset({ ...small, prefix: { var: "fonts" } }),
    /Panda's --fonts-\* token namespace/,
  );
  assert.throws(
    () => typesailPreset({ ...small, prefix: { var: "font-sizes" } }),
    /--font-sizes-\*/,
  );
  typesailPreset({ ...small, prefix: { var: "text" } });
  assert.throws(() => resolveConfig({ ...small, prefix: { var: "text" } }), /Tailwind's/);
});

test("tailwind options don't apply to the Panda target", () => {
  const cfg = {
    ...small,
    tailwind: { reset: ["font" as const] },
    snippets: { f: { fontFamily: "var(--font-sans)" } },
  };
  assert.throws(() => resolveConfig(cfg), /tailwind.reset/);
  typesailPreset(cfg);
});

test("typesail generate --target panda writes only typography.md", async () => {
  const { files } = await buildOutputs(small, "/nowhere/typography.config.ts", "/nowhere", "panda");
  assert.deepEqual(Object.keys(files), ["typography.md"]);
});

test("a Panda build of the example config", { timeout: 60_000 }, async () => {
  const { css, classes } = await pandaBuild("example", {
    calls: {
      style: { textStyle: "type.title.400-bold" },
      strong: { typeMod: "strong" },
      mdCaps: { md: { typeMod: "caps" } },
      prose: { typeRich: "prose" },
      bare: { typeRich: "default" },
      none: { typeRich: "none" },
    },
  });
  assert.deepEqual(classes, {
    style: "textStyle_type.title.400-bold",
    strong: "type-mod_strong",
    mdCaps: "md:type-mod_caps",
    prose: "type-rich_prose",
    bare: "type-rich_default",
    none: "type-rich_none",
  });
  const base = block(css, "@layer base");
  const utilities = block(css, "@layer utilities");

  // Elements, the html default and the presets are global CSS in the base layer.
  assert.include(
    block(base, "b, strong"),
    "font-weight: var(--type-strong-font-weight, revert-layer);",
  );
  assert.include(block(base, "html"), "font-size: var(--type-m-font-size, 1rem);");
  assert.include(block(base, ".type-rich_prose"), "--type-base: 1rem;");
  assert.include(
    base,
    ":where(.type-rich_prose) :where(h1):not(:where(.type-rich_prose :is(.type-rich_none, .type-rich_default, .type-rich_chat, .type-rich_mail) *))",
  );
  assert.include(base, "@property --type-x-strong-font-weight {");

  // A mod sets its variables, and reads them in the typesail sub-layer, which comes
  // before (so below) the text styles' compositions sub-layer.
  assert.include(
    block(utilities, ".type-mod_strong"),
    "--type-x-strong-font-weight: var(--type-strong-font-weight);",
  );
  const reader = utilities.indexOf("@layer typesail {");
  assert.ok(reader >= 0 && reader < utilities.indexOf("@layer compositions {"));
  assert.include(
    block(utilities.slice(reader), ".type-mod_strong"),
    "font-weight: var(--type-m-font-weight, revert-layer);",
  );
  assert.include(utilities, ".md\\:type-mod_caps {");
  assert.include(
    block(utilities, ".textStyle_type\\.title\\.400-bold"),
    "font-weight: var(--type-m-font-weight, 700);",
  );
  // The rich utility only names the class.
  assert.notInclude(utilities, "type-rich_");
});

test("hash: true fails the Panda build and says why", { timeout: 60_000 }, async () => {
  for (const hash of ["true", "{ cssVar: false, className: true }"]) {
    try {
      await pandaBuild("hash", { typesail: small, config: `hash: ${hash},` });
      assert.fail(`hash: ${hash} built`);
    } catch (e) {
      assert.match(String(e), /hash option makes class names opaque/);
    }
  }
  await pandaBuild("hash-vars", {
    typesail: small,
    config: "hash: { cssVar: true, className: false },",
  });
});

test("rich selectors follow Panda's separator and prefix", { timeout: 60_000 }, async () => {
  const { css, classes } = await pandaBuild("separator", {
    typesail: small,
    config: `separator: "=", prefix: "pd",`,
    calls: {
      prose: { typeRich: "prose" },
      bare: { typeRich: "default" },
      caps: { typeMod: "caps" },
    },
  });
  assert.deepEqual(classes, {
    prose: "pd-type-rich=prose",
    bare: "pd-type-rich=default",
    caps: "pd-type-mod=caps",
  });
  assert.include(css, ".pd-type-rich\\=prose {");
  assert.include(css, ":is(.pd-type-rich\\=none, .pd-type-rich\\=default)");
  assert.include(css, ".pd-type-mod\\=caps {");
});
