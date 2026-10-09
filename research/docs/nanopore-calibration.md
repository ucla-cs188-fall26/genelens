# Synthetic fixed-deadline posterior calibration

Run separately, without overwriting legacy experiment artifacts:

```powershell
python -m biolens_research.nanopore_calibration --config research/configs/nanopore_calibration.json --output research/results/calibration
```

All seven policies run by default; `policies` may explicitly select a subset.
`--quick` reduces to at most three independent replicates per condition/policy and
is only an execution smoke check, not useful calibration evidence. No new measured
calibration claim exists until this runner is executed and its artifacts reviewed.

Every replicate draws the simulator truth from the declared positive generating
prior, independently of its read seed. Policies share these trial seeds for paired
comparison. Different replicates are independent. Evaluation uses the posterior
at a predeclared fixed simulation deadline, never a confidence-selected stopping
time. If no read completes, the initial inference prior is the evaluated forecast;
no-read and uninformative trials are retained. The simulator's finite mutually
exclusive hypothesis model is the population being evaluated.

The Brier score is the sum of squared errors over all classes, range0–2. Log loss
uses the natural logarithm of probability assigned to truth. A zero probability
receives infinite loss, not an undocumented numerical floor. Score summaries
report all/finite/infinite counts. Infinite losses remain in the aggregate mean;
no finite-only result replaces them. Mean95% percentile bootstrap intervals resample
independent runs within each policy/condition. With one replicate or infinite
scores the interval is unavailable; small samples are not strong calibration proof.

Reliability CSV contains top-label and separate one-versus-rest class bins. Each
run contributes once to each target; classes/policies are not pooled as independent
observations. Count, mean forecast, outcome frequency and pointwise Wilson95%
intervals are reported. Empty bins are unavailable, not zero accuracy. Wilson
intervals describe conditional sampling uncertainty for realized bin membership;
they are neither simultaneous bands nor an adjustment for flexible bin selection.

Matched conditions share truth/inference priors and observation-channel noise.
Mismatch conditions explicitly alter generating priors or generating channel error
while keeping inference/policy assumptions fixed. The latter is implemented through
`simulate(..., observation_error=...)`, outside the inference model. Defaults retain
the existing simulator's channel. This tests declared synthetic misspecification,
not platform-calibrated Nanopore errors or clinical calibration.

New `nanopore_calibration_*` outputs include per-run posteriors/scores, score
summaries, reliability counts and a manifest with source SHA256, library versions,
seed, full configurations, prior vectors, channel assumptions and limitations.
Old `nanopore_benchmarks.csv` and its figures are not modified or silently relabeled.

The runner also generates separate reliability figures for each condition and
target (top-label and each class), with one policy per facet. Populated bins show
counts and pointwise Wilson intervals. Empty bins are marked below the probability
axis, not plotted as zero accuracy. Separate score figures show means and run-level
bootstrap intervals; infinite log loss is labeled as such without a finite bar.
Every figure is labeled SIMULATED and matched/mismatched. Policies and classes are
never pooled as independent samples. Manifest filenames identify every generated
figure and record matplotlib's version; source/configuration/seeds fix plot data.
`figures:false` disables plotting for lightweight pipeline tests without changing
scores or CSV results. Statistical tests, not visual proximity to a diagonal, must
justify any substantive calibration claim.
