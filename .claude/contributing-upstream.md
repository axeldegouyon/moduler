# Contributing upstream

Moduler is its own project, built on Medusa's extension points. Medusa core is never forked or patched, because a fork means rebasing on every Medusa release, and that defeats versioned packages (US-01). This policy is validated.

## What we contribute to Medusa

1. **Bugs we find.** Open an issue with a reproduction, then a pull request. Moduler carries a local workaround until the fix ships.
2. **Generic hooks.** Propose a workflow hook or context field only when it helps any Medusa user, not only Moduler.
3. **Standalone packages with community value.** Publish them as separate open-source packages, under their own names and with no dependency on Moduler. Examples: a supplier fulfillment provider, a Dittofeed notification and analytics provider, an Umami integration.

## Rules

- Never depend on an unmerged upstream pull request.
- Mark every workaround `// remove when @medusajs/medusa >= x.y` and note it in the changelog.
- Some parts stay private, because they are the reusable edge across our stores:
  - affiliates and the commission ledger;
  - the unit-economics report;
  - the store config contract;
  - the conversion components.
