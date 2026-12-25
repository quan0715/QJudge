# Database migration baseline

The current baseline replaces the project's completed migration history through
`a7847bda3616` (including contests `0016_correct_clipboard_violation_counts`).
Old migration files and the legacy schema alignment helper have been removed.
Third-party migrations are unchanged.

- New installations create the current schema directly.
- Existing installations must first complete all migrations from `a7847bda3616`
  or a later release containing that history. The baseline's `replaces` metadata
  lets Django recognize that completed history without recreating tables or
  repeating data corrections. No `--fake` or manual ledger reset is required.
- Installations with partially applied older history must finish that upgrade
  before adopting this baseline. Direct upgrades from those older states are
  not supported.
- Keep the existing `django_migrations` rows. Historical rows for retired apps
  are harmless and are not application code; deleting them is unnecessary.
- The database default `submission_results.is_hidden = TRUE` is preserved for
  schema equivalence and safe inserts that omit visibility.

Backend CI migrates the previous release into a disposable database, verifies
that adopting the baseline performs no schema or application-data writes, and
compares its columns, defaults, constraints and indexes with a fresh installation.
The normal backend and integration suites also run against the new baseline.

## Upgrading through the exam migration branches

Django now loads four replacement migrations for the 27 migrations in these
ranges. The original files remain available for installations partway through
a range.

| App | Original range | Replacement |
| --- | --- | --- |
| contests | 0003–0016, including both merge points | 0003_squashed_to_0016 |
| contests | 0017–0021 | 0017_squashed_to_0021 |
| question_bank | 0003–0005 | 0003_squashed_to_0005 |
| submissions | 0003–0005 | 0003_squashed_to_0005 |

Use the normal deployment upgrade command. Django selects the original chain
for an incomplete range and records the replacement when the range is complete.
A site already at release `106de675d` needs only migration ledger entries.
Keep the original files and ledger rows until all supported upgrades have
crossed these ranges. The minimum upgrade requirement above still applies.

CI compares fresh PostgreSQL installations against releases `90b66bbf8`,
`08c72c036` and `106de675d`. Each upgrade checks an unpublished exam and
its submitted attempt, then checks the migration plan again. The latest
release also runs under a guard allowing only migration ledger writes.
