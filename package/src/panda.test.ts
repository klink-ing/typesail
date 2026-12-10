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
      strong: { typeModStrong: "strong" },
      mdCaps: { md: { typeModCaps: "caps" } },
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
      caps: { typeModCaps: "caps" },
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

/** The cases of merge.test.ts, as css() calls: Panda's merge follows typesail's tailwind-merge rules. */
test(
  "css() merges typesail keys the way typography.merge.js merges classes",
  { timeout: 60_000 },
  async () => {
    const { runtime: css } = await pandaBuild("merge", {});
    const cases: [string, object[], string][] = [
      [
        "a style replaces raw font keys before it",
        [
          {
            fontSize: "12px",
            fontWeight: "bold",
            fontStyle: "italic",
            lineHeight: "1.5",
            letterSpacing: "0.025em",
            textTransform: "uppercase",
          },
          { textStyle: "type.body.300" },
        ],
        "textStyle_type.body.300",
      ],
      [
        "styles replace each other",
        [{ textStyle: "type.body.300" }, { textStyle: "type.title.200" }],
        "textStyle_type.title.200",
      ],
      [
        "mods sit beside a style",
        [{ textStyle: "type.body.300" }, { typeModStrong: "strong" }],
        "textStyle_type.body.300 type-mod_strong",
      ],
      [
        "a later style keeps the mod",
        [{ typeModStrong: "strong" }, { textStyle: "type.body.300" }],
        "type-mod_strong textStyle_type.body.300",
      ],
      [
        "mods don't replace each other",
        [{ typeModStrong: "strong" }, { typeModEm: "em" }],
        "type-mod_strong type-mod_em",
      ],
      [
        "a later mod removes earlier keys for its properties",
        [
          { letterSpacing: "0.025em", textTransform: "uppercase", color: "red" },
          { typeModCaps: "caps" },
        ],
        "c_red type-mod_caps",
      ],
      [
        "a later raw key keeps the mod, and wins for its own property",
        [{ typeModCaps: "caps" }, { letterSpacing: "0.025em" }],
        "type-mod_caps ls_0.025em",
      ],
      [
        "the code mod removes earlier backgrounds and padding, shorthands included",
        [{ bgColor: "red", px: "2" }, { typeModCode: "code" }],
        "type-mod_code",
      ],
      [
        "the link mod removes an earlier underline and color, not the decoration style it doesn't set",
        [
          { textDecorationLine: "underline", textDecorationStyle: "wavy", color: "red" },
          { typeModLink: "link" },
        ],
        "td-s_wavy type-mod_link",
      ],
      [
        "a class-only built-in mod removes what it sets",
        [{ bgColor: "yellow" }, { typeModMark: "mark" }],
        "type-mod_mark",
      ],
      [
        "a style overrides a rich preset's base without removing it",
        [{ typeRich: "prose" }, { textStyle: "type.body.200" }],
        "type-rich_prose textStyle_type.body.200",
      ],
      [
        "rich presets replace each other",
        [{ typeRich: "prose" }, { typeRich: "chat" }],
        "type-rich_chat",
      ],
      [
        "unrelated keys survive",
        [{ marginTop: "4px" }, { textStyle: "type.body.300" }, { color: "red" }],
        "mt_4px textStyle_type.body.300 c_red",
      ],
      // Conditions, which classes write as variant prefixes.
      [
        "a mod removes only keys under the same conditions",
        [{ letterSpacing: { base: "0.025em", md: "0.05em" } }, { typeModCaps: "caps" }],
        "md:ls_0.05em type-mod_caps",
      ],
      [
        "a mod under a condition removes keys under it",
        [{ md: { letterSpacing: "0.025em" }, color: "red" }, { md: { typeModCaps: "caps" } }],
        "c_red md:type-mod_caps",
      ],
      [
        "a shorthand removes only what it covers",
        [{ background: "red" }, { typeModCode: "code" }],
        "bg_red type-mod_code",
      ],
      [
        "other text styles don't remove anything",
        [{ fontSize: "12px" }, { textStyle: "other" }],
        "fs_12px textStyle_other",
      ],
    ];
    for (const [name, args, expected] of cases) assert.equal(css(...args), expected, name);
  },
);
