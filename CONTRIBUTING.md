# Contributing to Corpbook CLI

Thank you for your interest in improving Corpbook CLI.

## Current repository model

The public repository is a one-way copy of a private one (see
[GOVERNANCE.md](GOVERNANCE.md)), so a pull request cannot be merged there
directly. A maintainer applies an accepted change to the private repository, and
the next release carries it. Please open an issue before you invest in a large
change.

## Before proposing a change

- Open an issue describing the user problem and proposed behaviour.
- Keep the CLI a thin API client: do not duplicate server authorization or
  business rules locally.
- Preserve machine-readable output, documented exit codes, idempotency, and
  API-key scope boundaries.
- Add or update focused tests for behavioural changes.

## Local checks

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

## Contributions and licensing

By submitting a contribution to the Corpbook CLI, you agree that it is licensed
under Apache-2.0 for the CLI only. That licence does not apply to the private
Corpbook monorepo or any non-CLI Cordillera Labs Ltd. product or service.
For material contributions, Cordillera Labs Ltd. may ask for a Contributor
License Agreement or a signed confirmation that you have authority to submit
the work. This policy will be finalized before public pull requests are
accepted.
