# typesail plan

Decisions from the design sessions of 2026-12-07 and 2026-12-08. This is the spec
the code and the `typography` skill follow until the README replaces it.

## What it is

`@klinking/typesail`: a shared typography _system_ for Tailwind v4. It fixes the
structure (naming, element rules, modifiers, rich text, lint, docs). Each project
owns every value. Fresh implementation; colander is fair to borrow from. Nothing is
copied from housecat, housecat-www or planetris.

Repo at `/Users/dev/localdev/typesail` (github.com/klink-ing/typesail), with
tooling copied from squircle and releases on release-kit:

- a pnpm workspace with a catalog, `vite-plus` and its core pinned as a pair
- `vp run ready` checks formatting, lint, types and unit tests
- `test:browser` runs Playwright in Chromium and WebKit
- `vp pack` builds `dist/`
- releases run on `klink-ing/release-kit` (pinned at v1.4.0): `main` publishes `@alpha`,
  `beta` publishes `@beta` and `stable` publishes `@latest`, promoted with the `promote` label

Tailwind v4 only.

The internals work on plain CSS property bags and named variant axes; typography
(weight faces, strong/em, inline tags, rich text, the shared type properties) is a
preset on top. No generic package is published until a second real system (boxes,
surfaces) exists to test the abstraction.

## Classes

- Styles are `type-<use>-<step>[-<weight>]`. Steps are numeric (`100`, `200`, …) and
  `body-300` is the page default, applied to `html`.
- Weight scale, in order: `thin`, `xlight`, `light`, `regular`, `medium`, `semibold`,
  `bold`, `xbold`, `black`, mapped to 100–900 by default. `faces` remaps any name to a
  different family, weight number or variation settings.
- The unsuffixed class uses the use's default face, which need not be `regular`.
  `offers` lists the extra weight suffixes. A suffix equal to the default isn't generated.
- Modifiers are `type-mod-<name>`, rich-text presets `type-rich-<name>` (`default` gives
  the bare `type-rich`), and `type-rich-none` is the rich-text boundary.
- Prefixes are configurable: `prefix: { type, mod, rich }`, defaulting to `type`, `mod`
  and `rich`. Every class and CSS variable follows them. The `mod` and `rich` words are
  reserved as use names.
- `h1`–`h6` get no global style. They're styled with `type-*` classes or a rich preset,
  and the lint flags unclassed headings.

## Config shape

`typography.config.ts`, typed by `defineConfig`.

- **Nodes.** Uses, sizes, weights, inline elements, mods, snippets and rich presets
  are all nodes. A node keeps instruction keys outside and CSS inside `style`.
  A node with only CSS may be written bare, without `style`. An object mixing the two
  forms fails to type-check and fails in the generator.
- **CSS** inside `style` is camelCase properties typed by csstype, `"--custom"`
  properties and `"&:hover"`-style nesting keys. The only translation is camelCase to
  kebab-case. There's no `css` escape hatch.
- **Instruction keys:** `extends`, `face`, `faces`, `fluid`, `inline`, `mods`, `offers`,
  `purpose`, `sizes`, `weights`. Rich presets add `base`, `headings`, `blockSpacing`
  and `plain`.
- **Top level:** `faces`, `default`, `fluid`, `scoping`, `prefix`, `inline`, `mods`,
  `snippets`, `rich`, `uses`, `legacy`, `tailwind`. No root style fields.
- **typesail values:**
  - `face: "semibold"` picks a weight face: `font-family`, `font-weight` and
    `font-variation-settings` from `faces`. Raw `fontWeight` in a style is an error.
  - `fontSize: fluid(min, max, range?)` makes a `clamp()` over the range's unit.
  - `base` is the active style's size, for mod and inline sizes; `scale(n)` is
    `calc(base * n)`. Both are errors in a style's own `fontSize`.
  - `keep` (`Symbol.for("@klinking/typesail/keep")`) means "this version leaves the
    property alone".

## Resolution

- The chain for a style is top-level `inline`/`mods` → use → size → weight. A rich
  preset resolves from its `base` style.
- Each node starts from the outer layer's resolved value, merges the snippets named
  in `extends` left to right, then applies its own fields. Merging is additive.
- `snippets` live at the top level only and have a layer's shape (`style`, `face`,
  `inline`, `mods`). They can extend snippets; a cycle is an error. An inline or mod
  node can only extend snippets without `inline`/`mods`.
- `fluid` at the top level is a record of named ranges (`{ from, to, unit? }`, in rem,
  unit `vw` or `cqi`), with `default` the page-wide one. A node's `fluid: "card"` picks
  the range its sizes use, and `fluid()`'s third argument overrides it, including a
  one-off `{ from, to, unit }`.

## Inline elements

- `inline` holds `strong` (`b`, `strong`), `em` (`i`, `em`), `link` (`a`), `code`
  (`code`, `kbd`, `samp` outside `pre`), `small`, `mark` and `u`, resolvable at every
  layer.
- `strong` and `em` take `face`. `<strong>` auto-raises one step above the text when
  its face is inherited, and an explicit strong lighter than the text is an error. `em`
  leaves weight and family alone unless configured.
- The top level fixes each element's property set; built-in defaults are part of it.
  Overrides change values or say `keep`. A property outside the set is an error.
- Built-in defaults: strong `bolder`, em `italic`, link `color: currentColor` and
  underline, code `ui-monospace, monospace` at `scale(0.9)`, small `scale(0.8)`.
  `keep` falls back to these, or to the browser's own styles.
- Inline and mod values travel in variables, so CSS-wide keywords (`inherit`,
  `initial`, `unset`, `revert`, `revert-layer`) would apply to the variable. The
  generator rejects them and points to `keep`, `currentColor` or `1em`.
- Variables: any variable that some style overrides, or that refers to `base`, is
  written by every style, the `html` default and every rich preset. Variables nobody
  overrides go on `:root` once. CSS variables inherit through the DOM, not through the
  config, so writing only differences would leak one use's values into another.

## Mods

- Built-in mods mirror the inline elements except `u`: `type-mod-strong`, `-em`,
  `-code`, `-small`, `-mark`, `-link`. Custom mods are declared in the top-level `mods`;
  their names can't reuse built-in names. Each mod has a fixed property set and the
  same `keep` rule as inline elements.
- A mod utility only sets non-inheriting variables. Style classes read one variable
  per shared property: the eight type properties (family, size, leading, tracking,
  weight, variation, style, transform), plus any property both a style and a mod set.
  One reader rule in `@layer components` resolves which mod wins and applies every
  property for elements without a style class.
- Precedence: plain Tailwind utilities always beat mods. Two mods setting the same
  property resolve by config order (declared later wins, built-ins first). Class
  order never matters.
- `fontSize` is any CSS, written verbatim. `base` is the size of the nearest element
  with a style class, itself included; `em` keeps its CSS meaning (the parent's size).
- Style classes reset type properties only. Color, background and decoration from
  an outer mod still inherit.

## Rich presets

`rich: { prose: {…}, chat: {…} }` generates `type-rich-prose` and `type-rich-chat`.
Each preset has a `base` style, any style fields and `inline`/`mods` overrides on top,
plus `headings` (h1–h6 mapped to style refs, or `false`), `blockSpacing` (default
`1em`) and `plain` (`<b>`/`<i>` as plain browser bolder/italic). Presets are generated
into `@layer components`, so a `type-*` utility wins everywhere a preset styles
something. A preset writes its variables on its container and on the headings it
styles. `scoping` decides how presets stop at `type-rich-none` and at other presets:

- `compat` (the default, or `{ mode: "compat", depth }`): plain selectors, exact up to
  `depth` re-entries (default 1). Deeper chains fall through unstyled and inherit.
- `native`: CSS `@scope`, exact at any depth. Browsers without `@scope` drop the rules.
- `off`: no boundary handling. Nested presets resolve by source order.

## tailwind-merge

`typography.merge.js` extends tailwind-merge:

- styles are one group, conflicting with the font utilities they replace
- rich presets are one group
- each mod is its own group. A later mod removes earlier Tailwind classes for its
  declared properties; a later Tailwind class keeps the mod. Mods never remove each
  other, and styles never remove mods.

## Tailwind theme reset

`tailwind: { reset: ["text", "leading", "tracking", "fontWeight", "font"] }` (any
subset) emits `@theme { --text-*: initial; … }`. It removes the theme-scale utilities
(`text-sm`, `leading-tight`, `font-bold`, `font-sans` …) but not arbitrary values,
`leading-<n>`, `leading-none`, `italic` or the text-transform utilities; the lint covers
those. A config value referencing a variable in a reset namespace is an error: define
it in `:root` instead. Import order: `tailwindcss`, then `typography.css`, then the
project's own `@theme`.

## Generator (`typesail generate`)

Writes these files, which are checked in: `typography.css`, `typography.md`,
`typography.classes.json` (the manifest: styles, mods with their properties and
font-size units, presets, boundaries, the legacy map) and `typography.merge.js`.

- `typography.md` lists the global inline and mod values once, then each use's
  differences and where they come from.
- Errors: `base`/`scale()` in a style's own size; a malformed fluid range (`min > max`,
  `from ≥ to`); mixed node forms; a property outside an inline element's or mod's set;
  a custom mod with a built-in or reserved name; a snippet cycle; raw `fontWeight`;
  a legacy entry that's a valid class; a reference into a reset theme namespace.
- Warnings: fixed-unit leading or tracking under a mod or inline element that changes
  size; a fluid range with `max / min > 2.5`, which can fail WCAG 1.4.4 under zoom.

Go output is left out until a Go project adopts typesail.

## Lint

An oxlint plugin in the ESLint plugin format, so it loads in oxlint and ESLint; tests
run in both. It reads the generated manifest. Which files it checks is set per project.

- `typesail/no-raw-type-utilities` (recommended, `warn`): every way Tailwind sets the
  eight type properties (`text-<size>` and its `/leading` form, `leading-*`,
  `tracking-*`, `font-<weight|family>`, `italic`, `not-italic`, the text-transform
  utilities, and their arbitrary values), with per-group `allow` options. Messages
  suggest the matching mod or style.
- Unclassed `h1`–`h6`.
- `typesail/legacy-class`: classes in the config's `legacy` map. Entries are literal
  class names; a string replacement (one or several classes) autofixes, and
  `{ message }` explains.
- Optional, off by default: `mod-relative-size` (a mod with a parent-relative font size
  beside a style class: `em`, `%`, `ex`, `ch`, `cap`, `ic`, `lh`, `smaller`, `larger`),
  `mod-overlap` (two mods in one class list setting the same property; names the
  winner) and `inline-style-class` (a style class on an inline element inside text).

## Docs

The README is the single reference: system rules, suggested names and their uses, the
config reference and the variable contract. It must say:

- `rich` covers what Tailwind's typography plugin calls "prose", and projects can set
  `prefix.rich` to `prose`
- a mod with an `em` font size on the same element as a style class sizes against the
  parent; prefer `scale()` or `base`
- `keep`, `base` versus `em` for inline tags, and that `em` compounds in nested tags
- `cqi` ranges fall back to the viewport outside a container
- Tailwind utilities beat mods, and style classes don't reset color
- presets nested deeper than `compat` depth fall through unstyled
- the theme reset's import order and what it can't remove

## Skill

`typography` in klink-skills, with four modes: `init` (including a drafted `legacy`
map), `sync` (version bump, regenerate, apply migrations), `audit` (including legacy
classes left) and `add-use`.

## Release and migration

- Breaking changes are free until the first release. The first `feat:` merged to
  `main` publishes `1.0.0-alpha.1`; each migration revises the alpha.
- Migrated repos pin an exact alpha and move up with the skill's `sync`.
- `1.0.0` goes to `stable` after planetris and colander have migrated and the README
  and skill are done.

## Build order

1. Config rework and its tests.
2. Lint.
3. README.
4. Skill.
5. Migrate the planetris docs-site (also fixes its heavy-text `<b>` bug), then colander
   (replace its hand-written tailwind-merge group, move italic out of class names).
