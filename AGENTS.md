# Notes for agents

## Releasing

Releases run on [`klink-ing/release-kit`](https://github.com/klink-ing/release-kit), pinned in the
workflows. `main` publishes `X.Y.Z-alpha.N` to `@alpha` on every `feat`/`fix`/`perf` merge;
`beta` → `@beta` and `stable` → `@latest` move only by promotion (the `promote` label) or a hotfix
PR. There is no `release.config.mjs`: the kit owns the config.

**Status: pre-release.** Nothing is published yet, and the design is still settling (see
`PLAN.md`). Open a promotion into `stable`, or a PR into it, only when asked: that is the first
stable release.

Before writing a PR title or description, opening a promotion or hotfix, or writing release
notes, read `docs/agents/releasing.md`.
