import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import example from "../../../example/typography.config.ts";
import { keep, scale, type TypesailConfig } from "../../src/config";
import { generateCss } from "../../src/generate";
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
  "tracking-wide": { letterSpacing: "0.025em" },
};

/**
 * A typesail class as the style object bearbones lowers it to: `type-title-300-bold` is
 * `{ textStyle: "type.title.300-bold" }`, `type-mod-caps` is `{ typeModCaps: "caps" }`.
 */
function pandaStyle(cls: string): object | undefined {
  let m: RegExpExecArray | null;
  if (cls === "type-rich") return { typeRich: "default" };
  if ((m = /^type-rich-(.+)$/.exec(cls))) return { typeRich: m[1] };
  if ((m = /^type-mod-(.+)$/.exec(cls))) {
    return {
      [`typeMod${m[1]!.replace(/(^|-)([a-z])/g, (_, _d, c: string) => c.toUpperCase())}`]: m[1],
    };
  }
  if ((m = /^type-(.+?)-(\d+(?:-[a-z]+)?)$/.exec(cls)))
    return { textStyle: `type.${m[1]}.${m[2]}` };
  if ((m = /^\[&_(\w+)\]:(.+)$/.exec(cls))) {
    const inner = pandaStyle(m[2]!);
    return inner && { [`& ${m[1]}`]: inner };
  }
  return TAILWIND_UTILITIES[cls];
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

/** Builds the config's Panda preset against the page's classes, translated to `css()` calls. */
async function pandaCss(name: string, cfg: TypesailConfig, html: string) {
  const classes = [
    ...new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1]!.split(/\s+/))),
  ];
  const calls = Object.fromEntries(
    classes.flatMap((c, i) => {
      const style = pandaStyle(c);
      return style ? [[`c${i}`, style]] : [];
    }),
  );
  const build = await pandaBuild(`${name}-${test.info().project.name}`, { typesail: cfg, calls });
  const pandaClass = (c: string) => build.classes[`c${classes.indexOf(c)}`] ?? c;
  return {
    css: `${THEME}\n${build.css}`,
    html: html.replace(
      /class="([^"]*)"/g,
      (_, list: string) => `class="${list.split(/\s+/).map(pandaClass).join(" ")}"`,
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
        expect(got === "normal" ? 0 : parseFloat(got), `${id} ${prop}`).toBeCloseTo(want, 0);
      } else expect(got, `${id} ${prop}`).toContain(want);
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
<span id="se" class="type-mod-strong type-mod-em">both</span>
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
        // Mods work in either class order, and don't leak into children with their own style.
        ms1: { fontWeight: "500" },
        ms2: { fontWeight: "500" },
        noleak: { fontWeight: "400" },
        inherit: { fontWeight: "900" },
        me: { fontStyle: "italic" },
        // em leaves weight alone, so strong + em is bold italic.
        se: { fontWeight: "500", fontStyle: "italic" },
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
<p class="type-body-300"><span id="tw1" class="type-mod-caps tracking-wide">x</span><span id="tw2" class="tracking-wide type-mod-caps">x</span></p>
<p class="type-body-300"><span id="ov1" class="type-mod-caps type-mod-wide">x</span><span id="ov2" class="type-mod-wide type-mod-caps">x</span></p>
<span class="type-mod-caps"><span id="reset" class="type-body-300">x</span><b id="capb">x</b></span>
<p id="kp" class="type-bare-300 type-mod-caps">x</p>
<div class="type-plain-300"><code id="pc">x</code><span class="type-body-300"><code id="leak">x</code></span></div>
<div class="type-bare-300"><code id="kc">x</code></div>
<p class="type-body-300"><a id="a1" href="#">x</a><span id="ml" class="type-mod-link">x</span><code id="cc" class="type-mod-caps">x</code></p>
<p class="type-body-300"><b id="bc" class="type-mod-caps">x</b><a id="aw" href="#" class="type-mod-wide">x</a><code id="cw" class="type-mod-wide">x</code></p>
<div class="type-rich-chat" style="color: rgb(9, 9, 9)"><a id="ca" href="#">x</a><span class="type-body-300"><a id="cb" href="#">x</a></span></div>`,
      );
      await expectStyles(page, {
        // scale(0.8) is 80% of the active style, in either class order.
        sm1: { fontSize: 12.8 },
        sm2: { fontSize: 12.8 },
        sm3: { fontSize: 12.8 },
        // …even inside a bigger span: base is the nearest style, not the parent.
        sm4: { fontSize: 12.8 },
        sm5: { fontSize: 12.8 },
        // Per-use mod values.
        cap1: { textTransform: "uppercase", letterSpacing: 2.4 },
        cap2: { textTransform: "uppercase", letterSpacing: 0.8 },
        // Plain Tailwind utilities beat mods, whatever the order.
        tw1: { letterSpacing: 0.4, textTransform: "uppercase" },
        tw2: { letterSpacing: 0.4 },
        // The mod declared later wins where two overlap, whatever the class order.
        ov1: { letterSpacing: 3.2, textTransform: "uppercase", backgroundColor: "rgb(7, 8, 9)" },
        ov2: { letterSpacing: 3.2 },
        // A nested style class resets type properties; unclassed text inherits the mod.
        reset: { textTransform: "none", letterSpacing: 0 },
        capb: { textTransform: "uppercase" },
        // keep: the style's own tracking stays.
        kp: { letterSpacing: 1, textTransform: "uppercase" },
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
