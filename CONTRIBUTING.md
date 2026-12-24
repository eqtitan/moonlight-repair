# Contributing to Moonlight

Bug reports and proposed changes are welcome. Moonlight is maintained by one
person, so replies are best effort.

## Report a bug

Open an issue and include:

- the version (`/api/version` shows it) and how Moonlight is hosted
- what you did, what you expected, and what happened
- logs or screenshots, with customer data and secrets removed

Don't report a security problem in a public issue. Follow
[SECURITY.md](SECURITY.md) instead.

## Run the tests

See [Development](README.md#development) for setup. Then:

```bash
npx tsc --noEmit                     # type check
npm test                             # unit tests
npx playwright install chromium      # first time only
npm run build && npm run test:e2e    # browser tests
npm run test:e2e:fresh               # first-run setup on an empty database
```

## Propose a change

1. For anything significant, open an issue first so we can agree on the idea.
2. Fork the repository on GitHub and make your change on a branch.
3. Add a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md) if users
   will notice the change.
4. Open a pull request that says what changed and why. CI must pass.

## Permission to fork and modify

The [LICENSE](LICENSE) does not let you distribute Moonlight. As an exception,
the project owner (eqtitan) gives you permission to fork this repository on
GitHub and to modify the code for the purpose of contributing back to
Moonlight. This permission covers nothing else.

## Rights in your contribution

By submitting a contribution (for example a pull request or a patch), you:

- confirm that it is yours to give: you wrote it, or you have the right to
  submit it on these terms, including any permission needed from your employer
- grant the project owner (eqtitan) a perpetual, worldwide, royalty-free,
  irrevocable right to use, change, sublicense, relicense and sell it as part of
  Moonlight

You keep your copyright in your contribution.

This page is not legal advice.
