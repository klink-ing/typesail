---
name: typesail-sync
description: Move a project's typesail (@klinking/typesail) to a newer version, and make the changes its release notes call for. Use when the user wants to upgrade or update typesail, or move a project to a new typesail release.
---

# typesail-sync

<!-- shared:intro -->

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads. This skill drives typesail's CLI and lint, and makes its changes in the user's repo as ordinary edits the user reviews.

<!-- /shared:intro -->

Move a project's pinned typesail to a newer version in one pass: read the release notes in between, make the changes they call for, regenerate, and check the result. The edits stay uncommitted for the user to review.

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

## 1. Survey and find the versions

[Survey](#survey) every item. Then find the versions:

- **Installed**: the survey's version, which wrote the generated files. Note it if `package.json` pins anything else, or pins a range.
- **Dist-tag**: the installed version's prerelease name, `alpha` for `1.0.0-alpha.3`, or `latest` for a version without one.
- **Target**: the version the user asked for, or else the one the dist-tag points at, read from `npm view @klinking/typesail dist-tags`. While typesail is in alpha, `latest` sits below the `alpha` tag.
- **Versions between**: every published version after the installed one, up to and including the target, oldest first (`npm view @klinking/typesail versions --json`).

If the target is the installed version, tell the user the project is current, and stop.

Done when every survey item has a value or "none", and the installed version, the dist-tag, the target and the versions between are known.

## 2. Record the baseline

At the installed version, before changing anything:

1. Run the generate script. If it changes the generated files, they were out of date before the upgrade: tell the user in the report.
2. Copy the generated files ([Generated files](https://github.com/klink-ing/typesail#generated-files)) to a temporary folder. Step 6 compares against them.
3. Run the lint script, and count typesail's reports (`typesail/…`) by rule, or note that the project has no typesail lint.

Done when the copies exist and the lint counts are noted.

## 3. Write the change list

For each version between, oldest first, read:

- its release notes: `gh release view v<version> --repo klink-ing/typesail`, or `https://github.com/klink-ing/typesail/releases/tag/v<version>`;
- the description of every pull request the notes link: `gh pr view <number> --repo klink-ing/typesail`. A note gives each change one line, and the description spells out the keys, flags and rules it adds or removes, and what now fails.

Then diff the [example config](#the-readme-is-the-reference) at the installed version against the target's. The example uses every option, so each key added, renamed or removed between the two shows there.

The **change list** has a row for each change: its version and pull request, where it lands in the project (`typography.config.ts`, the generate script and CI step, the project's CSS, the lint config, the tailwind-merge setup, markup, dependencies and the Node version), and one action:

- **Apply** what the project needs to keep generating, linting and building: a key or value that's renamed, removed or newly rejected, a renamed class, variable, flag or export, a raised peer dependency or Node version, and any other change a note asks projects to make, such as a CI step for a new flag. Where a release stops writing a value of its own or changes a default, write the old value into the config, so the pages look as they did, unless the notes call the old value a bug. A change to the generated files alone is applied by step 6's regenerate.
- **User** for a change that needs the user's choice, such as a new name for one a release reserved, or a new feature outside `typesail-init`'s setup, such as another build target.
- **None** for a change the project doesn't touch. Search the config, CSS and markup for what it renames or rejects before marking it none.

Then list the **setup gaps**: each part of what `typesail-init` sets up at the target version that the project lacks and no row covers, from the config keys in its "Write the config" step and the wiring in its "Wire it up" step, such as the `@source not` lines, a lint config or tailwind-merge setup. This skill reports these for the user and leaves them unmade. Read `typesail-init`'s steps in its `SKILL.md`: installed beside this skill, or at `https://raw.githubusercontent.com/klink-ing/typesail/main/skills/typesail-init/SKILL.md`.

Done when each change named in the notes between, or in the pull requests they link, has a row, none rows included, a row covers every difference in the example config, and each item of `typesail-init`'s two steps is in the project, in a row, or in the setup gaps.

## 4. Upgrade the package

Install the target with the [quick start](https://github.com/klink-ing/typesail#quick-start)'s command, `@<target>` in place of `@alpha`, through the project's package manager. Update any peer dependency or the Node version the change list raises.

A package manager with a minimum release age may refuse a release that new, or write an exception for it, as pnpm does in `minimumReleaseAgeExclude`. Keep the exception, since CI's install needs it too, and add a user row: it can go once the release is older than the minimum.

Done when `package.json`, the lockfile and `node_modules` all have the target version.

## 5. Apply the change list

Make each apply row's change, with the README section for the key, flag or rule it touches ([Configuration](https://github.com/klink-ing/typesail#configuration), [Generated files](https://github.com/klink-ing/typesail#generated-files), [Lint](https://github.com/klink-ing/typesail#lint)). For a row that adds something `typesail-init` sets up, follow its step for that item. A row you can't make, because it needs a choice or lands outside the repo, becomes a user row with the reason.

Done when every apply row is made, or is a user row with its reason.

## 6. Regenerate and verify

1. [Generate](#generate). An error that no row explains is a change the notes missed: add a row that says where you found it.
2. Diff the generated files against step 2's copies. Every difference traces to a row. One that doesn't is a change the notes missed: add its row, and apply step 3's rule for defaults and values typesail stopped writing.
3. Run the lint script. It runs without a config error. Compare typesail's reports to the baseline by rule, and trace each change in a count to a row.
4. Build the project.

Done when generate exits 0, the check passes, every difference in the generated files and the lint counts traces to a row, the lint runs, and the build passes.

## 7. Report

Tell the user:

- the installed version, the target and the dist-tag, and each version whose notes you read, with its pull requests;
- the change list: the rows applied, with the files each changed; the user rows, with what each needs from them; and the none rows;
- the setup gaps, each with the `typesail-init` step that sets it up;
- what changed in the generated files, and whether they were out of date before the upgrade;
- the lint's typesail reports by rule, before and after;
- the results of generate, the check, the lint and the build, and any warning left, with why.

Done when the report is sent.
