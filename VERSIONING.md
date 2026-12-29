# Versioning & release workflow

glyria.js publishes to npm straight from CI, triggered by git tags. There is no manual `npm publish` — pushing the right tag is what ships a release. This doc explains how the `main`, `dev` and `v2` branches map to npm versions and dist-tags.

## Branches

- **`main`** — stable, production-ready code. Every tag on `main` is a real release under `npm install @glyria/bot`.
- **`dev`** — active development. Features land here first and get pre-release builds published under a separate npm dist-tag so they never reach users who just run `npm install @glyria/bot`.
- **`v2`** — the 2.0 rewrite, independent from `dev`. It only ships `2.x` pre-releases, under their own dist-tag, so neither `latest` nor `dev` (both v1) is affected.

## npm dist-tags

| Branch | Version format         | Tag pattern   | npm dist-tag | Install with                     |
|--------|-------------------------|---------------|--------------|-----------------------------------|
| `main` | `X.Y.Z`                 | `vX.Y.Z`      | `latest`     | `npm install @glyria/bot`         |
| `dev`  | `X.Y.Z-dev.N`           | `vX.Y.Z-dev.N`| `dev`        | `npm install @glyria/bot@dev`     |
| `v2`   | `2.Y.Z-dev.N`           | `v2.Y.Z-dev.N`| `v2-dev`     | `npm install @glyria/bot@v2-dev`  |

A single workflow, `.github/workflows/publish.yml`, handles every channel — npm's Trusted Publisher (OIDC) setup only allows registering one workflow file per package, so branching logic lives inside that one job instead of two separate files:

- It triggers on any tag matching `v*`.
- It inspects the tag name: if it matches `v2.*-dev*`, it's a v2 pre-release (branch `v2`, npm dist-tag `v2-dev`); if it otherwise contains `-dev`, it treats the release as a dev pre-release (branch `dev`, npm dist-tag `dev`); otherwise it's a stable release (branch `main`, npm dist-tag `latest`).
- It verifies the pushed commit is already an ancestor of that branch before publishing, so a tag can't accidentally publish code that never went through review on that branch.
- It verifies that the tag matches the version of the packages.
- On `v2`, it builds the TypeScript and the native binaries, then `scripts/publish.ts` publishes every package under the right dist-tag. The branches of v1 keep their own copy of the workflow, which publishes a single package.

## Cutting a dev pre-release

From an up-to-date `dev` branch:

```bash
npm version prerelease --preid=dev   # 1.4.1 -> 1.4.2-dev.0 (repeat to bump 1.4.2-dev.1, ...)
git push origin dev --follow-tags
```

This pushes the version-bump commit and its tag (`vX.Y.Z-dev.N`) together, which triggers `publish-dev.yml`.

## Cutting a v2 pre-release

All packages of `packages/` share one version, set by a script. `2.0.0-dev.0` of `@glyria/bot` is already on npm, so the first release of the new packages is `2.0.0-dev.1`. From an up-to-date `v2` branch:

```bash
npx tsx scripts/version.ts prerelease   # 2.0.0-dev.0 -> 2.0.0-dev.1, in every package
npm install                             # updates package-lock.json
git commit -am "2.0.0-dev.1"
git tag -a v2.0.0-dev.1 -m "2.0.0-dev.1"
git push origin v2 --follow-tags
```

The very first release of a package must be published by hand, because npm only accepts a trusted publisher on a package that exists:

```bash
npm login
npm run build && npm run build:native
npx tsx scripts/publish.ts v2-dev --dry-run   # check the list, then run it again without --dry-run
npm trust github @glyria/core --repo Kiki344r/glyria.js --file publish.yml --allow-publish   # once per package
```

A trusted publisher expires when CI has not published with it within 2 days: set it up right before the next release.

A stable `v2.0.0` tag is rejected until `v2` is merged into `main`.

## Cutting a stable release

Once `dev` is merged into `main`:

```bash
npm version patch   # or minor / major
git push origin main --follow-tags
```

This pushes the tag (`vX.Y.Z`), which triggers `publish.yml` and publishes to `latest`.

## Why dev builds are never `latest`

Publishing dev builds under the `dev` dist-tag instead of `latest` means:

- `npm install @glyria/bot` always resolves to the last stable release.
- Anyone who wants to try in-progress work can opt in explicitly with `npm install @glyria/bot@dev`.
- Semver ordering (`X.Y.Z-dev.N` sorts before `X.Y.Z`) means a stable release always supersedes its own pre-releases once cut.
