---
name: typesail-init
description: Set up typesail (@klinking/typesail), the typography system for Tailwind v4, in a project that doesn't have it yet: install it, write typography.config.ts with a legacy map drafted from the project's own type classes, and wire up the CSS import, the generate script, the CI check and the lint. Use when the user wants to add typesail to a project.
---

# typesail-init

<!-- shared:intro -->

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads. This skill drives typesail's CLI and lint, and makes its changes in the user's repo as ordinary edits the user reviews.

<!-- /shared:intro -->

Set typesail up in a Tailwind v4 project in one pass: install it, write `typography.config.ts` with a `legacy` map drafted from the project's own type classes, wire up the CSS import, the generate script, the CI check and the lint, and generate. Markup stays as it is: moving pages onto the new classes comes later, with the lint as the to-do list.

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
- **Tailwind entry**: the CSS file that imports `tailwindcss`.
- **Linter**: ESLint (`eslint.config.*`) or oxlint (`oxlint.config.ts`, `.oxlintrc.json`), its config file, the package script that runs it (the **lint script**), and the paths that script lints.
- **CI**: the workflow job that runs the project's checks.

A project with neither a config nor an `@klinking/typesail` dependency doesn't have typesail yet: `typesail-migrate` and `typesail-init` carry on, and every other typesail skill stops and offers `typesail-init`. With either one, `typesail-migrate` and `typesail-init` stop and offer `typesail-sync`, `typesail-audit` and `typesail-add-role`.

<!-- /shared:survey -->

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

`tailwindcss` must be v4; on v3, stop and tell the user typesail needs v4. The Tailwind entry's folder is the **out dir**, where the generated files will go.

Then install `@klinking/typesail@alpha` at an exact version, as the [quick start](https://github.com/klink-ing/typesail#quick-start) does, and note the version it pinned.

Done when every item has a value or "none", and `package.json` pins an exact typesail version.

## 2. Inventory the project's type

The config and the legacy map are both drawn from this:

- **Type classes**: every class the project defines that sets a [type property](https://github.com/klink-ing/typesail#styles), by plain CSS, `@apply`, `@utility` or a plugin (the typography plugin's `prose`, for one). For each: where it's defined, what it sets, and how many times the markup uses it, in which files. Count uses the way Tailwind finds classes: in class attributes, class-building calls such as `cn()`, and string constants.
- **Raw type utilities**: the combinations of Tailwind type utilities the markup uses (`text-sm leading-6`, `text-3xl font-bold tracking-tight`), with counts. They show which sizes and weights the project's text needs.
- **Fonts and colors**: the `--font-*` variables text uses, and the colors of links, muted text and highlights.

Done when every class that sets a type property is listed with how often the markup uses it, zeros included, and the raw combinations are tallied.

## 3. Plan the roles

Map the inventory onto roles, sizes and weights ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights)), starting from the [suggested names](https://github.com/klink-ing/typesail#suggested-names) and keeping only the roles the project has text for. Take each size's values from the inventory, so the project's text keeps the sizes it has now.

Done when every type class and every common raw combination from step 2 has a style it maps to, or a note on why none fits.

## 4. Draft the legacy map, and review it with the user

Draft one entry for each type class from step 2 that the markup uses. [Legacy classes](https://github.com/klink-ing/typesail#legacy-classes) has the two forms, and [`legacy-class`](https://github.com/klink-ing/typesail#rules) what the lint does with each:

- A **replacement** when one set of classes matches the old class's look wherever it's used. Name styles and mods from the plan, and carry along any non-type utilities the old class applied: `caption: "type-body-200 text-gray-500"`.
- A **message** when the right class depends on the text around it, so a person has to pick.

A class the markup never uses gets no entry. Keep it for the report, as dead CSS.

Show the user the plan from step 3 and the draft map as a table: old class, where it's defined, times used, entry, and why. Ask them to approve it or change entries, and wait for the answer before writing the config.

Done when the user has approved the map, with their changes applied.

## 5. Write the config

Start from the [example config](#the-readme-is-the-reference) at the pinned version, saved as `typography.config.ts` in the project's root. Its comments explain each option, and its values are the starting values. Make it the project's:

- Import from `@klinking/typesail`.
- `roles`: the plan from step 3, with the project's fonts.
- `elements`: the seven built-in elements ([Elements and mods](https://github.com/klink-ing/typesail#elements-and-mods) lists them), each on its default tags, with values that fit the project, such as its link color. Undo the two places where the example departs from that ([Declaring elements and mods](https://github.com/klink-ing/typesail#declaring-elements-and-mods) has the rules they would break):
  - `code`'s `tags` and the `kbd` element: delete both, so `code` styles `<kbd>` again. Keep them only when the project styles `<kbd>` as keys.
  - the `mark` mod: move its values onto the `mark` element, and delete it from `mods`. The element makes `type-mod-mark` too.
- `mods`: the example's other mods that the plan or the legacy map uses.
- `rich`: presets for the project's rich text (rendered Markdown, CMS content, chat), and at least `default`. Every preset gets `blocks`, starting from the example's block values, and `headings` mapped onto the plan's styles ([Rich presets](https://github.com/klink-ing/typesail#rich-presets)).
- `tailwind`: `css` set to the Tailwind entry ([Tailwind](https://github.com/klink-ing/typesail#tailwind)). Leave `reset` out: the project's CSS and markup still use the utilities it removes, and an `@apply` of a removed utility breaks the build. Turning it on belongs at the end of the migration.
- `legacy`: the approved map.
- Anything else in the example that the project doesn't need, such as a `stat` role without stat cards or a `fluid` range no size uses, comes out, along with every reference to it.

Done when the config holds each item above, `mark` is under `elements` and not `mods`, and `<kbd>` is in one element's tags.

## 6. Wire it up

- **CSS import**: put the Tailwind entry's imports and `@theme` blocks in the order the [quick start](https://github.com/klink-ing/typesail#quick-start) gives.
- **Generate script**: `"typography": "typesail generate --out <out dir>"` in `package.json`.
- **CI**: in the job from step 1, after the install and before the lint and build, a step that runs the check command, `<package manager> typesail generate --out <out dir> --check`. Without CI, give the user the command in the report.
- **Lint**: the README's setup for the project's linter ([ESLint](https://github.com/klink-ing/typesail#eslint), [oxlint](https://github.com/klink-ing/typesail#oxlint)), reaching every source file that holds classes (through ESLint's `files`, or oxlint's paths in the lint script), with the manifest path from the out dir. Without a linter, ask the user which one to add.
- **tailwind-merge**: if the project merges classes, give its `twMerge` the generated config ([tailwind-merge](https://github.com/klink-ing/typesail#tailwind-merge)).
- **Generated files**: the [quick start](https://github.com/klink-ing/typesail#quick-start) commits them; check that `.gitignore` lets them through.

Done when each item is in place.

## 7. Generate and verify

1. [Generate](#generate).
2. Check that every typesail class a legacy replacement names is in the generated `typography.classes.json`: generate leaves that unchecked.
3. Run the lint script. It runs without a config error, and its typesail reports are the migration's starting count.
4. Build the project.

Done when generate exits 0, the check passes, every replacement's classes exist, the lint runs and reports, and the build passes.

## 8. Report

Tell the user:

- the files `typesail-init` wrote or changed, and the typesail version pinned;
- the legacy map as approved;
- the lint's typesail reports, counted by rule and by file: the migration's to-do list;
- dead CSS from step 2;
- any warning left from step 7, and why;
- next steps: move markup onto the new classes (the [`legacy-class`](https://github.com/klink-ing/typesail#rules) fix applies the replacements), then turn on [`tailwind.reset`](https://github.com/klink-ing/typesail#tailwind) once the raw utilities are gone.

Done when the report is sent.
