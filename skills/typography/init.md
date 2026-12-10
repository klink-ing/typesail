# typography init

Set typesail up in a Tailwind v4 project in one pass: install it, write `typography.config.ts` with a `legacy` map drafted from the project's own type classes, wire up the CSS import, the generate script, the CI check and the lint, and generate. Markup stays as it is: moving pages onto the new classes comes later, with the lint as the to-do list.

## 1. Survey and install

[Survey](SKILL.md#survey) the package manager, config, Tailwind entry, linter and CI, and also:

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

Start from the [example config](SKILL.md#the-readme-is-the-reference) at the pinned version, saved as `typography.config.ts` in the project's root. Its comments explain each option, and its values are the starting values. Make it the project's:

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

1. [Generate](SKILL.md#generate).
2. Check that every typesail class a legacy replacement names is in the generated `typography.classes.json`: generate leaves that unchecked.
3. Run the lint script. It runs without a config error, and its typesail reports are the migration's starting count.
4. Build the project.

Done when generate exits 0, the check passes, every replacement's classes exist, the lint runs and reports, and the build passes.

## 8. Report

Tell the user:

- the files `init` wrote or changed, and the typesail version pinned;
- the legacy map as approved;
- the lint's typesail reports, counted by rule and by file: the migration's to-do list;
- dead CSS from step 2;
- any warning left from step 7, and why;
- next steps: move markup onto the new classes (the [`legacy-class`](https://github.com/klink-ing/typesail#rules) fix applies the replacements), then turn on [`tailwind.reset`](https://github.com/klink-ing/typesail#tailwind) once the raw utilities are gone.

Done when the report is sent.
