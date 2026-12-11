# typesail

[![npm](https://img.shields.io/npm/v/@klinking/typesail/alpha.svg)](https://www.npmjs.com/package/@klinking/typesail)

typesail is a typography system for Tailwind CSS v4 and Panda CSS. Without one, every Tailwind project grows its own type: one page sets `text-sm font-medium leading-5`, the next sets `text-[13px] font-semibold`, `<strong>` gets whatever weight the browser's `bolder` picks, whatever the text around it, and the docs site and the app disagree about what a caption is. typesail sets the structure below, and each project sets every value:

- **Style classes** such as `type-body-200` or `type-title-400-bold` set font size, leading, tracking, family, weight, variation settings, font style and text transform together.
- **Elements and mods** make `<strong>`, `<em>`, `<a>`, `<code>` and other inline tags look right inside each style class, and `type-mod-*` classes apply those looks, or looks of their own such as uppercase labels, to any element.
- **Rich text presets** style Markdown and CMS output, and stop at boundaries you mark around embedded components.
- **A lint** for oxlint and ESLint flags raw type utilities (Tailwind utilities that set the type directly, such as `text-sm`), unstyled headings, and class names a project used before typesail.

You describe the system once in `typography.config.ts`. `typesail generate` turns it into the CSS, a Markdown reference, a [tailwind-merge](https://github.com/dcastil/tailwind-merge) config and the file the lint reads.

For [Panda CSS](https://panda-css.com), `@klinking/typesail/panda` builds a Panda preset from the same `typography.config.ts`. [The Panda target](https://github.com/klink-ing/typesail/blob/main/docs/panda.md) covers its setup and where it behaves differently. Apart from the [configuration](#configuration), which both targets share, this README describes the Tailwind target.

> **Status:** pre-release. Versions are `1.0.0-alpha.N` on the `alpha` tag, and any alpha can break the one before it. Pin an exact version.

The `typesail` command needs Node 24 or later.

## Contents

- [Quick start](#quick-start)
- [Concepts](#concepts): styles, weights, elements and mods, rich text, sizes inside a style
- [Configuration](#configuration): every key, with suggested names for roles, elements and mods
- [Generated files](#generated-files), errors and warnings
- [tailwind-merge](#tailwind-merge)
- [Lint](#lint)
- [CSS variables](#css-variables)
- [Agent skills](#agent-skills)

## Quick start

In a project that uses Tailwind, install typesail as an exact version:

```sh
pnpm add -D --save-exact @klinking/typesail@alpha
```

Write `typography.config.ts` in the project's root. A role is a kind of text, such as body text or titles, and each of its sizes makes a class. `face` picks a weight by name. A role keeps its CSS under `style`, beside typesail's own keys such as `face` and `sizes`, while one with nothing but CSS, like these sizes, can leave `style` out ([nodes](#nodes)).

```ts
// typography.config.ts
import { defineConfig } from "@klinking/typesail";

export default defineConfig({
  roles: {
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
  // <b> and <strong> inside those styles: bold
  elements: {
    strong: { face: "bold" },
  },
});
```

Generate the files into `src/`:

```sh
pnpm typesail generate --out src
```

This reads `typography.config.ts` from the current directory and writes [five files](#generated-files) into `src/`. Run it again after each change to the config; it has no watch mode.

Import `typography.css` in your Tailwind entry file, after Tailwind, so that its styles for `<strong>` and any other tags you declare override Tailwind's **preflight** (its reset of browser styles). The other generated files name every class typesail makes and every Tailwind type utility, so keep Tailwind from scanning them with `@source not` (Tailwind 4.1 or later): otherwise it builds all of those classes, whether your markup uses them or not. Your own `@theme` goes last, which [`tailwind.reset`](#tailwind) needs.

```css
/* src/app.css */
@import "tailwindcss";
@import "./typography.css";
@source not "./typography.classes.json";
@source not "./typography.md";
@source not "./typography.merge.js";
@source not "./typography.merge.d.ts";

@theme {
  /* your own theme values */
}
```

Then use the classes:

```html
<h1 class="type-title-400">Getting started</h1>
<p class="type-body-200">Run the installer, then <strong>restart</strong> the app.</p>
```

The page itself (`html`) gets `type-body-300`'s style, which is why the config defines a `body` role with a `300` size. The [`default`](#top-level-keys) key picks another.

Commit the generated files, and run `pnpm typesail generate --out src --check` in CI so they can't fall out of date. Next, turn on the [lint](#lint), and add `tailwind: { css: "./src/app.css" }` to the config ([Tailwind](#tailwind)), so the lint also knows the type utilities your theme adds, such as `font-display` from a `--font-display` theme variable. If your project merges classes, use the [tailwind-merge](#tailwind-merge) config.

## Concepts

The names below use the default prefixes (`type`, `mod`, `rich`), which the [`prefix`](#prefixes) key changes.

### Styles

A **style class** (a **style** for short) is `type-<role>-<step>`, with an optional weight suffix: `type-body-200`, `type-title-400-bold`.

- A **role** is a kind of text, such as body text, titles or labels.
- A **step** is one of a role's sizes, named by a number: by convention `100`, `200`, `300` and so on, which leaves room to add a size between two others.
- A **weight** is one of the names in [Weights and faces](#weights-and-faces).

A style class sets the eight **type properties**: font family, font size, line height, letter spacing, font weight, font variation settings, font style and text transform. It sets all eight every time, so a style class resets any of them that an ancestor set. Font family and font size are required and the weight comes from the [face](#weights-and-faces); any other type property the style's config leaves out gets the CSS default, `normal`, or `none` for text transform. A style class also sets the values of the [elements and mods](#elements-and-mods) for its style, so `<strong>` and links inside it take that style's values, not an ancestor's. It sets color, background, text decoration and other properties only when its config says to, so otherwise a color set on an outer element still comes through.

Style classes are Tailwind utilities, so they take variants: `md:type-title-400`. Like any Tailwind utility, a style class reaches the CSS only when Tailwind finds it in your source files. Classes that appear only in content Tailwind doesn't scan, such as CMS output, or that you build from parts, such as `` `type-body-${size}` ``, need listing with `@source inline(…)` (Tailwind 4.1 or later): `@source inline("type-body-{200,300}");`.

`h1`–`h6` have no style of their own: they inherit the text around them. Give each heading a style class, or put it inside a [rich text preset](#rich-text) that maps headings to styles. The [lint](#rules) flags a heading without a style class unless it's inside a preset in the same file.

### Weights and faces

The weight names, lightest first, are `thin`, `xlight`, `light`, `regular`, `medium`, `semibold`, `bold`, `xbold` and `black`. They map to the numbers 100 to 900.

A **face** is a weight name together with how it renders: its font weight, and optionally its own font family and `font-variation-settings`. The `face` key picks one by name, as in `face: "semibold"`, and the config's [`faces`](#faces) key changes how a name renders, for instance to load `black` from a separate display font.

Each role has a default weight, which its unsuffixed classes use (a size can set its own). A role can offer more weights, and each one makes a **weight class** with that weight's name as a suffix: `type-title-400-bold`.

### Elements and mods

Elements and mods style text inside a style: bold, italic, links, inline code. Their values can change with the role, the size and the weight, so `<strong>` can be medium in body text and black in a title.

- An **element** (a typesail element, as opposed to an HTML element on the page) styles HTML tags. Unless it sets `mod: false`, it also makes a `type-mod-<name>` class with the same values. The `strong` element styles `<b>` and `<strong>`, and `type-mod-strong` makes any element look like them.
- A **mod** only makes a class, such as `type-mod-caps` for uppercase text with wider tracking.

Both kinds of `type-mod-*` class, an element's and a mod's, are **mod classes**, and they work alike. They're Tailwind utilities too, so they take variants (`md:type-mod-caps`) and reach the CSS the same way as style classes.

Only the elements and mods your config declares exist. Seven element names are built in, which means that when you declare one, it comes with default tags:

| Name     | Default tags                                           |
| -------- | ------------------------------------------------------ |
| `strong` | `b`, `strong`                                          |
| `em`     | `i`, `em`                                              |
| `link`   | `a`                                                    |
| `code`   | `code:not(pre *)`, `kbd:not(pre *)`, `samp:not(pre *)` |
| `small`  | `small`                                                |
| `mark`   | `mark`                                                 |
| `u`      | `u`                                                    |

`code:not(pre *)` matches inline code and leaves code inside a `<pre>` block alone. A built-in name brings its default tags and nothing else: you set every value. Other names [list their own tags](#declaring-elements-and-mods), for things such as `del`, `sub` and `sup`, `abbr`, or `kbd` styled as keys, which needs `code` to list its tags without `kbd`, since two elements' selectors can't start with the same tag.

Which value wins, whatever the order of the classes in `class`:

- Tailwind's own utilities beat a style class or a mod class on the same element, for the properties they set, because Tailwind writes them after style classes, and mod classes take effect in an earlier layer: `type-body-200 text-sm` has `text-sm`'s size, and `type-mod-caps tracking-tight` has tight tracking.
- A style class or a mod class on a tag beats the element's values for that tag: `<strong class="type-body-200">` has body text's weight.
- A mod class beats the style class on the same element, because the style class reads the mod's values ([how](#css-variables)): in `class="type-label-100 type-mod-caps"`, the mod's tracking wins.
- When two mod classes set the same property, the one whose element or mod comes later in the config wins: `elements` in the order written, then `mods` in the order written.

### Rich text

A **rich text preset** styles everything inside one element: the text, the inline elements, the headings, and the space and styles of paragraphs, lists and quotes. It's what Tailwind's typography plugin calls "prose". You define presets under the config's [`rich`](#rich-presets) key, and each makes a class:

```html
<article class="type-rich-article">
  <!-- rendered Markdown -->
</article>
```

- The preset named `default` makes the bare `type-rich` class. Any other name makes `type-rich-<name>`.
- The element with the preset class gets the preset's **base style**, one of your style classes. The headings inside get the styles the preset maps them to.
- A preset's **block rules** are CSS it gives to blocks inside it, such as lists and quotes. Its **block spacing** is the space above each element that follows a paragraph or another block [listed in the `blockSpacing` entry](#rich-presets).
- Presets are plain CSS in `@layer components`, which comes before Tailwind's utilities, so preset classes take no variants. A style class or any other Tailwind utility on the preset's element, on an element inside it, or applied from the preset's element with a variant such as `[&_h1]:type-title-200` or `[&_pre]:type-code-200`, beats the preset. A mod class on a block the preset styles doesn't beat the block's CSS where both set a property.

`type-rich-none` marks a **boundary**, for a component embedded in rich text. The preset's own rules stop there: its heading styles, its block rules and its block spacing don't apply to the boundary element or anything inside it, so give the boundary element its own margin if it needs space above it. What inherits in CSS still comes through from the preset's element: the eight type properties of its base style, inherited CSS the preset sets itself (such as `overflow-wrap`), and its element and mod values, such as a link color. A style class inside the boundary replaces the type properties and the element and mod values with its own, as it does anywhere, and leaves the preset's other inherited CSS.

A preset inside another preset takes over below it, and the outer preset's rules stop there as they do at a boundary. The config's [`scoping`](#scoping) key sets how presets stop, and, in its default mode, how many times a preset can appear again inside itself.

### Sizes inside a style: `base` and `em`

The **nearest style** of an HTML element is the style of the closest element, itself included, that has a style class or a preset class, or that is a heading a preset styles. Without one, it's `html`'s style.

The `fontSize` of a typesail element or mod is CSS, written as is. Two kinds of value behave differently:

- **`base`** is a value the package exports. It's the nearest style's font size. `scale(0.9)` is short for `calc(base * 0.9)`. If `small` is `scale(0.8)`, a `<small>` inside a `<small>` is 0.8 times the style's size, the same as a single `<small>`.
- **`em`** is the parent's font size, as in any CSS. It compounds: if `small` is `0.8em`, a `<small>` inside a `<small>` is 0.8 × 0.8 = 0.64 times the style's size.

Prefer `base` or `scale()`. An `em` size also surprises on the same element as a style class: in `<span class="type-title-400 type-mod-small">`, a `0.8em` mod is 0.8 times the parent's size, not the title's, while `scale(0.8)` is 0.8 times the title's.

## Configuration

`typography.config.ts` default-exports `defineConfig({ … })`, imported from `@klinking/typesail`. The [example config](https://github.com/klink-ing/typesail/blob/main/example/typography.config.ts) uses every option, with comments, and the files it generates sit next to it. The helpers the examples below use come from the same import:

```ts
import { base, defineConfig, fluid, keep, scale } from "@klinking/typesail";
```

The sections below start with nodes, the shape every part of the config shares, then cover the keys and the rules that span them. Their examples are fragments, and refer to roles and elements declared elsewhere in the same config.

### Nodes

Roles, sizes, weights, elements, mods, rich presets and [snippets](#snippets-and-extends) (reusable pieces of config) are all **nodes**. A node keeps typesail's own keys (its **instruction keys**) outside `style`, and CSS inside it:

```ts
title: {
  face: "semibold",
  style: { lineHeight: 1.25, letterSpacing: "-0.01em" },
  sizes: { … },
}
```

A node with only CSS can leave out `style`: `200: { fontSize: "0.875rem", lineHeight: 1.45 }`. A node can't mix the two forms: one with both instruction keys and bare CSS fails to type-check, and `typesail generate` rejects it.

CSS is camelCase properties, typed by csstype (the TypeScript types for CSS), `"--custom"` properties, and nesting keys such as `"&:hover"` or `"&::selection"`, whose values apply to that selector. typesail writes property names in kebab-case and values as they are. Any other key in CSS is an error.

### Top-level keys

A **style reference** is a style class without its prefix (`type-` by default), such as `"body-300"` or `"title-400-bold"`. Several keys take one.

| Key        | What it sets                                                                            |
| ---------- | --------------------------------------------------------------------------------------- |
| `roles`    | The roles and their sizes. Required.                                                    |
| `default`  | The style on `html`, as a style reference. Default `"body-300"`, which must then exist. |
| `faces`    | How each weight name renders, for every style.                                          |
| `fluid`    | Named ranges for `fluid()` sizes.                                                       |
| `elements` | Elements: their tags, whether they make a class, and their values.                      |
| `mods`     | Mods and their values.                                                                  |
| `snippets` | Reusable pieces of config, for `extends`.                                               |
| `rich`     | Rich text presets.                                                                      |
| `scoping`  | How rich text presets stop at boundaries and at nested presets.                         |
| `prefix`   | Class and variable prefixes.                                                            |
| `tailwind` | The project's Tailwind entry file, and which theme namespaces to reset.                 |
| `legacy`   | Class names a project used before typesail, for the lint.                               |

Any other top-level key is an error.

### Roles, sizes and weights

```ts
roles: {
  title: {
    purpose: "Titles of pages, dialogs, cards and sections.",
    face: "semibold",
    offers: ["bold"],
    style: { fontFamily: "var(--font-sans)", lineHeight: 1.25 },
    sizes: {
      300: { fontSize: "1.5rem", lineHeight: 1.2 },
      400: {
        style: { fontSize: "2rem" },
        weights: { bold: { letterSpacing: "-0.03em" } },
      },
    },
  },
}
```

- `purpose` is a line of description for the generated `typography.md`.
- `face` is the default weight of the role's classes, or of one size's classes when that size sets it. Without one, it's `regular`.
- `offers` lists more weights, each with a class of its own. A weight equal to the default makes no class of its own: a size that sets `face: "bold"` makes no `-bold` class.
- `sizes` maps steps to sizes, and a role needs at least one. Steps are positive whole numbers. Every style class needs a `fontFamily` and a `fontSize`, from its role, size or weight or the snippets they extend; a face's `family` also counts.
- `weights` under a size adjusts one offered weight at that size, such as tighter tracking when bold. Its key is the name of a weight in `offers`, and it can't set `face`. To share an adjustment across sizes, put it in a snippet and `extends` it.
- Roles, sizes and weights also take `extends` ([snippets](#snippets-and-extends)), `elements` and `mods` ([their values in this style](#declaring-elements-and-mods)), `faces` ([faces](#faces)) and `fluid` ([fluid sizes](#fluid-sizes)). [The keys each node takes](#the-keys-each-node-takes) has the full list.

Role names are kebab-case, can't end in `-<weight>` (as `body-bold` would), and can't be the [prefix](#prefixes) words for mods and rich presets (`mod` and `rich` by default).

### Suggested names

The names are yours. These are the roles the example config defines, as a starting point that keeps projects alike:

| Role        | For                                                           |
| ----------- | ------------------------------------------------------------- |
| `body`      | UI text: controls, lists, table cells.                        |
| `paragraph` | Long-form reading text, with looser leading.                  |
| `title`     | Titles of pages, dialogs, cards and sections.                 |
| `label`     | Small uppercase labels and eyebrows.                          |
| `code`      | Code blocks and other monospaced text.                        |
| `stat`      | Big numbers in cards, sized by the card rather than the page. |

For elements, use the seven built-in names where they fit. A role and an element can share a name, as `code` does in the example. The example declares three mods: `caps` (uppercase with wider tracking), `quiet` (a muted color) and `mark`, a `type-mod-mark` highlight class that doesn't style the `<mark>` tag ([how](#declaring-elements-and-mods)).

### Faces

`face` must be one of the nine weight names, or [`keep`](#keep-base-and-scale) in an element or mod. `faces` changes how a weight name renders, at the top level or in any role, size, weight, snippet or rich preset:

```ts
faces: {
  black: { weight: 900, family: "var(--font-display)" }, // loaded from a separate font
  semibold: 650, // a number is short for { weight: 650 }
  medium: { weight: 500, variation: '"GRAD" 50' },
}
```

A face's `family` replaces the style's `fontFamily` in that weight. `variation` is the face's `font-variation-settings`, for a variable font with an axis such as grade (`GRAD`) that should change with the weight. A face with a `variation` and a style that also sets `fontVariationSettings` is an error.

A `fontWeight` in any node is an error: weights always go through `face`. A rich preset's `blocks` are plain CSS, not nodes, and can set it.

### `<strong>`'s weight

When the top-level `strong` sets a `face`, which there must be a weight name, typesail picks `<strong>`'s weight in each style, or `type-mod-strong`'s when `strong` is declared under `mods`. A node can set strong's `face` only when the top-level `strong` does. The **strong face** is the face that strong's `face` key picks, and typesail looks for one in this order:

1. A strong face that the style's own nodes set. For an unsuffixed class, that's the role or the size. For a weight class it's only `weights.<name>`: a role's or size's strong face doesn't reach the role's weight classes, the one exception to the [resolution order](#resolution-order). For a rich preset, its own strong face comes before its base style's. It's an error for that face to be lighter than the style's own weight.
2. Otherwise the top-level strong face, if it's heavier than the style's weight.
3. Otherwise the next weight above the style's, up to `black`.

So with a top-level strong of `bold`, `<strong>` is bold in a semibold title and xbold in a bold one. Without a top-level strong face, typesail leaves strong's weight to the browser.

### Fluid sizes

`fluid(min, max, range?)` makes a font size that grows with the width of the viewport or of a container, from `min` to `max` rem:

```ts
fluid: {
  default: { from: 28, to: 80 },           // the viewport, 28rem to 80rem wide
  card: { from: 16, to: 36, unit: "cqi" }, // the nearest container, 16rem to 36rem wide
},
roles: {
  stat: { fluid: "card", sizes: { 300: { fontSize: fluid(1.5, 2.25) } } },
  title: { sizes: { 500: { fontSize: fluid(2.5, 4.5, { from: 40, to: 90 }) } } },
}
```

A range says where the size grows: it's `min` while the viewport or container is `from` rem wide or narrower, `max` from `to` rem wide, and in between it grows in a straight line. `unit` is `vw` for the viewport (the default) or `cqi` for the nearest container, which is an element with `container-type` set. Outside any container, `cqi` falls back to the small viewport size: the viewport with the browser's toolbars shown, as `svw` measures it. Each range needs `from` below `to`, and any other `unit` is an error. `typesail generate` checks every range, even one no size uses.

`fluid()` takes its range from its third argument, a range name or a one-off `{ from, to, unit }`. Without one, it uses the `fluid` key of the nearest node that sets one (the weight, the size, then the role, each with the snippets it extends), and then the range named `default`. A node's `fluid` key names a range. A `fluid()` that finds no range is an error, and so is one with `min` above `max`. In an element's or mod's values, `fluid()` uses the style's range, and in a rich preset's `blocks`, the preset's `fluid` key or else its base style's range.

A fluid size whose `max` is more than 2.5 times its `min` gets a warning, because the text may then not reach 200% under browser zoom ([WCAG 1.4.4](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)).

### `keep`, `base` and `scale`

- `keep` makes a node not set a property. At the top level, it declares a property without setting it, so that other nodes can set it: `em: { face: keep }` lets a role give `<em>` a face. In an element's values, the tag then gets the browser's own style for that property, as if neither typesail nor preflight had styled it. `face: keep` does that for the weight, family and variation together. In a mod's values, the element keeps the value it would have without the mod: `mods: { caps: { letterSpacing: keep } }` in the `label` role keeps the label's tracking. `keep` anywhere else is an error.
- `base` is the nearest style's font size and `scale(n)` is n times it, as [Sizes inside a style](#sizes-inside-a-style-base-and-em) explains. They work in any element or mod value, such as a `padding`, and `base` can sit inside a larger expression: `` fontSize: `max(${base} * 0.8, 0.75rem)` ``. Either one in a style's own `fontSize` is an error. (A rich preset's `base` key, below, is unrelated: it names the preset's base style.)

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

- `tags` lists CSS selectors, used as written, so a selector can narrow its tag, as `code:not(pre *)` does. A built-in name can replace its default tags, as `code` does above, and any other name must list its own. Two elements whose selectors start with the same HTML tag are an error.
- `mod: false` styles the tags without making a class.
- A `mods` entry only makes a class, and can't take `tags`. A built-in name under `mods` makes only the class: `mods: { mark: { … } }` makes `type-mod-mark` and leaves `<mark>` with the browser's style and preflight.
- Any element or mod can take `face`, which sets its weight and variation together, and its family when the face has one. A face without a family leaves the family to the text around it, so a `<strong>` inside `<code>` keeps the code font. An element or mod with `face` can't also set `fontFamily` or `fontVariationSettings`.
- Names are kebab-case and can't be in both `elements` and `mods`. `base`, `m` and `x`, and names that start with `base-`, `m-` or `x-`, are reserved for typesail's [variables](#css-variables). `base-` is for the Panda target's `--type-base-<property>`.

The top-level node fixes each element's and mod's set of properties. Other nodes (roles, sizes, weights, snippets and presets) change those values or set them to `keep`, and setting a property the top level doesn't set is an error. `tags`, `mod` and which names exist are top-level only. To leave a tag to the browser in one role, size or preset, set its properties to `keep` there. To make one of an element's tags look different from its others in one role, size or preset, declare a separate element for that tag (taking it out of the first element's tags) and set that element's values there.

An element or mod node that sets nothing is an error, at the top level and everywhere else. So is a type property under a nesting key such as `"&:hover"` in an element or mod that makes a class; an element with `mod: false` can set one.

`typesail generate` warns when a style's leading or tracking is a fixed length and some element or mod changes the font size in that style, since the fixed value won't scale with the text. Use a unitless `lineHeight` and `letterSpacing` in `em`.

### Snippets and `extends`

A **snippet** is a reusable piece of config. A node lists snippets in `extends` to start from them, so several roles can share a font stack or a set of element values:

```ts
snippets: {
  sans: { fontFamily: "var(--font-sans)" },
  tight: { lineHeight: 1.1, letterSpacing: "-0.025em" },
  display: {
    extends: ["sans", "tight"],
    elements: { strong: { face: "black" } },
  },
},
roles: {
  title: { extends: ["display"], … },
},
```

Snippets generate nothing on their own, but `typesail generate` checks each one, even one nothing extends. A snippet can extend other snippets, and a cycle is an error. An element or mod can only extend snippets that set no `elements` or `mods`.

### The keys each node takes

| Node                                                                         | Instruction keys                                                                          |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Snippet (`snippets.<name>`)                                                  | `extends`, `face`, `faces`, `fluid`, `elements`, `mods`, `style`                          |
| Role (`roles.<name>`)                                                        | a snippet's, plus `purpose`, `offers` and `sizes`                                         |
| Size (`roles.<name>.sizes.<step>`)                                           | a snippet's, plus `weights`                                                               |
| Weight (`….weights.<weight>`)                                                | a snippet's, except `face`                                                                |
| Rich preset (`rich.<name>`)                                                  | a snippet's, except `face`, plus `base`, `headings`, `blockSpacing`, `plain` and `blocks` |
| Element (`elements.<name>`)                                                  | `extends`, `face`, `style`, `tags` and `mod`                                              |
| Mod (`mods.<name>`)                                                          | `extends`, `face` and `style`                                                             |
| An element's or mod's values in another node (`roles.title.elements.strong`) | `extends`, `face` and `style`                                                             |

Any other instruction key is an error, which names the key and the node: `sizes` in a snippet, `offers` on a size, `plain` on a role. The config types reject them too.

### Resolution order

Each style is built from a chain of nodes: the top-level `faces`, `elements` and `mods`, then the role, then the size, then the weight. Each node starts from the values above it, merges the snippets in its `extends` from left to right, then applies its own keys. Merging adds and overrides properties, and never removes one. `<strong>`'s weight in weight classes is the [one exception](#strongs-weight).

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

Preset names are kebab-case, and `none` is taken by the boundary class.

- `base` is the style reference for the preset's element. Without it, the preset uses the config's `default`.
- `headings` maps `h1`–`h6` to style references. Without it, or with `false`, headings inside the preset get no style of their own and inherit its base style.
- `blocks` maps block selectors (`ul`, `ol`, `blockquote`, `dl dt` or any other) to CSS. typesail writes no block values of its own, and preflight removes list bullets and padding, so most presets want at least `ul` and `ol`. Block rules stop at boundaries, as heading styles do. A pseudo-element goes in a nesting key: `li: { "&::marker": { color: "gray" } }`. `keep` and an empty block are errors. A block is plain CSS, so unlike a node it can set `fontWeight`. Its selector matches elements inside the preset's element: typesail writes it after the preset's class, inside `:where()`, so a selector that starts with a combinator, such as `> p`, matches nothing, since `:where()` drops a selector it can't read. CSS for the preset's element itself goes in the preset's `style`.
- `blockSpacing` is the space above each element that follows a `p`, `ul`, `ol`, `blockquote`, `pre`, `table`, `figure`, `hr` or `h1`–`h6`. Other blocks, such as a `dl`, add none after them: give the element after one a margin in `blocks`. Default `1em`, the font size of the element that gets the space. Block rules come after block spacing, so `blocks: { h2: { marginTop: "2em" } }` sets the space above `h2`.
- `plain: true` is short for setting every property of the `strong` and `em` elements to `keep` in this preset, so `<b>`, `<strong>`, `<i>` and `<em>` get the browser's default look, bolder and italic, for something like an email preview. It needs `strong` or `em` under the top-level `elements`.
- A preset also takes `style` and element and mod values, on top of its base style. It can't set `face`: its weight comes from its base style.

### Scoping

`scoping` sets how presets stop at a `type-rich-none` boundary and at other presets:

- `"compat"`, the default, or `{ mode: "compat", depth }`: plain selectors that work in every browser. `depth`, a whole number that defaults to 1, is how many times a preset can appear again inside itself, below a boundary or another preset, with its rules still applying to the inner copy. `type-rich-article` inside `type-rich-none` inside `type-rich-article` appears again once. Deeper than that, the inner copy's element still gets its base style, but its heading styles, block rules and block spacing don't apply: headings inherit the base style, and lists and quotes keep the browser's and preflight's styles.
- `"native"`: CSS `@scope`, which stops presets correctly at any depth. Browsers without `@scope` drop every rule inside it.
- `"off"`: no boundaries, for the smallest CSS. Where two presets nest, the one later in the config wins. The lint doesn't treat `type-rich-none` as a boundary either.

### Prefixes

Every class and variable name follows `prefix`:

| Key    | Default        | Names it changes                                |
| ------ | -------------- | ----------------------------------------------- |
| `type` | `type`         | `type-body-200`                                 |
| `mod`  | `mod`          | `type-mod-strong`                               |
| `rich` | `rich`         | `type-rich`, `type-rich-chat`, `type-rich-none` |
| `var`  | `type`'s value | `--type-base`, `--type-strong-font-weight`      |

`type`, `mod` and `rich` are lowercase letters and digits. Teams that know Tailwind's typography plugin can set `rich` to `prose` and write `type-prose`, `type-prose-chat` and `type-prose-none`.

`var` is kebab-case and can't be one of Tailwind's theme namespaces (`color`, `font`, `text`, `font-weight`, `tracking`, `leading`, `tab-size`, `breakpoint`, `container`, `spacing`, `radius`, `shadow`, `inset-shadow`, `drop-shadow`, `text-shadow`, `blur`, `perspective`, `zoom`, `aspect`, `ease`, `animate`), because its variables would replace theme values. That applies to `type` too while `var` is left unset. In the Panda target it can't be one of Panda's token namespaces instead, such as `fonts` or `font-sizes`, and Tailwind's are allowed.

### Tailwind

```ts
tailwind: {
  css: "./src/app.css",
  reset: ["text", "leading", "tracking", "fontWeight"],
},
```

The Panda target ignores `tailwind`.

`css` is the project's Tailwind entry file, relative to the config, and a path that doesn't exist is an error. `typesail generate` reads it with the tailwindcss package the project has installed, to learn which of the project's classes set type properties, such as a custom `font-display`, and records them for the lint. Without it, the lint knows only Tailwind's default theme. `typesail generate` warns when the entry file doesn't import `typography.css`.

`reset` is empty by default. Each key in it removes one of Tailwind's theme namespaces, and the utilities that come from it:

| Key          | Namespace         | Removes, for example |
| ------------ | ----------------- | -------------------- |
| `text`       | `--text-*`        | `text-sm`            |
| `leading`    | `--leading-*`     | `leading-tight`      |
| `tracking`   | `--tracking-*`    | `tracking-wide`      |
| `fontWeight` | `--font-weight-*` | `font-bold`          |
| `font`       | `--font-*`        | `font-sans`          |

It writes `@theme { --text-*: initial; … }` into `typography.css`. It can't remove utilities that don't come from the theme: arbitrary values (`text-[13px]`), numbered leading such as `leading-6`, `leading-none`, `italic`, text-transform utilities such as `uppercase`, and the decoration utilities (`underline`, `decoration-*`, `underline-offset-*`). The [lint](#rules) flags those, the decoration utilities only when an element or mod sets a decoration property.

The reset needs the import order from the [quick start](#quick-start), so that theme values you define after it survive for Tailwind's utilities. typesail checks the config's values without reading your `@theme`, so one that refers to a variable in a reset namespace is an error, such as the quick start's `var(--font-sans)` with `font` in `reset`, even if your own `@theme` defines that variable again. Define the value in `:root` under another name, such as `--sans`, and refer to that.

### Legacy classes

Class names a project used before typesail. The lint's `legacy-class` rule flags them:

```ts
legacy: {
  "heading-xl": "type-title-400 type-mod-caps",
  caption: { message: "use type-label-100, or type-body-100 for sentences" },
},
```

A string is a replacement and `{ message }` an explanation; [`legacy-class`](#rules) says what the lint does with each. A legacy name that's a class typesail generates is an error.

## Generated files

```sh
typesail generate [--config <file>] [--out <directory>] [--target tailwind|panda] [--check]
```

`--config` defaults to `typography.config.ts` in the current directory, and `--out` to the config's directory. It creates the `--out` directory if it doesn't exist, and writes five files:

- `typography.css`: the CSS. Import it after `tailwindcss`.
- `typography.md`: a reference to read. It lists the top-level element and mod values first. Then, for each role, it lists the classes with their size, leading, tracking, face and `<strong>` weight, and the element and mod values that differ from the top-level ones, each with the node or snippet that set it (`roles.title.sizes.400`, `snippets.display`). A value that's the same as configured but renders through the role's own `fluid` range or `faces` counts as a difference too, set by that key (`roles.stat.fluid`). The rich presets come last, each with the element and mod values it changes from its base style.
- `typography.merge.js`: the [tailwind-merge](#tailwind-merge) config, with its types in `typography.merge.d.ts`.
- `typography.classes.json`: the manifest, which the [lint](#lint) reads. It lists every class typesail makes, and which of the project's Tailwind classes set type properties.

`--target` defaults to `tailwind`. With `--target panda` it writes only `typography.md`: see [the Panda target](https://github.com/klink-ing/typesail/blob/main/docs/panda.md).

With `--check`, it writes nothing, and exits with an error when any file is missing or out of date. `--help` prints the usage and writes nothing, and any other flag is an error.

### Errors and warnings

`typesail generate` stops at the first mistake in the config, prints it with where it is (`roles.title.sizes.400`), and exits with an error. The sections above give each key's rules. Throughout the config, referring to a snippet, style, element or mod that isn't declared is an error.

Warnings print, and neither stop `typesail generate` nor fail `--check`. There are three: a [fixed leading or tracking](#declaring-elements-and-mods) in a style where an element or mod resizes text, a [fluid size](#fluid-sizes) whose `max` is more than 2.5 times its `min`, and a [`tailwind.css`](#tailwind) that doesn't import `typography.css`.

## tailwind-merge

`typography.merge.js` exports `typesailMerge`, a config for tailwind-merge's `extendTailwindMerge`. Install `tailwind-merge` (v3) to use it:

```ts
import { extendTailwindMerge } from "tailwind-merge";
import { typesailMerge } from "./typography.merge.js";

export const twMerge = extendTailwindMerge(typesailMerge);
```

`twMerge` reads the classes left to right and, of two that conflict, keeps the later one. It changes which classes stay, not how the CSS cascades, where [class order doesn't matter](#elements-and-mods):

- Style classes are one group. A style class removes the Tailwind utilities before it for each type property except variation settings, which tailwind-merge has no group for: `twMerge("text-sm font-bold type-body-200")` is `type-body-200`. A Tailwind class after a style class stays: `twMerge("type-body-200 text-sm")` keeps both.
- Rich presets are one group. Style classes and presets don't remove each other.
- Each mod class is a group of its own. A mod class removes an earlier Tailwind class when it sets every property of the class's tailwind-merge group: a `caps` mod that sets `textTransform` and `letterSpacing` removes `uppercase` and `tracking-wide`, and leaves `text-red-500`. tailwind-merge files `text-sm` under font size, so a mod that sets only `fontSize` removes it. A mod that sets a shorthand such as `padding` removes the longhands' classes too. A property the mod sets in no style removes nothing: a `strong` whose faces have no family leaves `font-serif`. Sides follow tailwind-merge: `paddingInline` removes `pl-*` and `pr-*`, while `paddingLeft` leaves `px-*`.
- A mod class doesn't remove color modifiers such as `shadow-red-500`, classes that set a property only on the way to something else (`truncate` sets `white-space`, `sr-only` sets `position`, and `border-2` sets `border-style` beside the width), or anything for a nested property such as `"&:hover"`.
- A Tailwind class after a mod class stays. Mod classes never remove each other or style classes, and style classes never remove mod classes.

## Lint

`@klinking/typesail/lint` is a plugin for oxlint 1.55 or later and ESLint 9 or later, with flat config. It reads JavaScript and TypeScript, JSX and TSX included, but not Vue, Svelte or Astro templates. Every rule reads the manifest, `typography.classes.json`, so each config below sets `settings.typesail.manifest` to its path.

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

`configs.recommended` turns on all three [rules](#rules) as warnings. ESLint reads JSX with the `ecmaFeatures.jsx` option above. For TSX files, add them to `files` and set `languageOptions.parser` to typescript-eslint's parser.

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

The lists show their defaults, and a list you set replaces its default. Patterns ignore case, and `*` matches any run of characters. A lint config reads one manifest.

The plugin stops with an error when the manifest is missing, or when a different version of typesail wrote it. It warns once when the project's Tailwind CSS files (the entry file and the files it imports) have changed since the manifest was generated: run `typesail generate` again.

### Where classes are read

- JSX attributes whose names match `attributes`, and object keys that match it in any object literal, as in `activeProps={{ className: … }}`.
- Arguments to calls whose names match `callees`, including method calls such as `utils.cn(…)`.
- `const`s in the same file that those places refer to, as in `className={SIZES[size]}`, and any `const` whose name matches `variables`, exported or not. A constant is checked whole and reported once, where it's defined. `let`, `var`, function results and imports aren't followed.

Inside those, the lint reads string literals, the fixed text of template literals, both branches of `?:`, the right side of `&&`, both sides of `||` and `??`, array items, object keys used as classes (clsx) and nested objects (cva and tv variants). It skips what it can't compute. A class matches after its variant prefixes and `!` are removed, and each report points at the class itself.

### Rules

**`typesail/no-raw-type-utilities`** flags Tailwind utilities that set a [type property](#styles). Decoration utilities (`underline`, `decoration-*`, `underline-offset-*`) count too when an element or mod sets a decoration property, as a `link` element usually does. It has no automatic fix, because the right style depends on the text. Its message suggests what to use instead, with your prefix:

```
`text-sm` sets font-size, which typesail owns. Use a `type-*` style such as `type-body-200` instead.
```

When `tailwind.reset` removed the utility, the message adds: "tailwind.reset removed it, so it does nothing here."

The lint knows which classes set which properties from the [manifest](#generated-files). So `text-sm` is a size, `text-red-500` is a color, and, with `tailwind.css`, a custom `font-display` is a family. It reads arbitrary values as Tailwind does: `text-[13px]` is a size, `text-[13px]/6` a size and a line height, `text-[#333]`, `text-(--brand)` and `text-[0]` are colors, `font-[650]` and `font-(--w)` are weights, and `font-[Inter]` is a family. A modifier counts only where Tailwind takes one: `text-sm/tight` sets a line height too, while `font-bold/50` and `text-sm/foo`, with no `--leading-foo` in the theme, write no CSS and aren't flagged.

The `allow` option takes exact class names, or groups: `size`, `leading`, `tracking`, `weight` (font weight and variation settings), `family`, `style` (font style, such as `italic`), `transform`, and `decoration` (the decoration utilities):

```js
"typesail/no-raw-type-utilities": ["warn", { allow: ["transform", "font-mono"] }]
```

**`typesail/heading-needs-style`** flags an `h1`–`h6` without a style class. The class must apply at every width: `md:type-title-400` alone leaves the heading unstyled below `md`. A parent's style class doesn't count. It skips headings whose classes it can't read, headings that spread props, and headings inside an element with a rich preset class in the same file, unless a `type-rich-none` boundary comes between. A heading that is itself the boundary (`<h2 class="type-rich-none">`) is flagged. A heading that renders inside a preset from another file needs a disable comment.

**`typesail/legacy-class`** flags the classes in the config's `legacy` map, with or without variant prefixes. A string replacement comes with a fix that keeps the prefixes and `!`: `md:heading-xl!` becomes `md:type-title-400! md:type-mod-caps!`. A class in a string with escape sequences is reported without a fix. A `{ message }` entry only reports.

## CSS variables

typesail's CSS works through custom properties, all named from `prefix.var`. You don't need them to use the classes, but they help when you debug the generated CSS or write CSS beside it:

| Variable                 | Inherits | Set by                                                     | Holds                                                                           |
| ------------------------ | -------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `--type-base`            | no       | `html`, style classes, presets and their headings          | The style's font size. `base` and `scale()` read it.                            |
| `--type-<name>-<prop>`   | yes      | `:root`, `html`, style classes, presets and their headings | An element's or mod's value in this style, such as `--type-strong-font-weight`. |
| `--type-x-<name>-<prop>` | no       | `type-mod-<name>`                                          | The mod's value, on the element that has the class.                             |
| `--type-m-<prop>`        | no       | the mod reader rule, below                                 | The winning mod's value for a property that style classes read.                 |

`--type-base` doesn't inherit, so in your own CSS, `var(--type-base)` works only on the element that sets the [nearest style](#sizes-inside-a-style-base-and-em). Element and mod values that use `base` are worked out on that element and inherit from there.

A value that's the same in every style is written once, on `:root`. A value that some style, preset or heading changes, or that uses `base`, is written by every style class, by `html` and by every preset, so each style sets its own value instead of inheriting another style's from an ancestor. A nesting key adds its selector to the name: the link's `"&:hover"` text decoration color is `--type-link-hover-text-decoration-color`.

Where the rules sit:

- Element rules, one per element's tags, sit in `@layer base`, after preflight. Each reads its element's variables, and falls back to the browser's style where a value is `keep`.
- Style classes are Tailwind utilities (`@utility`). A style class reads a `--type-m-<prop>` for each type property, and for any other property that both a style and a mod set, such as `color`. That's how a mod beside a style class wins.
- The **mod reader rule**, `:where([class*="type-mod-"])`, sits in `@layer components`. On an element with a mod class, it picks the winning mod for each property, sets `--type-m-<prop>` for the style class to read, and sets the property itself for elements without a style class.
- Rich presets sit in `@layer components` too.

## Agent skills

typesail's [skills](https://github.com/klink-ing/typesail/tree/main/skills) let a coding agent set typesail up and keep it current, with this README as their reference. There's one for each job:

- **`typesail-migrate`** proposes a typesail system for a Tailwind v3 or v4 project that already has type of its own. It reads the project's type through the project's own Tailwind and writes `typography.proposal.md`: roles, steps and weights that merge near-duplicate styles, mods, element values, rich presets and fluid sizes from what the project does now, the merges for you to decide, a table mapping every current class and combination to its new style, and a legacy map. It changes nothing else.
- **`typesail-init`** sets typesail up in a Tailwind v4 project: it installs the package, writes the config from the proposal `typesail-migrate` wrote and you approved, or from the example config's suggested roles in a project with no type of its own, and wires up the CSS import, the generate script, the CI check and the lint.
- **`typesail-sync`** moves a project to a newer typesail and makes the changes the release notes call for.
- **`typesail-audit`** reports how far a project is from typesail's rules, and changes nothing.
- **`typesail-add-role`** adds a role to the config, with a name and steps that fit the project's other roles.

In Claude Code, add this repo as a plugin marketplace with `/plugin marketplace add klink-ing/typesail`, install the plugin with `/plugin install typesail@typesail`, and run a skill with `/typesail:typesail-init`. For another agent, copy the skills you want from `skills/` into its skills folder: each one works on its own.

## License

MIT
