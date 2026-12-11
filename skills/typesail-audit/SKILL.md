---
name: typesail-audit
description: Report how far a project is from typesail's (@klinking/typesail) rules, changing nothing. Use when the user wants to audit a project's type against typesail, or see what's left of a migration to it.
---

# typesail-audit

<!-- shared:intro -->

typesail turns one `typography.config.ts` into a project's type classes, its styles for `<strong>`, links and other inline tags, its rich text presets, and the data its lint reads.

<!-- /shared:intro -->

Report how far a project is from typesail's rules: the lint's reports grouped by rule and file, the legacy classes left, whether the generated files are current, and what the lint setup is missing. The audit is read-only. Every command below either writes nothing or writes outside the project, and the fixes go in the report for the user to make or ask for.

In this skill, run `typesail generate` with `--check` ([Generated files](https://github.com/klink-ing/typesail#generated-files)), or with `--out` set to an empty folder outside the project.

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

## 1. Survey

[Survey](#survey) every item, the linter's version among them.

<!-- shared:baseline -->

Save the **baseline** before anything else runs: from the project's root, the output of `git status --porcelain --ignored`, in a file outside the project. The file's time marks the start, for the check at the end.

<!-- /shared:baseline -->

Done when every item has a value or "none", and the baseline is saved.

## 2. Check the generated files

Run the check command, or without a generate script, typesail's own through the package manager, as [Survey](#survey) writes it: `npx typesail generate --out <out dir> --check` with npm.

- Exit 0: the files are current.
- Exit 1 with "out of date": note the files it names. To see what changed, create an empty folder outside the project, run the same command with `--out <that folder>` instead of `--check`, and diff that folder's `typography.md` and `typography.css` against the out dir's. Leave out that run's warning about the Tailwind entry and its other two files: they differ because of where they were written, not because of the change. The fix is to run the generate script and commit the result. When `typography.classes.json` is among the files named, the lint in step 4 reads a stale manifest: its reports follow the old config.
- Any other error is a config mistake ([Errors and warnings](https://github.com/klink-ing/typesail#errors-and-warnings)): note it, since the next generate fails on it too.

Note each warning it prints, and whether the CI job runs this `--check` step.

Done when you have the exit status, the files it names, its warnings, and the CI step's status.

## 3. Check the lint setup

Compare the project's lint setup with the README's for its linter ([ESLint](https://github.com/klink-ing/typesail#eslint), [oxlint](https://github.com/klink-ing/typesail#oxlint), [Settings](https://github.com/klink-ing/typesail#settings)), item by item:

- **Version**: the linter meets the floor in [Lint](https://github.com/klink-ing/typesail#lint).
- **Plugin**: loaded as the README's setup loads it.
- **Manifest**: `settings.typesail.manifest` points at the out dir's `typography.classes.json` ([Settings](https://github.com/klink-ing/typesail#settings) says what the path is relative to), and the file exists.
- **Rules**: all three [rules](https://github.com/klink-ing/typesail#rules) are on. Note any `allow` option on `no-raw-type-utilities`: what it allows goes unreported.
- **Coverage**: search the tracked files, leaving out the config and the generated files, for class attributes and calls to class helpers. Check that the lint reaches each JavaScript or TypeScript file among them, through the lint script's paths, ESLint's `files` and `ignores`, or oxlint's `ignorePatterns`; one it misses is a gap. List every file with classes in a language the lint can't read ([Lint](https://github.com/klink-ing/typesail#lint) says which it reads) as out of its reach: no setting closes that, and step 5 searches them instead.
- **Class helpers**: each function the project calls to build class lists is in `settings.typesail.callees`, each attribute that takes classes is in `attributes`, and each variable of classes the lint should check matches `variables` ([Where classes are read](https://github.com/klink-ing/typesail#where-classes-are-read)).
- **Theme**: the config sets `tailwind.css` ([Tailwind](https://github.com/klink-ing/typesail#tailwind)), so the lint knows the type utilities the project's theme adds.
- **Disable comments**: count the `eslint-disable` and `oxlint-disable` comments that name a `typesail/` rule, by file, and check each against the case [`heading-needs-style`](https://github.com/klink-ing/typesail#rules) gives for one. Any other hides a report.

Done when each item is confirmed or listed as a gap, with the change that closes it.

## 4. Run the lint

Run the linter through the package manager (`pnpm exec oxlint`, `npx eslint`) as the lint script does, over the same paths, with all three typesail rules at `warn` and JSON output. Leave out every flag that writes: `--fix`, `--cache`, and an output file inside the project. To turn on a rule the project's config leaves off, add it from outside the config:

- **ESLint**: add `--rule '{"typesail/<rule>": "warn"}'` for each rule left off, and `--format json`. Pass the files the plugin's config object covers as a list of paths (`git ls-files '<its files glob>'`). Given a folder, ESLint also lints files the plugin isn't defined for, and stops with "could not find plugin".
- **oxlint**: its rule flags don't reach JS plugin rules. Write a `.oxlintrc.json` in a temporary folder outside the project, with the project's `settings`, the three rules at `warn`, and `jsPlugins` set to the plugin's absolute path, which `node --input-type=module -e "import { fileURLToPath } from 'node:url'; console.log(fileURLToPath(import.meta.resolve('@klinking/typesail/lint')))"` prints from the project's root. Then, from the project's root, run oxlint with `-c <that file> <paths> --format json`. Its `number_of_files` must match a JSON run of the project's own config; when it doesn't, carry over what the project's config uses to pick files, such as `ignorePatterns`.

When the config already has all three rules on, run it as it is, with JSON output.

Keep the typesail reports (`typesail/<rule>` in ESLint, `typesail(<rule>)` in oxlint). Group them by rule, then by file, and note the classes or tags each one names.

Done when every typesail report is in a group, and the groups' counts add up to the number of typesail reports in the JSON.

## 5. Count the legacy classes

For each key in the config's `legacy` map ([Legacy classes](https://github.com/klink-ing/typesail#legacy-classes)), count its occurrences:

- the `legacy-class` reports from step 4 that name it;
- its occurrences in the files step 3 listed as out of the lint's reach, found by searching their class attributes for it as a whole class name;
- when step 2 found `typography.classes.json` out of date, any key the manifest's `legacy` lacks, counted by searching every source file, since the lint doesn't know it yet.

A key with no occurrences left is done: its entry can come out of the config, and its definition in the project's CSS, if any, is dead CSS.

Done when every key in `legacy` has a count, zeros included, and the files it occurs in.

## 6. Report

<!-- shared:changes -->

Check what changed since the baseline. From the project's root, `git status --porcelain --ignored` prints what the baseline holds, and `find . -path ./.git -prune -o -newer <baseline file> -print` lists each file written since, a file that was already changed or ignored included, and each folder a file was added to. Every other line is a change: name its file.

<!-- /shared:changes -->

The audit changes nothing, so the check finds no change.

Tell the user, under these headings:

- **Generated files**: the `--check` result, the files out of date and the command that fixes them, the warnings, and the CI step's status.
- **Lint setup**: the items in place, and each gap from step 3 with the change that closes it.
- **Lint report**: the step 4 groups, each rule with its total, and under it each file with its count and the classes or tags reported. Mark it as read from a stale manifest when step 2 found one. The lint reads only JavaScript and TypeScript, and only the places [Where classes are read](https://github.com/klink-ing/typesail#where-classes-are-read) lists, so it misses classes in `index.html` and other markup, in template-literal constants it can't follow, and in strings passed in props such as `textSize="text-[22px]"`: its count understates the work. Step 3's out-of-reach files are part of that.
- **Legacy classes**: each key with its count and files, zeros included, with the dead CSS for each zero.
- **Next steps**, in this order: close the setup gaps and regenerate, so the next lint is complete; delete the legacy entries with no occurrences left and their dead CSS; apply the `legacy-class` fixes with the lint script's `--fix`, which needs the rule on in the project's config, then by hand the message entries and the occurrences in files out of the lint's reach; then the raw utilities and unstyled headings, file by file.
- **Changes**: whether the audit changed anything, from the check above.

Done when the report is sent.
