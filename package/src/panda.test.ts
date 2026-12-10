import { assert, test } from "vitest";
import example from "../../example/typography.config.ts";
import { pandaBuild } from "../tests/panda-build";
import { defineConfig, keep, type TypesailConfig } from "./config";
import { buildOutputs } from "./outputs";
import { typesailPreset, typesailStyles, TypesailError } from "./panda";
import { resolveConfig } from "./resolve";

const small = defineConfig({
  elements: { strong: { face: "bold" } },
  mods: { caps: { textTransform: "uppercase" } },
  rich: { default: {}, prose: { base: "body-300" } },
  roles: {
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

const styles = typesailStyles(example);

test("a style is its type properties, every other property some style sets, and its context", () => {
  assert.deepEqual(styles["type-title-400-bold"], {
    typeContext: "title-400-bold",
    fontFamily: "var(--font-sans)",
    fontSize: "clamp(2rem, calc(1.9231vw + 1.4615rem), 3rem)",
    lineHeight: "1.1",
    letterSpacing: "-0.03em",
    fontWeight: "700",
    fontVariationSettings: "normal",
    fontStyle: "normal",
    textTransform: "none",
    // Properties only some styles set: reverted where this one doesn't, so a style
    // written after another leaves nothing of it behind.
    "--measure": "revert-layer",
    textWrap: "balance",
    "&::selection": { backgroundColor: "revert-layer" },
    fontVariantNumeric: "revert-layer",
  });
  const keys = (name: string) => JSON.stringify(Object.keys(styles[name]!));
  for (const name of ["type-body-100", "type-paragraph-300", "type-code-300", "type-stat-400"]) {
    assert.equal(keys(name), keys("type-title-400-bold"), name);
  }
});

test("a mod is the properties it sets, each reading its context variable", () => {
  assert.deepEqual(styles["type-mod-small"], { fontSize: "var(--type-small-font-size)" });
  assert.deepEqual(styles["type-mod-quiet"], {
    color: "var(--type-quiet-color)",
    "&:hover": { color: "var(--type-quiet-hover-color)" },
  });
  // The mail preset is `plain`, which keeps strong there: outside a style, the layers below.
  // The example's faces set no family, so every style keeps the family: the style's own.
  assert.deepEqual(styles["type-mod-strong"], {
    fontFamily: "var(--type-strong-font-family, var(--type-base-font-family, revert-layer))",
    fontWeight: "var(--type-strong-font-weight, revert-layer)",
    fontVariationSettings: "var(--type-strong-font-variation-settings, revert-layer)",
  });
  // Labels keep caps' tracking: on an element with a style, that's the style's own.
  assert.deepEqual(styles["type-mod-caps"], {
    textTransform: "var(--type-caps-text-transform)",
    letterSpacing: "var(--type-caps-letter-spacing, var(--type-base-letter-spacing, revert-layer))",
  });
  // The code role keeps the chip. No style sets a background, so there's no own value.
  assert.equal(
    styles["type-mod-code"]!["backgroundColor"],
    "var(--type-code-background-color, revert-layer)",
  );
});

test("a property a mod keeps everywhere isn't one of its keys", () => {
  const cfg = (body: object) =>
    typesailStyles({
      ...small,
      elements: { strong: { face: "bold" }, em: { face: keep, style: { fontStyle: "italic" } } },
      roles: { body: { ...small.roles["body"]!, ...body } },
    } as TypesailConfig)["type-mod-em"];
  assert.deepEqual(cfg({}), { fontStyle: "var(--type-em-font-style)" });
  // Once one context gives em a weight, em holds the key in every context. The bold face
  // has no family, so em keeps the family everywhere and doesn't hold that key.
  assert.deepEqual(Object.keys(cfg({ elements: { em: { face: "bold" } } })!), [
    "fontStyle",
    "fontWeight",
    "fontVariationSettings",
  ]);
});

test("rich presets are typeRich values, with the boundary unless scoping is off", () => {
  assert.deepEqual(styles["type-rich"], { typeRich: "default" });
  assert.deepEqual(styles["type-rich-prose"], { typeRich: "prose" });
  assert.deepEqual(styles["type-rich-none"], { typeRich: "none" });
  assert.notProperty(typesailStyles({ ...example, scoping: "off" }), "type-rich-none");
});

test("the preset carries the context of each style, and registers the style's own values", () => {
  // oxlint-disable-next-line typescript/no-explicit-any -- a deep path into the preset
  const preset: any = typesailPreset(example);
  const context = preset.utilities.extend.typeContext;
  assert.equal(context.className, "type");
  assert.equal(context.values.length, 26);
  const label = context.transform("label-100");
  assert.equal(label["--type-base"], "0.75rem");
  assert.equal(label["--type-em-font-weight"], "700");
  assert.equal(label["--type-caps-letter-spacing"], "initial");
  assert.equal(label["--type-base-letter-spacing"], "0.05em");
  assert.deepEqual(Object.keys(preset.globalVars), [
    "--type-base",
    "--type-base-font-family",
    "--type-base-font-weight",
    "--type-base-font-variation-settings",
    "--type-base-letter-spacing",
  ]);
  assert.deepEqual(preset.globalVars["--type-base"], { syntax: "*", inherits: false });
  assert.deepEqual(preset.utilities.extend.typeRich.values, [
    "default",
    "prose",
    "chat",
    "mail",
    "none",
  ]);
});

test("the preset validates the config when Panda loads it", () => {
  assert.throws(
    () => typesailPreset(defineConfig({ roles: { body: { sizes: {} } } } as TypesailConfig)),
    TypesailError,
    /needs sizes/,
  );
  // The same checks as generate, unused fluid ranges included.
  assert.throws(
    () => typesailPreset({ ...small, fluid: { hero: { from: 60, to: 20 } } }),
    /fluid\.hero: from 60 must be below to 20/,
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
  assert.include(files["typography.md"], "later in a `css()` call wins");
  // keep reaches Panda's preflight, and a mod still holds a property it keeps.
  assert.include(files["typography.md"], "`keep` leaves a tag's property to Panda's preflight");
  assert.include(files["typography.md"], "A mod still sets a property it keeps");
});

test("a Panda build of the example config", { timeout: 60_000 }, async () => {
  const { css, classes } = await pandaBuild("example", {
    calls: {
      style: styles["type-body-300"]!,
      strong: styles["type-mod-strong"]!,
      mdCaps: { md: styles["type-mod-caps"]! },
      quiet: styles["type-mod-quiet"]!,
      prose: styles["type-rich-prose"]!,
      bare: styles["type-rich"]!,
      none: styles["type-rich-none"]!,
    },
    // A project with tokens named like CSS keywords, as preset-panda has.
    config: `theme: { extend: { breakpoints: { md: "48rem" }, tokens: { lineHeights: { normal: { value: "1.5" } }, letterSpacings: { normal: { value: "0em" } } } } },`,
  });
  assert.deepEqual(classes, {
    style:
      "type_body-300 ff_var(--font-sans) fs_1rem lh_1.5 ls_Normal fw_400 fv-s_normal font-style_normal tt_none --measure_revert-layer tw_revert-layer [&::selection]:bg-c_revert-layer fv-num_revert-layer",
    strong:
      "ff_var(--type-strong-font-family,_var(--type-base-font-family,_revert-layer)) fw_var(--type-strong-font-weight,_revert-layer) fv-s_var(--type-strong-font-variation-settings,_revert-layer)",
    mdCaps:
      "md:tt_var(--type-caps-text-transform) md:ls_var(--type-caps-letter-spacing,_var(--type-base-letter-spacing,_revert-layer))",
    quiet: "c_var(--type-quiet-color) [&:hover]:c_var(--type-quiet-hover-color)",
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
  const html = block(base, "html");
  assert.include(html, "font-size: 1rem;");
  assert.include(html, "line-height: 1.5;");
  // Not var(--letter-spacings-normal).
  assert.include(html, "letter-spacing: Normal;");
  assert.include(block(base, ".type-rich_prose"), "--type-base: 1rem;");
  // The preset's blocks come from the config.
  assert.match(
    base,
    /:where\(\.type-rich_prose\) :where\(ol\):not\([^{]*\{\s*list-style: decimal;\s*padding-inline-start: 1\.5em;/,
  );
  assert.include(
    base,
    // A boundary or nested preset is itself outside the preset, as in the Tailwind target.
    ":where(.type-rich_prose) :where(h1):not(:where(.type-rich_prose :is(.type-rich_none, .type-rich_default, .type-rich_chat, .type-rich_mail), .type-rich_prose :is(.type-rich_none, .type-rich_default, .type-rich_chat, .type-rich_mail) *))",
  );
  assert.include(base, "@property --type-base {");
  assert.include(base, "@property --type-base-letter-spacing {");

  // Styles and mods are ordinary atomic classes: no sub-layer, no text style.
  assert.notInclude(css, "@layer typesail");
  assert.notInclude(css, "@layer compositions");
  assert.include(block(utilities, ".fw_400"), "font-weight: 400;");
  // A keyword that names a token of the project's: capitalised, so it stays a keyword.
  assert.include(block(utilities, ".ls_Normal"), "letter-spacing: Normal;");
  const context = block(utilities, ".type_body-300");
  assert.include(context, "--type-strong-font-weight: 500;");
  assert.include(context, "--type-base-letter-spacing: normal;");
  assert.notInclude(css, "var(--letter-spacings-normal)");
  assert.notInclude(css, "var(--line-heights-normal)");
  assert.include(
    utilities,
    ".fw_var\\(--type-strong-font-weight\\,_revert-layer\\) {\n    font-weight: var(--type-strong-font-weight, revert-layer);",
  );
  // The rich utility only names the class.
  assert.notInclude(utilities, "type-rich_");
});

test(
  "css() merges typesail names in call order, like any Panda property",
  { timeout: 60_000 },
  async () => {
    const { runtime: css } = await pandaBuild("merge", {});
    const s = (name: string) => styles[name]!;
    const has = (classes: string, cls: string) => classes.split(" ").includes(cls);
    /** The classes, whatever order the merge left them in. */
    const set = (classes: string) => classes.split(" ").sort().join(" ");
    const strongWeight = "fw_var(--type-strong-font-weight,_revert-layer)";
    const capsTracking =
      "ls_var(--type-caps-letter-spacing,_var(--type-base-letter-spacing,_revert-layer))";

    // A mod after a style replaces the properties it sets and leaves the rest.
    let out = css(s("type-body-300"), s("type-mod-strong"));
    assert.ok(has(out, strongWeight) && !has(out, "fw_400") && has(out, "fs_1rem"), out);
    // A style after a mod replaces it: the mod's keys are all the style's.
    assert.equal(set(css(s("type-mod-strong"), s("type-body-300"))), set(css(s("type-body-300"))));

    // Mods sit side by side.
    assert.equal(
      css(s("type-mod-strong"), s("type-mod-small")),
      `ff_var(--type-strong-font-family,_var(--type-base-font-family,_revert-layer)) ${strongWeight} fv-s_var(--type-strong-font-variation-settings,_revert-layer) fs_var(--type-small-font-size)`,
    );
    // Where two mods set the same property, the later one wins.
    out = css(s("type-mod-strong"), s("type-mod-em"));
    assert.ok(!has(out, strongWeight), out);
    out = css(s("type-mod-em"), s("type-mod-strong"));
    assert.ok(
      has(out, strongWeight) && has(out, "font-style_var(--type-em-font-style,_revert-layer)"),
      out,
    );

    // A raw property and a mod: the later one wins, either way round.
    assert.equal(
      css({ letterSpacing: "0.025em", color: "red" }, s("type-mod-caps")),
      `${capsTracking} c_red tt_var(--type-caps-text-transform)`,
    );
    assert.equal(
      css(s("type-mod-caps"), { letterSpacing: "0.025em" }),
      "tt_var(--type-caps-text-transform) ls_0.025em",
    );

    // A style after raw font properties replaces them; a raw property after a style wins.
    out = css({ fontSize: "12px", marginTop: "4px" }, s("type-body-300"));
    assert.ok(has(out, "fs_1rem") && !has(out, "fs_12px") && has(out, "mt_4px"), out);
    out = css(s("type-body-300"), { fontSize: "12px" });
    assert.ok(has(out, "fs_12px") && !has(out, "fs_1rem") && has(out, "type_body-300"), out);

    // A style after a style replaces all of it, title's text-wrap included.
    assert.equal(set(css(s("type-title-300"), s("type-body-300"))), set(css(s("type-body-300"))));

    // Under conditions, as Panda merges them.
    out = css(s("type-body-300"), { md: s("type-title-300") });
    assert.ok(has(out, "fw_400") && has(out, "md:fw_600") && has(out, "md:type_title-300"), out);

    // Rich presets replace each other, and a style beside one stays.
    assert.equal(css(s("type-rich-prose"), s("type-rich-chat")), "type-rich_chat");
    assert.ok(has(css(s("type-rich-prose"), s("type-body-200")), "type-rich_prose"));
  },
);

test(
  "hash fails the Panda build when rich presets need class names",
  { timeout: 60_000 },
  async () => {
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
    // Styles and mods are plain properties, so without rich presets hashing is fine.
    const { rich: _, ...noRich } = small;
    await pandaBuild("hash-no-rich", { typesail: noRich, config: "hash: true," });
  },
);

test("the hash error names a rich class as this config and Panda's settings make it", () => {
  const preset = typesailPreset({ ...small, prefix: { type: "tx", rich: "prose" } });
  // The hook as typesail writes it: a plain function of Panda's resolved config.
  const resolved = preset.plugins![0]!.hooks!["config:resolved"] as (args: {
    config: object;
  }) => unknown;
  assert.throws(
    () => resolved({ config: { hash: true, prefix: "pd", separator: "=" } }),
    TypesailError,
    /need to know theirs \(pd-tx-prose=default\)/,
  );
});

test("rich selectors follow Panda's separator and prefix", { timeout: 60_000 }, async () => {
  const { css, classes } = await pandaBuild("separator", {
    typesail: small,
    config: `separator: "=", prefix: "pd",`,
    calls: { prose: { typeRich: "prose" }, bare: { typeRich: "default" } },
  });
  assert.deepEqual(classes, { prose: "pd-type-rich=prose", bare: "pd-type-rich=default" });
  assert.include(css, ".pd-type-rich\\=prose {");
  assert.include(css, ":is(.pd-type-rich\\=none, .pd-type-rich\\=default)");
});
