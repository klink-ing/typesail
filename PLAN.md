# typesail plan

Decisions from the 2026-12-07 design session. This is the spec the code and the
`typography` skill follow until the README replaces it.

## What it is

`@klinking/typesail`: a shared typography _system_ for Tailwind v4. It fixes the
structure (naming, element rules, prose scope, lint, docs). Each project owns
every value (fonts, sizes, leading, tracking, weights). Fresh implementation; colander is
fair to borrow from. Nothing is copied from housecat, housecat-www or planetris.

Repo at `/Users/dev/localdev/typesail` (github.com/klink-ing/typesail), with
tooling copied from squircle and releases on release-kit:

- a pnpm workspace with a catalog, `vite-plus` and its core pinned as a pair
- `vp run ready` checks formatting, lint, types and unit tests
- `test:browser` runs Playwright in Chromium and WebKit
- `vp pack` builds `dist/`
- releases run on `klink-ing/release-kit` (pinned at v1.4.0): `main` publishes `@alpha`,
  `beta` publishes `@beta` and `stable` publishes `@latest`, promoted with the `promote` label

Tailwind v4 only.

## Fixed by the system

- Utilities are `type-<use>-<step>[-<weight>]`. Steps are numeric (`100`, `200`,
  …) and `body-300` is the page default.
- Weight scale, in order: `thin`, `xlight`, `light`, `regular`, `medium`,
  `semibold`, `bold`, `xbold`, `black`. Mapped to 100–900 by default. A project may
  remap any name to a different family, weight number or variation settings (for
  example a font sold as separate files per weight).
- The unsuffixed class uses the use's default weight, which need not be `regular`.
  Each use lists the weights it offers. A suffix equal to the default is not
  generated.
- Inline element rules read variables that each style sets:
  - `b`/`strong` read `--type-strong-*`, and `i`/`em` read `--type-emphasis-*`.
  - `a`, `u`, `small`, `mark` and inline `code` read their own variables.
  - `<b>` never resolves lighter than the text around it. The generator fails if
    it would.
- Modifiers adjust whichever style is active, under `type-mod-*`. The built-ins are
  `type-mod-strong` and `type-mod-em`, which apply the context's `<strong>`/`<em>`
  look without the tag. They're independent of class order and don't leak into
  children. Each modifier has its own tailwind-merge group.
- Naming: `bold` is only ever a weight. `<b>`/`<strong>` handling is `strong` (config
  field, `type-mod-strong`, `--type-strong-*`), and `<i>`/`<em>` handling is `em`.
- `h1`–`h6` get no global style. They're styled with `type-*` classes, and the lint
  flags unclassed headings.
- Rich text (Tailwind's "prose") comes as named presets: `rich: { prose: {…}, chat: {…} }`
  generates `type-rich-prose` and `type-rich-chat`, and the key `default` generates
  the bare `type-rich`. Each preset sets:
  - a base style
  - the block gap and list and blockquote basics
  - optionally, h1–h6 mapped to the project's styles (`headings: false` to opt out)
  - optionally, `plain: true`, which makes `<b>`/`<i>` plain browser bolder/italic
    (for mail)
    Presets are generated into `@layer components`, so a `type-*` utility wins
    everywhere the preset styles something: on the container, on any styled child,
    and through `[&_h1]:` variants. A preset's rules apply when the nearest rich
    ancestor (a preset or a `type-rich-none` boundary) is that preset. `scoping`
    decides how that's enforced:
  - `compat` (the default, or `{ mode: "compat", depth }`): plain selectors that work
    in every browser. They're exact up to `depth` re-entries of a preset below a
    boundary or another preset (default 1). Deeper chains fall through unstyled and
    inherit, so they never pick up the wrong preset. Each level adds one selector
    per rule.
  - `native`: CSS `@scope`, exact at any depth. Browsers without `@scope` drop the
    preset rules entirely.
  - `off`: no boundary handling, for the leanest CSS. Nested presets resolve by
    source order.
- Prefixes are configurable: `prefix: { type, mod, rich }`, defaulting to `type`, `mod`
  and `rich`. Every class and CSS variable follows them. The `mod` and `rich` words are
  reserved as use names.
- Fluid sizing is opt-in per size step (`clamp` on `vw`, or `cqi` for container
  queries).

## Owned by each project (`typography.config.ts`)

- All values.
- The list of uses. Suggested names: `body`, `caption`, `label`, `title`, `code`,
  `paragraph`, `display`, `hero`, `headline`, `lead`. Projects may add their own.
- Families: within a use, sizes and weights inherit the use's fields, and any single
  style can override any field.

## Generator (`typesail generate`)

Writes these files, which are checked in:

- `typography.css`
- `typography.md`, documenting that project's values
- the lint allowlist
- JS tailwind-merge groups

Go output is left out until a Go project adopts typesail.

## Lint

An oxlint plugin, using oxlint's ESLint-compatible JS plugin support. It flags raw
`text-<size>`, `font-<weight|family>` and `italic` classes, and h1–h6 without a
`type-*` class. It reads the generated class manifest. Which files it checks is
set per project.

## Docs

The README is the single reference: system rules, suggested names and their uses,
the config reference, and the element-variable contract. It must say that `rich`
covers what Tailwind's typography plugin calls "prose", and that projects are free
to set `prefix.rich` to `prose`.

## Skill

`typography` in klink-skills, with four modes: `init`, `sync` (version bump,
regenerate, apply migrations), `audit` and `add-use`.

## Migration

planetris docs-site first, replacing its housecat-derived copy, then colander.
housecat and housecat-www are out of scope.

## Build order

1. Prototype the generator and config shape.
2. Core CSS and the generator.
3. Lint.
4. README.
5. Skill.
6. Migrate planetris, then colander.
