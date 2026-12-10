# typography sync

Move a project's pinned typesail to a newer version in one pass: read the release notes in between, make the changes they call for, regenerate, and check the result. The edits stay uncommitted for the user to review.

## 1. Survey and find the versions

[Survey](SKILL.md#survey) every item. Then find the versions:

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

Then diff the [example config](SKILL.md#the-readme-is-the-reference) at the installed version against the target's. The example uses every option, so each key added, renamed or removed between the two shows there.

The **change list** has a row for each change: its version and pull request, where it lands in the project (`typography.config.ts`, the generate script and CI step, the project's CSS, the lint config, the tailwind-merge setup, markup, dependencies and the Node version), and one action:

- **Apply** what the project needs to keep generating, linting and building: a key or value that's renamed, removed or newly rejected, a renamed class, variable, flag or export, a raised peer dependency or Node version, and any other change a note asks projects to make, such as a CI step for a new flag. Where a release stops writing a value of its own or changes a default, write the old value into the config, so the pages look as they did, unless the notes call the old value a bug. A change to the generated files alone is applied by step 6's regenerate.
- **User** for a change that needs the user's choice, such as a new name for one a release reserved, or a new feature outside init's setup, such as another build target.
- **None** for a change the project doesn't touch. Search the config, CSS and markup for what it renames or rejects before marking it none.

Then list the **setup gaps**: each part of what [init](init.md) sets up at the target version that the project lacks and no row covers, from the config keys in init's "Write the config" step and the wiring in its "Wire it up" step, such as a lint config or tailwind-merge setup. Sync reports these for the user and leaves them unmade.

Done when each change named in the notes between, or in the pull requests they link, has a row, none rows included, a row covers every difference in the example config, and each item of init's two steps is in the project, in a row, or in the setup gaps.

## 4. Upgrade the package

Install the target with the [quick start](https://github.com/klink-ing/typesail#quick-start)'s command, `@<target>` in place of `@alpha`, through the project's package manager. Update any peer dependency or the Node version the change list raises.

A package manager with a minimum release age may refuse a release that new, or write an exception for it, as pnpm does in `minimumReleaseAgeExclude`. Keep the exception, since CI's install needs it too, and add a user row: it can go once the release is older than the minimum.

Done when `package.json`, the lockfile and `node_modules` all have the target version.

## 5. Apply the change list

Make each apply row's change, with the README section for the key, flag or rule it touches ([Configuration](https://github.com/klink-ing/typesail#configuration), [Generated files](https://github.com/klink-ing/typesail#generated-files), [Lint](https://github.com/klink-ing/typesail#lint)). For a row that adds something init sets up, follow init's step for that item. A row you can't make, because it needs a choice or lands outside the repo, becomes a user row with the reason.

Done when every apply row is made, or is a user row with its reason.

## 6. Regenerate and verify

1. [Generate](SKILL.md#generate). An error that no row explains is a change the notes missed: add a row that says where you found it.
2. Diff the generated files against step 2's copies. Every difference traces to a row. One that doesn't is a change the notes missed: add its row, and apply step 3's rule for defaults and values typesail stopped writing.
3. Run the lint script. It runs without a config error. Compare typesail's reports to the baseline by rule, and trace each change in a count to a row.
4. Build the project.

Done when generate exits 0, the check passes, every difference in the generated files and the lint counts traces to a row, the lint runs, and the build passes.

## 7. Report

Tell the user:

- the installed version, the target and the dist-tag, and each version whose notes you read, with its pull requests;
- the change list: the rows applied, with the files each changed; the user rows, with what each needs from them; and the none rows;
- the setup gaps, each with the init step that sets it up;
- what changed in the generated files, and whether they were out of date before the upgrade;
- the lint's typesail reports by rule, before and after;
- the results of generate, the check, the lint and the build, and any warning left, with why.

Done when the report is sent.
