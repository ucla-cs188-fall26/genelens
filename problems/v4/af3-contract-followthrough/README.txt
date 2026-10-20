AF3 capability followthrough: isolated implementation, NOT INTEGRATED
2026-10-20. Frozen production full f916984 session22889 remains sole test owner.

provider-capabilities.js implements the reviewed pure manifest/parser/hash/native
input validation API. It imports the actual canonicalInput and validates the
actual buildAlphaFold3 output shape, without environment reads or provider I/O.
Provider/model versions are operator declarations, not verified inference facts.
Unverified access declaration is never submission-ready. Unknown model version
stays explicitly unknown. Exact parser and capability limits are enforced.
No provider configuration, real inference, routes, policies or UI changed here.

submission-envelope.js implements the bounded route-specific original-request
envelope selection reviewed in af3-provider-capability-root-decisions-20261020.
It uses the same hash implementation semantics as the existing reservation owner.
It does not consult current configuration: existing original requests keep their
immutable old contract and cannot be upgraded with a current manifest. Existing
legacy requests are reconciliation-only through the original reservation owner.
New requests require caller-supplied exact provider and contract identities;
actual readiness validation and provider submission remain future integration.
No saved input/envelope is mutated, no new execution authority is granted.

Root read the complete capability module and all eight authored tests, and
authored/read the envelope module and eight tests against the real existing
dispatchComputation. Source review caught/confirmed primitive version checks
before canonical serialization, native-name compatibility and strict digest/
request-identity string ends. Descriptor tests cover no getter/toJSON evaluation.
These are source-review observations, NOT successful execution claims.

provider-readiness.js adds a pure configuration adapter: missing/invalid/unverified
declarations qualify new-submission readiness without throwing during inspection.
No endpoint still permits a validated declaration to be inspected, but cannot
be submission-ready. Exact caller consent and post-persistence contract checks
refuse stale or removed configuration. These checks are NOT used for original
duplicates, GET reconciliation or old-job cancellation. Errors never echo raw
operator declaration text. Six further authored tests exercise these seams.

prepare-submission.js composes the actual generic builder, readiness/consent
checks and declared capability limits. It returns detached deeply frozen native
input and the six-field immutable provider snapshot, with explicit server capture
time kept separate from model version and native-only scientific input hash.
Revalidation preserves the SAME prepared snapshot and refuses changed/removed
configuration after persistence. Local input validation errors retain code and
HTTP400; readiness/consent retain503/409. Eight more authored tests cover this.
Root read the complete preparation module and its tests; no execution inferred.

ALL THIRTY AUTHORED TEST CASES ARE UNRUN.
After browser session22889 TERMINAL and recorded cleanup, root may execute in
fresh D: TEMP/TMP, preserving logs and restoring environment:
 node --test problems/v4/af3-contract-followthrough/provider-capabilities.test.js problems/v4/af3-contract-followthrough/submission-envelope.test.js problems/v4/af3-contract-followthrough/provider-readiness.test.js problems/v4/af3-contract-followthrough/prepare-submission.test.js

Next integration follows the reviewed design under problems/v4:
 - Configured endpoint and submission readiness are distinct.
 - Route selects original envelope before current provider readiness checks.
 - New input must pass generic builder plus provider limits before dispatch.
 - Adapter snapshots server contract before persist and revalidates before HTTP.
 - Manual consent, automatic policies and immutable job/replay/export provenance
   carry the same declared provider contract, without rewriting old records.
 - Existing original-job polling and legacy duplicate reconciliation stay usable.
 - Native HTTP body/export remains scientific dialect data, not this manifest.
 - Unknown external outcome retains request identity; no automatic resubmission.

Do not import these drafts from the application until serialized tests and
actual route/policy/UI integration are completed. A future move into server/shared
must adjust relative imports deliberately and rerun actual production guards.
Real provider rights/configuration/inference and molecular accuracy remain
separate acceptance gates. No real provider call or license acceptance occurred.
