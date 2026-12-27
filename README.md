# Corpbook CLI

A command-line client for the **Corpbook** corporate-records & compliance API.
Built for both **humans** (readable tables) and **AI agents** (`--json`, stable
exit codes, idempotency keys). It authenticates with a `tsk_` API key and is a
**thin, authenticated client** — it performs no privilege logic of its own. Every
request carries the key and the server enforces authentication, RBAC, and
company scoping. Sensitive operations (deletes, key management, employee/admin)
are session-only and are intentionally **not** implemented here (see
[Out of scope](#out-of-scope)). The CLI neither approves nor rejects a pending
change; the API admits both from a key that holds the commit permission. The one
removal a key may make is `governance meetings remove-attendee`.

Clientele records are sensitive corporate / PII data. The CLI never bypasses the
API and never prints your API key.

## Install

With npm (Node.js 18 or newer). The package has no dependencies:

```bash
npm install -g @corpbook/cli
corpbook --help
```

On Debian 12, Ubuntu 24.04 or newer, as a `.deb` that uses the distribution's own Node.js:

```bash
curl -fsSLO https://github.com/cordillera-labs/corpbook-cli/releases/latest/download/corpbook.deb
sudo apt install ./corpbook.deb
```

Each [release](https://github.com/cordillera-labs/corpbook-cli/releases) lists the checksums of
its files, and `gh attestation verify corpbook.deb --repo cordillera-labs/corpbook-cli` shows which
commit and workflow built one.

### For an AI agent

An agent needs the command and an API key in the environment. It needs no browser and no config file:

```bash
npm install -g @corpbook/cli
export CORPBOOK_API_KEY=tsk_...      # a person creates the key in the web app
corpbook whoami --json               # the key works
corpbook companies list --json       # the company ids it reaches
corpbook                             # the domains; `corpbook people` lists what one holds
corpbook people directors add --help # the options of one command
```

Add `--json` to every command, branch on the [exit code](#exit-codes), and pass
`--idempotency-key` on a write that may be retried. Give the agent a key with only the access level
and the companies its work needs. `corpbook feedback submit` reports a problem to us.

## Authentication & configuration

The CLI needs an API key (`tsk_...`) and a base URL. Resolution precedence
(highest wins):

1. Flags: `--api-key`, `--base-url`
2. Env: `CORPBOOK_API_KEY`, `CORPBOOK_BASE_URL`
3. Config file: `~/.config/corpbook/config.json` (or `$CORPBOOK_CONFIG`)
4. Defaults: base URL `https://corpbook.ca`

### Create an API key

API keys are created from the Corpbook web app (owner, session + MFA step-up):
**Account → API keys**, or a company-scoped key under **Company → Settings →
API keys**. Grant `read` and/or `write` scopes. Key creation is session-only and
is therefore not available from the CLI (see [Out of scope](#out-of-scope)).

### Provide the key

```bash
# Environment (recommended for agents / CI):
export CORPBOOK_API_KEY=tsk_xxxxxxxxxxxxxxxx
export CORPBOOK_BASE_URL=https://corpbook.ca

# Or persist to a config file (written 0600; the key is never echoed back):
corpbook config set api-key tsk_xxxxxxxxxxxxxxxx
corpbook config set base-url https://corpbook.ca
corpbook config show     # base URL + a MASKED key (tsk_…last4)
corpbook config path     # prints the config file location
```

`config show` never prints the full key. No command logs it.

## Output modes

- Human (default): aligned tables and key/value blocks.
- Agent: add `--json` to emit `{ "data": ..., "meta": ... }`: the API's `data` payload with its
  `meta` beside it, so a paginated list reports its total and page with the rows. `meta` is `{}`
  when the response carries none. A paginated list (`documents list`, `governance resolutions
  list`, `people individuals list`) takes `--page` and `--per-page`; a page past the end exits
  with the API's `PAGE_OUT_OF_RANGE` error and prints no rows.

```bash
corpbook companies list
corpbook companies list --json | jq '.data[].id'
```

## Idempotency

All writes (POST/PUT/PATCH) send an `Idempotency-Key`. By default a random UUID
is generated per call; pass `--idempotency-key <key>` to make a retry safe:

```bash
corpbook --idempotency-key add-jane-2026 people directors --company $CO add --name "Jane Doe" ...
```

Re-running with the same key replays the original result instead of creating a
duplicate.

## Exit codes

Agents can branch on the process exit code:

| Code | Meaning                         |
|------|---------------------------------|
| 0    | success                         |
| 1    | generic / network failure       |
| 2    | usage / bad arguments (a missing required option, an unknown command) |
| 3    | configuration error (no key)    |
| 4    | unauthorized (401)              |
| 5    | forbidden (403)                 |
| 6    | not found (404)                 |
| 7    | validation error (400 / 422)    |
| 8    | conflict (409)                  |
| 9    | rate limited (429)              |
| 10   | server error (5xx)              |
| 11   | not implemented (`status`)      |
| 12   | response shape: the server answered 2xx and this CLI cannot read the answer |
| 13   | pending approval: the server captured the write for a reviewer and applied nothing |

Errors print the API envelope code and message on stderr: `error [FORBIDDEN]: ...`. With
`--json` the same failure also prints on stdout as `{ "error": { "code", "message", "details" } }`,
so a caller that parses stdout reads the fault. A usage error (exit 2) that the argument parser
finds prints its message on stderr only.

**Exit 12.** The CLI parses every response through the contract in `@corpbook/contracts` before
it prints anything. A response that lacks a field the CLI reads, or carries it with another type,
exits 12 and names the field. A retry of a read can succeed. After a write, the message states
that the server may have applied it: read the record before any retry, or repeat the command with
the same `--idempotency-key`, which replays the stored response within 24 hours.

**Exit 13.** A key that needs approval for a write makes the server capture the write as a
proposal and answer 202. The record does not exist until a reviewer approves the change. The CLI
prints the pending change id and exits 13, so a script that creates a record and then reads its id
stops at the create. With `--json` the captured answer prints as `{ data, meta }`.

### Required options of the template and required-item reads

These four reads send a query that the server requires, so each command takes the matching options.
A command without them exits 2 and sends nothing to the API.

| Command | Required options |
|---------|------------------|
| `governance templates actions` | `--language` |
| `governance templates agenda` | `--language`, `--governing-body` |
| `governance templates resolution` | `--language`, `--governing-body` |
| `governance templates required-items` | `--meeting`, or `--governing-body` with `--meeting-format` |

### Version expectations

The CLI reads only the fields it needs and accepts any other field. An API release that adds a
field is safe for every deployed CLI. An API release that removes a field, renames one or changes
its type breaks an older CLI on the commands that read it: they exit 12 instead of printing
blanks. Upgrade the CLI with the API when a release note names a removed or changed field.

---

## Top workflows (copy-pasteable)

Assume `CORPBOOK_API_KEY` and `CORPBOOK_BASE_URL` are exported.

### 1. Find the company

A key scoped to named companies cannot create one. Create the company in the web app, or run
`corpbook companies create` with an account-wide key.

```bash
corpbook companies list                 # grab the company id
export CO=<company-id>
```

### 2. Add an address, then a director

Directors reference addresses by id, so create the address pool first.

```bash
corpbook people individuals addresses --company $CO create \
  --line1 "1055 W Georgia St" --city Vancouver \
  --province BC --postal-code "V6E 3P3" --country CA --label "Registered office"

corpbook people individuals addresses --company $CO list    # note the address id
export ADDR=<address-id>

corpbook people directors --company $CO add \
  --name "Jane Doe" \
  --mailing-address $ADDR --delivery-address $ADDR \
  --appointed-date 2026-01-20 \
  --canadian-resident true --citizen-or-pr true --citizenships Canada
```

The director register is a history of entries: the appointment, each
resignation, each correction and each undo. A command adds an entry and changes
none: `people directors resign <directorId> --date YYYY-MM-DD` records a
resignation, `people directors history <directorId>` lists the entries with
their IDs, `people directors correct <directorId> --event <eventId> --date
YYYY-MM-DD [--reason <text>]` states the date of an entry again, and `people
directors undo <directorId> <eventId> [--reason <text>]` undoes an entry entered
in error. Undoing the appointment removes the director, and `people directors
restore <directorId> --reason <text>` brings it back. A removal, a restore and an
undo more than 30 days after the entry need a reason and the archive permission.
Change the name, email or residency with `people individuals update`.

If the actor holds the propose permission and not the commit permission for
this resource, the change is captured as a proposal (HTTP 202) and must be
approved by a reviewer who holds the commit permission, in the web app or
through the API — see `corpbook settings pending-changes --company $CO list`.
Key issuance no longer offers an approval requirement. Every API key that
carried one was disabled, so such a key answers `401 INVALID_API_KEY`.

### 3. Issue shares

```bash
# Create a share class and a shareholder person record:
corpbook shares classes --company $CO create --name "Common" --share-type common --voting true
corpbook people shareholders --company $CO create \
  --name "Jane Doe" --mailing-address $ADDR --delivery-address $ADDR

# Look up the ids, then issue:
corpbook shares classes --company $CO list
corpbook people individuals --company $CO list
export SC=<share-class-id>  PERSON=<person-id>

corpbook shares --company $CO issue \
  --person $PERSON --share-class $SC \
  --num-shares 1000 --acquired-date 2026-01-21 \
  --consideration-amount 1000 --consideration-type cash

corpbook shares --company $CO list
```

Transfer / redeem use repeatable `--source <sourceId:amount>` flags. The source ID is the
SOURCE ID that `shares list` prints, or `created_by_transaction_id` under `--json`:

```bash
corpbook shares --company $CO transfer \
  --to-person <person-id> --transaction-date 2026-02-01 \
  --source <source-id>:500
```

### 4. Upload a document (and download it back)

```bash
corpbook documents --company $CO upload \
  --file ./incorporation-certificate.pdf \
  --title "Certificate of Incorporation" --doc-type certificate_incorporation

corpbook documents --company $CO list
corpbook documents --company $CO files <doc-id>
corpbook documents --company $CO download <doc-id> <file-id> --out ./cert.pdf
```

Authored (markdown) documents and versioning:

```bash
corpbook documents --company $CO create \
  --title "Directors' Resolution" --doc-type resolution_directors \
  --markdown-file ./resolution.md --status draft
corpbook documents --company $CO versions <doc-id>
```

---

## Command surface

```
corpbook                       enumerates the level-0 commands and the domains
├── config                     path | show | set <field> <value>
├── whoami                     profile for the current API key
├── reference                  statute-defaults | address-requirements <jurisdiction>
├── status                     stub: exits 11 (NOT_IMPLEMENTED); use whoami and companies list
├── feedback                   submit | list | comment | comments  (any key level; submit reports a defect, a UX problem or a feature request; comment follows up on a report)
├── companies                  list | create (account-wide key)
├── overview                   show <companyId> | update <companyId> | statutes -c | setup -c
├── people
│   ├── directors -c           list | deleted | history | add | resign | correct | undo | restore
│   ├── officers -c            list | add-existing | add-new | update | resign
│   ├── shareholders -c        list | get | create        (a company with share capital)
│   ├── members -c             list | add | cease         (a company without share capital)
│   └── individuals -c         list | show | update
│       └── addresses          list | create | update | assign <personId> | assign-office
├── shares -c                  list | issue | transfer | redeem
│   └── classes                list | create | update
├── governance
│   ├── meetings -c            list | get | create | update | set-agenda | attendees |
│   │                          add-attendee | remove-attendee | notices | notice-candidates |
│   │                          issue-notice (send grant)
│   ├── resolutions -c         list
│   ├── templates -c           actions | create-action | resolution | agenda |
│   │                          create-agenda | required-items
│   └── approvals -c           link --record <type>:<id> --approved-by <documentId>
├── documents -c               list | get | create | upload | update | files | attach |
│   │                          download | versions | version | tag
│   └── tags                   list | create | rename
├── data-room                  packages | documents | exports | record-views
├── beneficial-ownership -c    list | add | update | send-questionnaire (send grant) |
│                              resend-questionnaire (send grant)
├── compliance -c
│   ├── recipients             list | add | update
│   ├── agm-history            list | add
│   └── reminders              list | preferences | set-preferences | complete |
│                              update-completion | dismiss | snooze
└── settings
    ├── pending-changes -c     list   (read-only; the CLI neither approves nor rejects; the API admits both from a key that holds the commit permission)
    └── access -c              list   (read-only; changes to access are made in the web app)
```

`-c, --company <id>` is required on company-scoped commands, and may be given on
the group or on the command. `overview show` and `overview update` take the
company id as an argument, and `data-room` commands take it as the first argument.

### Finding a command: enumeration

A group invoked with no command lists what it holds, and so does `corpbook`
itself:

```bash
corpbook                      # the level-0 commands, then the domains
corpbook people               # the sections of People, each marked with the statute fact it needs
corpbook people directors     # the director commands, each marked read or write
corpbook people --json        # the same, structured
```

Enumeration reads the command tree and the shared disclosure tree in
`@corpbook/contracts/disclosure-tree`. It sends no request and needs no
credential, so it works offline and before `config set`. It is not `--help`
renamed: help is prose for a person, and enumeration is structured, honours
`--json`, and marks each command `read`, `write` or `destructive`. The CLI lists
every command whatever the company, so `people` names both `shareholders` and
`members`, each with the condition under which it applies. A command that a
person performs in the web app, such as inviting a member, appears under
"Done by a person in the web app" and has no command.

The CLI took the tree's names in this release, with no alias and no deprecation
period: `directors list` is now `people directors list`, `meetings list` is
`governance meetings list`, `transparency add` is `beneficial-ownership add`,
and `link-record` is `governance approvals link`. `corpbook status` holds its
place in the tree as a stub until response validation lands.


`-c, --company <id>` is required on company-scoped groups. Run
`corpbook <group> --help` or `corpbook <group> <command> --help` for full flags.

Every write command sends exactly the fields its API route accepts, and checks
them with the route's own rules before the request leaves the machine. Each
body is a contract of `@corpbook/contracts`, which the API's routes derive
from, so a drift on either side fails a test.

**Grants beyond an access level.** Most write commands need a key with the
`write` scope and the company role the route names. Three groups need more:

- **Sends to a real recipient** — `governance meetings issue-notice`,
  `beneficial-ownership send-questionnaire`,
  `beneficial-ownership resend-questionnaire`, `compliance recipients add` and
  `compliance recipients update` (when it changes the address) email a real
  person. A key sends only when its owner granted it the `send` grant at
  issuance, behind an MFA step-up, and the delegation cap of the owner sets the
  send opt-in ("send: yes"). Neither `write` nor an account-wide scope implies
  the grant; without both the route answers `403 SEND_GRANT_REQUIRED` and the
  CLI prints the route's message, which names the `send` scope and the send
  opt-in.
- **Invitations** — only a signed-in session attaches a questionnaire
  invitation (`beneficial-ownership send-questionnaire --attach-invitation`), or
  resends a questionnaire that carries one. An API key receives `403` for both,
  whatever its grants.
- **Company creation** — `companies create` needs an account-wide key (company
  scope `all`) holding `write`. A key scoped to named companies receives
  `403 API_KEY_NOT_ACCOUNT_WIDE`. The company bills to the key owner and uses
  one of the owner's company slots.

---

## Out of scope

These API operations require an interactive user **session** (and often MFA
step-up) and are **not** available to API keys, so the CLI does not implement
them. Perform them in the Corpbook web app:

- **All deletes but one** — companies, directors, officers, addresses, documents,
  document files/tags, meetings, compliance recipients, member access, etc.
  The exception is removing a meeting attendee: `governance meetings remove-attendee`
  needs the meetings `write` scope, as adding one does, because the attendee
  list is part of the meeting record.
- **API key management** — create / list / scope / revoke keys (session + MFA
  step-up). Account-scoped (`POST /api/account/api-keys`) and company-scoped
  (`/api/companies/[id]/keys`) endpoints are all session-only, the key list
  included. A key that calls the list receives 403.
- **Company access & invites** — member role changes, and listing, sending and
  revoking invites. These need `permissions.manage` and a session; a key that
  calls the invitation list receives 403 whatever its owner holds.
- **Company security policy** — reading or changing the sign-in requirement
  (`/api/companies/[id]/security-policy`). Both need a session; a key that reads
  the policy receives 403.
- **Statute-driving company updates** — changing `corporation_type`,
  `incorporation_country`, or `incorporation_subdivision` re-derives statutes and
  is session-only. (Other `overview update` fields work via API key.)
  `--entity-term` is a company setting: `overview update` saves it through
  `PUT /api/companies/{id}/settings`, in its own request after the other fields.
- **Add governing statute** (`POST .../governing-statutes`) — session-only.
- **Deactivating a compliance contact and removing a reminder snooze** — both
  are deletes, and stay session-only.
- **Share-ledger reconcile** (`GET .../shares/reconcile`) — internal/support.
- **Billing**, **MFA enrolment**, **auth/session**, and all
  **`/api/employee/*`** and **`/api/admin/*`** routes — session + `aal2`.

## Development

```bash
pnpm install
pnpm build      # type-check + emit dist/
pnpm test       # unit + integration tests (HTTP layer fully mocked)
pnpm dev companies list   # run from source via tsx
pnpm run build:deb        # dist/corpbook_<version>_all.deb, after a build; needs dpkg-deb
```

The build puts everything the CLI imports, `zod`, `commander` and `@corpbook/contracts` included, in
one readable file, `dist/index.cjs`. `@corpbook/contracts` (`packages/contracts/`) holds the request
and response contracts that the Corpbook API and this CLI share. It is not published on its own.

The person, address, company, director, officer, shareholder, member,
share transaction, share class, document, tag, record approval, data-room, meeting
and governance template commands (`people individuals update`, `people individuals addresses create`, `people individuals addresses update`,
`people individuals addresses assign`, `people individuals addresses assign-office`, `companies create`,
`overview update`, `people directors add`, `people directors resign`,
`people directors correct`, `people directors undo`, `people directors restore`,
`people officers add-existing`, `people officers add-new`, `people officers resign`,
`people officers update`, `people shareholders create`, `people members add`, `people members cease`,
`shares classes create`, `shares classes update`, `shares issue`,
`shares transfer`, `shares redeem`, `documents create`, `documents update`,
`documents tag`, `documents tags create`, `documents tags rename`, `governance approvals link`,
`data-room packages create`, `data-room documents add`,
`data-room exports add`, `data-room record-views add`, `governance meetings create`,
`governance meetings update`, `governance meetings set-agenda`, `governance meetings add-attendee`,
`governance meetings issue-notice`, `governance templates create-action`,
`governance templates create-agenda`, `beneficial-ownership add|update|send-questionnaire`,
`compliance recipients add|update`, `compliance agm-history add`,
`compliance reminders complete|update-completion|snooze|set-preferences`)
validate with the shared contracts: the country is one of the 248 codes the API
accepts, the document type is one of the 31 types the API accepts, unknown fields are denied where the API denies them, and the messages
are the API's own. The meeting rules (a start time with its timezone, minutes for
a record-complete meeting, no planned reconstructed meeting), the form field
binding rule and the agenda template item rule are checked before the request
is sent, with the API's messages. The transparency register bodies are strict, as
the API's are; the AGM and reminder dates are checked for their shape,
`YYYY-MM-DD`, as the API checks them. `src/write-contracts.test.ts` holds each command to its
contract. A command that takes one branch of a union body (`people directors add`
creates a new person, `people members add` admits one already on the list) sends the
branch's `mode` itself, and the test names each branch no command takes. The
commands that send no JSON body (`beneficial-ownership resend-questionnaire`, `compliance reminders dismiss`,
`governance meetings remove-attendee`, `documents upload`, `documents attach`) each name
their entry in `BODYLESS_WRITES` of `@corpbook/contracts`, and the test holds
each to that entry's method, path and request kind. The test also fails on a
leaf command that is in no table (a contract, a body-less write, or the read
list), and on a description that leaves out the `send` grant or the
account-wide key its route needs.

Tests never touch the live site: the HTTP `fetch` implementation is injected and
mocked, so the suite is deterministic and offline.

### Module layout

- `src/index.ts` — program assembly and entry point
- `src/config.ts` — config precedence (flags → env → file → default)
- `src/client.ts` — `fetch` wrapper, envelope parsing, idempotency, error mapping
- `src/output.ts` — table / key-value / JSON renderers (no table dependency)
- `src/input.ts` — option parsing + Zod-backed body builder
- `src/schemas.ts` — request body schemas. Every body is a contract of
  `@corpbook/contracts`, the definition the API's routes derive from; the file
  adds only the empty body of a route that reads none and the reminder code
  of a path segment
- `src/version.ts` — the CLI version, read from `package.json`; the
  `User-Agent` header is `corpbook-cli/<version>`
- `src/errors.ts` — error types and exit-code contract
- `src/context.ts` — runtime wiring + uniform error handling
- `src/disclosure-binding.ts` — the CLI's binding to the shared disclosure tree and the
  table of renamed command paths; `src/rename-baseline.json` holds the command paths of
  the program before the rename, which a test holds the table against
- `src/enumeration.ts` — enumeration of a group, read from the command tree and the shared tree
- `src/commands/*` — one module per resource group

No `utils` modules — every file has a descriptive, single-responsibility name.
```

## Licence and project documents

[Apache-2.0](LICENSE), for the files of the public
[corpbook-cli](https://github.com/cordillera-labs/corpbook-cli) repository. The hosted Corpbook
service and its API are not part of it. See [NOTICE](NOTICE), [TRADEMARKS.md](TRADEMARKS.md),
[CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [SUPPORT.md](SUPPORT.md),
[GOVERNANCE.md](GOVERNANCE.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
