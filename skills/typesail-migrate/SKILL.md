---
name: typesail-migrate
description: Propose a typesail (@klinking/typesail) type system for a Tailwind v3 or v4 project that has type of its own, writing only typography.proposal.md. It inventories every type class and utility combination through the project's own Tailwind, merges near-duplicate styles into roles, steps and weights (or maps a type scale or Text component the project already has across one to one, merging only the drift around it), and maps each current class to its new style. Use when the user wants to move a project's existing type to typesail, consolidate its type into a system, or revise a typesail proposal.
---

# typesail-migrate

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads. This skill plans that config for a project that already sets its own type. It reads every place the project sets type, resolves each through the project's own Tailwind, and writes `typography.proposal.md`: roles, steps and weights that merge near-duplicate styles, a table mapping every current class and combination to its new style, and a legacy map. The user edits and approves the proposal, and `typesail-init` builds the config from it.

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
- **Tailwind entry**: the CSS file that imports `tailwindcss`.
- **Linter**: ESLint (`eslint.config.*`) or oxlint (`oxlint.config.ts`, `.oxlintrc.json`), its config file, the package script that runs it (the **lint script**), and the paths that script lints.
- **CI**: the workflow job that runs the project's checks.

A project with neither a config nor an `@klinking/typesail` dependency doesn't have typesail yet: `typesail-migrate` and `typesail-init` carry on, and every other typesail skill stops and offers `typesail-init`. With either one, `typesail-migrate` and `typesail-init` stop and offer `typesail-sync`, `typesail-audit` and `typesail-add-role`.

<!-- /shared:survey -->

## The proposal

`typography.proposal.md`, in the project's root. `draft.mjs` writes every section but the roles, with `?` in each cell left to fill. In order:

- **Status**: `draft` until the user approves the proposal, then `approved`. Below it, the Tailwind version, entry and (on v3) config the values came from, on v3 a line saying `typesail-init` needs Tailwind v4 first, and the thresholds: two values no further apart than these are near-duplicates.
- **System**: only for a project with a type system of its own ([step 2](#2-inventory-the-projects-type-and-draft-the-proposal)). A table of its defined styles, each with where it's defined, its values and uses, and the role, step and style it becomes, with the reason where its name changes. Then **Drift**: each combination that sets type outside the system, or changes one of its values, with the merges and outliers that take it.
- **Roles**: a `Default:` line with the style for `html`, as a style reference such as `body-300` ([Top-level keys](https://github.com/klink-ing/typesail#top-level-keys) has `default`), then a `### <name>` section per role, with `Purpose:` and `Offers:` lines (the role's offered weights, or `none`) and a table of its steps: `| Step | Size | Leading | Tracking | Family | Other | Default face | Weights | Takes in |`.
  - Size is in px and rem: `12px / 0.75rem`.
  - Other is any other type property the step sets, such as `uppercase`.
  - Weights lists the offered weights that have a tracking or leading of their own at this step: `bold: -0.025em`.
  - Takes in lists the inventory's styles the step replaces, with the merges that bring them (`13px / 1.35 (M1)`) and any value a use keeps as a leftover (`12px / 0.08em, keeps tracking-label`).
- **Merges**: every pair of near-duplicate values, with both values, the difference, each side's uses and what uses the merged side. Keep is the more-used side, or on a tie the larger value. Proposal is `merge`, or `keep both` with where its values go instead: the draft merges each value into the most-used value near it (the larger on a tie) that isn't merged itself, so no two merges chain. Decision is `pending` until the user picks `merge` or `keep both`. With a system, each pair joins a value outside it to a defined style's value, and Keep is always the defined value.
- **Outliers**: values used once that no merge takes, each with the nearest kept value and the difference. With a system, every value outside it that no merge takes, however often it's used, with the nearest defined value. Proposal is `map to type-…` with the style the use takes, or `keep as is:` with the step the value gets.
- **Mapping**: every combination of type classes in the markup, with what it resolves to, its uses and its sites (file, line, tag and component). A use is one site in the source, however many times it renders, and every count in the proposal counts uses. New style is the style class it becomes, with variants as prefixes (`type-title-300 md:type-title-500`), or `none:` and why. Leftover is the classes that stay beside it, such as a color. Classes that set neither type nor text color nor decoration, such as padding or a background, aren't in the proposal.
- **Legacy map**: an entry for each of the project's own type classes that the markup uses, a kept scale's utilities included, with Entry and Why. Entry is the replacement's classes in backticks, or `message:` and the message.
- **Inventory**: the theme's type values, the project's type classes (used or not), the styles by size, and the sites the scripts couldn't read.

## 1. Survey

[Survey](#survey) the config and the Tailwind entry. With several Tailwind entries, take the one the app's main module or layout imports, or ask the user. Then:

- **Tailwind version**: the `version` in the `tailwindcss/package.json` that the entry resolves (`node_modules/tailwindcss/package.json` beside it or above it). The scripts read Tailwind v3 and v4: on v2 or older, stop and tell the user.
- **On v3**: the Tailwind entry is the CSS file with the `@tailwind` directives, or with `@import "tailwindcss/base"`. The **Tailwind config** is the `tailwind.config.*` the entry's `@config` names, or else the nearest one above the entry, usually in the project's root; the scripts read the theme and plugins from it. `typesail-init` needs Tailwind v4, so this skill plans the move now and the upgrade comes before `typesail-init`.
- **Installed**: the scripts load the project's own Tailwind, so its dependencies must be installed. When they aren't (the version above has no `package.json` to read), ask the user to install them, and wait.
- **Proposal**: whether `typography.proposal.md` exists. One that does holds earlier work: read it, and go to [step 6](#6-review-it-with-the-user) unless the user asks for a fresh inventory.
- **Temp folder**: run `mktemp -d` and note the path it prints. It's `$T` below: write the path out in each command, since a shell variable doesn't outlast its command.
- **Baseline**: `git status --porcelain` from the project's root, saved to `$T/baseline`, for step 7.

Done when the project has neither a config nor a typesail dependency, the Tailwind entry (and on v3 its config) is named, Tailwind is v3 or v4 and installed, and the baseline is saved.

## 2. Inventory the project's type and draft the proposal

Install the scripts from the `scripts` folder beside this file into `$T`, and run them from there. `npm i` needs the network once; everything after it reads the project and writes to `$T`:

```sh
cp <this skill's folder>/scripts/* $T/ && (cd $T && npm i --no-audit --no-fund --silent)
node $T/inventory.mjs <project root> <project root>/<tailwind entry> > $T/inventory.jsonl
node $T/tally.mjs $T/inventory.jsonl > $T/tally.json
node $T/draft.mjs $T/tally.json > $T/proposal.md && cp $T/proposal.md <project root>/typography.proposal.md
```

- `inventory.mjs` loads the project's Tailwind, lists the theme's type values (v4's `@theme`, or the v3 config's `theme`) and the classes the project defines (in CSS, with `@apply`, with `@utility` or through a plugin), and reads every file Tailwind scans for class sites: class attributes, `cn`/`clsx`-style calls, cva and tv variants, string constants, size maps and template literals, with their tags and components. Tailwind's own scanner (on v3, its `content` globs and extractor) then finds the type classes outside every site it read.
- `tally.mjs` groups the sites by combination and counts each one's uses. Each value comes from the project's Tailwind build: its theme, its arbitrary values and its variants.
- `draft.mjs` pairs the near-duplicates, proposes the merges, finds the outliers (`--size`, `--leading` and `--tracking` change the thresholds from 1px, 0.1 and 0.01em) and writes the draft.
- `resolve.mjs <entry>` resolves any combination you type, one per line on stdin, for the cases below.

On v3, when the Tailwind config is somewhere else, such as a path the PostCSS config passes to `tailwindcss`, add `--config <its path>` to each `inventory.mjs` and `resolve.mjs` command.

When a script fails, fix the cause (a CSS file that isn't the Tailwind entry, dependencies not installed) and run it again.

Then look for a type system of the project's own:

```sh
node $T/system.mjs $T/tally.json
```

It lists the project's **scale**, the theme's sizes under names Tailwind's theme doesn't have, such as `--text-heading-1` (on v3, a `heading-1` in the config's `fontSize`), and its **text components**, each component variant whose options all set a size, such as a `Text` component's `variant`. Then it counts the markup's type uses that go through them, and lists the combinations that don't.

The project has a system when it defines a scale or a text component and uses it consistently: most of the markup's type goes through it, and what doesn't is drift around it, such as a raw `text-sm` where the scale's caption was meant. The report counts each of a component's options once, at its one class site: count its callers too. A component whose size variant sizes a control, such as a button's, isn't a text component, and one that a few places use, beside raw utilities everywhere else, isn't a system.

With a system, draft again with `--system`, naming `scale` and each text component to keep, and copy the result over the first draft:

```sh
node $T/draft.mjs $T/tally.json --system scale,Text > $T/proposal.md && cp $T/proposal.md <project root>/typography.proposal.md
```

Its System section names each defined style's role and step, and its merges take only the values near a defined style's. Without a system, keep the first draft.

Done when every command exits 0, the project's root has the draft, and the draft has a System section if, and only if, the project has a system.

## 3. Read what the scripts couldn't

The scripts read each file on its own, so some sites need their callers read:

- **Not read**: each line under Not read in the draft's inventory is a class site whose classes the scripts couldn't follow, such as a prop or a function's result. Find where its classes come from, such as the places that pass the prop; a string in a prop the lint doesn't read already has a Mapping row, with its site noted. Replace the line's `?` with what you found.
- **Options**: a site marked `one option` is one of a cva variant's options, a map's values or a condition's branches. Read its callers: an option renders when a caller passes it, or when it's the default and a caller leaves it out. Add `renders` or `doesn't render` to each option's Sites cell. Step 4 weighs only the options that render; each still keeps its row.
- **Tags from props**: a `<Tag>` site takes its tag from a prop. Name the tag each of its options renders in that option's Sites cell. A string passed in a prop renders in the component's element: add that element's tag to its Sites cell.

A combination you find that the Mapping lacks: resolve it with `resolve.mjs` and add its row, with its uses and sites.

Done when no `?` is left under Not read, each option's Sites cell says `renders` or `doesn't render`, and each combination you found has a Mapping row.

## 4. Plan the roles

Plan from the draft's **Styles by size**, taking each merge's proposal, and each outlier's once you set it, as the user's decision for now: the user makes the real ones in step 6. The draft's counts include the options that don't render: weigh the roles' values and faces without them, but keep the draft's merges and outliers, and in step 6 say where counting only rendered uses would change a Keep side, where a value goes or what's an outlier. Read [Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights) and [Styles](https://github.com/klink-ing/typesail#styles) first.

- **An existing system**: with a System section, plan one step for each of its defined styles, under the role, step and style its row names, and write each role's purpose from its sites. The step's size, leading and tracking are its defined style's: the drift's merges bring the drift to them. Keep each Reason, and change a name only when the user asks. A step beyond the system is only for an outlier kept as is, in the role its text belongs to. The Roles, Steps and Values bullets below don't rename, renumber or change a defined style's step.
- **Outliers**: decide each first, and write its Proposal once the steps have names: `map to` the nearest style, choosing by where its text sits when two are equally near (with variants, where the text beside it has them), or `keep as is` when it's deliberate, such as a one-off display size. Give a kept value its step. An outlier used only by options that don't render maps to the nearest style, since no one sees it, and so does one a merge removes, such as a leading in px that matches once its size merges.
- **Roles**: name each after where its text appears, which the tags and components in the Mapping's Sites show. Start from the [suggested names](https://github.com/klink-ing/typesail#suggested-names), with a name of the same kind where none fits, and keep only the roles the project has text for. Write each role's purpose from those sites.
- **Steps**: number each role's steps in hundreds, smallest first, as Styles describes. When two roles have a step at the same size, give both the same number if each role's order still allows it.
- **Weights**: at each step, the weight most of its rendered uses have is the default face; on a tie, the one with more uses across the role's other steps. The role offers every other weight its steps' uses have ([Weights and faces](https://github.com/klink-ing/typesail#weights-and-faces) has the names). A use with no weight of its own takes the one it inherits, usually regular.
- **Values**: a step's size, leading, tracking, family and other properties are the ones most of its rendered uses have, after the proposed merges. On a tie, take the default face's. A use whose value still differs keeps it, as it is after its own merges: note it in Takes in, and step 5 keeps the utility that sets it as a leftover, an arbitrary one such as `leading-[1.35]` where no theme utility does, so its look doesn't change. Where every use of one offered weight at a step shares a tracking or leading of its own, give it to that weight in the step's Weights instead ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights) has `weights` under a size).
- **Inherited values**: a use that sets no family has the page's: `var(--font-sans)` unless the project's CSS sets another on `html` or `body`. On v3 that's the config's `fontFamily.sans`, which the upgrade to v4 makes `--font-sans`: write `var(--font-sans)`, since `typesail-init` reads the proposal on v4. Inherited leading is the parent's, 1.5 on a page that only Tailwind's preflight styles.
- **Default**: the body step for text with no class of its own, at the page's size: 16px unless the project's CSS sets another on `html` or `body`. Plan that step if no use has it. When choosing its default face, count that text as one regular use; it doesn't count in the merges.

Write the `## Roles` section in the format of [The proposal](#the-proposal).

Done when every row of Styles by size is in some step's Takes in or an outlier's Proposal, and the Roles section has its `Default:` line.

## 5. Map every combination, and draft the legacy map

Fill in every Mapping row:

- **New style**: the step its values land on after the proposed merges, with a weight suffix when its weight isn't the step's default, and variants carried over as prefixes. A combination that sets no size takes it from its parent: map it by where it sits, or write `none:` with what it sets, such as a weight.
- **Leftover**: the classes that set no type property start there. Add the utility for each value step 4 left a use with.
- **Containers**: a class such as `prose` that styles the elements inside it becomes a rich text preset ([Rich text](https://github.com/klink-ing/typesail#rich-text)), named after where its text appears, such as `article`. Its New style is `rich text <name>:` with the style its own text takes and any classes in it that style its elements, such as `rich text article: type-paragraph-100, prose-headings:font-display`. This skill doesn't plan the preset's elements. Its Leftover holds only the classes that set no type property.
- **A class's own extras**: a `?` line in Leftover names a value one of the project's classes sets beside its type, such as `eyebrow`'s color, and the utility that gives it. Replace the line with that utility.

Then fill in each Legacy map row from the Mapping rows of the class's uses. [Legacy classes](https://github.com/klink-ing/typesail#legacy-classes) has the two forms, and [`legacy-class`](https://github.com/klink-ing/typesail#rules) what the lint does with each:

- A **replacement** when one set of classes matches the old class's look wherever it's used: its new style, plus any leftover the class applied, such as a color, type leftovers included.
- A **message** when the right class depends on the text around it, so a person has to pick, or when no style class gives its look, as with a container's elements.

A kept scale's utility, such as `text-heading-1`, is replaced by its defined style's class, `type-heading-1`: the classes beside it in the markup stay, and set what it didn't.

Done when no placeholder `?` is left: no cell or line is `?`, starts with `? ` or ends with ` ?`.

## 6. Review it with the user

The user decides every merge and outlier, and approves the proposal. Show them, in one message:

- with a system, each defined style's role and step, each name that changed and its reason, and the drift;
- the roles, each with its steps' sizes and what each takes in;
- each merge: both values, the difference, each side's uses (the rendered ones where they differ from the draft's), what uses the merged side, and the proposal, with any tie it notes;
- each outlier and its proposal;
- each value a use keeps as a leftover: it's a type utility, so [`no-raw-type-utilities`](https://github.com/klink-ing/typesail#rules) will flag it until the system takes its value in, such as by a merge or a step of its own;
- each choice step 4 left to you that could have gone either way;
- the legacy map.

Ask for a decision on each merge (`merge` or `keep both`) and outlier, and any other change, and wait for the answer. The user may also have edited the file: read it again before changing it. Then:

- Record each decision in its row. A value merges into one value at most: when the decisions merge one into two, ask which.
- Where the user's decisions differ from the proposals, plan again from step 4 for the steps they touch, and update the Roles, Mapping and Legacy map rows that follow from them.
- Apply the user's other changes. A new threshold means a new draft: run `draft.mjs` with it into `$T`, with `--system` as before, and carry each filled cell over to the new file.

Repeat until the user approves. Then set the status to `approved`.

Done when every merge has a decision, every outlier a confirmed proposal, and the status is `approved`.

## 7. Report

Check that the skill changed nothing else: `git status --porcelain` now prints the baseline from step 1 plus `typography.proposal.md`. Otherwise, name the files that changed.

Tell the user:

- the proposal's path and status;
- the counts: combinations mapped, roles and steps (with a system, the defined styles kept), merges accepted and kept apart;
- the project's type classes the markup never uses, from the inventory: dead CSS;
- the changes check above;
- next step: `typesail-init`, which builds the config from the approved proposal; on v3, upgrading the project to Tailwind v4 comes first.

Done when the report is sent.
