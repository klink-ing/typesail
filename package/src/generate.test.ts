import { assert, test } from "vitest";
import {
  base,
  defineConfig,
  fluid,
  keep,
  scale,
  type TypesailConfig,
  type RoleConfig,
} from "./config";
import {
  generateCss,
  generateManifest,
  generateMarkdown,
  resolveConfig,
  TypesailError,
} from "./generate";

const body = (extra: Partial<RoleConfig> = {}): RoleConfig =>
  ({ style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem" } }, ...extra }) as RoleConfig;
const cfg = (roles: Record<string, RoleConfig>, rest: Partial<TypesailConfig> = {}) =>
  defineConfig({ roles, ...rest });
const byClass = (c: TypesailConfig) =>
  Object.fromEntries(resolveConfig(c).styles.map((s) => [s.className, s]));
/** The body of one rule or utility in generated CSS. */
const rule = (css: string, head: string) => {
  const i = css.indexOf(`${head} {`);
  assert.ok(i >= 0, `no rule "${head}"`);
  return css.slice(i, css.indexOf("\n}", i) + 2);
};

test("unsuffixed class uses the default face; offers add suffixes, skipping the default", () => {
  const s = byClass(
    cfg(
      { title: body({ face: "semibold", offers: ["semibold", "bold"] }) },
      { default: "title-300" },
    ),
  );
  assert.deepEqual(Object.keys(s), ["type-title-300", "type-title-300-bold"]);
  assert.equal(s["type-title-300"]!.face.weight, 600);
});

test("<strong> goes one step above heavier text, and an explicit lighter one fails", () => {
  const strong = { elements: { strong: { face: "bold" as const } } };
  const s = byClass(
    cfg(
      { body: body({ elements: { strong: { face: "medium" } }, offers: ["semibold", "black"] }) },
      strong,
    ),
  );
  assert.equal(s["type-body-300"]!.strongName, "medium");
  assert.equal(s["type-body-300-semibold"]!.strongName, "bold");
  assert.equal(s["type-body-300-black"]!.strongName, "black");
  assert.throws(
    () =>
      resolveConfig(
        cfg({ body: body({ face: "bold", elements: { strong: { face: "medium" } } }) }, strong),
      ),
    /lighter than the text weight "bold"/,
  );
  // Without a face, typesail leaves strong's weight to the browser.
  const plain = byClass(cfg({ body: body() }, { elements: { strong: { color: "red" } } }));
  assert.equal(plain["type-body-300"]!.strongName, undefined);
  // Class-only strong auto-raises too.
  const mod = byClass(
    cfg({ body: body({ offers: ["bold"] }) }, { mods: { strong: { face: "semibold" } } }),
  );
  assert.equal(mod["type-body-300-bold"]!.strongName, "xbold");
});

test("layers: snippets merge before a layer's own fields, sizes and weights override roles", () => {
  const s = byClass(
    cfg(
      {
        title: {
          extends: ["sans", "tight"],
          style: { letterSpacing: "-0.01em" },
          offers: ["bold"],
          sizes: {
            400: {
              style: { fontSize: "2rem", letterSpacing: "-0.02em" },
              weights: { bold: { letterSpacing: "-0.03em" } },
            },
          },
        },
      },
      {
        default: "title-400",
        snippets: { sans: { fontFamily: "sans" }, tight: { lineHeight: 1.1, letterSpacing: "0" } },
      },
    ),
  );
  assert.equal(s["type-title-400"]!.tracking, "-0.02em");
  assert.equal(s["type-title-400"]!.leading, "1.1");
  assert.equal(s["type-title-400-bold"]!.tracking, "-0.03em");
});

test("snippet cycles and raw fontWeight fail", () => {
  assert.throws(
    () =>
      resolveConfig(
        cfg(
          { body: body({ extends: ["a"] }) },
          { snippets: { a: { extends: ["b"] }, b: { extends: ["a"] } } },
        ),
      ),
    /snippet cycle: a → b → a/,
  );
  assert.throws(
    () => resolveConfig(cfg({ body: body({ style: { fontFamily: "sans", fontWeight: 600 } }) })),
    /use `face`, not fontWeight/,
  );
});

test("faces remap a weight name to another family and number", () => {
  const s = byClass(
    cfg(
      { display: body({ faces: { bold: { weight: 400, family: '"Concourse 6"' } } }) },
      { default: "display-300", elements: { strong: { face: "bold" } } },
    ),
  );
  assert.deepEqual(s["type-display-300"]!.strong, { weight: 400, family: '"Concourse 6"' });
});

test("a face's variation settings reach the style, the html default and <strong>", () => {
  const css = generateCss(
    cfg(
      {
        body: body(),
        display: body({
          face: "bold",
          faces: { bold: { weight: 650, variation: '"wght" 650, "opsz" 72' } },
        }),
      },
      {
        faces: { regular: { variation: '"wght" 400' }, black: { variation: '"wght" 900' } },
        elements: { strong: { face: "black" } },
      },
    ),
  );
  assert.match(
    rule(css, "  html"),
    /font-variation-settings: var\(--type-m-font-variation-settings, "wght" 400\);/,
  );
  // A role's faces replace the global face of the same name.
  const display = rule(css, "@utility type-display-300");
  assert.match(display, /font-weight: var\(--type-m-font-weight, 650\);/);
  assert.match(
    display,
    /font-variation-settings: var\(--type-m-font-variation-settings, "wght" 650, "opsz" 72\);/,
  );
  assert.match(rule(css, "  :root"), /--type-strong-font-variation-settings: "wght" 900;/);
  assert.match(
    css,
    /\n {2}b,\n {2}strong \{[^}]*font-variation-settings: var\(--type-strong-font-variation-settings, revert-layer\);/,
  );
});

test("fluid sizes use a named range, the node's range, or a one-off", () => {
  const ranges = {
    default: { from: 20, to: 60 },
    card: { from: 20, to: 60, unit: "cqi" as const },
  };
  const s = byClass(
    cfg(
      {
        hero: {
          style: { fontFamily: "sans" },
          sizes: {
            100: { fontSize: fluid(2, 4) },
            200: { fontSize: fluid(2, 4, "card") },
            300: { fontSize: fluid(2, 4, { from: 40, to: 80 }) },
          },
        },
        card: {
          style: { fontFamily: "sans" },
          fluid: "card",
          sizes: { 100: { fontSize: fluid(2, 4) } },
        },
      },
      { fluid: ranges, default: "hero-100" },
    ),
  );
  assert.equal(s["type-hero-100"]!.size, "clamp(2rem, calc(5vw + 1rem), 4rem)");
  assert.equal(s["type-hero-200"]!.size, "clamp(2rem, calc(5cqi + 1rem), 4rem)");
  assert.equal(s["type-hero-300"]!.size, "clamp(2rem, calc(5vw + 0rem), 4rem)");
  assert.equal(s["type-card-100"]!.size, "clamp(2rem, calc(5cqi + 1rem), 4rem)");
  const sized = (size: ReturnType<typeof fluid>) =>
    cfg(
      { h: { style: { fontFamily: "sans" }, sizes: { 1: { fontSize: size } } } },
      { fluid: ranges, default: "h-1" },
    );
  assert.throws(() => resolveConfig(sized(fluid(4, 2))), /min 4 is above max 2/);
  assert.throws(() => resolveConfig(sized(fluid(2, 4, "nope"))), /no fluid range "nope"/);
  assert.match(resolveConfig(sized(fluid(1, 3))).warnings[0]!, /×3\.00.*WCAG 1\.4\.4/);
});

test("elements resolve per context; keep becomes initial; the set is fixed at the top", () => {
  const c = cfg(
    {
      body: body(),
      label: body({ elements: { em: { fontStyle: "normal" }, code: { backgroundColor: keep } } }),
    },
    { elements: { code: { backgroundColor: "gray" }, em: { fontStyle: "italic" } } },
  );
  const css = generateCss(c);
  assert.match(rule(css, "@utility type-label-300"), /--type-em-font-style: normal;/);
  assert.match(rule(css, "@utility type-label-300"), /--type-code-background-color: initial;/);
  assert.match(rule(css, "@utility type-body-300"), /--type-code-background-color: gray;/);
  assert.match(
    css,
    /code:not\(pre \*\),\n {2}kbd:not\(pre \*\),\n {2}samp:not\(pre \*\) \{[^}]*background-color: var\(--type-code-background-color, revert-layer\)/,
  );
  assert.throws(
    () =>
      resolveConfig(
        cfg(
          { body: body({ elements: { code: { color: "red" } } }) },
          { elements: { code: { backgroundColor: "gray" } } },
        ),
      ),
    /color isn't in its property set; add it to the top-level elements.code first/,
  );
});

test("CSS-wide keywords can't travel in an element's or mod's variable", () => {
  assert.throws(
    () =>
      resolveConfig(
        cfg(
          { body: body({ elements: { link: { color: "inherit" } } }) },
          { elements: { link: { color: "blue" } } },
        ),
      ),
    /body-300 elements\.link: color "inherit" would apply to the variable.*use currentColor/,
  );
  assert.throws(
    () =>
      resolveConfig(cfg({ body: body() }, { mods: { caps: { textTransform: "revert-layer" } } })),
    /mods\.caps: textTransform "revert-layer" would apply to the variable.*use `keep`/,
  );
  assert.throws(
    () => resolveConfig(cfg({ body: body() }, { elements: { small: { fontSize: "inherit" } } })),
    /^elements\.small: fontSize "inherit" would apply to the variable that carries it, not to font-size; use `keep` for the browser's own style; use 1em for the surrounding text's size$/,
  );
  assert.throws(
    () =>
      resolveConfig(
        cfg({ body: body() }, { elements: { mark: { "&:hover": { backgroundColor: "unset" } } } }),
      ),
    /^elements\.mark: "&:hover" backgroundColor "unset" would apply to the variable that carries it, not to background-color; use `keep` for the browser's own style$/,
  );
});

test("variables nobody overrides go on :root once; overridden or base-relative ones on every style", () => {
  const css = generateCss(
    cfg(
      { body: body(), label: body({ elements: { link: { color: "red" } } }) },
      {
        elements: {
          mark: { backgroundColor: "yellow" },
          link: { color: "currentColor" },
          small: { fontSize: scale(0.8) },
        },
      },
    ),
  );
  const root = rule(css, "  :root");
  assert.match(root, /--type-mark-background-color: yellow;/);
  assert.notMatch(rule(css, "@utility type-body-300"), /--type-mark-background-color/);
  // Overridden by label, so body writes its value too.
  assert.match(rule(css, "@utility type-body-300"), /--type-link-color: currentColor;/);
  // Refers to the active style's size.
  assert.match(
    rule(css, "@utility type-body-300"),
    /--type-small-font-size: calc\(var\(--type-base, 1em\) \* 0\.8\);/,
  );
  assert.match(rule(css, "@utility type-body-300"), /--type-base: 1rem;/);
});

test("base and scale() size elements and mods, but not a style itself", () => {
  assert.equal(scale(0.8), `calc(${base} * 0.8)`);
  assert.throws(
    () =>
      resolveConfig(
        cfg({ body: { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: scale(2) } } } }),
      ),
    /can't size itself/,
  );
});

test("mods: style classes read shared properties through variables; later mods win", () => {
  const c = cfg(
    { body: body(), title: body({ mods: { caps: { letterSpacing: "0.08em" } } }) },
    {
      elements: { link: { color: "blue" } },
      mods: {
        caps: { textTransform: "uppercase", letterSpacing: "0.05em" },
        loud: { letterSpacing: "0.1em", color: "red" },
      },
    },
  );
  const css = generateCss(c);
  assert.match(
    rule(css, "@utility type-body-300"),
    /letter-spacing: var\(--type-m-letter-spacing, normal\);/,
  );
  assert.match(rule(css, "@utility type-title-300"), /--type-caps-letter-spacing: 0\.08em;/);
  assert.match(
    rule(css, "@utility type-mod-caps"),
    /--type-x-caps-letter-spacing: var\(--type-caps-letter-spacing\);/,
  );
  const reader = rule(css, '  :where([class*="type-mod-"])');
  assert.match(
    reader,
    /--type-m-letter-spacing: var\(--type-x-loud-letter-spacing, var\(--type-x-caps-letter-spacing\)\);/,
  );
  assert.match(reader, /letter-spacing: var\(--type-m-letter-spacing, revert-layer\);/);
  // color isn't a style property here, so the reader applies it directly.
  // Elements come first, then mods: the later one wins.
  assert.match(
    reader,
    /color: var\(--type-x-loud-color, var\(--type-x-link-color, revert-layer\)\);/,
  );
});

test("a property both a style and a mod set is read through the shared mod variable", () => {
  const css = generateCss(
    cfg(
      { body: body({ style: { fontFamily: "sans", color: "navy" } }), label: body() },
      { mods: { loud: { color: "red", backgroundColor: "yellow" } } },
    ),
  );
  assert.match(css, /@property --type-m-color \{ syntax: "\*"; inherits: false; \}/);
  assert.match(rule(css, "@utility type-body-300"), /\n {2}color: var\(--type-m-color, navy\);/);
  assert.notMatch(rule(css, "@utility type-label-300"), /\n {2}color:/);
  const reader = rule(css, '  :where([class*="type-mod-"])');
  assert.match(reader, /--type-m-color: var\(--type-x-loud-color\);/);
  assert.match(reader, /\n {4}color: var\(--type-m-color, revert-layer\);/);
  // No style sets background-color, so the reader applies the mod's value directly.
  assert.notMatch(css, /--type-m-background-color/);
  assert.match(
    reader,
    /\n {4}background-color: var\(--type-x-loud-background-color, revert-layer\);/,
  );
});

test("rich presets: headings, plain, preset overrides and the bare default class", () => {
  const css = generateCss(
    cfg(
      { body: body(), title: body() },
      {
        elements: {
          strong: { face: "bold" },
          em: { fontStyle: "italic" },
          link: { color: "blue" },
        },
        rich: {
          default: { headings: { h1: "title-300" } },
          chat: { headings: false, elements: { link: { color: "currentColor" } } },
          mail: { plain: true },
        },
      },
    ),
  );
  assert.match(css, /:where\(\.type-rich\) :where\(h1\):not/);
  assert.notMatch(css, /\.type-rich-chat\) :where\(h1\)/);
  const mail = rule(css, "  .type-rich-mail");
  assert.match(mail, /--type-strong-font-weight: initial;/);
  assert.match(mail, /--type-em-font-style: initial;/);
});

test("h1–h6 get no global style; only a rich preset styles them, inside itself", () => {
  const rest: Partial<TypesailConfig> = {
    default: "title-300",
    elements: {
      strong: { face: "bold" },
      em: { fontStyle: "italic" },
      link: { color: "blue" },
      code: { fontFamily: "mono" },
      small: { fontSize: scale(0.8) },
      mark: { backgroundColor: "yellow" },
      u: { textDecorationLine: "underline" },
    },
    mods: { caps: { textTransform: "uppercase" } },
  };
  const roles = { body: body(), title: body() };
  const heading = /\bh[1-6]\b/;
  assert.notMatch(generateCss(cfg(roles, rest)), heading);
  for (const scoping of ["compat", "off"] as const) {
    const css = generateCss(
      cfg(roles, { ...rest, scoping, rich: { prose: { headings: { h1: "title-300" } } } }),
    );
    const lines = css.split("\n").filter((l) => heading.test(l));
    assert.isNotEmpty(lines);
    for (const l of lines) assert.include(l, ".type-rich-prose", `unscoped heading: ${l}`);
  }
});

test("a preset without base takes the page default's style", () => {
  const c = cfg(
    {
      body: body(),
      title: { style: { fontFamily: "serif" }, sizes: { 300: { fontSize: "2rem" } } },
    },
    { default: "title-300", scoping: "off", rich: { prose: {}, note: { base: "body-300" } } },
  );
  const css = generateCss(c);
  const prose = rule(css, "  .type-rich-prose");
  assert.match(prose, /--type-base: 2rem;/);
  assert.match(prose, /font-family: var\(--type-m-font-family, serif\);/);
  const note = rule(css, "  .type-rich-note");
  assert.match(note, /--type-base: 1rem;/);
  assert.match(note, /font-family: var\(--type-m-font-family, sans\);/);
  const md = generateMarkdown(c);
  assert.include(md, "\n| `type-rich-prose` | `type-title-300` |");
  assert.include(md, "\n| `type-rich-note` | `type-body-300` |");
});

test("blockSpacing defaults to 1em, and a preset can set its own", () => {
  const c = cfg(
    { body: body() },
    { scoping: "off", rich: { prose: {}, chat: { blockSpacing: "0.5lh" } } },
  );
  const css = generateCss(c);
  const spacing = (preset: string, value: string) =>
    new RegExp(
      `\\n {2}\\.type-rich-${preset} :where\\(p, [^)]*\\) \\+ :where\\(\\*\\) \\{\\n {4}margin-top: ${value};\\n {2}\\}`,
    );
  assert.match(css, spacing("prose", "1em"));
  assert.match(css, spacing("chat", "0\\.5lh"));
  const md = generateMarkdown(c);
  assert.include(md, "\n| `type-rich-prose` | `type-body-300` | unstyled | 1em |");
  assert.include(md, "\n| `type-rich-chat` | `type-body-300` | unstyled | 0.5lh |");
});

test("prefixes are configurable everywhere, and the mod/rich words are reserved", () => {
  const css = generateCss(
    cfg(
      { body: body() },
      {
        prefix: { type: "ts", mod: "x", rich: "prose" },
        rich: { article: {} },
        elements: { strong: { face: "bold" } },
      },
    ),
  );
  assert.match(css, /@utility ts-body-300 \{/);
  assert.match(css, /@utility ts-x-strong \{/);
  assert.match(css, /:where\(\[class\*="ts-x-"\]\)/);
  assert.match(
    css,
    /:where\(\.ts-prose-article\) :where\(p, [^)]*\) \+ :where\(\*\):not\(:where\(\.ts-prose-article :is\(\.ts-prose-none\), \.ts-prose-article :is\(\.ts-prose-none\) \*\)\)/,
  );
  assert.notMatch(css, /--type-|\btype-/);
  // Variables follow the type prefix unless prefix.var says otherwise.
  const vars = generateCss(cfg({ body: body() }, { prefix: { type: "ts", var: "acme-type" } }));
  assert.match(rule(vars, "@utility ts-body-300"), /--acme-type-base: 1rem;/);
  assert.notMatch(vars, /--ts-/);
  assert.throws(
    () => resolveConfig(cfg({ body: body() }, { prefix: { type: "text" } })),
    /prefix\.type "text" puts variables like --text-base in Tailwind's --text-\* theme namespace/,
  );
  assert.throws(
    () => resolveConfig(cfg({ body: body() }, { prefix: { var: "Type" } })),
    /prefix\.var "Type" must be kebab-case/,
  );
  assert.throws(() => resolveConfig(cfg({ mod: body() })), /reserved by prefix.mod/);
  assert.throws(() => resolveConfig(cfg({ rich: body() })), /reserved by prefix.rich/);
});

test("prefix.var can't be any of Tailwind v4's theme namespaces", () => {
  // The "Theme variable namespaces" table in tailwindcss.com/docs/theme, plus text-shadow,
  // which the default theme has had since 4.1.
  const namespaces = [
    "color",
    "font",
    "text",
    "font-weight",
    "tracking",
    "leading",
    "tab-size",
    "breakpoint",
    "container",
    "spacing",
    "radius",
    "shadow",
    "inset-shadow",
    "drop-shadow",
    "text-shadow",
    "blur",
    "perspective",
    "zoom",
    "aspect",
    "ease",
    "animate",
  ];
  for (const ns of namespaces) {
    assert.throws(
      () => resolveConfig(cfg({ body: body() }, { prefix: { var: ns } })),
      new RegExp(
        `prefix\\.var "${ns}" puts variables like --${ns}-base in Tailwind's --${ns}-\\* theme namespace`,
      ),
    );
  }
});

test("scoping: compat excludes boundaries and other presets, native uses @scope, off does neither", () => {
  const roles = { body: body(), title: body() };
  const rich = { prose: { headings: { h1: "title-300" as const } }, chat: {} };
  const compat = generateCss(cfg(roles, { rich }));
  const native = generateCss(cfg(roles, { rich, scoping: "native" }));
  const off = generateCss(cfg(roles, { rich, scoping: "off" }));
  const O = ":is(.type-rich-none, .type-rich-chat)";
  assert.ok(
    compat.includes(
      `:where(.type-rich-prose) :where(h1):not(:where(.type-rich-prose ${O}, .type-rich-prose ${O} *))`,
    ),
  );
  assert.ok(
    compat.includes(
      `:where(.type-rich-prose ${O} .type-rich-prose) :where(h1):not(:where(.type-rich-prose ${O} .type-rich-prose ${O}, .type-rich-prose ${O} .type-rich-prose ${O} *))`,
    ),
  );
  const deep = generateCss(cfg(roles, { rich, scoping: { mode: "compat", depth: 3 } }));
  const at = deep.indexOf(":where(.type-rich-prose) :where(h1)");
  assert.equal(deep.slice(at, deep.indexOf("{", at)).split(",\n").length, 4);
  assert.notMatch(compat, /@scope/);
  assert.match(native, /@scope \(\.type-rich-prose\) to \(\.type-rich-none, \.type-rich-chat\)/);
  assert.match(off, /\.type-rich-prose :where\(h1\) \{/);
  assert.notMatch(off.slice(off.indexOf(".type-rich-prose {")), /rich-none|@scope|:not\(/);
});

test("rich presets write their blocks under the preset's scoping, and no block values of their own", () => {
  const roles = { body: body() };
  const rich = {
    prose: {
      blocks: {
        ul: { listStyle: "square", paddingInlineStart: "2em" },
        "dl dt": { fontStyle: "italic" },
      },
    },
    chat: {},
  };
  const compat = generateCss(cfg(roles, { rich }));
  const O = ":is(.type-rich-none, .type-rich-chat)";
  const at = compat.indexOf(
    `\n  :where(.type-rich-prose) :where(ul):not(:where(.type-rich-prose ${O}, .type-rich-prose ${O} *)),\n`,
  );
  assert.ok(at >= 0, "no compat ul rule");
  const ul = compat.slice(at, compat.indexOf("\n  }", at) + 4);
  assert.ok(
    ul.includes(
      `:where(.type-rich-prose ${O} .type-rich-prose) :where(ul):not(:where(.type-rich-prose ${O} .type-rich-prose ${O}, .type-rich-prose ${O} .type-rich-prose ${O} *))`,
    ),
  );
  assert.match(ul, /\{\n {4}list-style: square;\n {4}padding-inline-start: 2em;\n {2}\}/);
  assert.match(
    compat,
    /:where\(\.type-rich-prose\) :where\(dl dt\):not\([^{]*\{\n {4}font-style: italic;/,
  );
  // Blocks come after block spacing, which keeps its 1em default.
  assert.ok(compat.indexOf("margin-top: 1em;") < compat.indexOf("list-style: square;"));

  const deep = generateCss(cfg(roles, { rich, scoping: { mode: "compat", depth: 2 } }));
  const d = deep.indexOf(":where(.type-rich-prose) :where(ul)");
  assert.equal(deep.slice(d, deep.indexOf("{", d)).split(",\n").length, 3);

  const native = generateCss(cfg(roles, { rich, scoping: "native" }));
  assert.match(
    native,
    /@scope \(\.type-rich-prose\) to \(\.type-rich-none, \.type-rich-chat\) \{[^@]*\n {4}:where\(ul\) \{\n {6}list-style: square;/,
  );
  const off = generateCss(cfg(roles, { rich, scoping: "off" }));
  assert.match(off, /\n {2}\.type-rich-prose :where\(ul\) \{\n {4}list-style: square;/);

  // A block nests like any style block.
  const marker = generateCss(
    cfg(roles, {
      scoping: "off",
      rich: { prose: { blocks: { li: { "&::marker": { color: "red" }, paddingInlineStart: 0 } } } },
    }),
  );
  assert.match(
    marker,
    /\n {2}\.type-rich-prose :where\(li\) \{\n {4}padding-inline-start: 0;\n {4}&::marker \{\n {6}color: red;\n {4}\}\n {2}\}/,
  );

  // A fluid() size in a block uses the preset's range, as the preset's own size does.
  const fluidBlocks = (preset: object, role: Partial<RoleConfig> = {}) =>
    generateCss(
      cfg(
        { body: body(role) },
        {
          scoping: "off",
          fluid: { default: { from: 20, to: 80 }, card: { from: 16, to: 36, unit: "cqi" } },
          rich: { prose: { ...preset, blocks: { blockquote: { fontSize: fluid(1, 1.25) } } } },
        },
      ),
    );
  assert.match(fluidBlocks({}), /:where\(blockquote\) \{\n {4}font-size: clamp\([^)]*vw/);
  assert.match(
    fluidBlocks({ fluid: "card" }),
    /:where\(blockquote\) \{\n {4}font-size: clamp\([^)]*cqi/,
  );
  assert.match(
    fluidBlocks({}, { fluid: "card" }),
    /:where\(blockquote\) \{\n {4}font-size: clamp\([^)]*cqi/,
  );

  // chat has no blocks: typesail leaves its lists and quotes to the browser and preflight.
  for (const css of [compat, native, off]) {
    const start = css.search(/@scope \(\.type-rich-chat\)|\n {2}\.type-rich-chat \{/);
    assert.ok(start >= 0, "no chat preset");
    const chat = css.slice(start);
    assert.notMatch(chat, /:where\((ul|ol|blockquote)\)|list-style|border-inline-start|opacity/);
    assert.match(chat, /margin-top: 1em;/);
  }
});

test("a preset's blocks fail on keep, a block that sets nothing, and a non-object", () => {
  const fails = (blocks: unknown) => () =>
    resolveConfig(cfg({ body: body() }, { rich: { prose: { blocks } as never } }));
  assert.throws(
    fails({ ul: { listStyle: keep } }),
    /rich\.prose\.blocks\["ul"\]: `keep` is for elements and mods; leave the property out to keep the browser's style/,
  );
  assert.throws(
    fails({ ul: { "&::marker": {} } }),
    /rich\.prose\.blocks\["ul"\]: sets nothing; give it properties or remove it/,
  );
  assert.throws(fails("ul"), /rich\.prose\.blocks must be an object of selectors/);
  assert.throws(fails({ ul: "disc" }), /rich\.prose\.blocks\["ul"\]: style must be an object/);
});

test("tailwind.reset emits the theme reset and refuses references into it", () => {
  const css = generateCss(cfg({ body: body() }, { tailwind: { reset: ["text", "fontWeight"] } }));
  assert.match(css, /@theme \{\n {2}--text-\*: initial;\n {2}--font-weight-\*: initial;\n\}/);
  assert.throws(
    () =>
      resolveConfig(
        cfg(
          {
            body: { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "var(--text-sm)" } } },
          },
          { tailwind: { reset: ["text"] } },
        ),
      ),
    /refers to a variable that tailwind.reset \["text"\] deletes/,
  );
  // --font-weight-* belongs to fontWeight, not font.
  resolveConfig(
    cfg(
      { body: body({ style: { fontFamily: "sans", lineHeight: "var(--font-weight-x)" } }) },
      { tailwind: { reset: ["font"] } },
    ),
  );
});

test("legacy names can't be generated classes, and go into the manifest", () => {
  assert.throws(
    () => resolveConfig(cfg({ body: body() }, { legacy: { "type-body-300": "type-body-300" } })),
    /is a class typesail generates/,
  );
  const man = generateManifest(
    cfg({ body: body() }, { legacy: { "type-bold": "type-mod-strong" } }),
  );
  assert.deepEqual(man.legacy, { "type-bold": "type-mod-strong" });
});

test("warnings: fixed leading and tracking don't follow tags and mods that resize text", () => {
  const warnings = (size: Record<string, string | number>, rest: Partial<TypesailConfig> = {}) =>
    resolveConfig(
      cfg(
        { body: { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem", ...size } } } },
        rest,
      ),
    ).warnings;
  const small = { elements: { small: { fontSize: scale(0.8) } } };
  assert.deepEqual(warnings({ lineHeight: "24px", letterSpacing: "0.5px" }, small), [
    "body-300: lineHeight 24px is a fixed length, so <small>, <code> and mods that resize text keep it; prefer a unitless lineHeight",
    "body-300: letterSpacing 0.5px is a fixed length, so <small>, <code> and mods that resize text keep it; prefer letterSpacing in em",
  ]);
  assert.deepEqual(warnings({ lineHeight: 1.5, letterSpacing: "0.01em" }, small), []);
  // Nothing resizes text, so nothing to warn about.
  assert.deepEqual(warnings({ lineHeight: "24px", letterSpacing: "0.5px" }), []);
});

test("the manifest records each mod's properties and parent-relative sizes", () => {
  const man = generateManifest(
    cfg(
      { body: body() },
      {
        elements: { small: { fontSize: scale(0.8) } },
        mods: { tiny: { fontSize: "0.7em" }, small2: { fontSize: scale(0.8) } },
      },
    ),
  );
  const tiny = man.mods.find((x) => x.class === "type-mod-tiny")!;
  assert.deepEqual(tiny.properties, ["font-size"]);
  assert.deepEqual(tiny.parentRelativeSize, ["em"]);
  assert.deepEqual(man.mods.find((x) => x.class === "type-mod-small2")!.parentRelativeSize, []);
  assert.deepEqual(man.mods.find((x) => x.class === "type-mod-small")!.parentRelativeSize, []);
});

test("vendor-prefixed properties keep their leading dash, csstype's obsolete Khtml ones too", () => {
  const man = generateManifest(
    cfg(
      { body: body() },
      {
        mods: {
          old: {
            KhtmlOpacity: "0.5",
            WebkitLineClamp: "2",
            MozAppearance: "none",
            msFilter: "none",
            OTransition: "none",
          },
        },
      },
    ),
  );
  assert.deepEqual(man.mods[0]!.properties, [
    "-khtml-opacity",
    "-webkit-line-clamp",
    "-moz-appearance",
    "-ms-filter",
    "-o-transition",
  ]);
});

test("the manifest has a format, element properties and the reset namespaces", () => {
  const man = generateManifest(
    cfg(
      { body: body() },
      {
        elements: {
          u: {
            mod: false,
            style: { textDecorationLine: "underline", "&:hover": { color: "red" } },
          },
        },
        tailwind: { reset: ["text", "fontWeight"] },
      },
    ),
  );
  assert.equal(man.format, 1);
  // u makes no class, so its properties are the only way the lint learns what it sets.
  assert.deepEqual(man.elements, [
    {
      name: "u",
      tags: ["u"],
      class: null,
      properties: ["text-decoration-line", "&:hover color"],
    },
  ]);
  assert.deepEqual(man.reset, ["text", "fontWeight"]);
  assert.equal("tailwind" in man, false);
});

test("the manifest lists the rich-none boundary, and none under scoping: off", () => {
  const boundaries = (rest: Partial<TypesailConfig>) =>
    generateManifest(cfg({ body: body() }, { rich: { prose: {} }, ...rest })).boundaries;
  assert.deepEqual(boundaries({}), ["type-rich-none"]);
  assert.deepEqual(boundaries({ scoping: "native" }), ["type-rich-none"]);
  assert.deepEqual(boundaries({ scoping: { mode: "compat", depth: 2 } }), ["type-rich-none"]);
  assert.deepEqual(boundaries({ prefix: { type: "ts", rich: "prose" } }), ["ts-prose-none"]);
  assert.deepEqual(boundaries({ scoping: "off" }), []);
});

test("a node that sets nothing and a role without sizes fail", () => {
  assert.throws(
    () => resolveConfig(cfg({ body: body() }, { mods: { caps: {} } })),
    /mods\.caps: sets nothing; give it properties or remove it/,
  );
  assert.throws(
    () => resolveConfig(cfg({ body: body() }, { elements: { strong: {} } })),
    /elements\.strong: sets nothing/,
  );
  assert.throws(
    () => resolveConfig(cfg({ body: body(), title: body({ sizes: {} }) })),
    /roles\.title: needs sizes; a role without them generates no classes/,
  );
});

test("the config types reject the keys generate rejects", () => {
  const sized = { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem" } } };
  const configs = [
    () =>
      defineConfig({
        roles: { body: sized },
        // @ts-expect-error a rich preset's weight comes from its base style
        rich: { chat: { face: "bold" } },
      }),
    () =>
      defineConfig({
        roles: {
          body: {
            ...sized,
            offers: ["bold"],
            // @ts-expect-error a weight's face is its name
            sizes: { 300: { style: { fontSize: "1rem" }, weights: { bold: { face: "bold" } } } },
          },
        },
      }),
    () =>
      defineConfig({
        roles: { body: sized },
        // @ts-expect-error a snippet has a layer's keys
        snippets: { s: { sizes: {} } },
      }),
    () =>
      defineConfig({
        // @ts-expect-error a size takes no offers
        roles: { body: { ...sized, sizes: { 300: { offers: [], style: { fontSize: "1rem" } } } } },
      }),
    // @ts-expect-error a role takes no plain
    () => defineConfig({ roles: { body: { ...sized, plain: true } } }),
  ];
  for (const c of configs) assert.throws(() => resolveConfig(c()), /isn't an? [a-z ]+ key/);
});

test("a node that mixes config keys with bare CSS fails to type-check and to generate", () => {
  const sized = { style: { fontFamily: "sans" }, sizes: { 300: { fontSize: "1rem" } } };
  const mixedSize = () =>
    defineConfig({
      roles: {
        body: {
          ...sized,
          // @ts-expect-error a size is config keys with CSS in `style`, or bare CSS
          sizes: { 300: { extends: [], fontSize: "1rem" } },
        },
      },
    });
  const mixedElement = () =>
    defineConfig({
      roles: { body: sized },
      // @ts-expect-error an element is config keys with CSS in `style`, or bare CSS
      elements: { strong: { face: "bold", color: "red" } },
    });
  assert.throws(
    () => resolveConfig(mixedSize()),
    /roles\.body\.sizes\.300: mixes config keys \(extends\) with CSS \(fontSize\)/,
  );
  assert.throws(
    () => resolveConfig(mixedElement()),
    /elements\.strong: mixes config keys \(face\) with CSS \(color\)/,
  );
});

test("an element or mod can't extend a snippet that carries elements or mods", () => {
  const snippets = {
    linked: { elements: { link: { color: "blue" } } },
    loud: { mods: { caps: { letterSpacing: "0.1em" } } },
    red: { color: "darkred" },
  };
  const top = {
    snippets,
    elements: { link: { color: "currentColor" } },
    mods: { caps: { textTransform: "uppercase", letterSpacing: "0.05em" } },
  };
  const fails =
    (roles: Record<string, RoleConfig>, rest: Partial<TypesailConfig> = {}) =>
    () =>
      resolveConfig(cfg(roles, { ...top, ...rest }));
  assert.throws(
    fails(
      { body: body() },
      { elements: { ...top.elements, code: { extends: ["linked"], tags: ["code"] } } },
    ),
    /elements\.code: snippet "linked" carries elements or mods, so it can't style an element or mod/,
  );
  assert.throws(
    fails({ body: body() }, { mods: { quiet: { extends: ["loud"] } } }),
    /mods\.quiet: snippet "loud" carries elements or mods/,
  );
  assert.throws(
    fails({ body: body({ elements: { link: { extends: ["loud"] } } }) }),
    /roles\.body\.elements\.link: snippet "loud" carries elements or mods/,
  );
  assert.throws(
    fails({ body: body({ mods: { caps: { extends: ["linked"] } } }) }),
    /roles\.body\.mods\.caps: snippet "linked" carries elements or mods/,
  );
  // A snippet of plain CSS styles one, and a layer extends either kind.
  const css = generateCss(
    cfg(
      { body: body({ extends: ["linked", "loud"], elements: { link: { extends: ["red"] } } }) },
      top,
    ),
  );
  // One style, so its values go on :root.
  assert.match(rule(css, "  :root"), /--type-link-color: darkred;/);
  assert.match(rule(css, "  :root"), /--type-caps-letter-spacing: 0\.1em;/);
});

test("an element or mod override that sets nothing fails at every layer", () => {
  const top = {
    elements: { code: { color: "red" } },
    mods: { caps: { textTransform: "uppercase" } },
  };
  const fails =
    (roles: Record<string, unknown>, rest: Record<string, unknown> = {}) =>
    () =>
      resolveConfig(cfg(roles as never, { ...top, ...rest } as never));
  assert.throws(
    fails({ body: body({ elements: { code: {} } }) }),
    /roles\.body\.elements\.code: sets nothing; give it properties or remove it/,
  );
  assert.throws(
    fails({ body: body({ sizes: { 300: { style: { fontSize: "1rem" }, mods: { caps: {} } } } }) }),
    /roles\.body\.sizes\.300\.mods\.caps: sets nothing/,
  );
  assert.throws(
    fails({
      body: body({
        offers: ["bold"],
        sizes: { 300: { style: { fontSize: "1rem" }, weights: { bold: { mods: { caps: {} } } } } },
      }),
    }),
    /roles\.body\.sizes\.300\.weights\.bold\.mods\.caps: sets nothing/,
  );
  assert.throws(
    fails({ body: body() }, { snippets: { s: { elements: { code: { style: {} } } } } }),
    /snippets\.s\.elements\.code: sets nothing/,
  );
  assert.throws(
    fails({ body: body() }, { rich: { chat: { elements: { code: { "&:hover": {} } } } } }),
    /rich\.chat\.elements\.code: sets nothing/,
  );
  // Values that come from a snippet count.
  resolveConfig(
    cfg(
      { body: body({ elements: { code: { extends: ["red"] } } }) },
      {
        ...top,
        snippets: { red: { color: "darkred" } },
      },
    ),
  );
});

test("only listed elements and mods exist; tags pick elements, mod: false drops the class", () => {
  const none = generateCss(cfg({ body: body() }));
  assert.notMatch(none, /@utility type-mod-/);
  assert.notMatch(none, /\n {2}b,\n {2}strong \{/);
  const css = generateCss(
    cfg(
      { body: body() },
      {
        elements: {
          code: { tags: ["code:not(pre *)"], style: { backgroundColor: "gray" } },
          kbd: { tags: ["kbd"], mod: false, style: { borderBottomWidth: "2px" } },
        },
        // A built-in name under mods: the class without the tag rule.
        mods: { strong: { face: "bold" } },
      },
    ),
  );
  assert.match(
    css,
    /\n {2}code:not\(pre \*\) \{\n {4}background-color: var\(--type-code-background-color, revert-layer\);/,
  );
  assert.match(css, /\n {2}kbd \{\n {4}border-bottom-width: var\(--type-kbd-border-bottom-width/);
  assert.match(css, /@utility type-mod-code \{/);
  assert.notMatch(css, /type-mod-kbd/);
  assert.match(css, /@utility type-mod-strong \{/);
  assert.notMatch(css, /\n {2}b,\n {2}strong \{/);
  const fails =
    (rest: Partial<TypesailConfig>, roles = { body: body() }) =>
    () =>
      resolveConfig(cfg(roles, rest));
  assert.throws(
    fails({ elements: { kbd: { borderBottomWidth: "2px" } } }),
    /elements\.kbd: needs tags, the selectors it styles; a class-only mod goes in mods/,
  );
  assert.throws(
    fails({
      elements: { code: { color: "red" }, kbd: { tags: ["kbd"], style: { color: "blue" } } },
    }),
    /elements\.kbd: <kbd> is also in elements\.code's tags; remove it from one of them/,
  );
  assert.throws(
    fails({ mods: { caps: { tags: ["abbr"], style: { color: "red" } } as never } }),
    /mods\.caps: "tags" isn't a mod key; mods only make a class, so they take no tags or mod/,
  );
  assert.throws(
    fails(
      { elements: { code: { color: "red" } } },
      { body: body({ elements: { code: { tags: ["code"], style: { color: "blue" } } } as never }) },
    ),
    /tags and mod are set on the top-level element only/,
  );
  assert.throws(
    fails({ elements: { mark: { color: "red" } }, mods: { mark: { color: "blue" } } }),
    /mods\.mark: "mark" is already in elements; a name goes in one of them/,
  );
  assert.throws(fails({ mods: { m: { color: "red" } } }), /can't be base, m or x/);
  assert.throws(fails({ mods: { "x-y": { color: "red" } } }), /can't start with base-, m- or x-/);
  assert.throws(fails({ mods: { "base-y": { color: "red" } } }), /can't start with base-/);
  assert.throws(
    fails(
      { mods: { strong: { face: "bold" } } },
      { body: body({ elements: { strong: { face: "bold" } } }) },
    ),
    /"strong" is declared in mods; set its values under mods/,
  );
  assert.throws(
    fails({ rich: { mail: { plain: true } } }),
    /rich\.mail: plain resets <strong> and <em>, but neither is in the top-level elements/,
  );
});

test("unknown elements and mods fail with the config path", () => {
  assert.throws(
    () => resolveConfig(cfg({ body: body({ elements: { nope: { color: "red" } } as never }) })),
    /body-300: unknown element "nope"/,
  );
  assert.throws(
    () => resolveConfig(cfg({ body: body({ mods: { caps: { color: "red" } } }) })),
    /body-300: unknown mod "caps"; declare it in the top-level mods/,
  );
  assert.ok(new TypesailError("x") instanceof Error);
});

test("unknown top-level keys fail instead of being ignored", () => {
  assert.throws(
    () =>
      resolveConfig({ ...cfg({ body: body() }), inline: { strong: { face: "bold" } } } as never),
    /config: unknown key "inline"; the top-level keys are faces, default, fluid, .*, tailwind/,
  );
});

test("typography.md lists the global element and mod values before the roles", () => {
  const md = generateMarkdown(
    cfg({ body: body(), label: body() }, { mods: { caps: { letterSpacing: "0.05em" } } }),
  );
  const sections = md.split("\n").filter((l) => l.startsWith("## "));
  assert.deepEqual(sections, ["## Elements and mods", "## body", "## label"]);
  assert.include(md, "\n- `type-mod-caps`: letter-spacing `0.05em`\n");
});

test("typography.md names the role, size, weight or snippet behind each difference", () => {
  const md = generateMarkdown(
    cfg(
      {
        title: {
          extends: ["display"],
          style: { fontFamily: "sans" },
          mods: { quiet: { color: "gray" } },
          offers: ["bold"],
          sizes: {
            100: { fontSize: "1rem" },
            200: {
              style: { fontSize: "2rem" },
              mods: { caps: { letterSpacing: "0.12em" } },
              weights: { bold: { mods: { quiet: { color: "black" } } } },
            },
          },
        },
      },
      {
        default: "title-100",
        mods: { caps: { letterSpacing: "0.05em" }, quiet: { color: "silver" } },
        snippets: { display: { mods: { caps: { letterSpacing: "0.08em" } } } },
      },
    ),
  );
  const title = md.slice(md.indexOf("## title"));
  const diffs = title.split("\n").filter((l) => l.startsWith("- "));
  assert.deepEqual(diffs, [
    "- `type-mod-caps` letter-spacing `0.08em`, set by `snippets.display` (`type-title-100`, `type-title-100-bold`)",
    "- `type-mod-caps` letter-spacing `0.12em`, set by `roles.title.sizes.200` (`type-title-200`, `type-title-200-bold`)",
    "- `type-mod-quiet` color `gray`, set by `roles.title` (`type-title-100`, `type-title-100-bold`, `type-title-200`)",
    "- `type-mod-quiet` color `black`, set by `roles.title.sizes.200.weights.bold` (`type-title-200-bold`)",
  ]);
});

test("typography.md lists a role's <strong> face only where it applies, not where strong steps up", () => {
  const md = generateMarkdown(
    cfg(
      {
        body: body({
          elements: { strong: { face: "medium" }, em: { face: "semibold" } },
          offers: ["semibold"],
        }),
      },
      {
        elements: { strong: { face: "bold" }, em: { face: keep, style: { fontStyle: "italic" } } },
      },
    ),
  );
  assert.include(
    md,
    "\n- `strong` (`b`, `strong`; `type-mod-strong`): face `bold`\n- `em` (`i`, `em`; `type-mod-em`): face `keep`, font-style `italic`\n",
  );
  const diffs = md.split("\n").filter((l) => l.startsWith("- ") && l.includes("set by"));
  assert.deepEqual(diffs, [
    "- `strong` face `medium`, set by `roles.body` (`type-body-300`)",
    "- `em` face `semibold`, set by `roles.body`",
  ]);
});

test("typography.md shows values as configured, and the snippet an element extends", () => {
  const md = generateMarkdown(
    cfg(
      {
        body: body({
          elements: { small: { extends: ["tiny"] } },
          mods: { quiet: { color: keep } },
        }),
      },
      {
        fluid: { default: { from: 20, to: 60 } },
        elements: { small: { fontSize: fluid(0.7, 0.8) } },
        mods: { quiet: { color: "gray" } },
        snippets: { tiny: { fontSize: scale(0.7) } },
      },
    ),
  );
  assert.include(md, "\n- `small` (`small`; `type-mod-small`): font-size `fluid(0.7, 0.8)`\n");
  const diffs = md.split("\n").filter((l) => l.startsWith("- ") && l.includes("set by"));
  assert.deepEqual(diffs, [
    "- `small` font-size `calc(var(--type-base, 1em) * 0.7)`, set by `snippets.tiny`",
    "- `type-mod-quiet` color `keep`, set by `roles.body`",
  ]);
});

test("typography.md lists a value a role renders differently through its fluid range or faces", () => {
  const md = generateMarkdown(
    cfg(
      {
        body: body(),
        stat: body({
          fluid: "card",
          faces: { semibold: { weight: 650, family: "Display" }, bold: 750 },
        }),
      },
      {
        fluid: { default: { from: 20, to: 60 }, card: { from: 16, to: 36, unit: "cqi" } },
        elements: {
          strong: { face: "bold" },
          small: { fontSize: fluid(0.7, 0.8) },
          em: { face: "semibold" },
        },
      },
    ),
  );
  const diffs = md.split("\n").filter((l) => l.startsWith("- ") && l.includes("set by"));
  // <strong> is left out: its column in the table gives its face and weight per class.
  assert.deepEqual(diffs, [
    "- `small` font-size `fluid(0.7, 0.8)` over range `card`, set by `roles.stat.fluid`",
    "- `em` face `semibold` (650, family `Display`), set by `roles.stat.faces.semibold`",
  ]);
  assert.include(md, "| bold (750) |");
});

test("typography.md lists the element and mod values each rich preset changes from its base style", () => {
  const md = generateMarkdown(
    cfg(
      { body: body({ mods: { quiet: { color: "silver" } } }) },
      {
        elements: { link: { color: "blue" } },
        mods: { quiet: { color: "gray" } },
        snippets: { hushed: { mods: { quiet: { color: "black" } } } },
        rich: {
          chat: { base: "body-300", elements: { link: { color: "currentColor" } } },
          note: { extends: ["hushed"] },
          plainer: { base: "body-300" },
        },
      },
    ),
  );
  const rich = md.slice(md.indexOf("## Rich text")).split("\n");
  // The base style's own difference, quiet's silver, is listed under its role, not again here.
  assert.deepEqual(
    rich.filter((l) => l.startsWith("Elements and mods") || l.startsWith("- ")),
    [
      "Elements and mods in `type-rich-chat` that differ from its base style, `type-body-300`:",
      "- `link` color `currentColor`, set by `rich.chat`",
      "Elements and mods in `type-rich-note` that differ from its base style, `type-body-300`:",
      "- `type-mod-quiet` color `black`, set by `snippets.hushed`",
    ],
  );
});

test("fluid ranges are checked where they're defined, even when no size uses them", () => {
  const ranged = (fluid: NonNullable<TypesailConfig["fluid"]>) => () =>
    resolveConfig(cfg({ body: body() }, { fluid }));
  assert.throws(ranged({ hero: { from: 60, to: 20 } }), /fluid\.hero: from 60 must be below to 20/);
  assert.throws(ranged({ hero: { from: 40, to: 40 } }), /fluid\.hero: from 40 must be below to 40/);
  assert.throws(
    ranged({ hero: { from: 20, to: 60, unit: "px" as never } }),
    /fluid\.hero: unit "px" must be vw or cqi/,
  );
  // A one-off range is defined in fluid(), so it's checked there.
  assert.throws(
    () =>
      resolveConfig(
        cfg({
          body: {
            style: { fontFamily: "sans" },
            sizes: { 300: { fontSize: fluid(1, 2, { from: 20, to: 60, unit: "vh" as never }) } },
          },
        }),
      ),
    /body-300\.fontSize: fluid range unit "vh" must be vw or cqi/,
  );
});

test("each node kind takes only its own instruction keys", () => {
  const fails =
    (roles: Record<string, unknown>, rest: Record<string, unknown> = {}) =>
    () =>
      resolveConfig(cfg(roles as never, rest as never));
  const snippet = (s: Record<string, unknown>) =>
    fails({ body: body({ extends: ["s"] }) }, { snippets: { s } });
  assert.throws(
    snippet({ sizes: { 300: { fontSize: "1rem" } } }),
    /snippets\.s: "sizes" isn't a snippet key; a snippet takes extends, face, faces, fluid, elements, mods, style/,
  );
  assert.throws(snippet({ offers: ["bold"] }), /snippets\.s: "offers" isn't a snippet key/);
  assert.throws(snippet({ purpose: "x" }), /snippets\.s: "purpose" isn't a snippet key/);
  assert.throws(snippet({ headings: false }), /snippets\.s: "headings" isn't a snippet key/);
  // A snippet nobody extends is checked too.
  assert.throws(
    fails({ body: body() }, { snippets: { unused: { sizes: {} } } }),
    /snippets\.unused: "sizes" isn't a snippet key/,
  );
  assert.throws(
    fails({
      body: body({ sizes: { 300: { offers: ["bold"], style: { fontSize: "1rem" } } } } as never),
    }),
    /roles\.body\.sizes\.300: "offers" isn't a size key; a size takes extends, face, faces, fluid, elements, mods, style, weights/,
  );
  assert.throws(
    fails({ body: body({ plain: true } as never) }),
    /roles\.body: "plain" isn't a role key; a role takes .*, purpose, offers, sizes/,
  );
  assert.throws(
    fails({
      body: body({
        offers: ["bold"],
        sizes: { 300: { style: { fontSize: "1rem" }, weights: { bold: { face: "bold" } } } },
      } as never),
    }),
    /roles\.body\.sizes\.300\.weights\.bold: "face" isn't a weight key; a weight's face is its name/,
  );
  assert.throws(
    fails({ body: body() }, { rich: { chat: { face: "bold" } } }),
    /rich\.chat: "face" isn't a rich preset key; a preset's weight comes from its base style/,
  );
  assert.throws(
    fails({ body: body() }, { rich: { chat: { offers: ["bold"] } } }),
    /rich\.chat: "offers" isn't a rich preset key; a rich preset takes extends, faces, fluid, elements, mods, style, base, headings, blockSpacing, plain, blocks/,
  );
  // blocks belong to rich presets only.
  const blocks = { ul: { listStyleType: "disc" } };
  assert.throws(snippet({ blocks }), /snippets\.s: "blocks" isn't a snippet key/);
  assert.throws(
    fails({ body: body({ blocks } as never) }),
    /roles\.body: "blocks" isn't a role key/,
  );
  assert.throws(
    fails({ body: body({ sizes: { 300: { blocks, style: { fontSize: "1rem" } } } } as never) }),
    /roles\.body\.sizes\.300: "blocks" isn't a size key/,
  );
  // Element and mod values take only extends, face and style.
  assert.throws(
    fails(
      { body: body({ elements: { code: { fluid: "card", style: { color: "red" } } } } as never) },
      { elements: { code: { color: "blue" } } },
    ),
    /roles\.body\.elements\.code: "fluid" isn't an element override key; an element override takes extends, face, style/,
  );
  assert.throws(
    fails({ body: body() }, { mods: { caps: { faces: {}, style: { color: "red" } } } }),
    /mods\.caps: "faces" isn't a mod key/,
  );
});
