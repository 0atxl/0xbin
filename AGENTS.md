# Faintly Repository Guidance

## Purpose

Build Faintly as specified in `spec.md`: an ephemeral hosted and self-hosted paste service with clean three-word slugs, optional browser-side AES-GCM encryption, SQLite storage, and one-service deployment.

Read these tracked documents before planning substantial work:

1. `spec.md` — settled product and architecture decisions
2. `docs/PRD.md` — user-facing requirements and acceptance criteria

When the ignored `agent_docs/` directory is available locally, read its current
remediation plan, technical design, and frontend baseline as supplemental
maintainer guidance. A clean public checkout must remain usable without those
files.

If documents conflict, `spec.md` wins. Do not silently change a settled decision; identify the conflict and ask before implementing a materially different design.

For work that changes the public API, encrypted envelope, URL handling, or
burn semantics, also inspect the companion
[`faintly-cli`](https://github.com/0atxl/faintly-cli) contract before editing.
The companion `faintly-mcp` is a separate product interface that reuses the
CLI library; do not add MCP runtime dependencies to this service.

## Non-Negotiable Decisions

- Paste paths use exactly two adjectives plus one noun, concatenated in lowercase without separators, digits, or suffixes.
- Approximately two million slug combinations are an accepted project constraint.
- Unencrypted pastes are unlisted, not private.
- Encrypted paste keys are random 256-bit AES-GCM keys placed in the URL fragment. The server must never receive them.
- If an encrypted URL lacks a key fragment, the frontend prompts for the key.
- Encryption is optional and off by default.
- SQLite is the only initial database for hosted and self-hosted deployments.
- Expiry is enforced in read/consume queries; the cleanup worker only reclaims storage.
- Burn-after-read requires explicit reveal and atomic consume; a GET never burns content.
- Follow the settled frontend behaviour in `spec.md` and `docs/PRD.md`. When
  present, `agent_docs/FRONTEND.md` provides local visual and interaction
  guidance; it must not change those behaviour or security decisions.
- Keep the initial deployment to one Go service, one SQLite database, and an embedded frontend.
- Do not introduce Redis, PostgreSQL, Kubernetes, accounts, or file uploads unless the relevant specification changes first.

## Expected Repository Shape

```text
cmd/faintly/          Go server entry point
internal/           Server packages
web/                React + TypeScript frontend
db/migrations/      Ordered SQLite migrations
wordlists/          Reviewed adjective and noun sources
docs/               Official project documentation
agent_docs/         Optional ignored local agent guidance
tests/              Cross-component fixtures where needed
```

Follow the actual repository if it evolves; update this section when the structure becomes stable.

## Anti Over-Engineering

Core rule: Deliver the smallest solution that fully solves the current task.
If a design or test cannot be proven necessary right now, do not add it.

### Workflow

1. First restate: real goal, scope, non-goals, and clear acceptance criteria.
2. Planning can be thorough. Execution must stay light and direct.
3. Prefer reading the actual code over searching or guessing.
4. Change only the minimum files needed.
5. No new abstractions, frameworks, compatibility layers, dual implementations, or future-proofing unless strictly required for this task.
6. Tests: only add what is needed to verify this specific change. Prefer existing tests. Never expand test scope or add test infrastructure.
7. Keep the diff small. No leftover debug code or extra files.
8. Any irreversible action requires explicit user confirmation first.
9. Git operations (rollback, branch switch, etc.) are allowed without confirmation.
10. Do not work blind. If required context or access details are missing, ask the user before investigating broadly.
11. Perform full research only after the user explicitly authorizes it.

### Before finishing checklist

- Is this the minimal solution?
- Did I only touch what was required?
- Are there zero unnecessary abstractions or tests?
- Does the change fully meet the acceptance criteria?

## Engineering Rules

- Prefer standard-library Go and small, justified dependencies.
- Keep handlers thin; put storage, lifecycle, validation, and rate-limit logic in focused packages.
- Use parameterized SQL and short transactions.
- Use primary-key insertion failure for slug collision detection; never check then insert.
- Represent SQLite timestamps consistently as UTC Unix seconds.
- Treat all paste content as hostile input. Render as text/tokens, never trusted HTML.
- Keep cryptographic formats explicitly versioned and covered by browser/Go-compatible test vectors where applicable.
- Never log paste bodies, decryption keys, deletion secrets, or decrypted metadata.
- Trust proxy headers only from configured proxy addresses.
- Bound request bodies and in-memory maps.
- Use cancellation-aware goroutines. Stop tickers and propagate shutdown contexts.
- Preserve generic public 404 behaviour for missing, expired, deleted, and consumed pastes.
- Prefer accessible semantic HTML and keyboard-complete interactions.

## Change Workflow

For each implementation task:

1. Identify the applicable requirement and phase.
2. Inspect existing code and tests before editing.
3. State assumptions when the documents leave a choice open.
4. Make the smallest coherent change.
5. Add or update tests for changed behaviour.
6. Run relevant formatting, lint, unit, race, integration, and frontend checks.
7. Report what changed, verification performed, and any remaining risk.

Do not implement later phases opportunistically. Record a follow-up instead.

## Git Branch and CI Workflow

- Start feature work from an up-to-date `main` working tree after checking
  `git status --short`. Do not switch branches or pull over uncommitted work
  blindly.
- Use a dedicated branch such as `feature/live-sharing` for live-sharing
  implementation. Keep `main` deployable and use focused commits at the
  documentation, prototype, backend, frontend, and verification gates.
- Push implementation changes to the feature branch and open a pull request.
  Do not normally push implementation work directly to `main`.
- The GitHub Actions workflow in `.github/workflows/ci.yml` defines the
  required `verify` job. A direct `main` push may be accepted with a message
  such as `Bypassed rule violations` when the actor can bypass branch rules;
  that message does not mean the required verification passed.
- Before merging a feature branch, confirm the pull-request `verify` check is
  green and review the complete diff. Never claim CI verification from a
  successful `git push` alone.
- If a direct `main` push is explicitly requested for a documentation
  checkpoint, keep it limited to the requested files and still report whether
  the required `verify` check actually ran and passed.

## Verification Expectations

Once scaffolding exists, maintain stable repository-level commands for:

```text
make format
make lint
make test
make test-race
make test-e2e
make build
```

Until those targets exist, use the equivalent native Go and frontend commands and document them in the same change that establishes the toolchain. Never claim verification that was not run.

Security-critical changes require negative tests, including wrong keys, malformed envelopes, expired reads, concurrent burn attempts, oversized bodies, stored-XSS payloads, and spoofed forwarding headers.

## Documentation Maintenance

- Update `spec.md` only when a product or architecture decision changes.
- Update `docs/PRD.md` when observable requirements or acceptance criteria change.
- Update the relevant ignored local agent documents when APIs, schema,
  components, security boundaries, sequencing, or scope change. Do not make
  an ignored document a prerequisite for a clean public checkout.
- Keep this file concise and focused on durable agent behaviour. Do not duplicate the full specification here.
