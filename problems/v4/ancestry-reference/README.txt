Bounded reference acquisition, not ancestry estimation

CHECKOUT INTEGRITY: node problems/v4/ancestry-reference/verify-bundle-checkout.mjs
checks actual bundled artifact/validation/parity/marker digests. Add --git-ref
(defaults HEAD) or --git-ref EXACT_REF to verify committed raw Git blobs using
binary execFile output and compare checkout bytes, catching unsafe JSON newline
normalization. --directory and --repository are explicit optional paths; invalid
refs/errors fail rather than skipping. No training, model loading or DNA input.

CURRENT EXECUTED CHECKPOINT: independent root acquisition/64-marker identity,
seed42 reference-heldout fitting and all-2,256-output numeric parity completed.
Runtime bundle is pretrained and available without user training. Criteria
remained balanced accuracy>=.9, Brier<=.2 and confident coverage>=.9 on baseline/
10% stress, with 25% stress requiring 100% UNKNOWN. Internal validation is NOT
clinical/worldwide certification and classifier confidence is NOT admixture.
Lower sections recording "not executed" or "not yet runtime" describe historical
authoring checkpoints, not current status. Runtime validation.json and
numeric-parity.json retain exact metrics, hashes and scope; earlier failures and
unverified acquisition attempts remain preserved rather than rewritten.

RUNTIME BUNDLE: fixed problems/v4/ancestry-reference/runtime-bundle/ contains
model-manifest.json, validation.json, numeric-parity.json, GRCH37.sites,
classifier.npz and LICENSE. Public weights are pretrained by the recorded
validated protocol; users do not train to classify their own genotypes. Separate
accepted identity and gold files are retained as reproducibility evidence.
Runtime compact ordered-dosages input fits below 64KB using minified JSON and
requires exact model/marker hash, assembly, explicit sample, integer0..3 calls
and source-record hash. Client packing first performs literal raw allele QC;
server compact QC honestly validates declared panel order, NOT independent raw
coordinate/allele proof. Raw-genotype mode preserves independent allele checks.

GOLD/PARITY CANDIDATE: fitting now records parity-gold.npz from the SAME fitted
sklearn pipeline at baseline, exact-total-10% and exact-total-25% missingness:
752 rows per condition, raw labels/probabilities/PCs and input hashes. It never
sets numericRuntimeParityVerified. check-numeric-parity.py independently loads
safe numeric arrays, rechecks reference/identity/dependency/artifact digests,
regenerates seeded masks, and compares all 2,256 outputs with predetermined
atol=1e-10/rtol=1e-8, exact labels and QC rejection requirements. Separate
new-file parity JSON hashes candidate validation, model, gold and identity;
candidate evidence is never rewritten. This is not a digital signature or
clinical certification; subsequent adapters must verify the complete digest
chain before accepting parity. No fitting/parity execution has occurred yet.

CURRENT PROOF POLICY v2-64: 32 quantile slots per chromosome, 64 total, each
with the same predeclared max-five availability-only candidate policy. v1's
32-marker actual attempt 3 had 85 ambiguous rows and is NOT accepted; preserved
reports are unchanged. All 2,504 fingerprints must be exact unique ordered.
Inconclusive completed comparisons now exit 2, acquisition failures exit 1.
The 8MB/128-request caps remain unchanged. No genotype-driven marker choice.

CURRENT CLASSIFIER QC protocol keeps minimum call rate .9. Exact 10% synthetic
missingness is supported boundary stress; exact 25% missingness is NEGATIVE
stress requiring 100% UNKNOWN rejection, not .9 classification coverage.
All raw performance metrics remain reported even for negative stress. Acceptance
criteria apply to baseline/10% and negative-QC rejection must pass separately.
Confidence means probability of the assigned decision class throughout.

Availability policy biolens-official-marker-availability/1 retains 16 quantile
slots per chromosome. Each slot tries at most five unused rows ordered by
absolute distance from planned original index, lower-index tie first. Only
official absent position, incompatible alleles or unsupported diploid shape
allow replacement. Every candidate/exclusion/selected row is reported. Selection
reads official availability before looking at expected matrix dosages; a
fingerprint mismatch NEVER triggers replacement. Exhausted slots reject the
check, preserving 32 markers and all 2,504 identities. Attempts 1/2 remain intact.

Pinned actual GRCh38 sites have a collision: zero-based rows 11955 and 12016
both map to 10:50099998:A:G, while GRCh37 has distinct 10:47915898:A:G and
10:51859758:A:G. Default inspection still rejects both-build acceptance.
Explicit --build 37 validates GRCh37 independently while retaining hashes and
quality reports for ALL artifacts, including the rejected GRCh38 collision.
Checker/classifier candidates select GRCh37 explicitly. No rows are dropped,
remapped or altered in the acquired reference files.

Both inspection and identity commands accept --report-output EXACT_NEW_FILE.
The parent must already exist; existing targets are never overwritten. Full
success/rejection JSON is persisted, while stdout prints a short summary.
Identity reports have a 4MB serialization bound. No default evidence file is
created without this explicit argument.

This standard-library-only tool inspects local artifacts or explicitly acquires
the pinned peddy reference bundle and small official Phase 3 sample panel.
It never reads user DNA, trains models, or uploads data.

```
python problems/v4/ancestry-reference/inspect-reference.py inspect PATH_TO_ARTIFACTS
python problems/v4/ancestry-reference/inspect-reference.py inspect PATH_TO_ARTIFACTS --build 37
python problems/v4/ancestry-reference/inspect-reference.py acquire PATH_TO_ARTIFACTS
```

Acquisition is opt-in, bounded, uses 30-second network timeouts, and never
overwrites files. Inspection verifies upstream Git blob identities, records
SHA256, checks 23,770 markers by 2,504 samples, validates genotype codes and
compares the entire ordered official population-label vector. Matrix gzip files
are read with a strict decompressed bound, never extracted as archives.

Reports intentionally retain `identityUnverified: true` and
`validatedModel: false`. The extraction script references a private merged VCF
without a sample-ID sidecar. Matching labels cannot prove within-population
genotype sample identity. Resolve that with authoritative header evidence or
independent genotype fingerprints before fitting/releasing an adapter.

Software attribution is the pinned upstream MIT LICENSE, acquired alongside
the artifacts. Underlying public human-reference data has separate IGSR
consent/reuse policy; record that policy in any eventual adapter distribution.
The official panel URL is not immutable: its inspected SHA256 must be included
in the eventual accepted manifest. Current tooling does not certify that panel
hash or establish a validated classifier or admixture-percentage model.

Acquisition has not been executed. Pure parser fixtures were executed with -B.

fingerprint-parsers.py is PARTIAL future primary-identity tooling, not a complete
checker: bounded official HTTP206 range transport, TBI virtual-chunk parsing,
BGZF decoding, exact VCF genotype parsing and per-row fingerprint comparison.
It never certifies identity. Marker dispersion, full #CHROM header validation,
TBI chunk retrieval/deduplication and source-provenance orchestration are now
implemented separately in check-identity.py, with an explicit network opt-in:

python problems/v4/ancestry-reference/check-identity.py PATH_TO_ARTIFACTS --acquire-official-fingerprints

The checker validates pinned local blobs first, obtains official VCF sample
headers, explicitly indexes genotypes by sample ID, chooses 16 dispersed markers
on each of chromosomes 1 and 22, and requires unique exact ordered matches for
all 2,504 rows. It records resource validators and range SHA256. Its identity
scope is 32-marker fingerprints, not full-matrix genotype equivalence. Missing
records, collisions, changed resources or budgets produce an unverified error,
never an inferred mapping. Revised public calls may differ from the old bundle.
Some indexed chunks/header sizes may exceed hard caps; no whole-file fallback.
No actual network execution has validated current server range support yet.

HISTORICAL OFFLINE CLASSIFIER AUTHORING CHECKPOINT (then unexecuted)
validate-classifier.py requires local pinned artifacts and a fingerprint report
with exact all-sample ordered identity proof; it rechecks current artifact hashes.
It never loads pickle. Explicit --fit-and-validate fits a seeded four-PC whitened
randomized-PCA/SVC(C=2) pipeline on stratified 70% reference training rows, then
evaluates held-out 30% rows and 10%/25% synthetic missing-call dropout. SVC's
probability calibration remains inside training rows. No PCA fit sees holdout.
Intentional differences from peddy: fixed seeds, heldout evaluation rather than
all-reference fit, dropout stress and explicit acceptance criteria. Missing code
3 is retained rather than inventing a zero dosage. All criteria must be explicitly
declared and pass; omitted criteria never publish validated=true. Any validated
status is INTERNAL REFERENCE validation, not clinical/worldwide certification.
The reference's 32-marker identity evidence is not full-matrix call equivalence.
NPZ exports numeric PCA/SVC arrays plus train/holdout rows; JSON records model,
dependency, reference, ordered-marker/sample, identity-report and artifact hashes.
It is not yet a runtime predictor: libsvm probability/prediction parity and strict
sample build/allele/missingness UNKNOWN gates remain prerequisites. This
classifier does not satisfy the separate requested admixture-percentage feature.
Do not run during browser captures or before explicit acquisition permission.

numeric-predictor.py now authors an OFFLINE candidate predictor with digest,
dependency, bounded safe-NPZ shape/dtype checks and exact ordered marker/build/
callrate UNKNOWN gates. It remains blocked unless both internal validation and
independently produced numericRuntimeParityVerified are true. Current fit output
does NOT set parity verification, so cannot be used for prediction yet. This
private-libsvm adapter needs independent parity tests with the fitted pipeline
before any runtime integration. Only pre-load UNKNOWN metadata fixtures ran.

Numeric confidence is the probability of the class assigned by libsvm predict,
not the largest probability belonging to a potentially different class. This
differs from peddy's maximum-probability output when decision/probability labels
disagree; parity testing must explicitly cover that case. Artifact bytes are
read and hashed once, then passed through BytesIO to ZIP/NPZ inspection/loading
so a filesystem replacement cannot change bytes after digest validation.
Do not train from this partial tooling or treat matching fingerprints without
independent acquisition/complete row checks as reference identity proof.
