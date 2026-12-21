# Contributing to PantryPlan

Thanks for helping. This guide keeps the project easy to work on as it grows.

## Set up

You need Node 22+ and Java 21+ (the Firebase emulators run on Java). No Google Cloud account needed.

```bash
npm run setup    # installs the root, web/ and functions/ packages
npm run dev      # emulators + app at http://localhost:4200 (emulator UI at :4000)
npm test         # must pass before you open a PR
npm run lint
npm run typecheck
npm run e2e      # two-browser end-to-end test
```

## Ground rules

- **One change per pull request.** A bug fix or a feature, not both.
- **Tests come with the change.** New Cloud Functions get tests in `functions/src/*.emulator.test.ts`,
  rule changes get tests in `tests/rules/`, UI logic gets a `*.spec.ts`.
- **Security rules are the real backend.** A client can write straight to Firestore, so any check
  that matters (who added an item, who is in a household) must be in `firestore.rules` or a function.
- **No secrets in git.** Firebase web config is public by design, but service account keys and
  `.env` files are not.

## Branches

Never commit straight to `main`. Name branches after the kind of change:
`feat/meal-notes`, `fix/invite-code-case`, `docs/deploy-guide`, `ci/cache-emulators`, `chore/bump-angular`.

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org):

```
<type>(<optional scope>): <summary of 72 characters or fewer>
```

Types: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `ci`, `chore`, `style`.
Scopes we use: `web`, `functions`, `rules`, `e2e`.

```
feat(functions): skip meal ingredients already on the list
fix(web): keep the add-item field focused after adding
test(rules): members can't change who added an item
```

## Pull requests

1. Push your branch and open a PR into `main`, filling in the template.
2. CI (web, functions and rules on the emulators, end-to-end) must be green.
3. PRs are squash-merged, so write the PR title as a Conventional Commit too.
