# M01 execution-safety candidate — local qualification

Status: LOCALLY TESTED — AWAITING INDEPENDENT REVIEW. Qualification completed5December2026; exact revision and evidence hashes belong to the external release receipt. No release approval.

Parent: `73a90e2ad44a22d8fc52d1e15497168c69b5b8b9`.
Branch: `codex/m01-execution-safety-20261204`.
Scope: two reproduced existing defects and a newly reported transitive dependency vulnerability. No new product workflow, UI, provider, paid service, or finance activation.

## ABUSE-01 — admission durability

The previous limiter used the ambient domain transaction. Native Studio and message operations could roll back the admission counter when validation or a later business write failed. Invalid repeated operations therefore avoided the intended existing quota.

Reuse the same hashed keys, fixed windows, thresholds, codes and friendly messages. A separate operational SQLite sidecar (`<domain-path>.limits.sqlite`) avoids both domain rollback and the domain file's writer lock. Active old counters transfer once; expired old counters retain cleanup. The sidecar and its WAL are operational data, not disposable cache. Protect/copy them with the local database. Coordinate cutover: do not run mixed old/new SQLite versions against live shared data because the old version writes the old authority.

PostgreSQL reuses the existing rate-limit table through a dedicated pool limited to one connection per API process. This prevents an ambient business rollback and avoids deadlock when domain transaction clients occupy their own pool. Connection/query bounds remain finite. Datastore errors deny with safe503, never fail open. Before a future hosted rollout, verify pool capacity for the additional connection per process, role permissions, concurrency/load and hosted behavior.

Regression: unchanged baseline permits121invalid requests with no429; corrected code counts the initial read and119validation attempts, then consistently returns429. SQLite tests exercise domain writer lock, rollback, restart, multiple connections, active legacy import, expiry and safe failure. Disposable PostgreSQL tests exercise real rollback, concurrent admission, restart, expiry and revoked permissions. The PostgreSQL module test is not a full hosted HTTP/load acceptance.

## IDEM-01 — immutable creation request

The previous native product retry looked up only shop/request ID, so changed content silently returned the old product. Bind the original validated content, canonical request ID, creator, shop and operation version using the existing stable content-hash helper. Insert an immutable request receipt atomically with the product. Reauthorize the current account and shop before replay. Identical retries retain one product; changed content/creator conflicts409. Later edits remain intact when the original request is replayed.

The proposed migration adds only the request-receipt table/schema marker: browser/service roles have no direct access; runtime can SELECT/INSERT but cannot UPDATE/DELETE. SQLite uses immutable triggers. No historical receipt is fabricated from current mutable product content. Older unverifiable retries return409with an inventory-recovery instruction; old drafts remain accessible. Missing PostgreSQL migration leaves native Studio unavailable through its existing fail-closed visibility guard. Migration was exercised only in an owned disposable local database, never Supabase.

Regressions include valid changed titles/descriptions/prices/categories/stock/availability/variants/collections/owned photos, original replay after edit, different field order, changed creator, outsider/revoked/guest sessions, concurrent identical/conflicting creates and legacy receipts. Existing review/publication/photo/Connect authorization remains authoritative. No order, payment or stock reservation is introduced.

## Dependency security

A fresh audit identified three Windows command/argument-injection advisories in the existing transitive cross-spawn7.0.6. Pin7.1.1through a root override; no new direct dependency. Only its lock entry changes. The candidate has its own dependency installation; the original worktree installation was hash-checked unchanged.

Primary sources: [critical advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [argument injection](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [remaining Windows bypass fixed7.1.1](https://github.com/advisories/GHSA-w3gc-668g-rf8f), [upstream7.1.1release](https://github.com/moxystudio/node-cross-spawn/releases/tag/v7.1.1). npm metadata identifies MIT; the lock pins its SHA512integrity. No claim of independently verified registry signature or native Windows exploitation testing on macOS.

The regression failed on7.0.6and passes the fixed installed/locked version plus literal argument preservation. A separate proposed native Windows CI gate exercises a benign batch fixture; it is unverified until that runner actually executes. No assertions or existing time limits were weakened.

## Reproduction and evidence

Use Node26.12.1 and the existing locked dependency graph. All local commands must use the verified external-storage guard. Standard commands:

- `npm ci --include=dev --ignore-scripts --no-audit --no-fund`
- `npm audit --audit-level=high --ignore-scripts`
- `node scripts/test-cross-spawn-safety.mjs`
- `npm test -- --maxWorkers=1`
- `npm run build`; `npm run test:security`
- `node scripts/test-native-admission.mjs`; `node scripts/test-native-idempotency.mjs`
- `node scripts/test-m01-native.mjs`, existing review/fallback/policy suites.
- `node scripts/test-admission-postgres.mjs`; `node scripts/test-m01-native-postgres.mjs` with existing disposable `PG_BINDIR`, no hosted database URL.
- Existing jobs/Chale/provider/identity/messaging/tracking/payment-disabled/navigation/Bag gates.

The local private evidence directory is `Evidence/Execution-Safety-20261204` in the organized external workspace. It contains original red logs, initial fixture failures, corrected fixture runs, exact command/exit/time records, reports, browser artifacts, source hashes and the final receipt. Do not publish raw synthetic database/auth artifacts indiscriminately; CI uploads only the selected JSON reports.

Old fixture failures were not hidden: three workflow suites queried the superseded SQLite counter table or expected rolled-back admissions. They now inspect the authoritative sidecar and separately assert unchanged business writes and explicit durable admission counts. No threshold was reduced.

The first Bag run did not finish after the volume remounted at a different path; its artifacts/log remain retained as incomplete, not a pass or proven product failure. Canonical mount recovery verified the same UUID and did not reformat/move project files. A fresh unchanged-script run reached191checks before the unchanged720-second outer limit interrupted recovery; it is retained as incomplete. The harness now offers required core80, layout110 and recovery4parts. Reversing only the selector/report wrappers reproduces the entire original browser script byte-exactly. No assertion, fixture, wait or deadline was removed/relaxed. Each CI matrix job retains12minutes; all three reports are required for194checks. The default all-mode still requires194. Coverage regressions reject missing, failed, duplicate or truncated parts; runtime union evidence is separate.

## Integration and guard-preserving fallback

This candidate depends on draft59→60→61→62, not the unfinished TAX-02dirty branch. Do not merge stacks or copy unrelated TAX-02files. Preserve all24original worktrees and The Living Edit.

No automatic migration/activation/publication/deployment. Required later gates: independent review, authorized public draft/remote CI including native Windows, hosted disposable/staging integration, pool/cutover/backup review and founder release decision. Two-account physical-device journeys remain unverified.

If native Studio qualification fails after a separately approved rollout, disable its feature using the existing flag and retain the repaired limiter/checkout guards. Preserve new receipts and sidecar data for investigation/recovery. Do not revert the whole application to a revision that restores admission rollback, changed-content replay or false checkout success. Limiter failure must remain503. Never clear user baskets, forge historical hashes or bypass review to recover service.

GH₵0additional expenditure. No source UI/accessibility redesign, durable checkout, live payment, Contact Seller replacement, generalized OaaS executor, trained intelligence, E2EE/calling activation, or production outcome claim.


## Test-reliability investigation

A cold post-install unit run exceeded the local360-second bound. Independent focused baseline and candidate runs reproduced existing timing failures: the first synchronous DOM query could exceed5seconds, and Create→List a product could check the lazy account workspace before import completion. A no-overlap repeat retained the race. An experimental documented threads-pool comparison did not resolve it; the project keeps its existing forks/isolation configuration.

Correct only the navigation test's asynchronous readiness: await the real lazy import within React act, then retain the same account-heading assertion. No preloaded substitute, new mock, timeout or relaxed assertion. The corrected focused file passes9/9. Three deterministic serial unit shards then pass803/803 across all61unique inventoried files, zero failures/pending/todo. The single interrupted run remains a failure/incomplete record; it is not relabelled as a monolithic pass. Remote Linux execution remains unverified.

Primary testing guidance: [Vitest dynamic-import completion](https://vitest.dev/api/vi.html#vi-dynamicimportsettled), [performance diagnosis](https://vitest.dev/guide/improving-performance.html), [pool/isolation limitations](https://vitest.dev/config/pool.html). Local durations are measurements on this Mac/HDD, not remote-runner performance estimates or guarantees.

Earlier test totals must not be silently reused: parent790 +7limiter +6coverage tests =803current tests. Source/API behavior changes remain limited to admission durability and product-create replay integrity.


## Dependency-stack and data integration prerequisites
TAX-02's protected dirty native-studio.mjs and index.mjs overlap this repair; its publication-review.mjs changes also affect the content contract used here. Do not overwrite that work. Integrate only after this candidate's independent review, then requalify classification-aware creation fingerprints and review invalidation with the exact combined source. A future materially changed create contract needs an explicit operation/hash version and historical compatibility decision.

The dedicated PostgreSQL admission pool adds at most one connection per API process; connection budget and real hosted load remain release prerequisites. SQLite mixed-version cutover must stop old writers before the one-time import. Creation fingerprints are private integrity records, not encrypted content or anonymous data; retention/authorized erasure must be reconciled before any new deletion feature. No broad compliance, scale or E2EE claim follows from these repairs.

The interruption during the first split core run included macOS WindowServer event-port death and browser context closure. Its37/80checks remain incomplete. The resumed core run passes80/80in156.390seconds, with a separate evidence directory. The previously passing recovery part has4checks; all194require the layout part and complete-coverage verifier.


## Final local qualification —5December2026
803/803unit tests in61unique files, none skipped/todo, via three deterministic serial shards. The final browser core80, layout110 and retained recovery4pass; the union verifier accounts for194unique checks. Core156.390s, layout152.193s, recovery16.682s: each retained its720-second outer bound; remote CI performance remains unverified. Build/typecheck, security check and dependency audit pass (zero vulnerabilities reported). Real local HTTP native28, idempotency22, admission cutoff, PostgreSQL native30 and independent-admission6checks pass. Existing provider/payment-disabled/identity/jobs/support/Chale/messages/trends/tracking gates have passing records.

Inspected actual320px/200%text screenshots in light/dark: content-driven action contains its full label/icon; empty copy remains readable. These are synthetic desktop-browser test captures, not founder visual approval or physical-device acceptance. The founder requested a more premium Bag visual design; that is a separate design proposal, not an application UI change in this candidate.

All24original worktree states,8protected TAX-02content hashes and72Living Edit hashes pass fresh preservation checks; the25thworktree is this isolated candidate. Existing EIPAS bytes/58targets remain unchanged. Branch source includes24bounded files. All original failures/interrupted artifacts remain retained. No independent release sign-off, public publication, remote CI, hosted migration, merge, deployment or financial activation occurred.
