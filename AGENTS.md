# Notes for agents

## Releasing

Releases run on [`klink-ing/release-kit`](https://github.com/klink-ing/release-kit), pinned in the
workflows. `main` publishes `X.Y.Z-alpha.N` to `@alpha` on every `feat`/`fix`/`perf` merge;
`beta` → `@beta` and `stable` → `@latest` move only by promotion (the `promote` label) or a hotfix
PR. There is no `release.config.mjs`: the kit owns the config.

**Status: pre-release.** Nothing is published yet, and the design is still settling (see
[#4](https://github.com/klink-ing/typesail/issues/4)). Open a promotion into `stable`, or a PR into it, only when asked: that is the first
stable release.

Before writing a PR title or description, opening a promotion or hotfix, or writing release
notes, read `docs/agents/releasing.md`.

## Agent skills

### Issue tracker

Issues live in klink-ing/typesail's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
