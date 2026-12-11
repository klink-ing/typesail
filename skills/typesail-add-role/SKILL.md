---
name: typesail-add-role
description: Add a role, a new kind of text with its sizes and weights, to the config of a project that has typesail (@klinking/typesail), with a name and steps that fit its other roles. Use when the user wants a new kind of text, text style or type role in typography.config.ts.
---

# typesail-add-role

<!-- shared:intro -->

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads. This skill drives typesail's CLI and lint, and makes its changes in the user's repo as ordinary edits the user reviews.

<!-- /shared:intro -->

Add a role to a project that already has typesail: ask what the text is for and how big it is, propose a name and steps that fit the system's rules and the project's other roles, write the role into `typography.config.ts`, regenerate, and check the result. Markup stays as it is: moving the text onto the new classes is the user's next step.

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

<!-- shared:generate -->

## Generate

The typesail skills that change the config or the package end their edits here:

1. Run the generate script. Fix each error it reports ([Errors and warnings](https://github.com/klink-ing/typesail#errors-and-warnings)) and run it again. Fix each warning, or note why it stays, for the report.
2. Run the check command.

Done when generate exits 0 and the check passes.

<!-- /shared:generate -->

## 1. Survey

[Survey](#survey) the package manager, config and generate script, and also:

- **Roles**: each role's name, purpose, face, offers and the snippets it extends, and each step's font size and leading. The generated `typography.md` has them resolved.
- **Prefixes**: the config's `prefix`, which the naming rules in step 3 depend on.

Done when each item has a value, and every existing step is listed with its font size and leading.

## 2. Ask the user

Ask in one message. Where the request already answers a question, put that answer in it for the user to confirm.

- **Purpose**: what the text is and where it appears. It becomes the role's `purpose` ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights)), so ask for one sentence like the other roles' purposes.
- **Sizes**: how many, and each one's font size and leading, or where the text appears now (a component, a page, a design) so the values can come from there.
- **Weights**: the default weight, and any others the text needs ([Weights and faces](https://github.com/klink-ing/typesail#weights-and-faces)).
- **Family and style**: the font family, plus any other type property the text always has, such as italic.

If the answer points at markup, read it and turn its utilities into values, using the Tailwind theme the project's entry CSS defines.

Done when the user has answered, and every size has a font size and a leading.

## 3. Propose the role

Compare the purpose with the existing roles first. If one already covers the text, show the user its classes and ask whether they'll do; carry on only if the user still wants a new role. Then draft:

- **Name**: a short noun for the kind of text, like the existing roles' names, that follows the naming rules in [Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights) and isn't taken. When the purpose matches one of the [suggested names](https://github.com/klink-ing/typesail#suggested-names), use that one.
- **Steps**: one per size, numbered as [Styles](https://github.com/klink-ing/typesail#styles) describes, smallest first. Line them up with the role the new text sits closest to, so equal steps are about equal sizes: a quote's 1.25rem size takes `200` when `title-200` is 1.25rem. Name that role in the proposal.
- **Values**: the family the way the other roles set it (a snippet they extend, or `style`), the default weight as `face`, the other weights as `offers`, and each size's font size and leading, in the units the other roles write them in. A size that should grow with the viewport or a container takes `fluid()` ([Fluid sizes](https://github.com/klink-ing/typesail#fluid-sizes)).
- **Elements and mods**: element and mod values for this role only where the text needs its tags to look different from elsewhere, such as `<em>` inside text that's already italic ([Declaring elements and mods](https://github.com/klink-ing/typesail#declaring-elements-and-mods)). Raise that case with the user rather than deciding it.

Show the user the role as it will appear in the config, the classes it makes (`type-quote-200`, `type-quote-200-bold`, …), and the role you lined the steps up with. Ask them to approve it or change it, and wait for the answer before writing.

Done when the user has approved the role, with their changes applied.

## 4. Write the config

Add the approved role under `roles`, after the role its steps line up with. Add any snippet or fluid range it names that the config lacks, in their own sections. Leave every other node as it is.

Done when the config holds the approved role, and every snippet and range it names exists.

## 5. Regenerate and check

[Generate](#generate). The warnings to fix are the ones the new role brings; leave those that were there before it.

Done when generate exits 0 and the check passes.

## 6. Report

Tell the user:

- the new role's section of the generated `typography.md`, from its `## <name>` heading to the next heading, quoted as is;
- the files changed: the config and the generated files;
- any warning left from step 5, and why;
- next step: the places from step 2 where the text appears now, to move onto the new classes. Where the markup builds class names from parts, such as `` `type-quote-${size}` ``, [Styles](https://github.com/klink-ing/typesail#styles) says how Tailwind finds them.

Done when the report is sent.
