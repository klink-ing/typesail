---
name: typesail-init
description: Set up typesail (@klinking/typesail), the typography system for Tailwind v4, in a project that doesn't have it yet: install it, write typography.config.ts from the project's approved typesail-migrate proposal (typography.proposal.md), or from the example config's suggested roles in a project with no type of its own, and wire up the CSS import, the generate script, the CI check and the lint. Use when the user wants to add typesail to a project.
---

# typesail-init

<!-- shared:intro -->

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads. This skill drives typesail's CLI and lint, and makes its changes in the user's repo as ordinary edits the user reviews.

<!-- /shared:intro -->

Set typesail up in a Tailwind v4 project in one pass: install it, write `typography.config.ts`, wire up the CSS import, the generate script, the CI check and the lint, and generate. A project that sets type of its own gets its config from the proposal `typesail-migrate` wrote and the user approved, `typography.proposal.md`: its roles, mods, elements, rich presets, fluid ranges and legacy map. A project with no type of its own starts from the example config's suggested roles. Markup stays as it is: moving pages onto the new classes comes later, with the proposal's Mapping and the lint as the to-do list.

<!-- shared:readme -->

## The README is the reference

[typesail's README](https://github.com/klink-ing/typesail#readme) holds every rule of the system: what each config key means and accepts, the CSS import order, the CLI's flags and the generated files, and the lint's setup and rules. Each step in this skill links the sections it depends on: read them before acting on the step. Where this skill and the README seem to disagree, follow the README.

When the installed package holds its own copy, `node_modules/@klinking/typesail/README.md`, read that one: it matches the project's version, and its headings, and so the links' anchors, are the same.

The **example config** for a version is `https://raw.githubusercontent.com/klink-ing/typesail/v<version>/example/typography.config.ts`. It uses every option, with comments.

<!-- /shared:readme -->

<!-- shared:survey -->

## Survey

Each typesail skill starts by finding the items it names from this list, and notes each for its later steps:

- **Package manager**: the one whose lockfile is in the repo. Run typesail and the project's scripts through it: `pnpm typesail …`, `npx typesail …`, `yarn typesail …` or `bunx typesail …`.
- **Config**: `typography.config.ts`, or the file the generate script passes to `--config`.
- **Generate script**: the `package.json` script that runs `typesail generate`, and its **out dir**, where it writes ([Generated files](https://github.com/klink-ing/typesail#generated-files) has `--out`'s default). The **check command** is the same command with `--check` added.
- **Version**: the installed typesail's, from `node_modules/@klinking/typesail/package.json`.
- **Tailwind entry**: the CSS file that loads Tailwind: on v4 it imports `tailwindcss`, and on v3 it has the `@tailwind` directives or imports `tailwindcss/base`.
- **Linter**: ESLint (`eslint.config.*`) or oxlint (`oxlint.config.ts`, `.oxlintrc.json`), its config file, the package script that runs it (the **lint script**), and the paths that script lints.
- **CI**: the workflow job that runs the project's checks.

A project with neither a config nor an `@klinking/typesail` dependency doesn't have typesail yet: `typesail-migrate` and `typesail-init` carry on, and every other typesail skill stops and offers `typesail-init`. With either one, `typesail-migrate` and `typesail-init` stop and offer `typesail-sync`, `typesail-audit` and `typesail-add-role`.

<!-- /shared:survey -->

<!-- shared:proposal-cells -->

## Proposal cells

`typesail-migrate` writes `typography.proposal.md`, and `typesail-init` builds the config from it. Each cell `typesail-init` reads has one format, so that the config is the system the user approved:

- A **config value** is a code span holding what goes inside a node's braces, as `typography.config.ts` writes it ([Nodes](https://github.com/klink-ing/typesail#nodes)): `` `face: "semibold", style: { color: keep }` ``. `keep`, `base`, `scale()` and `fluid()` are typesail's helpers, written unquoted ([`keep`, `base` and `scale`](https://github.com/klink-ing/typesail#keep-base-and-scale)). A value that holds a backtick goes in a double-backtick span.
- A **note** is `: ` and free text after a cell's value, for the user. `typesail-init` skips it.
- Classes, style references and config values sit in code spans. The other values, such as a Size, a Leading, a Family or a weight name, are plain text.
- A cell with no value is `—`, or `none:` and why where its format says so.

The cells:

- **Status**: `Status: draft`, and `Status: approved` once the user approves the proposal.
- **Roles**: a line `Default:` with the style for `html` as a style reference in a code span, `` Default: `body-300` ``. Then, for each role, a `### <role>` heading, a line `Purpose:` with one sentence, a line `Offers:` with the role's offered weights, comma-separated (`Offers: medium, semibold`), or `none`, and a table of its steps. In each step's row:
  - **Step**: a whole number.
  - **Size**: px and rem, `12px / 0.75rem`. A fluid step's Size is its `fontSize` as the config writes it, with its range when that isn't `default`, then `: ` and both ends: `fluid(1.5, 2.25): 24px–36px`, `fluid(1.875, 3, "lg"): 30px–48px`.
  - **Leading**: a unitless number, `1.5`.
  - **Tracking**: in em, `-0.025em`, or `—`.
  - **Family**: the `fontFamily` value, `var(--font-sans)`.
  - **Other**: config values for the step's other type properties, `` `textTransform: "uppercase"` ``, or `—`.
  - **Default face**: a weight name, `semibold`.
  - **Weights**: config values for the step's `weights`, `` `bold: { letterSpacing: "-0.025em" }` ``, or `—`.
- **Mods**: **Mod** is the mod's name in a code span, or `none:` and why. **Values** is the mod's config values. **Roles** has a line per role, `<br>` between them: `` `title` `` for a role that takes the mod's values, `` `title`: `letterSpacing: "0.1em"` `` for one with values of its own, and `` `label`: sets it itself `` for one whose steps have the treatment already. A `none:` row's Values and Roles are `—`.
- **Elements**: **Values** is the element's config values, with a note when one helps, or `none:` and why for an element the config leaves out.
- **Rich presets**: a line `Preset:` with the preset's name, `Preset: article`. Each **Proposal** cell has a line per entry, `<br>` between them: a code span with one of the preset's keys and its value as the config writes it, with a note when one helps. `` `base: "paragraph-300"` ``, `` `style: { color: "var(--color-gray-700)" }` ``, `` `headings: { h2: "title-300" }`: 30px → 32px ``, `` `blocks: { ul: { listStyle: "disc" } }` ``, `` `blockSpacing: "1.3333em"` ``, `` `elements: { link: { color: "currentColor" } }` `` and `` `plain: true` `` are entries. A part the preset leaves alone is `—` and a note. The preset is every entry in its section, merged in the order they appear, which is the order its `blocks` take in the config.
- **Fluid sizes**: each pair's **Decision** is `fluid` or `keep the breakpoints`. In each named range's row, **Range** is its name in a code span, **From** and **To** are numbers in rem, and **Unit** is `vw` or `cqi`.
- **Merges**: each **Decision** is `merge` or `keep both`.
- **Mapping**: **New style** is the classes in one code span, `` `type-body-200 type-mod-quiet` ``, or `none:` and why. A site that takes another class has a line of its own after it: `` `type-rich-comment` at src/components/Comment.tsx:3 ``.
- **Legacy map**: **Entry** is the replacement's classes in one code span, `` `type-label-100 type-mod-quiet` ``, or `message:` and the message as the lint prints it, outside any code span.

<!-- /shared:proposal-cells -->

<!-- shared:generate -->

## Generate

The typesail skills that change the config or the package end their edits here:

1. Run the generate script. Fix each error it reports ([Errors and warnings](https://github.com/klink-ing/typesail#errors-and-warnings)) and run it again. Fix each warning, or note why it stays, for the report.
2. Run the check command.

Done when generate exits 0 and the check passes.

<!-- /shared:generate -->

## 1. Survey and install

[Survey](#survey) the package manager, config, Tailwind entry, linter and CI, and also:

- **tailwind-merge**: whether the project merges classes (`twMerge`, `extendTailwindMerge`).
- **Proposal**: `typography.proposal.md` in the project's root, and its status.

`tailwindcss` must be v4; on v3, stop and tell the user typesail needs v4. The project has no generate script yet, so pick its **out dir**: the Tailwind entry's folder, which step 3's generate script passes to `--out`.

Then pick the **start**, which step 2 builds from:

- **The proposal**, when it's ready to build from: its status is `approved`, no Decision cell is `pending`, and no placeholder is left (a `?` after a space or at the start of a line). A proposal that isn't ready holds a review in progress: stop, and offer `typesail-migrate` to finish it.
- **Without a proposal**, look for type of the project's own: **type classes**, the classes its CSS defines that set a [type property](https://github.com/klink-ing/typesail#styles), by plain CSS, `@apply`, `@utility` or a plugin such as the typography plugin's `prose`; and **raw type utilities**, the Tailwind utilities in its markup that set one, such as `text-sm`, `font-semibold`, `leading-6`, `tracking-wide`, `uppercase` or `italic`. A project with either has type the config should come from: offer `typesail-migrate`, which proposes a system from that type for the user to approve, and wait. With its approved proposal, the proposal is the start.
- **The suggested roles**, for a project with neither, or whose user declines `typesail-migrate`. A project with type of its own keeps it unmapped then: note its type classes and raw type utilities for step 5.

Then install `@klinking/typesail@alpha` at an exact version, as the [quick start](https://github.com/klink-ing/typesail#quick-start) does, and note the version it pinned.

Done when every item has a value or "none", the start is an approved proposal or the suggested roles, and `package.json` pins an exact typesail version.

## 2. Write the config

Start from the [example config](#the-readme-is-the-reference) at the pinned version, saved as `typography.config.ts` in the project's root. Its comments explain each option. Import from `@klinking/typesail`, with the helpers the config's values use.

**From the proposal**, each key comes from the proposal's cells, in the formats [Proposal cells](#proposal-cells) gives, and the example's values come out:

- `default`: the Roles section's `Default:` line.
- `roles`: a role for each `###` section under Roles, with its `purpose` and its `offers` (none for `none`), and a size for each step: `fontSize` from Size (its rem, or its `fluid()` call), `lineHeight` from Leading, `letterSpacing` from Tracking, `fontFamily` from Family, Other's values, `face` from Default face, and `weights` from Weights. A value every step of a role shares, such as its family or face, can go on the role instead ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights)).
- `mods`: a mod for each row of Mods with a name, with its Values. A line under Roles with values of its own puts them in that role's `mods`.
- `elements`: an element for each row of Elements with Values.
- `rich`: a preset for each section under Rich presets, named on its `Preset:` line, holding every entry of its Proposal cells.
- `fluid`: each range a fluid step's Size names, and `default` when one names none, from the Fluid sizes table of ranges. With no fluid step, leave `fluid` out.
- `legacy`: an entry for each row of the Legacy map, its Entry's classes as the replacement string, or `message:` as `{ message }`.

**From the suggested roles**, make the example's values the project's:

- `roles`: the example's roles that the project has text for, starting from the [suggested names](https://github.com/klink-ing/typesail#suggested-names), with their purposes and the project's fonts. Each keeps the example's steps: with no uses to go by, they're one scale to start from. `body` keeps its `300` size, the page's default.
- `elements`: the seven built-in elements ([Elements and mods](https://github.com/klink-ing/typesail#elements-and-mods) lists them), each on its default tags, with values that fit the project, such as its link color. Undo the two places where the example departs from that ([Declaring elements and mods](https://github.com/klink-ing/typesail#declaring-elements-and-mods) has the rules they would break):
  - `code`'s `tags` and the `kbd` element: delete both, so `code` styles `<kbd>` again. Keep them only when the project styles `<kbd>` as keys.
  - the `mark` mod: move its values onto the `mark` element, and delete it from `mods`. The element makes `type-mod-mark` too.
- `mods`: the example's other mods.
- **Colors**: each theme color the example names that the project's theme lacks, such as `--color-primary` for links and `--color-muted` for code's background, becomes one the theme has: the project's own accent where it names one, or else Tailwind's, `var(--color-blue-600)` and `var(--color-gray-100)`. An undefined variable would leave links the text's color and code with no background.
- `rich`: `default`, and a preset for each area that renders rich text (Markdown, CMS content, chat), each with `blocks` from the example's and `headings` mapped onto the roles' steps ([Rich presets](https://github.com/klink-ing/typesail#rich-presets)).
- `legacy`: none. A project whose user declined `typesail-migrate` keeps its type classes unmapped, and step 5 says so.

Either way:

- `tailwind`: `css` set to the Tailwind entry ([Tailwind](https://github.com/klink-ing/typesail#tailwind)). Leave `reset` out: the project's CSS and markup still use the utilities it removes, and an `@apply` of a removed utility breaks the build. Turning it on belongs at the end of the migration.
- Everything else in the example that the config doesn't use, such as a snippet no node extends or a `fluid` range no size uses, comes out, along with every reference to it.

Done when the config holds each key above: from the proposal, every role, step, mod, element, preset, range and legacy entry it names, with its values; from the suggested roles, `mark` under `elements` and not `mods`, `<kbd>` in one element's tags, and only colors the project's theme defines.

## 3. Wire it up

- **CSS import**: put the Tailwind entry's imports, the `@source not` lines for the other generated files, and its `@theme` blocks in the order the [quick start](https://github.com/klink-ing/typesail#quick-start) gives, with each path from the entry to the out dir. Without the `@source not` lines, Tailwind builds every class the manifest names.
- **Generate script**: `"typography": "typesail generate --out <out dir>"` in `package.json`.
- **CI**: in the job from step 1, after the install and before the lint and build, a step that runs the check command, `<package manager> typesail generate --out <out dir> --check`. Without CI, give the user the command in the report.
- **Lint**: the README's setup for the project's linter ([ESLint](https://github.com/klink-ing/typesail#eslint), [oxlint](https://github.com/klink-ing/typesail#oxlint)), reaching every source file that holds classes (through ESLint's `files`, or oxlint's paths in the lint script), with the manifest path from the out dir. Without a linter, ask the user which one to add.
- **tailwind-merge**: if the project merges classes, give its `twMerge` the generated config ([tailwind-merge](https://github.com/klink-ing/typesail#tailwind-merge)).
- **Generated files**: the [quick start](https://github.com/klink-ing/typesail#quick-start) commits them; check that `.gitignore` lets them through.

Done when each item is in place.

## 4. Generate and verify

1. [Generate](#generate).
2. Check that every typesail class a legacy replacement names is in the generated `typography.classes.json`, under `styles`, `mods` or `rich`: generate leaves that unchecked.
3. From the proposal, check the same for every class in the Mapping's New style cells, without its variant prefixes: the markup moves onto those classes later, so each must be in `typography.classes.json`. A missing one is a step, weight, mod or preset the config lacks: add it from the proposal and generate again.
4. Run the lint script. It runs without a config error, and its typesail reports are the migration's starting count.
5. Build the project.

Done when generate exits 0, the check passes, every class the legacy replacements and the Mapping name exists, the lint runs and reports, and the build passes.

## 5. Report

Tell the user:

- the files `typesail-init` wrote or changed, and the typesail version pinned;
- the start: the proposal it built from, or the suggested roles and why, with each color that replaced one of the example's;
- the legacy map in the config;
- the lint's typesail reports, counted by rule and by file: the migration's to-do list, with the proposal's Mapping giving each combination's new style. The lint reads only JavaScript and TypeScript, and only the places [Where classes are read](https://github.com/klink-ing/typesail#where-classes-are-read) lists, so it misses classes in `index.html` and other markup, in template-literal constants it can't follow, and in strings passed in props such as `textSize="text-[22px]"`: its count understates the work. The Mapping lists those sites too;
- on the suggested roles, in a project with type of its own: that its type classes and raw type utilities aren't mapped, so `legacy-class` flags none of them. `typesail-migrate` stops once a project has typesail, so the legacy map comes by hand: an entry for each type class step 1 noted, as [Legacy classes](https://github.com/klink-ing/typesail#legacy-classes) shows;
- dead CSS: the classes the proposal's Legacy map lists as unused;
- any warning left from step 4, and why;
- next steps: move markup onto the new classes (the [`legacy-class`](https://github.com/klink-ing/typesail#rules) fix applies the replacements), then turn on [`tailwind.reset`](https://github.com/klink-ing/typesail#tailwind) once the raw utilities are gone.

Done when the report is sent.
