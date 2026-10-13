Bundled categorical reference-group classifier

This public-reference-only model requires local Python with NumPy 2.4.3 and
scikit-learn 1.9.1. It does not require user training and does not send user
genotypes to an external service. Incompatible numeric dependency versions
return UNKNOWN rather than silently changing the model.

Reference: peddy 0.4.8, commit 1d340cd3e87623c8c58b4a82b18f33ba532101aa.
The included upstream LICENSE applies to the source/reference-derived work.
Only the unique GRCh37 marker panel is supported. GRCh38 is rejected because
the pinned upstream marker panel contains a duplicate coordinate/allele key.

Validation: stratified 70/30 internal reference holdout, train-only PCA/SVC,
seed 42. Separate saved-numeric parity checks cover all 752 holdout samples
at 0%, 10%, and 25% missing-call conditions (2256 comparisons). The 25%
condition must return UNKNOWN under the 90% minimum call-rate policy.
The hashed validation and parity reports record exact criteria and scope.
Hashes establish integrity, not a digital signature or clinical approval.

Output is a categorical genetic reference-group prediction and its assigned
class confidence. It is NOT genealogical ancestry, ethnicity, or ancestry
percentages. Internal reference validation is not worldwide or clinical
validation. A separate ancestry-mixture implementation is still in progress.

Implementation checkpoint, 2026-10-13:
Metadata accepted all 23770 markers. Five focused adapter/input tests passed.
Actual local inference on public reference matrix row 0 returned EUR with
confidence 0.9957118549752025 and call rate 1. This smoke check is not an
additional held-out accuracy claim. Frontend integration and end-to-end
verification remain pending at this checkpoint.
