import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import example from "../../../example/typography.config";
import type { TypesailConfig } from "../../src/config";
import { generateCss } from "../../src/generate";

const pkg = path.resolve(import.meta.dirname, "../..");

/** Generates CSS for a config, compiles it with Tailwind against the page, and loads both. */
async function load(page: Page, name: string, cfg: TypesailConfig, html: string) {
  const dir = path.join(pkg, "tests/.tmp", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "typography.css"), generateCss(cfg));
  writeFileSync(path.join(dir, "page.html"), html);
  writeFileSync(
    path.join(dir, "input.css"),
    '@import "tailwindcss";\n@import "./typography.css";\n@source "./page.html";\n',
  );
  execFileSync(
    path.join(pkg, "node_modules/.bin/tailwindcss"),
    ["-i", "input.css", "-o", "out.css"],
    {
      cwd: dir,
      stdio: "pipe",
    },
  );
  const css = readFileSync(path.join(dir, "out.css"), "utf8");
  await page.setContent(
    `<!doctype html><html><head><style>${css}</style></head><body>${html}</body></html>`,
  );
}

type Styles = Record<
  string,
  Partial<
    Record<
      | "fontWeight"
      | "fontStyle"
      | "fontSize"
      | "letterSpacing"
      | "textTransform"
      | "textDecorationLine"
      | "listStyleType"
      | "fontFamily",
      string | number
    >
  >
>;

/** Compares computed styles; numbers are px and allow rounding differences between engines. */
async function expectStyles(page: Page, expected: Styles) {
  const actual = await page.evaluate((ids) => {
    const out: Record<string, Record<string, string>> = {};
    for (const id of ids) {
      const cs = getComputedStyle(document.getElementById(id)!);
      out[id] = Object.fromEntries(
        [
          "fontWeight",
          "fontStyle",
          "fontSize",
          "letterSpacing",
          "textTransform",
          "textDecorationLine",
          "listStyleType",
          "fontFamily",
        ].map((k) => [k, cs[k as never] as string]),
      );
    }
    return out;
  }, Object.keys(expected));
  for (const [id, props] of Object.entries(expected)) {
    for (const [prop, want] of Object.entries(props)) {
      const got = actual[id]![prop]!;
      if (typeof want === "number") expect(parseFloat(got), `${id} ${prop}`).toBeCloseTo(want, 0);
      else expect(got, `${id} ${prop}`).toContain(want);
    }
  }
}

test("inline elements, styles and modifiers", async ({ page }) => {
  await load(
    page,
    "inline",
    example,
    `<p id="p1">plain <b id="b1">bold</b> <i id="i1">ital</i> <a id="a1" href="#">link</a> <code id="c1">code</code></p>
<p id="p2" class="type-body-200-semibold">heavy <b id="b2">bold</b></p>
<h2 id="h1" class="type-title-300">Title <b id="b3">bold</b> <i id="i3">it</i></h2>
<p id="lb" class="type-label-100">label <i id="i4">upright</i></p>
<span id="ms1" class="type-mod-strong type-body-300">x</span><span id="ms2" class="type-body-300 type-mod-strong">y</span>
<div class="type-body-300-semibold"><span id="noleak" class="type-body-300">child</span></div>
<div class="type-title-300 type-mod-strong"><span id="inherit">inherits</span></div>
<span id="me" class="type-mod-em">it</span>
<div class="type-title-400-bold" id="t4b">t</div>`,
  );
  await expectStyles(page, {
    p1: { fontWeight: "400" },
    b1: { fontWeight: "500" },
    i1: { fontStyle: "italic", fontWeight: "400" },
    a1: { textDecorationLine: "underline" },
    c1: { fontSize: 14.4, fontFamily: "monospace" },
    // <strong> never renders lighter than the text around it.
    p2: { fontWeight: "600" },
    b2: { fontWeight: "700" },
    h1: { fontWeight: "600", fontSize: 24, letterSpacing: -0.48 },
    b3: { fontWeight: "700" },
    i3: { fontStyle: "italic" },
    lb: { textTransform: "uppercase" },
    i4: { fontStyle: "normal" },
    // Modifiers work in either class order, and don't leak into children with their own style.
    ms1: { fontWeight: "500" },
    ms2: { fontWeight: "500" },
    noleak: { fontWeight: "400" },
    inherit: { fontWeight: "700" },
    me: { fontStyle: "italic" },
    // Fluid size at a 1280px viewport, and per-weight tracking.
    t4b: { fontWeight: "700", fontSize: 48, letterSpacing: -1.44 },
  });
});

test("rich presets: base, headings, plain, and type-* overrides everywhere", async ({ page }) => {
  await load(
    page,
    "rich",
    example,
    `<article class="type-rich-prose"><h1 id="ph1">H1</h1><p>para <b id="pb">b</b></p><ul id="pul"><li>x</li></ul></article>
<article class="type-rich-mail"><p>para <b id="mb">b</b></p></article>
<article class="type-rich-prose type-body-100" id="ov"><h1 id="ovh" class="type-title-100">small h1</h1><p id="ovp">p</p></article>
<article class="type-rich-prose [&_h1]:type-title-200"><h1 id="arb">h1</h1></article>`,
  );
  await expectStyles(page, {
    ph1: { fontWeight: "600", fontSize: 48 },
    pb: { fontWeight: "600" },
    pul: { listStyleType: "disc" },
    // plain: browser bolder from 400.
    mb: { fontWeight: "700" },
    ov: { fontSize: 12 },
    ovh: { fontSize: 16, fontWeight: "600" },
    ovp: { fontSize: 12 },
    arb: { fontSize: 18 },
  });
});

const NESTING = `
<div class="type-rich-prose"><h1 id="n1">1</h1></div>
<div class="type-rich-prose"><div class="type-rich-none"><h1 id="n2">2</h1><ul id="n2ul"><li>x</li></ul></div></div>
<div class="type-rich-prose"><div class="type-rich-none"><div class="type-rich-prose"><h1 id="n3">3</h1></div></div></div>
<div class="type-rich-prose"><div class="type-rich-chat"><h1 id="n4">4</h1></div></div>
<div class="type-rich-prose"><div class="type-rich-chat"><div class="type-rich-prose"><h1 id="n5">5</h1></div></div></div>
<div class="type-rich-prose"><div class="type-rich-none"><div class="type-rich-prose"><div class="type-rich-none"><div class="type-rich-prose"><h1 id="n6">6</h1></div></div></div></div></div>
<div class="type-rich-chat"><div class="type-rich-prose"><h1 id="n7">7</h1></div></div>`;

// h1 sizes: 48 when prose maps it to title-400, otherwise inherited from the nearest base
// (prose 16, chat 14).
const nesting: [string, NonNullable<TypesailConfig["scoping"]>, number[]][] = [
  ["compat", "compat", [48, 16, 48, 14, 48, 16, 48]], // two re-entries fall through unstyled
  ["compat-depth-2", { mode: "compat", depth: 2 }, [48, 16, 48, 14, 48, 48, 48]],
  ["off", "off", [48, 48, 48, 48, 48, 48, 48]], // no boundaries
];

for (const [name, scoping, sizes] of nesting) {
  test(`nesting with scoping ${name}`, async ({ page }) => {
    await load(page, `nest-${name}`, { ...example, scoping }, NESTING);
    await expectStyles(
      page,
      Object.fromEntries(sizes.map((s, i) => [`n${i + 1}`, { fontSize: s }])),
    );
  });
}

test("nesting with scoping native", async ({ page, browserName }) => {
  await load(page, "nest-native", { ...example, scoping: "native" }, NESTING);
  const supported = await page.evaluate(() => "CSSScopeRule" in window);
  test.skip(!supported, `${browserName} has no @scope`);
  await expectStyles(
    page,
    Object.fromEntries([48, 16, 48, 14, 48, 48, 48].map((s, i) => [`n${i + 1}`, { fontSize: s }])),
  );
});
