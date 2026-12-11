---
name: typesail-migrate
description: Propose a typesail (@klinking/typesail) type system for a Tailwind v3 or v4 project that has type of its own, in typography.proposal.md for the user to approve. Use when the user wants to move a project's type to typesail or consolidate it into a system, or revise a typesail proposal.
---

# typesail-migrate

<!-- shared:intro -->

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads.

<!-- /shared:intro -->

This skill plans that config for a project that already sets its own type. It reads every place the project sets type, resolves each through the project's own Tailwind, and writes `typography.proposal.md`: roles, steps and weights that merge near-duplicate styles, mods for the treatments that recur across roles, element values for inline tags, rich presets for the areas that render rich text, fluid sizes for recurring responsive pairs, a table mapping every current class and combination to its new style, and a legacy map. The user edits and approves the proposal, and `typesail-init` builds the config from it.

A project may already have a type system: a scale in its theme, such as `--text-heading-1`, or a text component with variants. The proposal then keeps it: each of its styles becomes one role and step, under its own name where typesail allows, and only the drift around it merges.

The proposal is the only file this skill writes in the project. The scripts run from a temporary folder, read the project, and write their output there.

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

## The proposal

`typography.proposal.md`, in the project's root. `draft.mjs` writes every section but the roles, with `?` in each cell left to fill. Each cell `typesail-init` reads takes the format [Proposal cells](#proposal-cells) gives. In order:

- **Status**: `draft` until the user approves the proposal, then `approved`. Below it, the Tailwind version, entry and (on v3) config the values came from, on v3 a line saying `typesail-init` needs Tailwind v4 first, and the thresholds: two values no further apart than these are near-duplicates.
- **System**: only for a project with a type system of its own ([step 2](#2-inventory-the-projects-type-and-draft-the-proposal)). A table of its defined styles, each with where it's defined, its values and uses, and the role, step and style it becomes, with the reason where its name changes. Then **Drift**: each combination that sets type outside the system, or changes one of its values, with the merges and outliers that take it.
- **Roles**: a `Default:` line with the style for `html` ([Top-level keys](https://github.com/klink-ing/typesail#top-level-keys) has `default`), then a `### <name>` section per role, with `Purpose:` and `Offers:` lines and a table of its steps: `| Step | Size | Leading | Tracking | Family | Other | Default face | Weights | Takes in |`. Other holds any other type property the step sets, such as uppercase, and Weights the offered weights that have a tracking or leading of their own at the step.
  - **Takes in** names what the step takes in, a line each, `<br>` between them: a row of Styles by size by its id (`S7`), a preset's heading that no step was near (`P1 h3`), or `Default`, the page's own text. After it come, in parentheses, the merges that bring it to the step, the fluid pair it's an end of, and `outlier` for an outlier mapped or kept here (`S8 (M3, M11)`, `S20 (F1)`, `S15 (outlier)`); then `keeps` and the utilities its uses keep for a value of their own (`` S9 (M3), keeps `leading-[1.35]` ``); then a note when one helps. Every id in Styles by size is in some step's Takes in.
- **Mods**: a row for each treatment other than size that two or more uses have: `| # | Treatment | Uses | Used by | Mod | Values | Roles |`. Mod is the mod's name, or `none:` and why. Values is the mod's config values. Roles lists the roles whose uses have the treatment, each with any value of its own, or `sets it itself` where its step's values include the treatment.
- **Elements**: a row for each element whose tags the markup uses: `| Element | Tags | Uses | Styled now by | Values |`. Values is the element's config values, or `none:` and why.
- **Rich presets**: a `### P<n>` section for each area that renders rich text, with its sites, a `Preset:` line with the preset's name, and a table of its parts as they render now: `| Part | Now | Proposal |`. The base's Proposal is the preset's `base` entry, and its `style` entry when it has one; a heading's is its `headings` entry, or `—` when it inherits the base; and a block's or an inline tag's is the `blocks`, `blockSpacing` or `elements` entries the preset gives it, or `—`.
- **Fluid sizes**: a row for each responsive size pair, `| # | Pair | Uses | Used by | Proposal | Range | Decision |`, then the named ranges, `| Range | From | To | Unit | Used by |`. Proposal is `fluid(min, max)` in rem, or `keep the breakpoints:` and why. Range is a range's name, or a range written inline when no other fluid size shares it. Decision is `pending` until the user picks `fluid` or `keep the breakpoints`.
- **Merges**: every pair of near-duplicate values, with both values, the difference, each side's uses and what uses the merged side. Keep is the more-used side, or on a tie the larger value. Proposal is `merge`, or `keep both` with where its values go instead: the draft merges each value into the most-used value near it (the larger on a tie) that isn't merged itself, so no two merges chain. Decision is `pending` until the user picks `merge` or `keep both`. With a system, each pair joins a value outside it to a defined style's value, and Keep is always the defined value.
- **Outliers**: values used once that no merge takes, each with the nearest kept value and the difference. With a system, every value outside it that no merge takes, however often it's used, with the nearest defined value. Proposal is `map to type-…` with the style the use takes, or `keep as is:` with the step the value gets.
- **Mapping**: every combination of type classes in the markup, and every combination of classes that set only a color or decoration (`text-blue-600 underline`), with what it resolves to, its uses and its sites (file, line, tag and component). A use is one site in the source, however many times it renders, and an option's uses are the calls that pick it ([step 3](#3-read-what-the-scripts-couldnt)). Every count in the proposal counts uses. New style is the style class it becomes, with variants as prefixes (`type-title-300 md:type-title-500`) and any mod classes after it, a preset's class (`type-rich-article`), or `none:` and why. Leftover is the classes that stay beside it, such as a color. Classes that set neither type nor text color nor decoration, such as padding or a background, aren't in the proposal.
- **Legacy map**: an entry for each of the project's own type classes that the markup uses, a kept scale's utilities included, with Entry and Why. Entry is the replacement's classes, or `message:` and the message.
- **Inventory**: the theme's type values, the project's type classes (used or not), the styles by size, each with its id (`S1` on), the sites the scripts couldn't read, and any variant key that's also a Tailwind utility, such as a `Text` variant named `overline`, with a new name for it.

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

## 1. Survey

[Survey](#survey) the config and the Tailwind entry. With several Tailwind entries, take the one the app's main module or layout imports, or ask the user. Then:

- **Tailwind version**: the `version` in the `tailwindcss/package.json` that the entry resolves (`node_modules/tailwindcss/package.json` beside it or above it). The scripts read Tailwind v3 and v4: on v2 or older, stop and tell the user.
- **On v3**: the **Tailwind config** is the `tailwind.config.*` the entry's `@config` names, or else the nearest one above the entry, usually in the project's root; the scripts read the theme and plugins from it. `typesail-init` needs Tailwind v4, so this skill plans the move now and the upgrade comes before `typesail-init`.
- **Installed**: the scripts load the project's own Tailwind, so its dependencies must be installed. When they aren't (the version above has no `package.json` to read), ask the user to install them, and wait.
- **Proposal**: whether `typography.proposal.md` exists. One that does holds earlier work: read it, and go to [step 7](#7-review-it-with-the-user) unless the user asks for a fresh inventory.
- **Temp folder**: run `mktemp -d` and note the path it prints. It's `$T` below: write the path out in each command, since a shell variable doesn't outlast its command.

<!-- shared:baseline -->

Save the **baseline** before anything else runs: from the project's root, the output of `git status --porcelain --ignored`, in a file outside the project. The file's time marks the start, for the check at the end.

<!-- /shared:baseline -->

Here that file is `$T/baseline`.

Done when the project has neither a config nor a typesail dependency, the Tailwind entry (and on v3 its config) is named, Tailwind is v3 or v4 and installed, and the baseline is saved.

## 2. Inventory the project's type and draft the proposal

Install the scripts from the `scripts` folder beside this file into `$T`, and run them from there. `npm i` needs the network once; everything after it reads the project and writes to `$T`:

```sh
cp <this skill's folder>/scripts/* $T/ && (cd $T && npm i --no-audit --no-fund --silent)
node $T/inventory.mjs <project root> <project root>/<tailwind entry> > $T/inventory.jsonl
node $T/tally.mjs $T/inventory.jsonl > $T/tally.json
node $T/draft.mjs $T/tally.json > $T/proposal.md && cp $T/proposal.md <project root>/typography.proposal.md
```

- `inventory.mjs` loads the project's Tailwind, lists the theme's type values and breakpoints (v4's `@theme`, or the v3 config's `theme`) and the classes the project defines (in CSS, with `@apply`, with `@utility` or through a plugin), and reads every file Tailwind scans for class sites: class attributes, `cn`/`clsx`-style calls, cva and tv variants, string constants, size maps and template literals, with their tags and components. Tailwind's own scanner (on v3, its `content` globs and extractor) then finds the type classes outside every site it read. It also lists the inline tags in the markup (`<a>`, `<strong>`, `<code>` and the rest), the project's own CSS rules for them, the elements that render HTML or Markdown they're given, and what each container class, such as `prose`, does to the elements inside it.
- `tally.mjs` groups the sites by combination and counts each one's uses. Each value comes from the project's Tailwind build: its theme, its arbitrary values and its variants.
- `draft.mjs` pairs the near-duplicates, proposes the merges, finds the outliers (`--size`, `--leading` and `--tracking` change the thresholds, which the draft's status gives), lists the treatments, inline tags, rich text areas and responsive pairs for steps 4 and 5, and writes the draft.
- `resolve.mjs <entry>` resolves any combination you type, one per line on stdin, for the cases below.

On v3, when the Tailwind config is somewhere else, such as a path the PostCSS config passes to `tailwindcss`, add `--config <its path>` to each `inventory.mjs` and `resolve.mjs` command.

When a script fails, fix the cause (a CSS file that isn't the Tailwind entry, dependencies not installed) and run it again.

Then look for a type system of the project's own:

```sh
node $T/system.mjs $T/tally.json
```

It lists the project's **scale**, the theme's sizes under names Tailwind's theme doesn't have, such as `--text-heading-1` (on v3, a `heading-1` in the config's `fontSize`), or all of them when the theme resets Tailwind's with `--text-*: initial`; its **type classes**, its own classes that set a size, through `@utility`, `@apply`, CSS or a plugin; and its **text components**, each component variant whose options all set the size of its text, such as a `Text` component's `variant`. Then it counts the markup's type uses that go through them, and lists the combinations that don't.

The project has a system when it defines a scale, type classes or a text component and uses them consistently: most of the markup's type goes through it, and what doesn't is drift around it, such as a raw `text-sm` where the scale's caption was meant. The report counts each option's calls. The report leaves out a variant that sizes a control, such as a button's, one keyed by sizes alone (`sm`, `lg`) in a component not named for text, which sizes a widget such as a badge, and a condition's two branches. A text component that a few calls use, beside raw utilities everywhere else, isn't a system.

With a system, draft again with `--system`, naming `scale`, `classes` and each text component to keep, and copy the result over the first draft:

```sh
node $T/draft.mjs $T/tally.json --system scale,Text > $T/proposal.md && cp $T/proposal.md <project root>/typography.proposal.md
```

Its System section names each defined style's role and step, and its merges take only the values near a defined style's. Without a system, keep the first draft.

Done when every command exits 0, the project's root has the draft, and the draft has a System section if, and only if, the project has a system.

## 3. Read what the scripts couldn't

The scripts read each file on its own, and a component's calls only where their props are literals, so some sites need their callers read. First the options, since their marks change the counts:

- **Options**: a site that's one of a cva variant's options, a map's values or a condition's branches names its option in its Sites note (`size=lg`), with the calls that pick it: by the prop's value, by its default when a call leaves the prop out, or by leaving out a variant with no default. Each call is one use. An option no call picks is marked `doesn't render`: it has no use, so it joins no merge, outlier or style, and keeps its Mapping row. An option marked `?` is one the scripts couldn't settle: a call passes a value they can't read (`maybe at`), or they found no call. Read those calls, and anywhere else the component renders, and write a line for each `?` option in `$T/renders.txt`: the class site, the option as its note names it, and `renders` with each call that picks it as `file:line`, or `doesn't render` and why:

  ```
  src/components/Badge.tsx:17 size=sm: renders, src/pages/Home.tsx:33 passes the page's size, always sm
  src/components/Badge.tsx:17 size=md: doesn't render, the page's size is always sm
  ```

  Then tally and draft again with the marks, adding `--system` as in step 2 when the project has a system:

  ```sh
  node $T/tally.mjs $T/inventory.jsonl --renders $T/renders.txt > $T/tally.json
  node $T/draft.mjs $T/tally.json > $T/proposal.md && cp $T/proposal.md <project root>/typography.proposal.md
  ```

Then, in the new draft:

- **Not read**: each line under Not read in the draft's inventory is a class site whose classes the scripts couldn't follow, such as a prop or a function's result. Find where its classes come from, such as the places that pass the prop; a string in a prop the lint doesn't read already has a Mapping row, with its site noted. Replace the `?` after the line's `From:` with each place and the classes it passes, `; ` between them (`` From: src/pages/Post.tsx:22 `text-sm font-medium` ``), or with `none:` and why (`From: none: no caller passes it`).
- **Tags from props**: a `<Tag>` site takes its tag from a prop. After each option that renders, put `as` and the tag it renders in: ``level=2 as `<h2>`, called at src/pages/Post.tsx:23``. A string passed in a prop renders in the component's element: replace the `?` after its `renders in` with that element's tag and site, ``renders in `<aside>` at src/components/Note.tsx:4``.

A combination you find that the Mapping lacks: resolve it with `resolve.mjs` and add its row, with its uses and sites.

Done when no `?` is left under Not read or in a Sites cell, and each combination you found has a Mapping row.

## 4. Plan the roles

Plan from the draft's **Styles by size**, taking each merge's proposal, each fluid size's, and each outlier's once you set it, as the user's decision for now: the user makes the real ones in step 7. Read [Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights), [Styles](https://github.com/klink-ing/typesail#styles) and [Fluid sizes](https://github.com/klink-ing/typesail#fluid-sizes) first.

A container's own text, such as `prose-lg`'s 18px, is a style in Styles by size like any other: it renders, and its site is one use, so a container's own size joins the merges and outliers, and the preset's base is the step it lands on. The headings and blocks inside a container don't join them: the content decides how many there are, so they have no uses to weigh, and step 5 maps each one to a step.

- **An existing system**: with a System section, plan one step for each of its defined styles, under the role, step and style its row names, and write each role's purpose from its sites. The step's size, leading and tracking are its defined style's: the drift's merges bring the drift to them. A leading defined as a length is written as the unitless ratio it gives at the step's size (`1rem` at 12px is `1.3333`): it renders the same, and typesail warns about a fixed leading in a style whose text an element or mod resizes ([Declaring elements and mods](https://github.com/klink-ing/typesail#declaring-elements-and-mods)). Keep each Reason, and change a name only when the user asks. A step beyond the system is only for an outlier kept as is, in the role its text belongs to. The Roles, Steps and Values bullets below don't rename, renumber or change a defined style's step.
- **Outliers**: decide each first, and write its Proposal once the steps have names: `map to` the nearest style, choosing by where its text sits when two are equally near (with variants, where the text beside it has them), or `keep as is` when it's deliberate, such as a one-off display size. Give a kept value its step. An outlier that a mod gives exactly, such as an uppercase use's tracking that `caps` sets, maps to its style with that mod: `map to type-body-200 type-mod-caps` (step 5 plans the mods). An outlier a merge removes, such as a leading in px that matches once its size merges, maps to the nearest style.
- **Roles**: name each after where its text appears, which the tags and components in the Mapping's Sites show. Start from the [suggested names](https://github.com/klink-ing/typesail#suggested-names), with a name of the same kind where none fits, and keep only the roles the project has text for. Write each role's purpose from those sites.
- **Steps**: a step is one of its role's sizes ([Styles](https://github.com/klink-ing/typesail#styles)), so number each role's steps on their own, smallest first: 100, 200, 300 and on. A role with one step has step 100, and a step added later between two others takes a number between theirs, such as 250. Two roles' steps at the same size needn't share a number: `body-300` and `title-100` can both be 18px.
- **Fluid steps**: a pair the Fluid sizes table drafts as `fluid()` is one step, in the role its uses are in, with that fluid size, numbered by its larger end and after a static step of that size. Its leading and tracking are its larger end's, since the pair was designed up to it, and its Takes in has both ends, each marked with the pair (`S20 (F1)`), and a note on what the smaller end's leading or tracking changes. Its two ends need no static steps of their own unless other uses have them. A pair the table keeps stays two steps, with variants. The draft names each range several fluid sizes share, and calls the one most of them use `default`, which `fluid()` uses with no range of its own.
- **Weights**: at each step, the weight most of its uses have is the default face; on a tie, the one with more uses across the role's other steps. Offers counts against each step's own default face: the role offers every weight a step's uses have other than that step's default face. An offered weight makes a class at every step but the ones whose default face it is ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights) has `offers`, and [Weights and faces](https://github.com/klink-ing/typesail#weights-and-faces) the names). A use with no weight of its own takes the one it inherits, usually regular.
- **Values**: a step's size, leading, tracking, family and other properties are the ones most of its uses have, after the proposed merges. On a tie, take the default face's. A treatment the Mods table lists, such as uppercase, is a step value only when all the role's uses have it, as a label role's uppercase; otherwise step 5 makes it a mod or leaves it over. A tracking that comes with such a treatment goes with it, whatever most uses have: into the step's values when the step sets the treatment, and otherwise into the mod, so the step's tracking is the one most of its uses without the treatment have. A use whose value still differs keeps it, as it is after its own merges: note it with `keeps` in Takes in, and step 6 keeps the utility that sets it as a leftover, an arbitrary one such as `leading-[1.35]` where no theme utility does, so its look doesn't change. Where every use of one offered weight at a step shares a tracking or leading of its own, give it to that weight in the step's Weights instead ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights) has `weights` under a size).
- **Inherited values**: a use that sets no family has the page's: `var(--font-sans)` unless the project's CSS sets another on `html` or `body`. On v3 that's the config's `fontFamily.sans`, which the upgrade to v4 makes `--font-sans`: write `var(--font-sans)`, since `typesail-init` reads the proposal on v4. Inherited leading is the parent's, 1.5 on a page that only Tailwind's preflight styles.
- **Default**: the body step for text with no class of its own, at the page's size: 16px unless the project's CSS sets another on `html` or `body`. Plan that step if no use has it. When choosing its default face, count that text as one regular use; it doesn't count in the merges.

Write the `## Roles` section in the format of [The proposal](#the-proposal) and [Proposal cells](#proposal-cells).

Done when every id in Styles by size is in some step's Takes in, every outlier has its Proposal, and the Roles section has its `Default:` line.

## 5. Plan the mods, elements and rich presets

Plan each from the draft's tables, which list what the project does now. Read [Elements and mods](https://github.com/klink-ing/typesail#elements-and-mods), [Suggested names](https://github.com/klink-ing/typesail#suggested-names), [Declaring elements and mods](https://github.com/klink-ing/typesail#declaring-elements-and-mods), [Rich text](https://github.com/klink-ing/typesail#rich-text) and [Rich presets](https://github.com/klink-ing/typesail#rich-presets) first. Write values as [Proposal cells](#proposal-cells) gives config values: camelCase CSS, with a weight as a `face` name, a theme color as its variable (`var(--color-gray-500)`) and a font size relative to the text as `scale()` (`text-[0.9em]` is `scale(0.9)`).

- **Mods**: for each Mods row, find the roles its uses are in. A treatment in two or more roles becomes a mod: name it from the [suggested mods](https://github.com/klink-ing/typesail#suggested-names) when one fits, such as `caps` for uppercase with its tracking and `quiet` for a muted color, and otherwise give it a name of the same kind. Its values are the ones most of its uses have after the merges: for a transform, the tracking that comes with it. A role whose uses have another value gets it in Roles. Where a step's own values include the treatment, as a label step that's uppercase does, that role's uses take no mod class: write `sets it itself` beside the role, as the example config's `label` does with uppercase. Any other treatment is `none:` and why (`none: only body has it`, `none: the page's own color`), and stays where it is, in a step's values or a leftover.
- **Elements**: each Elements row's Values are how its tags look now: the project's rule for them, or else the classes most of its uses have. A tag with no class and no rule of the project's keeps the browser's look: `none:` and what it is (`none: the browser's italic`), and the element isn't declared. Classes on a use that differ from the element's values stay as that use's leftover in step 6. A property a preset or role gives an element must be in its Values too ([Declaring elements and mods](https://github.com/klink-ing/typesail#declaring-elements-and-mods) has the rule): add one the project doesn't set with the value the tag has now, as [`keep`](https://github.com/klink-ing/typesail#keep-base-and-scale) where that's the browser's own (`strong`: `color: keep`, `link`: `face: keep`).
- **Rich presets**: for each area under Rich presets:
  - **Preset**: a name for where its text appears, such as `article` or `comment`: `Preset: article` makes `type-rich-article`.
  - **base**: the style reference of the step the area's own text lands on in step 4. An area with no type class of its own takes the style of the text around it. A color or other CSS the container sets on its own element goes in the preset's `style`, so the preset's class alone keeps its look: `` `base: "paragraph-300"`<br>`style: { color: "var(--color-gray-700)" }` ``.
  - **Headings**: each heading the area sizes maps to the step of a heading role, such as `title`, whose size is within the size threshold of its own: `` `headings: { h2: "title-300" }` ``, with the difference as a note when it isn't exact (`: 30px → 32px`). A fluid step doesn't count: the heading's size would change with the viewport, which it doesn't now. A heading with no step that near gets a step of its own in that role, planned as step 4 plans one, with `P1 h1` in its Takes in. A heading the area doesn't size, such as one that only sets a family or that preflight leaves at the base's size, inherits the base: a family or other CSS it sets goes in a `blocks` entry under its tag (`` `blocks: { h5: { fontFamily: "var(--font-display)" } }` ``), and with none its Proposal is `—`.
  - **Blocks**: each block's CSS as a `blocks` entry, in em where the CSS has em, so the preset keeps its look (`` `blocks: { ul: { listStyle: "disc", paddingInlineStart: "1.5556em" } }` ``). A block keeps its weight as `fontWeight` (`blockquote: { fontWeight: 500 }`), which [Rich presets](https://github.com/klink-ing/typesail#rich-presets) allows in blocks. A heading's margins go in its own row. `p`'s margin is the preset's `blockSpacing` entry, `` `blockSpacing: "1.3333em"` ``; an area whose paragraphs have no margin now, as preflight leaves them, keeps that with `blockSpacing: "0"`.
  - **Inline tags**: an `elements` entry with the values the preset gives the tags inside it, where they differ from the Elements table's (`` `elements: { link: { face: "medium", style: { color: "var(--color-gray-900)" } } }` ``), or `—`. A weight the element can't take as a `face`, because the element sets a family as `code` does, goes in a `blocks` entry under its tag: `` `blocks: { code: { fontWeight: 600 } }` ``. In an area that styles none of its inline tags now, as one that renders HTML with no container class, the elements' values replace the browser's and preflight's look there: say so in the Proposal, or give the preset the values those tags have now. `keep` gives the browser's look, not preflight's, and `plain: true` gives it to `strong` and `em` ([Rich presets](https://github.com/klink-ing/typesail#rich-presets)): a link that preflight leaves alone needs `color: "currentColor"` and `textDecorationLine: "none"` instead.
  - **Other rules**: a `blocks` entry for each, so the area keeps its look, spacing included: `` `blocks: { "h2 + *": { marginTop: "0" } }` ``, `` `blocks: { li: { "&::marker": { color: "var(--color-gray-300)" } } }` ``. Leave out a rule that the preset's other parts already give or that only repeats another for older browsers, and name what you left out and why, on a `—` line. A rule that names the container itself, such as `.prose > :first-child`, has no block ([Rich presets](https://github.com/klink-ing/typesail#rich-presets) says why): leave it out and say what it did.

Done when every Mods row has a Mod, Values and Roles, every Elements row has Values, and every Rich presets area has a `Preset:` line and a Proposal in each row.

## 6. Map every combination, and draft the legacy map

Fill in every Mapping row:

- **New style**: the step its values land on after the proposed merges, with a weight suffix when its weight isn't the step's default, and variants carried over as prefixes. A pair the Fluid sizes table makes fluid maps to its fluid step, with no variant. A combination that sets no size takes it from its parent: map it by where it sits, or write `none:` with what it sets, such as a weight. A combination with no use, which only options that don't render have, maps to the nearest style, so the option still works if a call picks it later.
- **Mods**: add the class of each mod whose treatment the combination has, unless its role sets it itself: `type-body-200 type-mod-quiet`. The classes that gave the treatment leave Leftover; a value of the use's own that differs from the mod's stays, as step 4 keeps one.
- **Inline tags**: a combination that sets no size, used only on an element's tags, maps to `none:` and that element, such as `none: the strong element gives it`. Classes whose values differ from the element's stay in Leftover.
- **Color or decoration alone**: a row of classes that set only a color or decoration maps to what gives that look from now on. On an element's tags, that's `none:` and the element (`none: the link element gives it`). Elsewhere, it's the class of the mod or element with that treatment, which works without a style class (`type-mod-quiet`, or `type-mod-link` on a `<button>` that looks like a link), or `none:` and why it stays as it is (`none: a one-off color`), with its classes in Leftover. Where its sites take different classes, the row's New style is the one most take, and each other site gets a line of its own, as [Proposal cells](#proposal-cells) gives. In any row, a class on an element's tag whose value the element now gives leaves Leftover, such as `text-blue-600` on an `<a>` once the link element is blue-600.
- **Leftover**: the classes that set no type property start there. Add the utility for each value step 4 left a use with, and the class that undoes an element's new value on a use that doesn't have it now, such as `no-underline` on an `<a>` that has none once the link element underlines. Undo only a value that shows: an underline's offset, thickness and color show only with the underline, so a use with `no-underline`, or with an underline only on hover, takes no class for them.
- **Rich text**: a container's combination maps to its preset's class, `type-rich-article`, since the preset now gives its own text and the elements inside it their look. Its Leftover holds only the classes that set no type property, and none for the container's own color, which the preset's `style` gives. A site that takes a preset's class instead of its row's style, as an element that renders HTML with only `text-sm` on it does, gets a line of its own in New style, after the row's style.
- **A class's own extras**: a `?` line in Leftover names a value one of the project's classes sets beside its type, such as `eyebrow`'s color, and the utility that gives it. Replace the line with that utility.

Then fill in each Legacy map row from the Mapping rows of the class's uses. [Legacy classes](https://github.com/klink-ing/typesail#legacy-classes) has the two forms, and [`legacy-class`](https://github.com/klink-ing/typesail#rules) what the lint does with each:

- A **replacement** when one set of classes matches the old class's look wherever it's used: its new style, plus any leftover the class applied, such as a color, type leftovers included.
- A **message** when the right class depends on the text around it, so a person has to pick, or when no style class gives its look.
- A **container class**, such as `prose`, gets its preset's class as its entry, a replacement, when all its uses map to the one preset, and a message naming each area's preset otherwise. A **modifier class**, which changes a container class beside it as `prose-lg` and `prose-invert` change `prose`, gets a message that its preset now gives its look and that it can go: `message: type-rich-article sets this now: remove it`. A replacement could only swap it for other classes, and no class gives its look alone.

A kept scale's utility, such as `text-heading-1`, is replaced by its defined style's class, `type-heading-1`: the classes beside it in the markup stay, and set what it didn't.

The lint's fix swaps one class for its replacement, so a type class beside it stays: `text-body font-semibold` becomes `type-body-100 font-semibold`, and [`no-raw-type-utilities`](https://github.com/klink-ing/typesail#rules) then flags `font-semibold`, with no fix, until someone writes the Mapping's New style, `type-body-100-semibold`. A legacy entry can't remove a class beside it, so one pass can't finish such a site. Say so in the entry's Why, with the classes that stay and where.

Done when no placeholder is left: no `?` follows a space or starts a line.

## 7. Review it with the user

The user decides every merge, outlier and responsive pair, and approves the proposal. Show them, in one message:

- with a system, each defined style's role and step, each name that changed and its reason, and the drift;
- the roles, each with its steps' sizes and what each takes in;
- each merge: both values, the difference, each side's uses, what uses the merged side, and the proposal, with any tie it notes;
- each outlier and its proposal;
- each mod with its values and roles, each element's values, and each preset with its base, its inline tags' values, and its headings' styles and how far each is from its size now. A preset's blocks and other rules copy the CSS as it renders now, so give them one line: how many it copies, and only those it changes or leaves out, and why;
- each responsive pair, its proposal and its range, and what a fluid size changes: its text grows between 20rem and the breakpoint instead of jumping at it;
- each variant key that's also a Tailwind utility, and the new name the draft gives it;
- each value a use keeps as a leftover: it's a type utility, so [`no-raw-type-utilities`](https://github.com/klink-ing/typesail#rules) will flag it until the system takes its value in, such as by a merge or a step of its own;
- each choice step 4 left to you that could have gone either way;
- the legacy map.

Ask for a decision on each merge (`merge` or `keep both`), each outlier and each responsive pair (`fluid` or `keep the breakpoints`), and any other change, and wait for the answer. The user may also have edited the file: read it again before changing it. Then:

- Record each decision in its row. A value merges into one value at most: when the decisions merge one into two, ask which.
- Where the user's decisions differ from the proposals, plan again from step 4 for the steps they touch, and from step 5 for the mods, elements and presets they touch, and update the Roles, Mapping and Legacy map rows that follow from them.
- Apply the user's other changes. A new threshold means a new draft: run `draft.mjs` with it into `$T`, with `--system` as before, and carry each filled cell over to the new file.

Repeat until the user approves. Then set the status to `approved`.

Done when every merge and responsive pair has a decision, every outlier a confirmed proposal, and the status is `approved`.

## 8. Report

<!-- shared:changes -->

Check what changed since the baseline. From the project's root, `git status --porcelain --ignored` prints what the baseline holds, and `find . -path ./.git -prune -o -newer <baseline file> -print` lists each file written since, a file that was already changed or ignored included, and each folder a file was added to. Every other line is a change: name its file.

<!-- /shared:changes -->

The only change is `typography.proposal.md`, with the project's root listed as the folder it was added to.

Tell the user:

- the proposal's path and status;
- the counts: combinations mapped, roles and steps (with a system, the defined styles kept), merges accepted and kept apart, mods, elements, rich presets and fluid sizes;
- the project's type classes the markup never uses, from the inventory: dead CSS;
- the changes check above;
- next step: `typesail-init`, which builds the config from the approved proposal; on v3, upgrading the project to Tailwind v4 comes first.

Done when the report is sent.
