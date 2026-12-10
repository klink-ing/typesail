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

type Rgb = [number, number, number];

/**
 * The share of an element's box, from a screenshot, that is close to each colour.
 * Backgrounds and decorations painted by an ancestor show in no computed style of the
 * element, only on screen.
 */
async function paintedColors<K extends string>(
  page: Page,
  id: string,
  colors: Record<K, Rgb>,
): Promise<Record<K, number>> {
  const clip = (await page.locator(`#${id}`).boundingBox())!;
  const png = await page.screenshot({ clip });
  const want: [string, Rgb][] = Object.entries(colors);
  const shares = await page.evaluate(
    async ({ src, want }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const { data } = ctx.getImageData(0, 0, img.width, img.height);
      const counts = want.map(() => 0);
      for (let i = 0; i < data.length; i += 4) {
        want.forEach(([, [r, g, b]], j) => {
          // Loose, so antialiasing and an engine's colour management still match.
          const d =
            Math.abs(data[i]! - r) + Math.abs(data[i + 1]! - g) + Math.abs(data[i + 2]! - b);
          if (d < 120) counts[j]!++;
        });
      }
      return counts.map((n) => n / (data.length / 4));
    },
    { src: `data:image/png;base64,${png.toString("base64")}`, want },
  );
  return Object.fromEntries(want.map(([k], j) => [k, shares[j]])) as Record<K, number>;
}

/** A mod that sets every type property and paints colour, a background and an underline. */
const loud: TypesailConfig = {
  faces: { black: { weight: 900, family: "serif", variation: '"wght" 900' } },
  mods: {
    loud: {
      face: "black",
      style: {
        fontSize: "30px",
        lineHeight: "40px",
        letterSpacing: "3px",
        fontStyle: "italic",
        textTransform: "uppercase",
        color: "rgb(0, 0, 255)",
        backgroundColor: "rgb(0, 255, 0)",
        textDecorationLine: "underline",
        textDecorationColor: "rgb(255, 0, 0)",
        textDecorationThickness: "4px",
        textUnderlineOffset: "2px",
      },
    },
  },
  roles: {
    body: {
      style: { fontFamily: "monospace" },
      sizes: { 300: { fontSize: "16px", lineHeight: "24px" } },
    },
  },
};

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
        // em leaves weight alone, so strong + em is bold italic.
        es: { fontWeight: "500", fontStyle: "italic" },
        // The other way round, Panda's em comes last and owns the weight, which it keeps
        // here: the surrounding text's, not strong's.
        se: { fontWeight: target === "panda" ? "400" : "500", fontStyle: "italic" },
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
          roles: {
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
      roles: {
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
        // Per-role mod values.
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

    test("a nested style class resets an outer mod's type properties, not its paint", async ({
      page,
    }) => {
      await load(
        page,
        target,
        "mod-paint",
        loud,
        `<p class="type-body-300"><span id="outer" class="type-mod-loud"><span id="nested" class="type-body-300">nested</span></span></p>`,
      );
      await expectStyles(page, {
        outer: {
          fontFamily: "serif",
          fontSize: 30,
          lineHeight: 40,
          letterSpacing: 3,
          fontWeight: "900",
          fontVariationSettings: "wght",
          fontStyle: "italic",
          textTransform: "uppercase",
        },
        // The style class sets every type property again, from its own values.
        nested: {
          fontFamily: "monospace",
          fontSize: 16,
          lineHeight: 24,
          letterSpacing: 0,
          fontWeight: "400",
          fontVariationSettings: "normal",
          fontStyle: "normal",
          textTransform: "none",
          // Inherited properties the style doesn't set come from the mod.
          color: "rgb(0, 0, 255)",
          textUnderlineOffset: "2px",
        },
      });
      // The mod's background and underline are painted on the outer span and show through.
      const painted = await paintedColors(page, "nested", {
        background: [0, 255, 0],
        underline: [255, 0, 0],
        text: [0, 0, 255],
      });
      expect(painted.background, "background behind the nested text").toBeGreaterThan(0.25);
      expect(painted.underline, "underline under the nested text").toBeGreaterThan(0);
      expect(painted.text, "text in the mod's colour").toBeGreaterThan(0);
    });

    test("a plain Tailwind utility beats a mod on an element with a style class", async ({
      page,
    }) => {
      // Panda has no such rule: whatever comes later in a css() call wins. The mods test
      // checks that order.
      test.skip(target === "panda", "Tailwind only");
      // One utility for each property the mod sets.
      const tw = [
        "font-sans",
        "text-[20px]",
        "leading-[30px]",
        "tracking-[5px]",
        "font-light",
        "[font-variation-settings:'wdth'_80]",
        "not-italic",
        "lowercase",
        "text-[rgb(1,2,3)]",
        "bg-[rgb(4,5,6)]",
        "overline",
        "decoration-[rgb(7,8,9)]",
        "decoration-1",
        "underline-offset-8",
      ].join(" ");
      await load(
        page,
        target,
        "tw-over-mod",
        loud,
        `<p><span id="mod" class="type-body-300 type-mod-loud">x</span>
<span id="after" class="type-body-300 type-mod-loud ${tw}">x</span>
<span id="before" class="${tw} type-mod-loud type-body-300">x</span></p>`,
      );
      const utilities = {
        fontFamily: "sans-serif",
        fontSize: 20,
        lineHeight: 30,
        letterSpacing: 5,
        fontWeight: "300",
        fontVariationSettings: "wdth",
        fontStyle: "normal",
        textTransform: "lowercase",
        color: "rgb(1, 2, 3)",
        backgroundColor: "rgb(4, 5, 6)",
        textDecorationLine: "overline",
        textDecorationColor: "rgb(7, 8, 9)",
        textDecorationThickness: 1,
        textUnderlineOffset: 8,
      };
      await expectStyles(page, {
        // The mod beats the style class it shares the element with…
        mod: {
          fontFamily: "serif",
          fontSize: 30,
          lineHeight: 40,
          letterSpacing: 3,
          fontWeight: "900",
          fontVariationSettings: "wght",
          fontStyle: "italic",
          textTransform: "uppercase",
          color: "rgb(0, 0, 255)",
          backgroundColor: "rgb(0, 255, 0)",
          textDecorationLine: "underline",
          textDecorationColor: "rgb(255, 0, 0)",
          textDecorationThickness: 4,
          textUnderlineOffset: 2,
        },
        // …and a plain utility beats both, whatever the class order.
        after: utilities,
        before: utilities,
      });
    });

    test("a face without a family keeps the family of the text around it", async ({ page }) => {
      await load(
        page,
        target,
        "face-family",
        {
          roles: { body: { style: { fontFamily: "serif" }, sizes: { 300: { fontSize: "16px" } } } },
          faces: { black: { weight: 900, family: "fantasy" } },
          elements: {
            strong: { face: "bold" },
            em: { face: "black", style: { fontStyle: "italic" } },
            code: { fontFamily: "monospace" },
          },
        },
        `<p class="type-body-300">text <strong id="s">bold</strong> <em id="e">black</em>
<code><strong id="cs">bold</strong> <span id="cm" class="type-mod-strong">mod</span> <em id="ce">black</em></code>
<span id="ms" class="type-body-300 type-mod-strong">styled</span></p>`,
      );
      await expectStyles(page, {
        s: { fontFamily: "serif", fontWeight: "700" },
        // Bold code stays code, from the tag or the mod class.
        cs: { fontFamily: "monospace", fontWeight: "700" },
        cm: { fontFamily: "monospace", fontWeight: "700" },
        // A face with a family sets it, inside code too.
        e: { fontFamily: "fantasy", fontWeight: "900" },
        ce: { fontFamily: "fantasy", fontWeight: "900" },
        // Beside a style class, the mod takes the style's family.
        ms: { fontFamily: "serif", fontWeight: "700" },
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
        `<article class="type-rich-prose"><h1 id="ph1">H1</h1><p>para <b id="pb">b</b></p><ul id="pul"><li>x</li></ul><ol id="pol"><li>x</li></ol><blockquote id="pq">q</blockquote>
<div class="type-rich-none"><ul id="nul"><li>x</li></ul><blockquote id="nq">q</blockquote></div></article>
<article class="type-rich-mail"><p>para <b id="mb">b</b> <i id="mi">i</i></p></article>
<article class="type-rich-prose type-body-100" id="ov"><h1 id="ovh" class="type-title-100">small h1</h1><p id="ovp">p</p></article>
<article class="type-rich-prose [&_h1]:type-title-200"><h1 id="arb">h1</h1></article>
<article class="type-rich"><h1 id="rh1">default preset</h1></article>
<article class="type-rich-chat" id="chat"><p>x</p></article>`,
      );
      await expectStyles(page, {
        ph1: { fontWeight: "600", fontSize: 48 },
        pb: { fontWeight: "600" },
        // The example's blocks, inside the preset and not past its boundary.
        pul: { listStyleType: "disc", paddingInlineStart: 24 },
        pol: { listStyleType: "decimal", paddingInlineStart: 24 },
        pq: {
          borderInlineStartWidth: 3,
          borderInlineStartStyle: "solid",
          paddingInlineStart: 16,
          opacity: "0.8",
        },
        nul: { listStyleType: "none", paddingInlineStart: 0 },
        nq: { borderInlineStartWidth: 0, paddingInlineStart: 0, opacity: "1" },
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

    /** A preset whose every value differs from the page default's. */
    const bounded = (scoping: "compat" | "native"): TypesailConfig => ({
      scoping,
      faces: { light: { weight: 300, variation: '"wght" 300' } },
      elements: {
        strong: { face: "bold" },
        link: { color: "rgb(0, 0, 255)" },
        code: { fontSize: scale(0.5), backgroundColor: "rgb(1, 2, 3)" },
      },
      mods: { caps: { letterSpacing: "1px" } },
      rich: {
        article: {
          base: "serif-300",
          headings: { h1: "title-500" },
          blockSpacing: "7px",
          blocks: { ul: { listStyle: "square" }, blockquote: { opacity: 0.5 } },
          style: { overflowWrap: "anywhere" },
          elements: {
            strong: { face: "black" },
            link: { color: "rgb(255, 0, 0)" },
            code: { backgroundColor: "rgb(4, 5, 6)" },
          },
          mods: { caps: { letterSpacing: "4px" } },
        },
      },
      roles: {
        body: {
          style: { fontFamily: "monospace" },
          sizes: { 300: { fontSize: "16px", lineHeight: "24px" } },
        },
        serif: {
          face: "light",
          style: {
            fontFamily: "serif",
            fontStyle: "italic",
            textTransform: "uppercase",
            letterSpacing: "2px",
          },
          sizes: { 300: { fontSize: "20px", lineHeight: "40px" } },
        },
        title: { style: { fontFamily: "fantasy" }, sizes: { 500: { fontSize: "50px" } } },
      },
    });

    for (const scoping of ["compat", "native"] as const) {
      test(`past a boundary the preset's rules stop and its container still passes values down (${scoping})`, async ({
        page,
        browserName,
      }) => {
        await load(
          page,
          target,
          `boundary-${scoping}`,
          bounded(scoping),
          `<article class="type-rich-article">
<p>a</p><p id="in-p">b</p><h1 id="in-h">h</h1><ul id="in-ul"><li>x</li></ul><blockquote id="in-q">q</blockquote>
<blockquote id="none" class="type-rich-none">
  <p>a</p>
  <p id="p">b <b id="b">b</b> <a id="a" href="#">a</a> <code id="code">c</code> <span id="caps" class="type-mod-caps">c</span></p>
  <h1 id="h">h</h1><ul id="ul"><li>x</li></ul><blockquote id="q">q</blockquote>
  <p id="s" class="type-body-300">s <b id="sb">b</b> <a id="sa" href="#">a</a> <code id="scode">c</code> <span id="scaps" class="type-mod-caps">c</span></p>
</blockquote>
<p id="after">c</p>
</article>`,
        );
        if (scoping === "native") {
          const supported = await page.evaluate(() => "CSSScopeRule" in window);
          test.skip(!supported, `${browserName} has no @scope`);
        }
        await expectStyles(page, {
          // Inside the preset: block spacing, headings and blocks.
          "in-p": { marginTop: 7 },
          "in-h": { fontSize: 50, fontFamily: "fantasy" },
          "in-ul": { listStyleType: "square" },
          "in-q": { opacity: "0.5" },
          // The boundary element is outside the preset too: no quote style, no spacing above
          // it. The block after it is back inside.
          none: { opacity: "1", marginTop: 0 },
          after: { marginTop: 7 },
          // Past the boundary those rules stop: no spacing, the h1 just inherits, and lists
          // and quotes keep preflight's and the browser's styles.
          p: { marginTop: 0 },
          h: { fontSize: 20, fontFamily: "serif" },
          ul: { listStyleType: "none" },
          q: { opacity: "1" },
        });
        // Panda's preflight gives every <p> its own overflow-wrap, so there the container's
        // can't reach these paragraphs. Tailwind's preflight sets none.
        const wrap = target === "panda" ? "break-word" : "anywhere";
        await expectStyles(page, {
          // What the container sets still inherits past the boundary: every type property of
          // its base style, inherited properties from its `style`…
          p: {
            fontFamily: "serif",
            fontSize: 20,
            lineHeight: 40,
            letterSpacing: 2,
            fontWeight: "300",
            fontVariationSettings: "wght",
            fontStyle: "italic",
            textTransform: "uppercase",
            overflowWrap: wrap,
          },
          // …and its element and mod values, with sizes from its base: 0.5 × 20px.
          b: { fontWeight: "900" },
          a: { color: "rgb(255, 0, 0)" },
          code: { fontSize: 10, backgroundColor: "rgb(4, 5, 6)" },
          caps: { letterSpacing: 4 },
          // A style class inside the boundary resets the type properties and the element and
          // mod values, but not the other inherited properties.
          s: {
            fontFamily: "monospace",
            fontSize: 16,
            lineHeight: 24,
            letterSpacing: 0,
            fontWeight: "400",
            fontVariationSettings: "normal",
            fontStyle: "normal",
            textTransform: "none",
            overflowWrap: wrap,
          },
          sb: { fontWeight: "700" },
          sa: { color: "rgb(0, 0, 255)" },
          scode: { fontSize: 8, backgroundColor: "rgb(1, 2, 3)" },
          scaps: { letterSpacing: 1 },
        });
      });
    }

    /** A heading, a list and a quote: what reaches them shows where a preset stops. */
    const inner = (i: number) =>
      `<h1 id="n${i}">${i}</h1><ul id="u${i}"><li>x</li></ul><blockquote id="q${i}">q</blockquote>`;
    const NESTING = `
<div class="type-rich-prose">${inner(1)}</div>
<div class="type-rich-prose"><div class="type-rich-none">${inner(2)}</div></div>
<div class="type-rich-prose"><div class="type-rich-none"><div class="type-rich-prose">${inner(3)}</div></div></div>
<div class="type-rich-prose"><div class="type-rich-chat">${inner(4)}</div></div>
<div class="type-rich-prose"><div class="type-rich-chat"><div class="type-rich-prose">${inner(5)}</div></div></div>
<div class="type-rich-prose"><div class="type-rich-none"><div class="type-rich-prose"><div class="type-rich-none"><div class="type-rich-prose">${inner(6)}</div></div></div></div></div>
<div class="type-rich-chat"><div class="type-rich-prose">${inner(7)}</div></div>`;

    /** The example, with chat's lists told apart from prose's and no quote style of its own. */
    const nestingConfig = (scoping: NonNullable<TypesailConfig["scoping"]>): TypesailConfig => ({
      ...example,
      scoping,
      rich: {
        ...example.rich,
        chat: { base: "body-200", headings: false, blocks: { ul: { listStyle: "square" } } },
      },
    });

    // What reaches n1–n7. h1 sizes: 48 when prose maps it to title-400, otherwise inherited
    // from the nearest base (prose 16, chat 14). Lists: prose's disc, chat's square, or
    // preflight's none. Quotes: prose's 0.8 opacity, or the browser's 1, since chat sets none.
    const nesting: [
      string,
      NonNullable<TypesailConfig["scoping"]>,
      { sizes: number[]; lists: string[]; quotes: string[] },
    ][] = [
      // Two re-entries fall through unstyled.
      [
        "compat",
        "compat",
        {
          sizes: [48, 16, 48, 14, 48, 16, 48],
          lists: ["disc", "none", "disc", "square", "disc", "none", "disc"],
          quotes: ["0.8", "1", "0.8", "1", "0.8", "1", "0.8"],
        },
      ],
      [
        "compat-depth-2",
        { mode: "compat", depth: 2 },
        {
          sizes: [48, 16, 48, 14, 48, 48, 48],
          lists: ["disc", "none", "disc", "square", "disc", "disc", "disc"],
          quotes: ["0.8", "1", "0.8", "1", "0.8", "0.8", "0.8"],
        },
      ],
      [
        "native",
        "native",
        {
          sizes: [48, 16, 48, 14, 48, 48, 48],
          lists: ["disc", "none", "disc", "square", "disc", "disc", "disc"],
          quotes: ["0.8", "1", "0.8", "1", "0.8", "0.8", "0.8"],
        },
      ],
      // No boundaries; where prose and chat both match, chat comes later in the CSS and wins.
      [
        "off",
        "off",
        {
          sizes: [48, 48, 48, 48, 48, 48, 48],
          lists: ["disc", "disc", "disc", "square", "square", "disc", "square"],
          quotes: ["0.8", "0.8", "0.8", "0.8", "0.8", "0.8", "0.8"],
        },
      ],
    ];

    for (const [name, scoping, { sizes, lists, quotes }] of nesting) {
      test(`nesting with scoping ${name}`, async ({ page, browserName }) => {
        await load(page, target, `nest-${name}`, nestingConfig(scoping), NESTING);
        if (scoping === "native") {
          const supported = await page.evaluate(() => "CSSScopeRule" in window);
          test.skip(!supported, `${browserName} has no @scope`);
        }
        await expectStyles(
          page,
          Object.fromEntries(
            sizes.flatMap((s, i) => [
              [`n${i + 1}`, { fontSize: s }],
              [`u${i + 1}`, { listStyleType: lists[i]! }],
              [`q${i + 1}`, { opacity: quotes[i]! }],
            ]),
          ),
        );
      });
    }
  });
}
