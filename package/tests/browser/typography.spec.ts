import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import example from "../../../example/typography.config.ts";
import { keep, scale, type TypesailConfig } from "../../src/config";
import { generateCss } from "../../src/generate";
import { typesailStyles } from "../../src/panda";
import { pandaBuild } from "../panda-build";

const pkg = path.resolve(import.meta.dirname, "../..");

/**
 * Every test runs against both targets, with the same markup and the same expectations:
 * the Panda target has to behave like the Tailwind one, whatever its layers look like.
 */
const TARGETS = ["tailwind", "panda"] as const;
type Target = (typeof TARGETS)[number];

/** Generates CSS for a config, compiles it with Tailwind against the page, and returns it. */
function tailwindCss(name: string, cfg: TypesailConfig, html: string): string {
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
  return readFileSync(path.join(dir, "out.css"), "utf8");
}

/** Tailwind classes the tests use, as Panda style objects. */
const TAILWIND_UTILITIES: Record<string, object> = {
  "tracking-widest": { letterSpacing: "0.1em" },
  "tracking-[0.2em]": { letterSpacing: "0.2em" },
  "font-[700]": { fontWeight: "700" },
};

/**
 * A class as the style object it lowers to: typesail's names come from
 * `typesailStyles`, and `[&_h1]:type-title-200` nests one under a selector.
 */
function pandaStyle(styles: Record<string, object>, cls: string): object | undefined {
  const nested = /^\[&_(\w+)\]:(.+)$/.exec(cls);
  if (nested) {
    const inner = pandaStyle(styles, nested[2]!);
    return inner && { [`& ${nested[1]}`]: inner };
  }
  return styles[cls] ?? TAILWIND_UTILITIES[cls];
}

/** Tailwind's theme values that the configs read, which a Panda project defines itself. */
const THEME = `:root {
  --font-sans: ui-sans-serif, system-ui, sans-serif;
  --font-mono: ui-monospace, monospace;
  --color-red-500: oklch(63.7% 0.237 25.331);
  --color-yellow-200: oklch(94.5% 0.129 101.54);
  --color-yellow-950: oklch(28.6% 0.066 53.813);
  --color-gray-500: oklch(55.1% 0.027 264.364);
  --color-sky-200: oklch(90.1% 0.058 230.902);
}`;

/**
 * Builds the config's Panda preset against the page. Each element's classes become one
 * `css()` call with a style object per class, in the order written, so Panda's merge
 * decides between them as it would in a component.
 */
async function pandaCss(name: string, cfg: TypesailConfig, html: string) {
  const styles = typesailStyles(cfg);
  const lists = [...new Set([...html.matchAll(/class="([^"]*)"/g)].map((m) => m[1]!))];
  const split = (list: string) => {
    const classes = list.split(/\s+/);
    const objects = classes.map((c) => pandaStyle(styles, c));
    return {
      objects: objects.filter((o) => o !== undefined),
      // Classes Panda doesn't know stay in the markup, as they would in a project.
      rest: classes.filter((_, i) => !objects[i]),
    };
  };
  const calls = Object.fromEntries(lists.map((l, i) => [`c${i}`, split(l).objects]));
  const build = await pandaBuild(`${name}-${test.info().project.name}`, { typesail: cfg, calls });
  return {
    css: `${THEME}\n${build.css}`,
    html: html.replace(
      /class="([^"]*)"/g,
      (_, list: string) =>
        `class="${[build.classes[`c${lists.indexOf(list)}`], ...split(list).rest].join(" ")}"`,
    ),
  };
}

/** Builds the config for a target and loads the page with its CSS. */
async function load(page: Page, target: Target, name: string, cfg: TypesailConfig, html: string) {
  const out =
    target === "tailwind"
      ? { css: tailwindCss(name, cfg, html), html }
      : await pandaCss(name, cfg, html);
  await page.setContent(
    `<!doctype html><html><head><style>${out.css}</style></head><body>${out.html}</body></html>`,
  );
}

type Styles = Record<string, Record<string, string | number>>;

/** Compares computed styles; numbers are px and allow rounding differences between engines. */
async function expectStyles(page: Page, expected: Styles) {
  const actual = await page.evaluate((want) => {
    const out: Record<string, Record<string, string>> = {};
    for (const [id, props] of Object.entries(want)) {
      const cs = getComputedStyle(document.getElementById(id)!);
      out[id] = Object.fromEntries(Object.keys(props).map((k) => [k, cs[k as never] as string]));
    }
    return out;
  }, expected);
  for (const [id, props] of Object.entries(expected)) {
    for (const [prop, want] of Object.entries(props)) {
      const got = actual[id]![prop]!;
      if (typeof want === "number") {
        expect.soft(got === "normal" ? 0 : parseFloat(got), `${id} ${prop}`).toBeCloseTo(want, 0);
      } else expect.soft(got, `${id} ${prop}`).toContain(want);
    }
  }
}

for (const target of TARGETS) {
  test.describe(target, () => {
    test("elements, styles and mods (example config)", async ({ page }) => {
      await load(
        page,
        target,
        "elements",
        example,
        `<p id="p1">plain <b id="b1">bold</b> <i id="i1">ital</i> <a id="a1" href="#">link</a> <code id="c1">code</code></p>
<p id="p2" class="type-body-200-semibold">heavy <b id="b2">bold</b></p>
<h2 id="h1" class="type-title-300">Title <b id="b3">bold</b> <i id="i3">it</i></h2>
<p id="lb" class="type-label-100">label <i id="i4">upright</i></p>
<span id="ms1" class="type-mod-strong type-body-300">x</span><span id="ms2" class="type-body-300 type-mod-strong">y</span>
<div class="type-body-300-semibold"><span id="noleak" class="type-body-300">child</span></div>
<div class="type-title-300 type-mod-strong"><span id="inherit">inherits</span></div>
<span id="me" class="type-mod-em">it</span>
<span id="se" class="type-mod-strong type-mod-em">both</span><span id="es" class="type-mod-em type-mod-strong">both</span>
<p id="bse" class="type-body-300 type-mod-strong type-mod-em">x</p><p id="sbe" class="type-mod-strong type-body-300 type-mod-em">x</p>
<p id="le" class="type-label-100 type-mod-em">x</p>
<p class="type-label-100"><span id="lse" class="type-mod-strong type-mod-em">x</span></p>
<span class="type-mod-strong"><span id="deep" class="type-mod-em">x</span><span class="type-body-300"><span id="deepb" class="type-mod-em">x</span></span></span>
<span id="ce" class="type-mod-code type-mod-em">x</span>
<span id="rw1" class="font-[700] type-mod-em">x</span><span id="rw2" class="type-mod-em font-[700]">x</span>
<p id="lr1" class="type-label-100 tracking-[0.2em] type-mod-caps">x</p><p id="lr2" class="type-label-100 type-mod-caps tracking-[0.2em]">x</p>
<div class="type-title-400-bold" id="t4b">t</div>
<pre><code id="pre">block</code></pre>
<p class="type-body-100"><small id="sm">floor</small> <code id="c100">x</code></p>
<div class="type-code-300"><code id="cc">x</code></div>
<h1 id="tc" class="type-title-400 type-mod-caps">caps</h1>
<h1 id="t5" class="type-title-500">hero</h1>
<div style="container-type: inline-size; width: 400px"><p id="st" class="type-stat-400">42</p></div>
<p class="type-body-300"><span id="tsm" class="text-sm">reset</span></p>
<p class="type-body-300"><kbd id="kb">K</kbd> <mark id="mk1">m</mark> <span id="mk2" class="type-mod-mark">m</span> <u id="u1">u</u></p>`,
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
        // Titles take strong from the display snippet: the black face.
        b3: { fontWeight: "900" },
        i3: { fontStyle: "italic" },
        lb: { textTransform: "uppercase" },
        // Labels emphasise with weight instead of italics.
        i4: { fontStyle: "normal", fontWeight: "700" },
        // In Tailwind a mod adjusts the style in either class order. In Panda the later
        // one wins, so a style written after a mod replaces what the mod set.
        ms1: { fontWeight: target === "panda" ? "400" : "500" },
        ms2: { fontWeight: "500" },
        noleak: { fontWeight: "400" },
        inherit: { fontWeight: "900" },
        me: { fontStyle: "italic" },
        // em keeps the weight here, so strong + em is bold italic in either order.
        es: { fontWeight: "500", fontStyle: "italic" },
        se: { fontWeight: "500", fontStyle: "italic" },
        bse: { fontWeight: "500", fontStyle: "italic" },
        // In Panda a style after a mod replaces it, for a keeping mod after the style too.
        sbe: { fontWeight: target === "panda" ? "400" : "500", fontStyle: "italic" },
        // Labels give em a weight, so there it sets one: after a style, after strong.
        le: { fontWeight: "700", fontStyle: "normal" },
        lse: { fontWeight: "700", fontStyle: "normal" },
        // What a mod set stays on its element: a child's em reads its own context.
        deep: { fontWeight: "500", fontStyle: "italic" },
        deepb: { fontWeight: "400", fontStyle: "italic" },
        // em keeps the family too: code stays monospaced.
        ce: { fontFamily: "monospace", fontStyle: "italic" },
        // A plain property isn't a mod: in Panda a mod written after it takes the key,
        // even where the mod keeps the property, and the property is gone.
        rw1: { fontWeight: target === "panda" ? "400" : "700", fontStyle: "italic" },
        rw2: { fontWeight: "700", fontStyle: "italic" },
        lr1: { letterSpacing: target === "panda" ? 0.6 : 2.4 },
        lr2: { letterSpacing: 2.4 },
        // Fluid size at a 1280px viewport, and per-weight tracking.
        t4b: { fontWeight: "700", fontSize: 48, letterSpacing: -1.44 },
        // Code blocks aren't inline code.
        pre: { paddingLeft: 0 },
        // max(base * 0.8, 0.75rem): 12px text doesn't make 9.6px small text.
        sm: { fontSize: 12 },
        // Per-size element values: code in body-100 keeps the text's size.
        c100: { fontSize: 12 },
        // keep: no chip on code inside code text.
        cc: { paddingLeft: 0, backgroundColor: "rgba(0, 0, 0, 0)", fontSize: 16 },
        // Per-size mod values: caps tracks wider on title-400.
        tc: { textTransform: "uppercase", letterSpacing: 5.76 },
        // A one-off fluid range: 2.5–4.5rem over 40–90rem, at an 80rem viewport.
        t5: { fontSize: 65.6 },
        // The card range follows the container: 2–3rem over 16–36rem, in a 25rem box.
        st: { fontSize: 39.2 },
        // tailwind.reset removed text-sm.
        tsm: { fontSize: 16 },
        // A non-built-in element: <kbd>, split out of code's tags.
        kb: { fontSize: 13.6, borderBottomWidth: 2 },
        // mark is class-only: <mark> keeps the browser's look, type-mod-mark gets the values.
        mk1: { backgroundColor: "rgb(255, 255, 0)" },
        mk2: { backgroundColor: "oklch" },
        // u styles its tag with mod: false.
        u1: { textDecorationStyle: "wavy" },
      });
    });

    test("only listed elements and mods are styled", async ({ page }) => {
      await load(
        page,
        target,
        "opt-in",
        {
          elements: {
            link: { color: "currentColor", textDecorationLine: "underline" },
            small: { fontSize: scale(0.8) },
          },
          mods: { strong: { face: "semibold" } },
          uses: {
            body: { style: { fontFamily: "sans-serif" }, sizes: { 300: { fontSize: "16px" } } },
          },
        },
        `<p style="color: rgb(9, 9, 9)"><a id="l" href="#">x</a> <b id="b">x</b> <span id="sb" class="type-mod-strong">x</span> <small id="s">x</small> <code id="c">x</code> <mark id="mk">x</mark></p>`,
      );
      await expectStyles(page, {
        l: { color: "rgb(9, 9, 9)", textDecorationLine: "underline" },
        // strong is class-only: <b> keeps Tailwind's preflight bolder, the class gets semibold.
        b: { fontWeight: "700" },
        sb: { fontWeight: "600" },
        s: { fontSize: 12.8 },
        // Unlisted: Tailwind's preflight and the browser.
        c: { fontSize: 16, fontFamily: "monospace" },
        mk: { backgroundColor: "rgb(255, 255, 0)" },
      });
    });

    /** A config with concrete values, to check each rule's result exactly. */
    const system: TypesailConfig = {
      elements: {
        strong: { face: "bold" },
        code: { backgroundColor: "rgb(1, 2, 3)" },
        link: { color: "rgb(0, 0, 255)" },
        small: { fontSize: scale(0.8) },
      },
      mods: {
        caps: { textTransform: "uppercase", letterSpacing: "0.05em" },
        wide: { letterSpacing: "0.2em", backgroundColor: "rgb(7, 8, 9)" },
        tight: { letterSpacing: "-0.02em" },
      },
      rich: {
        chat: { base: "body-300", headings: false, elements: { link: { color: "currentColor" } } },
      },
      uses: {
        body: {
          style: { fontFamily: "sans-serif" },
          elements: { strong: { face: "medium" } },
          sizes: { 300: { fontSize: "16px", lineHeight: 1.5 } },
        },
        title: {
          style: { fontFamily: "sans-serif" },
          face: "semibold",
          mods: { caps: { letterSpacing: "0.1em" } },
          sizes: { 300: { fontSize: "24px" } },
        },
        plain: {
          style: { fontFamily: "sans-serif" },
          elements: { code: { backgroundColor: "rgb(4, 5, 6)" } },
          sizes: { 300: { fontSize: "20px" } },
        },
        bare: {
          style: { fontFamily: "sans-serif" },
          elements: { code: { backgroundColor: keep } },
          mods: { caps: { letterSpacing: keep } },
          sizes: { 300: { fontSize: "18px", letterSpacing: "1px" } },
        },
      },
    };

    test("mods: sizes, precedence, keep, and no leaks between contexts", async ({ page }) => {
      await load(
        page,
        target,
        "mods",
        system,
        `<p class="type-body-300"><span id="sm1" class="type-mod-small">x</span></p>
<p id="sm2" class="type-body-300 type-mod-small">x</p>
<p id="sm3" class="type-mod-small type-body-300">x</p>
<p class="type-body-300"><span style="font-size: 2em"><small id="sm4">x</small><span id="sm5" class="type-mod-small">x</span></span></p>
<h2 id="cap1" class="type-title-300 type-mod-caps">x</h2>
<p class="type-body-300"><span id="cap2" class="type-mod-caps">x</span></p>
<p class="type-body-300"><span id="tw1" class="type-mod-caps tracking-widest">x</span><span id="tw2" class="tracking-widest type-mod-caps">x</span></p>
<p class="type-body-300"><span id="ov1" class="type-mod-caps type-mod-wide">x</span><span id="ov2" class="type-mod-wide type-mod-caps">x</span></p>
<span class="type-mod-caps"><span id="reset" class="type-body-300">x</span><b id="capb">x</b></span>
<p id="kp" class="type-bare-300 type-mod-caps">x</p>
<p id="kw1" class="type-bare-300 type-mod-wide type-mod-caps">x</p><p id="kw2" class="type-bare-300 type-mod-caps type-mod-wide">x</p>
<p id="kw3" class="type-mod-wide type-bare-300 type-mod-caps">x</p>
<p class="type-bare-300"><span id="kw4" class="type-mod-wide type-mod-caps">x</span></p>
<p id="kw5" class="type-bare-300 type-mod-wide type-mod-tight type-mod-caps">x</p><p id="kw6" class="type-bare-300 type-mod-tight type-mod-wide type-mod-caps">x</p>
<div class="type-plain-300"><code id="pc">x</code><span class="type-body-300"><code id="leak">x</code></span></div>
<div class="type-bare-300"><code id="kc">x</code></div>
<p class="type-body-300"><a id="a1" href="#">x</a><span id="ml" class="type-mod-link">x</span><code id="cc" class="type-mod-caps">x</code></p>
<p class="type-body-300"><b id="bc" class="type-mod-caps">x</b><a id="aw" href="#" class="type-mod-wide">x</a><code id="cw" class="type-mod-wide">x</code></p>
<div class="type-rich-chat" style="color: rgb(9, 9, 9)"><a id="ca" href="#">x</a><span class="type-body-300"><a id="cb" href="#">x</a></span></div>`,
      );
      await expectStyles(page, {
        // scale(0.8) is 80% of the active style. Panda goes by call order: in sm3 the
        // style comes after the mod and sets the size again.
        sm1: { fontSize: 12.8 },
        sm2: { fontSize: 12.8 },
        sm3: { fontSize: target === "panda" ? 16 : 12.8 },
        // …even inside a bigger span: base is the nearest style, not the parent.
        sm4: { fontSize: 12.8 },
        sm5: { fontSize: 12.8 },
        // Per-use mod values.
        cap1: { textTransform: "uppercase", letterSpacing: 2.4 },
        cap2: { textTransform: "uppercase", letterSpacing: 0.8 },
        // Plain Tailwind utilities beat mods, whatever the order. In Panda a mod written
        // after a property replaces it.
        tw1: { letterSpacing: 1.6, textTransform: "uppercase" },
        tw2: { letterSpacing: target === "panda" ? 0.8 : 1.6 },
        // In Tailwind the mod declared later in the config wins where two overlap,
        // whatever the class order. In Panda the one written later does.
        ov1: { letterSpacing: 3.2, textTransform: "uppercase", backgroundColor: "rgb(7, 8, 9)" },
        ov2: { letterSpacing: target === "panda" ? 0.8 : 3.2 },
        // A nested style class resets type properties; unclassed text inherits the mod.
        reset: { textTransform: "none", letterSpacing: 0 },
        capb: { textTransform: "uppercase" },
        // keep: the style's own tracking stays.
        kp: { letterSpacing: 1, textTransform: "uppercase" },
        // …and so does what an earlier mod set, whichever of the two comes first.
        kw1: { letterSpacing: 3.6, textTransform: "uppercase" },
        kw2: { letterSpacing: 3.6, textTransform: "uppercase" },
        // In Panda a style after a mod replaces it: caps keeps the style's tracking.
        kw3: { letterSpacing: target === "panda" ? 1 : 3.6, textTransform: "uppercase" },
        kw4: { letterSpacing: 3.6, textTransform: "uppercase" },
        // Two mods before the keeping one: the mod declared later, on both targets.
        kw5: { letterSpacing: -0.36 },
        kw6: { letterSpacing: -0.36 },
        // Per-context element values, written on every style so they don't leak.
        pc: { backgroundColor: "rgb(4, 5, 6)" },
        leak: { backgroundColor: "rgb(1, 2, 3)" },
        // keep on an element: the browser's own style.
        kc: { backgroundColor: "rgba(0, 0, 0, 0)" },
        a1: { color: "rgb(0, 0, 255)" },
        ml: { color: "rgb(0, 0, 255)" },
        // A mod on an element styled in the base layer keeps the rest of that styling.
        cc: { backgroundColor: "rgb(1, 2, 3)", textTransform: "uppercase" },
        // …on <b> and <a> too. In Panda the element rules and the reader don't share
        // a layer, so these check that the reader still sits above the element rules.
        bc: { fontWeight: "500", textTransform: "uppercase" },
        aw: { color: "rgb(0, 0, 255)", backgroundColor: "rgb(7, 8, 9)", letterSpacing: 3.2 },
        // Where both set a property, the mod wins.
        cw: { backgroundColor: "rgb(7, 8, 9)" },
        // A rich preset's element values, reset by a style inside it.
        ca: { color: "rgb(9, 9, 9)" },
        cb: { color: "rgb(0, 0, 255)" },
      });
    });

    test("rich presets: base, headings, plain, and type-* overrides everywhere", async ({
      page,
    }) => {
      await load(
        page,
        target,
        "rich",
        example,
        `<article class="type-rich-prose"><h1 id="ph1">H1</h1><p>para <b id="pb">b</b></p><ul id="pul"><li>x</li></ul></article>
<article class="type-rich-mail"><p>para <b id="mb">b</b> <i id="mi">i</i></p></article>
<article class="type-rich-prose type-body-100" id="ov"><h1 id="ovh" class="type-title-100">small h1</h1><p id="ovp">p</p></article>
<article class="type-rich-prose [&_h1]:type-title-200"><h1 id="arb">h1</h1></article>
<article class="type-rich"><h1 id="rh1">default preset</h1></article>
<article class="type-rich-chat" id="chat"><p>x</p></article>`,
      );
      await expectStyles(page, {
        ph1: { fontWeight: "600", fontSize: 48 },
        pb: { fontWeight: "600" },
        pul: { listStyleType: "disc" },
        // plain: browser bolder from 400, and italic.
        mb: { fontWeight: "700" },
        mi: { fontStyle: "italic" },
        ov: { fontSize: 12 },
        ovh: { fontSize: 16, fontWeight: "600" },
        ovp: { fontSize: 12 },
        arb: { fontSize: 18 },
        // `default` is the bare type-rich class.
        rh1: { fontSize: 24 },
        chat: { overflowWrap: "anywhere", fontSize: 14 },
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
        await load(page, target, `nest-${name}`, { ...example, scoping }, NESTING);
        await expectStyles(
          page,
          Object.fromEntries(sizes.map((s, i) => [`n${i + 1}`, { fontSize: s }])),
        );
      });
    }

    test("nesting with scoping native", async ({ page, browserName }) => {
      await load(page, target, "nest-native", { ...example, scoping: "native" }, NESTING);
      const supported = await page.evaluate(() => "CSSScopeRule" in window);
      test.skip(!supported, `${browserName} has no @scope`);
      await expectStyles(
        page,
        Object.fromEntries(
          [48, 16, 48, 14, 48, 48, 48].map((s, i) => [`n${i + 1}`, { fontSize: s }]),
        ),
      );
    });
  });
}
