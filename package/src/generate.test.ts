import { assert, test } from "vitest";
import { defineConfig, type UseConfig } from "./config";
import { generateCss, resolveStyles, TypesailError } from "./generate";

const cfg = (uses: Record<string, UseConfig>) => defineConfig({ uses });
const body = (extra: Partial<UseConfig> = {}): UseConfig => ({
  family: "sans",
  sizes: { 300: { size: "1rem" } },
  ...extra,
});
const byClass = (uses: Record<string, UseConfig>) =>
  Object.fromEntries(resolveStyles(cfg(uses)).map((s) => [s.className, s]));

test("unsuffixed class uses the default weight; offers add suffixes, skipping the default", () => {
  const s = byClass({ title: body({ weight: "semibold", offers: ["semibold", "bold"] }) });
  assert.deepEqual(Object.keys(s), ["type-title-300", "type-title-300-bold"]);
  assert.equal(s["type-title-300"]!.face.weight, 600);
});

test("<strong> inside a heavier variant goes one step above the text, never lighter", () => {
  const s = byClass({ body: body({ strong: "medium", offers: ["semibold", "black"] }) });
  assert.equal(s["type-body-300"]!.strongName, "medium");
  assert.equal(s["type-body-300-semibold"]!.strongName, "bold");
  assert.equal(s["type-body-300-black"]!.strongName, "black");
});

test("an explicit strong lighter than its text fails at generate time", () => {
  assert.throws(
    () => resolveStyles(cfg({ body: body({ weight: "bold", strong: "medium" }) })),
    TypesailError,
  );
  assert.throws(
    () =>
      resolveStyles(
        cfg({
          body: {
            family: "sans",
            offers: ["bold"],
            sizes: { 300: { size: "1rem", weights: { bold: { strong: "medium" } } } },
          },
        }),
      ),
    /lighter than the text weight "bold"/,
  );
});

test("family inheritance: size and weight layers override use fields", () => {
  const s = byClass({
    title: body({
      tracking: -0.01,
      offers: ["bold"],
      sizes: { 400: { size: "2rem", tracking: -0.02, weights: { bold: { tracking: -0.03 } } } },
    }),
  });
  assert.equal(s["type-title-400"]!.tracking, "-0.02em");
  assert.equal(s["type-title-400-bold"]!.tracking, "-0.03em");
});

test("faces remap a weight name to another family and number", () => {
  const s = byClass({
    display: body({ strong: "bold", faces: { bold: { weight: 400, family: '"Concourse 6"' } } }),
  });
  assert.deepEqual(s["type-display-300"]!.strong, { weight: 400, family: '"Concourse 6"' });
});

test("fluid sizes become clamp() over vw or cqi", () => {
  const s = byClass({
    hero: {
      family: "sans",
      sizes: { 300: { size: { min: 2, max: 4, from: 20, to: 60, unit: "cqi" } } },
    },
  });
  assert.equal(s["type-hero-300"]!.size, "clamp(2rem, calc(5cqi + 1rem), 4rem)");
});

test("em: false keeps a use upright", () => {
  const css = generateCss(cfg({ body: body(), label: body({ em: false }) }));
  const label = css.slice(css.indexOf("@utility type-label-300"));
  assert.match(label, /--type-em-style: normal;/);
});

test("rich presets: headings can be turned off, and `default` is the bare class", () => {
  const uses = { body: body(), title: body() };
  const css = generateCss(
    defineConfig({
      uses,
      rich: { default: { headings: { h1: "title-300" } }, chat: { headings: false } },
    }),
  );
  assert.match(css, /:where\(\.type-rich\) :where\(h1\):not/);
  assert.notMatch(css, /\.type-rich-chat\) :where\(h1\)/);
});

test("plain presets reset strong/em to browser defaults", () => {
  const css = generateCss(
    defineConfig({ uses: { body: body() }, rich: { mail: { plain: true } } }),
  );
  const mail = css.slice(css.indexOf(".type-rich-mail {"));
  assert.match(mail, /--type-strong-weight: initial;/);
  assert.notMatch(mail.slice(0, mail.indexOf("}")), /--type-strong-weight: \d/);
});

test("prefixes are configurable everywhere, and the mod/rich words are reserved", () => {
  const css = generateCss(
    defineConfig({
      prefix: { type: "ts", mod: "x", rich: "prose" },
      uses: { body: body() },
      rich: { article: {} },
    }),
  );
  assert.match(css, /@utility ts-body-300 \{/);
  assert.match(css, /@utility ts-x-strong \{/);
  assert.match(
    css,
    /:where\(\.ts-prose-article\) :where\(ul\):not\(:where\(\.ts-prose-article :is\(\.ts-prose-none\) \*\)\)/,
  );
  assert.match(css, /font-weight: var\(--ts-strong-weight, bolder\)/);
  assert.notMatch(css, /--type-|\btype-/);
  assert.throws(() => resolveStyles(cfg({ mod: body() })), /reserved by prefix.mod/);
  assert.throws(() => resolveStyles(cfg({ rich: body() })), /reserved by prefix.rich/);
});

test("scoping: compat excludes boundaries and other presets, native uses @scope, off does neither", () => {
  const base = {
    uses: { body: body(), title: body() },
    rich: { prose: { headings: { h1: "title-300" } }, chat: {} },
  } as const;
  const compat = generateCss(defineConfig({ ...base }));
  const native = generateCss(defineConfig({ ...base, scoping: "native" }));
  const off = generateCss(defineConfig({ ...base, scoping: "off" }));
  const O = ":is(.type-rich-none, .type-rich-chat)";
  assert.ok(
    compat.includes(`:where(.type-rich-prose) :where(h1):not(:where(.type-rich-prose ${O} *))`),
  );
  assert.ok(
    compat.includes(
      `:where(.type-rich-prose ${O} .type-rich-prose) :where(h1):not(:where(.type-rich-prose ${O} .type-rich-prose ${O} *))`,
    ),
  );
  const deep = generateCss(defineConfig({ ...base, scoping: { mode: "compat", depth: 3 } }));
  const h1Rule = deep.slice(
    deep.indexOf(":where(.type-rich-prose) :where(h1)"),
    deep.indexOf("{", deep.indexOf(":where(.type-rich-prose) :where(h1)")),
  );
  assert.equal(h1Rule.split(",\n").length, 4);
  assert.notMatch(compat, /@scope/);
  assert.match(native, /@scope \(\.type-rich-prose\) to \(\.type-rich-none, \.type-rich-chat\)/);
  assert.match(off, /\.type-rich-prose :where\(h1\) \{/);
  assert.notMatch(off.slice(off.indexOf("@layer components")), /rich-none|@scope|:not\(/);
});
