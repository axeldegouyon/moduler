# Change and release Moduler

## Work on the packages

```sh
npm ci
npm run build
npm run lint
npm test          # needs PostgreSQL: DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD
npm run audit     # vulnerabilities and brand terms
npm run docs      # this site, in site/
```

Under WSL, clone the repository on the Linux disk: an installation on a Windows disk takes over ten minutes.

Components are in Storybook: `npm run storybook -w @moduler/storefront-kit`.

## Try a change in a store

```sh
npm run registry        # a local npm registry, in another terminal
npm run build
npm run publish:local
```

In the store: `npm install --@moduler:registry=http://localhost:4873`. Do not commit the lockfile this gives.

## Release

1. Describe the change with `npx changeset`, and commit the file it creates. The five packages share one version.
2. On `main`, the release workflow opens a pull request with the new versions and changelogs.
3. Merging it publishes the packages.

The first release needs, on GitHub:

| Setting | Use |
|---|---|
| `NPM_TOKEN` in the `npm` environment, with approval required | Publishes the packages |
| `NPM_READ_TOKEN` in each store repository | Installs them, read-only |
| Variable `PUBLISH_DOCS` set to `true`, and Pages with the source "GitHub Actions" | Publishes this site. **A Pages site is public** unless the plan of the organisation makes it private |

After the first release, run `npm install` in `moduler-web-template` and commit its lockfile: until then, it has no checksum for the `@moduler` packages.

## Rules

- Never fork Medusa: use its modules, hooks and providers.
- Never name a store in a package. `scripts/brand-deny-list.json` lists the terms that fail the build.
- A new event goes in the schema of `@moduler/config`, with the properties it may hold.
- A change of tables needs a migration, the [data model](../references/Database.md) and its diagram.
