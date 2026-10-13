Bounded reference acquisition, not ancestry estimation

This standard-library-only tool inspects local artifacts or explicitly acquires
the pinned peddy reference bundle and small official Phase 3 sample panel.
It never reads user DNA, trains models, or uploads data.

```
python problems/v4/ancestry-reference/inspect-reference.py inspect PATH_TO_ARTIFACTS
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
Do not train from this partial tooling or treat matching fingerprints without
independent acquisition/complete row checks as reference identity proof.
