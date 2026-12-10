---
name: typography
description: Set up and maintain typesail (@klinking/typesail), the typography system for Tailwind v4, in a project. Use when the user wants to set typesail up, upgrade it, check a project's type against it, or add a kind of text to its config.
---

# Typography

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads. This skill drives typesail's CLI and lint, and makes its changes in the user's repo as ordinary edits the user reviews.

## The README is the reference

[typesail's README](https://github.com/klink-ing/typesail#readme) holds every rule of the system: what each config key means and accepts, the CSS import order, the CLI's flags and the generated files, and the lint's setup and rules. Each step in a mode links the sections it depends on: read them before acting on the step. Where this skill and the README seem to disagree, follow the README.

When the installed package holds its own copy, `node_modules/@klinking/typesail/README.md`, read that one: it matches the project's version, and its headings, and so the links' anchors, are the same.

The **example config** for a version is `https://raw.githubusercontent.com/klink-ing/typesail/v<version>/example/typography.config.ts`. It uses every option, with comments.

## Survey

Each mode starts by finding the items it names from this list, and notes each for its later steps:

- **Package manager**: the one whose lockfile is in the repo. Run typesail and the project's scripts through it: `pnpm typesail …`, `npx typesail …`, `yarn typesail …` or `bunx typesail …`.
- **Config**: `typography.config.ts`, or the file the generate script passes to `--config`.
- **Generate script**: the `package.json` script that runs `typesail generate`, and its **out dir**, where it writes ([Generated files](https://github.com/klink-ing/typesail#generated-files) has `--out`'s default). The **check command** is the same command with `--check` added.
- **Version**: the installed typesail's, from `node_modules/@klinking/typesail/package.json`.
- **Tailwind entry**: the CSS file that imports `tailwindcss`.
- **Linter**: ESLint (`eslint.config.*`) or oxlint (`oxlint.config.ts`, `.oxlintrc.json`), its config file, the package script that runs it (the **lint script**), and the paths that script lints.
- **CI**: the workflow job that runs the project's checks.

A project with neither a config nor an `@klinking/typesail` dependency doesn't have typesail yet: `init` carries on, and every other mode stops and offers `init`. With either one, `init` stops and offers the other modes.

## Generate

The modes that change the config or the package end their edits here:

1. Run the generate script. Fix each error it reports ([Errors and warnings](https://github.com/klink-ing/typesail#errors-and-warnings)) and run it again. Fix each warning, or note why it stays, for the report.
2. Run the check command.

Done when generate exits 0 and the check passes.

## Modes

The request names a mode (`typography init`), or pick the one that fits what the user asked. Each mode's steps are in its own file beside this one: read that file and follow it.

- **`init`**: set typesail up in a project that doesn't have it yet. [init.md](init.md)
- **`sync`**: move the project's pinned typesail to a newer version, and make the changes its release notes call for. [sync.md](sync.md)
- **`audit`**: report how far a project is from typesail's rules, changing nothing. [audit.md](audit.md)
- **`add-role`**: add a role, a new kind of text with its sizes and weights, to a project that has typesail. [add-role.md](add-role.md)
