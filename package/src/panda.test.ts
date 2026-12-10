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
    // The mods a later keeping mod would read: a style replaces them.
    typeModKbd: "off",
    typeModCode: "off",
    typeModStrong: "off",
    typeModMark: "off",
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
  assert.deepEqual(styles["type-mod-strong"], {
    // code and kbd set a family in mail, so strong hands it back to them there.
    fontFamily:
      "var(--type-strong-font-family, var(--type-x-kbd-font-family, var(--type-x-code-font-family, revert-layer)))",
    fontWeight: "var(--type-strong-font-weight, revert-layer)",
    fontVariationSettings: "var(--type-strong-font-variation-settings, revert-layer)",
    // em keeps the face in most styles, and reads strong's from this class.
    typeModStrong: "on",
  });
  // Labels keep caps' tracking: on an element with a style, that's the style's own.
  assert.deepEqual(styles["type-mod-caps"], {
    textTransform: "var(--type-caps-text-transform)",
    letterSpacing: "var(--type-caps-letter-spacing, var(--type-base-letter-spacing, revert-layer))",
  });
  // The code use keeps the chip. No style sets a background, so there's no own value:
  // after mark's, the layers below.
  assert.equal(
    styles["type-mod-code"]!["backgroundColor"],
    "var(--type-code-background-color, var(--type-x-mark-background-color, revert-layer))",
  );
});

test("a keeping mod reads an earlier mod's value, then the style's own", () => {
  // em keeps the face outside labels: strong's if strong is on the element, else the style's.
  assert.deepEqual(styles["type-mod-em"], {
    fontStyle: "var(--type-em-font-style, revert-layer)",
    fontFamily:
      "var(--type-em-font-family, var(--type-x-kbd-font-family, var(--type-x-code-font-family, var(--type-x-strong-font-family, var(--type-base-font-family, revert-layer)))))",
    fontWeight:
      "var(--type-em-font-weight, var(--type-x-strong-font-weight, var(--type-base-font-weight, revert-layer)))",
    fontVariationSettings:
      "var(--type-em-font-variation-settings, var(--type-x-strong-font-variation-settings, var(--type-base-font-variation-settings, revert-layer)))",
  });
  // Nothing keeps a property where em sets it, so em has no class to be read from.
  assert.notProperty(styles["type-mod-em"], "typeModEm");
  // Only mods some other mod reads take the class: nothing keeps a size.
  assert.notProperty(styles["type-mod-small"], "typeModSmall");
  assert.equal(styles["type-mod-mark"]!["typeModMark"], "on");

  // Where several earlier mods set the property, the one declared last is read first.
  const three = typesailStyles({
    ...small,
    mods: {
      caps: { textTransform: "uppercase", letterSpacing: "0.05em" },
      wide: { letterSpacing: "0.2em" },
      tight: { letterSpacing: "-0.02em" },
    },
    uses: {
      body: { ...small.uses["body"]!, mods: { caps: { letterSpacing: keep } } },
      title: { style: { fontFamily: "serif" }, sizes: { 300: { fontSize: "2rem" } } },
    },
  });
  assert.equal(
    three["type-mod-caps"]!["letterSpacing"],
    "var(--type-caps-letter-spacing, var(--type-x-tight-letter-spacing, var(--type-x-wide-letter-spacing, var(--type-base-letter-spacing, revert-layer))))",
  );
});

test("a property a mod keeps everywhere isn't one of its keys", () => {
  const cfg = (body: object) =>
    typesailStyles({
      ...small,
      elements: { strong: { face: "bold" }, em: { face: keep, style: { fontStyle: "italic" } } },
      uses: { body: { ...small.uses["body"]!, ...body } },
    } as TypesailConfig)["type-mod-em"];
  assert.deepEqual(cfg({}), { fontStyle: "var(--type-em-font-style)" });
  // Once one context gives em a weight, em holds the key in every context.
  assert.deepEqual(Object.keys(cfg({ elements: { em: { face: "bold" } } })!), [
    "fontStyle",
    "fontFamily",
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
    "--type-x-kbd-font-family",
    "--type-x-kbd-padding",
    "--type-x-kbd-border-radius",
    "--type-x-code-font-family",
    "--type-x-strong-font-family",
    "--type-x-strong-font-weight",
    "--type-x-strong-font-variation-settings",
    "--type-x-mark-background-color",
  ]);
  assert.deepEqual(preset.globalVars["--type-base"], { syntax: "*", inherits: false });
  // One utility per mod that a keeping mod reads: what it sets in this context, or nothing.
  const strong = preset.utilities.extend.typeModStrong;
  assert.equal(strong.className, "type-mod-strong");
  assert.deepEqual(strong.values, ["on", "off"]);
  assert.deepEqual(strong.transform("on"), {
    "--type-x-strong-font-family": "var(--type-strong-font-family)",
    "--type-x-strong-font-weight": "var(--type-strong-font-weight)",
    "--type-x-strong-font-variation-settings": "var(--type-strong-font-variation-settings)",
  });
  assert.equal(strong.transform("off")["--type-x-strong-font-weight"], "initial");
  assert.notProperty(preset.utilities.extend, "typeModEm");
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
  assert.include(files["typography.md"], "later in a `css()` call wins");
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
      "type_body-300 ff_var(--font-sans) fs_1rem lh_1.5 ls_Normal fw_400 fv-s_normal font-style_normal tt_none --measure_revert-layer tw_revert-layer [&::selection]:bg-c_revert-layer fv-num_revert-layer type-mod-kbd_off type-mod-code_off type-mod-strong_off type-mod-mark_off",
    strong:
      "ff_var(--type-strong-font-family,_var(--type-x-kbd-font-family,_var(--type-x-code-font-family,_revert-layer))) fw_var(--type-strong-font-weight,_revert-layer) fv-s_var(--type-strong-font-variation-settings,_revert-layer) type-mod-strong_on",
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
  assert.include(
    base,
    ":where(.type-rich_prose) :where(h1):not(:where(.type-rich_prose :is(.type-rich_none, .type-rich_default, .type-rich_chat, .type-rich_mail) *))",
  );
  assert.include(base, "@property --type-base {");
  assert.include(base, "@property --type-base-letter-spacing {");
  assert.include(block(base, "@property --type-x-strong-font-weight"), "inherits: false;");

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
  // What strong sets, for a keeping mod written after it; a style clears it.
  assert.include(
    block(utilities, ".type-mod-strong_on"),
    "--type-x-strong-font-weight: var(--type-strong-font-weight);",
  );
  assert.include(block(utilities, ".type-mod-strong_off"), "--type-x-strong-font-weight: initial;");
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
    const emWeight =
      "fw_var(--type-em-font-weight,_var(--type-x-strong-font-weight,_var(--type-base-font-weight,_revert-layer)))";

    // A mod after a style replaces the properties it sets and leaves the rest.
    let out = css(s("type-body-300"), s("type-mod-strong"));
    assert.ok(has(out, strongWeight) && !has(out, "fw_400") && has(out, "fs_1rem"), out);
    // A style after a mod replaces it: the mod's keys are all the style's.
    assert.equal(set(css(s("type-mod-strong"), s("type-body-300"))), set(css(s("type-body-300"))));

    // Mods sit side by side.
    assert.equal(
      css(s("type-mod-strong"), s("type-mod-small")),
      `ff_var(--type-strong-font-family,_var(--type-x-kbd-font-family,_var(--type-x-code-font-family,_revert-layer))) ${strongWeight} fv-s_var(--type-strong-font-variation-settings,_revert-layer) type-mod-strong_on fs_var(--type-small-font-size)`,
    );
    // Where two mods set the same property, the later one takes the key. em keeps the
    // weight outside labels, and reads strong's from strong's own class, which stays.
    const emStyle = "font-style_var(--type-em-font-style,_revert-layer)";
    out = css(s("type-mod-strong"), s("type-mod-em"));
    assert.ok(!has(out, strongWeight) && has(out, emWeight) && has(out, "type-mod-strong_on"), out);
    out = css(s("type-mod-em"), s("type-mod-strong"));
    assert.ok(has(out, strongWeight) && has(out, emStyle) && has(out, "type-mod-strong_on"), out);
    // A style replaces the mods before it, for a keeping mod after it too.
    out = css(s("type-body-300"), s("type-mod-strong"), s("type-mod-em"));
    assert.ok(has(out, emWeight) && has(out, "type-mod-strong_on"), out);
    out = css(s("type-mod-strong"), s("type-body-300"), s("type-mod-em"));
    assert.ok(has(out, emWeight) && has(out, "type-mod-strong_off"), out);
    assert.ok(!has(out, "type-mod-strong_on"), out);
    out = css(s("type-mod-strong"), { md: s("type-body-300") }, s("type-mod-em"));
    assert.ok(has(out, "type-mod-strong_on") && has(out, "md:type-mod-strong_off"), out);
    // Where the context gives em a weight, the same class sets it.
    out = css(s("type-label-100"), s("type-mod-em"));
    assert.ok(has(out, emWeight) && !has(out, "fw_650"), out);

    // A raw property and a mod: the later one wins, either way round.
    assert.equal(
      css({ letterSpacing: "0.025em", color: "red" }, s("type-mod-caps")),
      `${capsTracking} c_red tt_var(--type-caps-text-transform)`,
    );
    assert.equal(
      css(s("type-mod-caps"), { letterSpacing: "0.025em" }),
      "tt_var(--type-caps-text-transform) ls_0.025em",
    );
    // That holds where the mod keeps the property: Panda drops the earlier class, so the
    // mod can only put back the style's value or an earlier mod's, not the property.
    out = css({ fontWeight: "700" }, s("type-mod-em"));
    assert.ok(has(out, emWeight) && !has(out, "fw_700"), out);
    out = css(s("type-mod-em"), { fontWeight: "700" });
    assert.ok(has(out, "fw_700") && !has(out, emWeight), out);
    out = css(s("type-label-100"), { letterSpacing: "0.2em" }, s("type-mod-caps"));
    assert.ok(has(out, capsTracking) && !has(out, "ls_0.2em") && !has(out, "ls_0.05em"), out);
    out = css(s("type-label-100"), s("type-mod-caps"), { letterSpacing: "0.2em" });
    assert.ok(has(out, "ls_0.2em") && !has(out, capsTracking), out);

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
