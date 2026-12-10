# typesail

[![npm](https://img.shields.io/npm/v/@klinking/typesail/alpha.svg)](https://www.npmjs.com/package/@klinking/typesail)

typesail is a typography system for Tailwind CSS v4. Without one, every Tailwind project grows its own type: one page sets `text-sm font-medium leading-5`, the next sets `text-[13px] font-semibold`, `<strong>` inside a bold title is no bolder than the title, and the docs site and the app disagree about what a caption is. typesail fixes the structure, and each project sets every value:

- **Style classes** such as `type-body-200` or `type-title-400-bold` set font size, leading, tracking, family and weight together.
- **Elements and mods** make `<strong>`, `<em>`, `<a>`, `<code>` and other inline tags look right inside each style, and `type-mod-*` classes give any element the same look.
- **Rich text presets** style Markdown and CMS output, and stop at boundaries you mark.
- **A lint** for oxlint and ESLint flags raw type utilities, unstyled headings and old class names.

You describe the system once in `typography.config.ts`. `typesail generate` turns it into the CSS, a Markdown reference, a [tailwind-merge](https://github.com/dcastil/tailwind-merge) config and the file the lint reads.

> **Status:** pre-release. Versions are `1.0.0-alpha.N` on the `alpha` tag, and any alpha can break the one before it. Pin an exact version.

It needs Tailwind CSS v4 and Node 24 or later.

## Contents

- [Quick start](#quick-start)
- [The system](#the-system): styles, weights, elements and mods, sizes inside a style, rich text
- [Configuration](#configuration): every key, with suggested names for uses and mods
- [Generated files](#generated-files), errors and warnings
- [tailwind-merge](#tailwind-merge)
- [Lint](#lint)
- [CSS variables](#css-variables)

## Quick start

In a project that already uses Tailwind CSS v4, install typesail as an exact version:

```sh
pnpm add -D --save-exact @klinking/typesail@alpha
```

Write `typography.config.ts` in the project's root. A **use** is a kind of text, such as body text or titles, and each of its **sizes** makes a class. `face` picks a weight by name.

```ts
// typography.config.ts
import { defineConfig } from "@klinking/typesail";

export default defineConfig({
  uses: {
    // type-body-200 and type-body-300, at the regular weight
    body: {
      style: { fontFamily: "var(--font-sans)" },
      sizes: {
        200: { fontSize: "0.875rem", lineHeight: 1.45 },
        300: { fontSize: "1rem", lineHeight: 1.5 },
      },
    },
    // type-title-300 and type-title-400, semibold
    title: {
      face: "semibold",
      style: { fontFamily: "var(--font-sans)", lineHeight: 1.2 },
      sizes: {
        300: { fontSize: "1.5rem" },
        400: { fontSize: "2rem" },
      },
    },
  },
  // <b> and <strong> inside any of those styles: bold, or a step above bolder text
  elements: {
    strong: { face: "bold" },
  },
});
```

Generate the CSS into `src/`:

```sh
pnpm typesail generate --out src
```

This reads `typography.config.ts` from the current directory and writes [four files](#generated-files) into `src/`. Without `--out`, they go next to the config.

Import the CSS in your Tailwind entry file, after Tailwind and before your own theme:

```css
/* src/app.css */
@import "tailwindcss";
@import "./typography.css";

@theme {
  /* your own theme values */
}
```

Then use the classes:

```html
<h1 class="type-title-400">Release notes</h1>
<p class="type-body-200">This release makes <strong>strong text</strong> bolder.</p>
```

The page itself (`html`) gets `type-body-300`'s style, which is why the config defines a `body` use with a `300` size. The `default` key picks another style.

Commit the generated files, and run `typesail generate --out src --check` in CI so they can't fall out of date. Next, turn on the [lint](#lint), and use the [tailwind-merge](#tailwind-merge) config if your project merges classes.

## The system

The names below use the default prefixes (`type`, `mod`, `rich`), which the [`prefix`](#prefixes) key changes.

### Styles

A **style class** is `type-<use>-<step>`, with an optional weight suffix: `type-body-200`, `type-title-400-bold`.

- A **use** is a kind of text, such as body text, titles or labels. Each use has its own sizes.
- A **step** is one of a use's sizes. Steps are whole numbers, by convention `100`, `200`, `300` and so on, which leaves room to add a size between two others.
- A **weight** is one of the names in [Weights and faces](#weights-and-faces).

A style class sets the eight **type properties**: font family, font size, line height, letter spacing, font weight, font variation settings, font style and text transform. It sets all eight every time, so a style class resets any of them that an ancestor set. It doesn't touch color, background or text decoration, so a link color or a mod's color from an outer element still comes through.

Style classes are Tailwind utilities, so they take variants: `md:type-title-400`.

`h1`–`h6` have no global style. Give each heading a style class, or put it inside a [rich text preset](#rich-text). The [lint](#lint) flags headings that have neither.

### Weights and faces

The weight names, lightest first, are `thin`, `xlight`, `light`, `regular`, `medium`, `semibold`, `bold`, `xbold` and `black`. They map to the numbers 100 to 900.

A **face** is how one weight name renders: its font weight, and optionally its own font family and `font-variation-settings`. The config's [`faces`](#faces) key changes any of them, for instance to load `black` from a separate display font.

Each use has a default weight, which its unsuffixed classes use and which doesn't have to be `regular`. A use can offer more weights, and each one makes a class with that weight's name as a suffix: `type-title-400-bold`.

### Elements and mods

Elements and mods style text inside a style: bold, italic, links, inline code. Their values can change with the use, the size and the weight, so `<strong>` can be medium in body text and black in a title.

- An **element** styles HTML tags, and also makes a `type-mod-<name>` class with the same values. The `strong` element styles `<b>` and `<strong>`, and `type-mod-strong` makes any element look like them.
- A **mod** only makes a class, such as `type-mod-caps` or `type-mod-quiet`.

Only the elements and mods your config lists exist. Seven element names are built in and come with default tags:

| Name     | Default tags                                           |
| -------- | ------------------------------------------------------ |
| `strong` | `b`, `strong`                                          |
| `em`     | `i`, `em`                                              |
| `link`   | `a`                                                    |
| `code`   | `code:not(pre *)`, `kbd:not(pre *)`, `samp:not(pre *)` |
| `small`  | `small`                                                |
| `mark`   | `mark`                                                 |
| `u`      | `u`                                                    |

`code:not(pre *)` matches inline code and leaves code inside a `<pre>` block alone. A built-in name brings its default tags and nothing else: you set every value. Any other element name lists its own tags, for things such as `kbd` styled as keys, `del`, `sub` and `sup`, or `abbr`.

Which value wins:

- A plain Tailwind utility beats a mod, with or without a style class on the same element: `type-mod-quiet text-red-600` is red.
- A mod beats the style class on the same element, and the two classes can come in either order: `class="type-label-100 type-mod-caps"`.
- When two mods set the same property, the one that comes later in the config wins: `elements` in the order written, then `mods` in the order written. The order of the classes in `class` never matters.
- A child with its own style class resets the type properties that a mod on its parent set. Color and decoration from the mod still reach the child, as they would from any CSS.

### Sizes inside a style: `base` and `em`

An element's or mod's `fontSize` is CSS, written as is. Two kinds of value behave differently:

- **`base`** is a value typesail exports. It's the font size of the nearest style: the nearest element with a style class or a rich text preset, the element itself included, or else `html`. `scale(0.9)` is short for `calc(base * 0.9)`. If `small` is `scale(0.8)`, a `<small>` inside a `<small>` is still 0.8 times the style's size.
- **`em`** is the parent's font size, as in any CSS. It compounds: if `small` is `0.8em`, a `<small>` inside a `<small>` is 0.8 × 0.8 = 0.64 times the style's size.

Prefer `base` or `scale()`. An `em` size also surprises on the same element as a style class: in `<span class="type-title-400 type-mod-small">`, a `0.8em` mod is 0.8 times the parent's size, not the title's, while `scale(0.8)` is 0.8 times the title's.

### Rich text

A **rich text preset** styles everything inside one element: the text, the inline elements, the headings, and the space and styles of paragraphs, lists and quotes. It's what Tailwind's typography plugin calls "prose". You define presets under the config's [`rich`](#rich-presets) key, and each makes a class:

```html
<article class="type-rich-article">
  <!-- rendered Markdown -->
</article>
```

- The preset named `default` makes the bare `type-rich` class. Any other name makes `type-rich-<name>`.
- The element with the preset class gets the preset's **base style**, one of your style classes. The headings inside get the styles the preset maps them to.
- A preset's **block styles** are CSS it gives to blocks inside it, such as lists and quotes. Its **block spacing** is the space between paragraphs and other blocks.
- Presets sit in `@layer components`, which comes before Tailwind's utilities. So a style class or any other utility on the preset's element, on an element inside it, or applied with a variant such as `[&_h1]:type-title-200`, beats the preset.

`type-rich-none` marks a **boundary**, for a component embedded in rich text. The preset's own rules stop there: its heading styles, its block styles and its block spacing don't apply to the boundary element or anything inside it. Everything that inherits in CSS still comes through from the preset's element: the eight type properties of its base style, inherited properties in its `style` (such as `overflow-wrap`), and its element and mod values, such as a link color. A style class inside the boundary resets the type properties and the element and mod values, but not the inherited `style` properties. The element after the boundary is back inside the preset.

A preset inside another preset takes over below it, and the outer preset's rules stop there as they do at a boundary. The config's [`scoping`](#scoping) key sets how presets stop, and how deep they can nest.

## Configuration

`typography.config.ts` exports `defineConfig({ … })` from `@klinking/typesail`. The [example config](https://github.com/klink-ing/typesail/blob/main/example/typography.config.ts) uses every option, with comments, and the files it generates sit next to it.

This section covers, in order: [nodes](#nodes), the [top-level keys](#top-level-keys), [uses, sizes and weights](#uses-sizes-and-weights), [suggested names](#suggested-names), [faces](#faces), [`<strong>`'s weight](#strongs-weight), [fluid sizes](#fluid-sizes), [`keep`, `base` and `scale`](#keep-base-and-scale), [declaring elements and mods](#declaring-elements-and-mods), [snippets](#snippets-and-extends), [the keys each node takes](#the-keys-each-node-takes), [the resolution order](#resolution-order), [rich presets](#rich-presets), [scoping](#scoping), [prefixes](#prefixes), [Tailwind](#tailwind) and [legacy classes](#legacy-classes).

### Nodes

Uses, sizes, weights, elements, mods, snippets and rich presets are all **nodes**. A node keeps typesail's keys (its **instruction keys**) outside, and CSS inside `style`:

```ts
title: {
  face: "semibold",
  offers: ["bold"],
  style: { lineHeight: 1.25, letterSpacing: "-0.01em" },
  sizes: { … },
}
```

A node with only CSS can leave out `style`: `200: { fontSize: "0.875rem", lineHeight: 1.45 }`. A node can't mix the two forms: one with both instruction keys and bare CSS fails to type-check, and `typesail generate` rejects it.

CSS is camelCase properties typed by csstype, `"--custom"` properties, and nesting keys such as `"&:hover"` or `"&::selection"`. typesail changes camelCase to kebab-case and writes the rest as it is.

### Top-level keys

| Key        | What it sets                                                                 |
| ---------- | ---------------------------------------------------------------------------- |
| `uses`     | The uses and their sizes. Required.                                          |
| `default`  | The style on `html`, as a reference like `"body-300"`. Default `"body-300"`. |
| `faces`    | How each weight name renders, for every style.                               |
| `fluid`    | Named ranges for `fluid()` sizes.                                            |
| `elements` | Elements: their tags, whether they make a class, and their values.           |
| `mods`     | Mods and their values.                                                       |
| `snippets` | Reusable pieces of config, for `extends`.                                    |
| `rich`     | Rich text presets.                                                           |
| `scoping`  | How rich text presets stop at boundaries.                                    |
| `prefix`   | Class and variable prefixes.                                                 |
| `tailwind` | The project's Tailwind entry file, and which theme namespaces to reset.      |
| `legacy`   | Old class names, for the lint.                                               |

Any other top-level key is an error. A **style reference**, as in `default`, is a style class without its `type-` prefix: `"body-300"` or `"title-400-bold"`.

### Uses, sizes and weights

```ts
uses: {
  title: {
    purpose: "Titles of pages, dialogs, cards and sections.",
    extends: ["display"],
    face: "semibold",
    offers: ["bold"],
    style: { lineHeight: 1.25 },
    elements: { strong: { face: "black" } },
    sizes: {
      300: { fontSize: "1.5rem", lineHeight: 1.2 },
      400: {
        style: { fontSize: fluid(2, 3) },
        weights: { bold: { letterSpacing: "-0.03em" } },
      },
    },
  },
}
```

- `purpose` is a line of description for the generated `typography.md`.
- `face` is the use's default weight. Without one, it's `regular`.
- `offers` lists more weights, each with a class of its own. A weight equal to the default isn't made twice.
- `sizes` maps steps to sizes, and a use needs at least one. Every style needs a `fontFamily` and a `fontSize`, from the use, the size or the snippets they extend.
- `weights` under a size adjusts one offered weight at that size, such as tighter tracking when bold. Its key is the name of a weight in `offers`, and it can't set `face`.
- `extends` and `elements` are covered under [snippets](#snippets-and-extends) and [elements and mods](#declaring-elements-and-mods). Uses, sizes and weights take a few more keys, listed in [the keys each node takes](#the-keys-each-node-takes).

Use names are kebab-case, can't end in `-<weight>` (as `body-bold` would), and can't be the `mod` or `rich` prefix words.

### Suggested names

The names are yours. These are the uses the example config defines, as a starting point that keeps projects alike:

| Use         | For                                                                      |
| ----------- | ------------------------------------------------------------------------ |
| `body`      | UI text: controls, lists, table cells. `body-300` is the page's default. |
| `paragraph` | Long-form reading text, with looser leading.                             |
| `title`     | Titles of pages, dialogs, cards and sections.                            |
| `label`     | Small uppercase labels and eyebrows.                                     |
| `code`      | Code blocks and other monospaced text.                                   |
| `stat`      | Big numbers in cards, sized by the card rather than the page.            |

For elements, use the seven built-in names where they fit. The example's own mods are `caps` (uppercase with wider tracking) and `quiet` (a muted color). It also lists the built-in name `mark` under `mods`, which makes a `type-mod-mark` highlight class and leaves the `<mark>` tag to the browser: see [declaring elements and mods](#declaring-elements-and-mods).

### Faces

`face: "semibold"` picks a weight. The face sets `font-weight`, and, when the face says so, `font-family` and `font-variation-settings`. `faces` changes how a weight name renders, at the top level or in any use, size, weight, snippet or rich preset:

```ts
faces: {
  black: { weight: 900, family: "var(--font-display)" }, // loaded from a separate font
  semibold: 650, // a number is short for { weight: 650 }
  medium: { weight: 500, variation: '"GRAD" 50' },
}
```

`variation` is the face's `font-variation-settings`, for a variable font with an axis such as grade (`GRAD`) that should change with the weight. A face with a `variation` and a style that also sets `fontVariationSettings` is an error.

A `fontWeight` in any style is an error: weights always go through `face`.

### `<strong>`'s weight

When the top-level `strong` element (or mod) sets a `face`, typesail picks `<strong>`'s weight in each style:

1. A strong face that the style's own nodes set: the use or the size for the unsuffixed class, or `weights.<name>` for a weight class. It's an error for that face to be lighter than the text.
2. Otherwise the top-level strong face, if it's heavier than the text.
3. Otherwise one step above the text's weight, up to `black`.

So with a top-level strong of `bold`, `<strong>` is bold in a semibold title and xbold in a bold one. Without a top-level strong face, typesail leaves strong's weight to the browser.

### Fluid sizes

`fluid(min, max, range?)` makes a font size that grows with the width of the page or of a container, from `min` to `max` rem:

```ts
fluid: {
  default: { from: 28, to: 80 },           // the page, 28rem to 80rem wide
  card: { from: 16, to: 36, unit: "cqi" }, // the nearest container, 16rem to 36rem wide
},
uses: {
  stat: { fluid: "card", sizes: { 300: { fontSize: fluid(1.5, 2.25) } } },
  title: { sizes: { 500: { fontSize: fluid(2.5, 4.5, { from: 40, to: 90 }) } } },
}
```

A range says where the size grows: it's `min` while the box is `from` rem wide or narrower, `max` from `to` rem wide, and in between it grows in a straight line. `unit` is `vw` for the viewport (the default) or `cqi` for the nearest container, which is an element with `container-type` set. Outside any container, `cqi` falls back to the small viewport size: the viewport with the browser's toolbars shown, as `svw` measures it. Each range needs `from` below `to`.

`fluid()` takes its range from its third argument, a range name or a one-off `{ from, to, unit }`. Without one, it uses the `fluid` key of the nearest node that sets one (the weight, the size, then the use), and then the range named `default`.

A fluid size whose `max` is more than 2.5 times its `min` gets a warning, because the text may then not reach 200% under browser zoom ([WCAG 1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)).

### `keep`, `base` and `scale`

```ts
import { base, defineConfig, fluid, keep, scale } from "@klinking/typesail";
```

- `keep` means "this node leaves the property alone." In an element, the tag gets the browser's own style for that property. In a mod, the element keeps its own value: `mods: { caps: { letterSpacing: keep } }` in a label keeps the label's tracking. `keep` works only in element and mod values.
- `base` and `scale(n)` are the active style's size, for element and mod `fontSize`, as [Sizes inside a style](#sizes-inside-a-style-base-and-em) explains. `base` works inside any CSS value: `` fontSize: `max(${base} * 0.8, 0.75rem)` ``. Neither works in a style's own `fontSize`. (A rich preset's `base` key, below, is something else: the name of its base style.)

Element and mod values travel in CSS variables, so a CSS-wide keyword (`inherit`, `initial`, `unset`, `revert`, `revert-layer`) would apply to the variable rather than to the property. `typesail generate` rejects them and suggests `keep`, and also `currentColor` for `color: "inherit"` or `1em` for `fontSize: "inherit"`.

### Declaring elements and mods

```ts
elements: {
  strong: { face: "bold" },
  em: { face: keep, style: { fontStyle: "italic" } },
  // <code> and <samp> only: <kbd> gets an element of its own below.
  code: {
    tags: ["code:not(pre *)", "samp:not(pre *)"],
    style: { fontFamily: "var(--font-mono)", fontSize: scale(0.9) },
  },
  kbd: {
    tags: ["kbd:not(pre *)"],
    style: { fontFamily: "var(--font-mono)", border: "1px solid", borderRadius: "0.3em" },
  },
  u: { mod: false, style: { textDecorationStyle: "wavy" } },
},
mods: {
  caps: { textTransform: "uppercase", letterSpacing: "0.05em" },
  mark: { backgroundColor: "var(--color-yellow-200)" },
},
```

At the top level:

- `tags` lists CSS selectors, used as written. A built-in name can replace its default tags, as `code` does above. Other element names must list theirs. Two elements whose selectors start with the same HTML tag are an error.
- `mod: false` styles the tags without making a class.
- A `mods` entry only makes a class, and can't take `tags`. A built-in name under `mods` makes only the class: `mods: { mark: { … } }` makes `type-mod-mark` and leaves `<mark>` with the browser's style and Tailwind's base styles.
- Any element or mod can take `face`, which sets its family, weight and variation together.
- Names are kebab-case and can't be in both `elements` and `mods`. `base`, `m` and `x`, and names that start with `m-` or `x-`, are reserved for typesail's [variables](#css-variables).

The top-level node fixes each element's and mod's set of properties. Other nodes (uses, sizes, weights, snippets and presets) change those values or set them to `keep`, and can't add properties. `tags`, `mod` and which names exist are top-level only. To leave a tag to the browser in one context, set its properties to `keep` there. To make one tag look different in one context, give it an element of its own and set that element's values in that context.

An element or mod node that sets nothing is an error, at the top level and everywhere else. So is a type property under a nesting key such as `"&:hover"` in an element or mod that makes a class.

`typesail generate` warns when a style's leading or tracking is a fixed length and some element or mod changes the font size in that style, since the fixed value won't scale with the text. Use a unitless `lineHeight` and `letterSpacing` in `em`.

### Snippets and `extends`

A snippet is a reusable piece of config. A node lists snippets in `extends` to start from them, so several uses can share a font stack or a set of element values:

```ts
snippets: {
  sans: { fontFamily: "var(--font-sans)" },
  tight: { lineHeight: 1.1, letterSpacing: "-0.025em" },
  display: {
    extends: ["sans", "tight"],
    elements: { strong: { face: "black" } },
  },
},
uses: {
  title: { extends: ["display"], … },
},
```

Snippets generate nothing on their own, but `typesail generate` checks each one, even one nothing extends. A snippet can extend other snippets, and a cycle is an error. An element or mod can only extend snippets that set no `elements` or `mods`.

### The keys each node takes

| Node                                                                        | Instruction keys                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Snippet (`snippets.<name>`)                                                 | `extends`, `face`, `faces`, `fluid`, `elements`, `mods`, `style`                          |
| Use (`uses.<name>`)                                                         | a snippet's, plus `purpose`, `offers` and `sizes`                                         |
| Size (`uses.<name>.sizes.<step>`)                                           | a snippet's, plus `weights`                                                               |
| Weight (`….weights.<weight>`)                                               | a snippet's, except `face`                                                                |
| Rich preset (`rich.<name>`)                                                 | a snippet's, except `face`, plus `base`, `headings`, `blockSpacing`, `plain` and `blocks` |
| Element (`elements.<name>`)                                                 | `extends`, `face`, `style`, `tags` and `mod`                                              |
| Mod (`mods.<name>`)                                                         | `extends`, `face` and `style`                                                             |
| An element's or mod's values in another node (`uses.title.elements.strong`) | `extends`, `face` and `style`                                                             |

Any other instruction key is an error, which names the key and the node: `sizes` in a snippet, `offers` on a size, `plain` on a use. The config types reject them too.

### Resolution order

Each style is built from a chain of nodes: the top-level `elements` and `mods`, then the use, then the size, then the weight. Each node starts from the values above it, merges the snippets in its `extends` from left to right, then applies its own keys. Merging adds and overrides properties, and never removes one.

A rich preset starts from its base style's chain and adds its own node. The headings a preset styles keep their own style's chain and take only the preset's element and mod values.

### Rich presets

```ts
rich: {
  default: { headings: { h1: "title-300", h2: "title-200", h3: "title-100" } },
  article: {
    base: "paragraph-300",
    headings: { h1: "title-400", h2: "title-300", h3: "title-200", h4: "title-100" },
    blocks: {
      ul: { listStyle: "disc", paddingInlineStart: "1.5em" },
      ol: { listStyle: "decimal", paddingInlineStart: "1.5em" },
      blockquote: { borderInlineStart: "3px solid currentColor", paddingInlineStart: "1em" },
    },
  },
  chat: {
    base: "body-200",
    blockSpacing: "0.5em",
    style: { overflowWrap: "anywhere" },
    elements: { link: { color: "currentColor" } },
  },
  mail: { base: "body-300", plain: true },
},
```

- `base` is the style reference for the preset's element. Without it, the preset uses the config's `default`.
- `headings` maps `h1`–`h6` to style references. Without it, or with `false`, headings inside the preset get no style of their own.
- `blocks` maps block selectors (`ul`, `ol`, `blockquote`, `dl dt` or any other) to CSS. typesail writes no block values of its own, and Tailwind's base styles remove list bullets and padding, so most presets want at least `ul` and `ol`. Block styles stop at boundaries, as heading styles do. A pseudo-element goes in a nesting key: `ul: { "&::marker": { color: "gray" } }`. A `fluid()` size in a block uses the preset's range. `keep` and an empty block are errors.
- `blockSpacing` is the space above each element that follows a paragraph, list, quote, `pre`, table, figure, `hr` or heading. Default `1em`.
- `plain: true` makes `<b>` and `<i>` the browser's bolder and italic, instead of the strong and em values of the context, for something like an email preview. It needs `strong` or `em` under the top-level `elements`.
- A preset also takes `style` and element and mod values, on top of its base style. It can't set `face`: its weight comes from its base style.

### Scoping

`scoping` sets how presets stop at a `type-rich-none` boundary and at other presets:

- `"compat"`, the default, or `{ mode: "compat", depth }`: plain selectors that work in every browser. They're exact while a preset appears again below a boundary or another preset no more than `depth` times (default 1). `type-rich-article` inside `type-rich-none` inside `type-rich-article` appears again once. Deeper than that, the preset's element still gets its base style, but its headings, block styles and block spacing fall through unstyled.
- `"native"`: CSS `@scope`, exact at any depth. Browsers without `@scope` drop every rule inside it.
- `"off"`: no boundaries, for the smallest CSS. Where two presets nest, the one later in the config wins. The lint doesn't treat `type-rich-none` as a boundary either.

### Prefixes

Every class and variable name follows `prefix`:

| Key    | Default        | Names it changes                                |
| ------ | -------------- | ----------------------------------------------- |
| `type` | `type`         | `type-body-200`                                 |
| `mod`  | `mod`          | `type-mod-strong`                               |
| `rich` | `rich`         | `type-rich`, `type-rich-chat`, `type-rich-none` |
| `var`  | `type`'s value | `--type-base`, `--type-strong-font-weight`      |

`type`, `mod` and `rich` are lowercase letters and digits. Teams that know Tailwind's typography plugin can set `rich` to `prose` and write `type-prose`, `type-prose-chat` and `type-prose-none`. The `mod` and `rich` words can't be use names.

`var` is kebab-case and can't be one of Tailwind's theme namespaces (`color`, `font`, `text`, `font-weight`, `tracking`, `leading`, `tab-size`, `breakpoint`, `container`, `spacing`, `radius`, `shadow`, `inset-shadow`, `drop-shadow`, `text-shadow`, `blur`, `perspective`, `zoom`, `aspect`, `ease`, `animate`), because its variables would replace theme values. That applies to `type` too while `var` is left unset.

### Tailwind

```ts
tailwind: {
  css: "./src/app.css",
  reset: ["text", "leading", "tracking", "fontWeight"],
},
```

`css` is the project's Tailwind entry file, relative to the config. `typesail generate` reads it with the project's own `tailwindcss` to learn which of the project's classes set type properties, such as a custom `font-display`, and records them for the lint. Without it, the lint knows only Tailwind's default theme. `typesail generate` warns when the entry file doesn't import `typography.css`.

`reset` takes any of `text`, `leading`, `tracking`, `fontWeight` and `font`. It writes `@theme { --text-*: initial; … }` into `typography.css`, which removes the utilities that come from those theme scales: `text-sm`, `leading-tight`, `tracking-wide`, `font-bold`, `font-sans`. It can't remove utilities that don't come from the theme: arbitrary values (`text-[13px]`), numbered leading such as `leading-6`, `leading-none`, `italic`, text-transform utilities such as `uppercase`, and decoration utilities such as `underline`. The lint flags those.

The reset works only with the import order from the quick start: `tailwindcss`, then `typography.css`, then your own `@theme`. Theme values you define after the reset survive it. A config value that refers to a variable the reset removes, such as `var(--text-sm)`, is an error: define the value in `:root` instead.

### Legacy classes

Old class names, for a project moving to typesail. The lint's `legacy-class` rule flags them:

```ts
legacy: {
  "heading-xl": "type-title-400 type-mod-caps",
  caption: { message: "use type-label-100, or type-body-100 for sentences" },
},
```

A string is the replacement the lint can fix to automatically. `{ message }` only explains. A legacy name that's a class typesail generates is an error.

## Generated files

```sh
typesail generate [--config <file>] [--out <directory>] [--check]
```

`--config` defaults to `typography.config.ts` in the current directory, and `--out` to the config's directory. It writes four files, all meant to be committed:

- `typography.css`: the CSS. Import it after `tailwindcss`.
- `typography.md`: a reference for people and agents. It lists the global element and mod values first. Then, for each use, it lists the classes with their size, leading, tracking, face and `<strong>` weight, and the element and mod values that differ from the global ones, each with the node or snippet that set it (`uses.title.sizes.400`, `snippets.display`). The rich presets come last.
- `typography.merge.js`: the [tailwind-merge](#tailwind-merge) config.
- `typography.classes.json`: the manifest, which the [lint](#lint) reads. It lists every class typesail makes, and which of the project's Tailwind classes set type properties.

With `--check`, it writes nothing, and exits with an error when any file is missing or out of date. Run it in CI.

### Errors and warnings

`typesail generate` stops at the first mistake in the config, and names where it is (`uses.title.sizes.400`). The mistakes it catches:

- Keys: an unknown top-level key; an instruction key the node doesn't take; a node that mixes instruction keys and bare CSS; a CSS key that isn't camelCase, `--custom` or `&…`. See [nodes](#nodes) and [the keys each node takes](#the-keys-each-node-takes).
- Names: a prefix or name that breaks its rule; a name in both `elements` and `mods`; a reserved name; a rich preset called `none`; an unknown snippet, style reference, element or mod.
- Styles: a use without sizes; a step that isn't a whole number; a style without `fontFamily` or `fontSize`; `fontWeight` anywhere; `keep` in a style; `base` or `scale()` in a style's own `fontSize`; a `face` that isn't a weight name; a weight under `weights` that the use doesn't offer; a strong face lighter than the text.
- Elements and mods: a node that sets nothing; a property outside the top-level set; `tags` or `mod` below the top level or on a mod; an element name that isn't built in and has no `tags`; two elements on the same HTML tag; `face` beside `fontFamily` or `fontVariationSettings`; a type property under a nesting key; a CSS-wide keyword.
- Fluid sizes: a range with `from` not below `to` or an unknown `unit`, even if no size uses it; a `fluid()` with `min` above `max`, or with no range.
- Rich presets: `face`; `plain` without `strong` or `em` elements; `keep` or an empty block in `blocks`; a `scoping.depth` that isn't a whole number.
- Tailwind and legacy: a reference to a variable `tailwind.reset` removes; a `tailwind.css` file that doesn't exist; a legacy name typesail generates.
- Snippets: a cycle; an element or mod extending a snippet that sets elements or mods.

Warnings print and don't stop it: a fixed leading or tracking under an element or mod that resizes text, a fluid size whose `max` is more than 2.5 times its `min`, and a `tailwind.css` that doesn't import `typography.css`.

## tailwind-merge

`typography.merge.js` exports `typesailMerge`, a config for tailwind-merge's `extendTailwindMerge`. Install `tailwind-merge` (v3) to use it:

```ts
import { extendTailwindMerge } from "tailwind-merge";
import { typesailMerge } from "./typography.merge.js";

export const twMerge = extendTailwindMerge(typesailMerge);
```

This changes which classes `twMerge` keeps, not how the CSS cascades:

- Style classes are one group, and a style class removes the font utilities before it: `twMerge("text-sm font-bold type-body-200")` is `type-body-200`.
- Rich presets are one group. Style classes and presets don't remove each other.
- Each mod is a group of its own. A mod removes an earlier Tailwind class when the mod sets everything that class is for: a `caps` mod that sets `textTransform` and `letterSpacing` removes `uppercase` and `tracking-wide`, and leaves `text-red-500`. A mod that sets a shorthand such as `padding` removes the longhands' classes too. Sides follow tailwind-merge: `paddingInline` removes `pl-*` and `pr-*`, while `paddingLeft` leaves `px-*`.
- A mod doesn't remove color modifiers such as `shadow-red-500`, classes that only set a property on the way to something else (`truncate`, `sr-only`), or anything for a nested property such as `"&:hover"`.
- A Tailwind class after a mod stays, and wins in the cascade for its own properties. Mods never remove each other, and style classes never remove mods.

## Lint

`@klinking/typesail/lint` is a plugin for oxlint 1.55 or later and ESLint 9 or later, with flat config. It reads JSX and TSX: oxlint's plugins don't see Vue, Svelte or Astro templates. Every rule reads the manifest, `typography.classes.json`, so each config below sets `settings.typesail.manifest` to its path.

### ESLint

```js
// eslint.config.js
import typesail from "@klinking/typesail/lint";

export default [
  // …the rest of your config
  {
    files: ["src/**/*.jsx"],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    ...typesail.configs.recommended,
    settings: { typesail: { manifest: "./src/typography.classes.json" } },
  },
];
```

`configs.recommended` turns on all three rules as warnings. ESLint reads JSX with the `ecmaFeatures.jsx` option above. For TSX files, use typescript-eslint's parser.

### oxlint

In `oxlint.config.ts`, load the plugin and spread its recommended rules:

```ts
// oxlint.config.ts
import { defineConfig } from "oxlint";
import typesail from "@klinking/typesail/lint";

export default defineConfig({
  jsPlugins: ["@klinking/typesail/lint"],
  settings: { typesail: { manifest: "./src/typography.classes.json" } },
  rules: { ...typesail.configs.recommended.rules },
});
```

`.oxlintrc.json` can't import the plugin's rules, so list them:

```jsonc
// .oxlintrc.json
{
  "jsPlugins": ["@klinking/typesail/lint"],
  "settings": { "typesail": { "manifest": "./src/typography.classes.json" } },
  "rules": {
    "typesail/no-raw-type-utilities": "warn",
    "typesail/heading-needs-style": "warn",
    "typesail/legacy-class": "warn"
  }
}
```

### Settings

```ts
settings: {
  typesail: {
    manifest: "./src/typography.classes.json", // required, relative to where the linter runs
    attributes: ["class", "classlist", "*classname"],
    callees: ["cn", "cx", "clsx", "twMerge", "twJoin", "cva", "tv"],
    variables: ["*class*"],
  },
}
```

The lists show their defaults. Patterns ignore case, and `*` matches any run of characters. A lint config reads one manifest.

The plugin stops with an error when the manifest is missing, or when a different version of typesail wrote it. It warns once when the Tailwind CSS files the manifest was generated from have changed since: run `typesail generate` again.

### Where classes are read

- JSX attributes whose names match `attributes`, and object keys that match it in any object literal, as in `activeProps={{ className: … }}`.
- Arguments to calls whose names match `callees`, including method calls such as `utils.cn(…)`.
- `const`s in the same file that those places refer to, as in `className={SIZES[size]}`, and any `const` whose name matches `variables`, exported or not. A constant is checked whole and reported once, where it's defined. `let`, `var`, function results and imports aren't followed.

Inside those, the lint reads string literals, the fixed text of template literals, both branches of `?:`, the right side of `&&`, both sides of `||` and `??`, array items, object keys used as classes (clsx) and nested objects (cva and tv variants). It skips what it can't compute. A class matches after its variant prefixes and `!` are removed, and each report points at the class itself.

### Rules

**`typesail/no-raw-type-utilities`** flags Tailwind utilities that set a property typesail owns: font size, line height, letter spacing, weight and variation settings, family, font style and text transform. Decoration utilities (`underline`, `decoration-*`, `underline-offset-*`) count too when an element or mod sets a decoration property, as a `link` element usually does. It has no automatic fix, because the right style depends on the text. Its message suggests what to use instead, with your prefix:

```
`text-sm` sets font-size, which typesail owns. Use a `type-*` style such as `type-body-200` instead.
```

When `tailwind.reset` removed the utility, the message adds: "tailwind.reset removed it, so it does nothing here."

The lint knows the project's theme from the manifest, so `text-sm` is a size, `text-red-500` is a color, and a custom `font-display` is a family. It reads arbitrary values as Tailwind does: `text-[13px]` is a size, `text-[13px]/6` a size and a line height, `text-[#333]`, `text-(--brand)` and `text-[0]` are colors, `font-[650]` and `font-(--w)` are weights, and `font-[Inter]` is a family.

The `allow` option takes groups (`size`, `leading`, `tracking`, `weight`, `family`, `style`, `transform`, `decoration`) or exact class names:

```js
"typesail/no-raw-type-utilities": ["warn", { allow: ["transform", "font-mono"] }]
```

**`typesail/heading-needs-style`** flags an `h1`–`h6` without a style class. The class must apply at every width: `md:type-title-400` alone leaves the heading unstyled below `md`. A parent's style class doesn't count. It skips headings whose classes it can't read, headings that spread props, and headings inside an element with a rich preset class in the same file, unless a `type-rich-none` boundary comes between. A heading that is itself the boundary (`<h2 class="type-rich-none">`) is flagged.

**`typesail/legacy-class`** flags the classes in the config's `legacy` map, with or without variant prefixes. A string replacement comes with a fix that keeps the prefixes and `!`: `md:heading-xl!` becomes `md:type-title-400! md:type-mod-caps!`. A class in a string with escape sequences is reported without a fix. A `{ message }` entry only reports.

## CSS variables

typesail's CSS works through custom properties, all named from `prefix.var`. You don't need them to use the classes, but they help when you debug the generated CSS or write CSS beside it:

| Variable                 | Inherits | Set by                                            | Holds                                                                             |
| ------------------------ | -------- | ------------------------------------------------- | --------------------------------------------------------------------------------- |
| `--type-base`            | no       | `html`, style classes, presets and their headings | The style's font size. `base` and `scale()` read it.                              |
| `--type-<name>-<prop>`   | yes      | `:root`, `html`, style classes, presets           | An element's or mod's value in this context, such as `--type-strong-font-weight`. |
| `--type-x-<name>-<prop>` | no       | `type-mod-<name>`                                 | The mod's value, on the element that has the class.                               |
| `--type-m-<prop>`        | no       | the mod reader rule                               | The winning mod's value for a property that style classes read.                   |

A value that's the same in every style is written once, on `:root`. A value that some style, preset or heading changes, or that uses `base`, is written by every style class, by `html` and by every preset, so each style sets its own value instead of inheriting another style's from an ancestor. A nesting key adds its selector to the name: the link's `"&:hover"` text decoration color is `--type-link-hover-text-decoration-color`.

Where the rules sit:

- Element rules, one per element's tags, sit in `@layer base`, after Tailwind's own base styles. Each reads its element's variables, and falls back to the browser's style where a value is `keep`.
- Style classes are Tailwind utilities (`@utility`). A style class reads a `--type-m-<prop>` for each type property, and for any other property that both a style and a mod set, such as `color`. That's how a mod beside a style class wins.
- The **mod reader rule**, `:where([class*="type-mod-"])`, sits in `@layer components`. On an element with a mod class, it picks the winning mod for each property, sets `--type-m-<prop>` for the style class to read, and sets the property itself for elements without a style class.
- Rich presets sit in `@layer components` too.

## License

MIT
