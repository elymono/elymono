# Release Process

Unified release flow for `@elymono/*` packages:

```bash
bun run version:bump --write

git commit -am "chore: release ..."

bun run publish:packages
```

Steps:

1. `version:bump --write` — update version numbers and related version files.
2. `git commit` — commit the release version change.
3. `publish:packages` — publish official packages.

Version strategy:

- Stable: `YYYY.M.D`
- Same-day pre-release: `YYYY.M.D-N`
- Release candidate: `YYYY.M.D-rc.N`

All official packages share one version; `versions.json` is the single source of
truth; internal dependencies use exact versions.
