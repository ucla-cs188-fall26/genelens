# Resource-constrained rare-disease reanalysis scheduling

This is a research prototype using **SIMULATED** cases and genetic evidence. It does not make clinical recommendations and has no validated patient outcome model.

## Current model change and historical artifacts

The current engine is `cumulative-evidence-review-v2`. Corrected experiments were
executed under scientific source `f6877fd`; their immutable output set is
[`results/rare-v4-f6877fd`](../results/rare-v4-f6877fd/rare_manifest.json).
It contains 93 baseline/sensitivity rows, 15 warm-start comparisons and a
12-month fairness audit. See the detailed [execution and limitations checkpoint](../../problems/v4/rare-results-f6877fd.txt).
These synthetic experiments retain failed months, time-limited incumbents and
large gaps; ten fairness months selected zero reviews. They establish neither
clinical validity nor general superiority or optimality. The scale experiment
measures data generation, not 100,000-case optimization.

The top-level historical CSVs/figures and numerical comparisons below use the
legacy independent-per-attempt opportunity model; they are preserved as legacy,
not evidence for the corrected model. New result metrics include `model_version`;
artifacts without it are legacy. Browser artifact groups distinguish these sets.

Probability trajectories now describe cumulative evidence-enabled diagnosability.
Each case has one persistent latent threshold. A completed unsuccessful review at
evidence probability F_last rules out that evidence; a later review at F has
conditional opportunity max(F-F_last,0)/(1-F_last). Identical evidence gives zero,
while declared monthly increases remain usable. True and estimated reviewed
floors are tracked separately. Evidence accumulates (the running maximum retains
earlier available evidence); this is not a model of retracting knowledge.
There is no independent logistics/assay failure channel. Such a failure could
justify repeating a task but must be modeled explicitly, not silently inferred
from a negative diagnostic review. Pre-experiment analysis ages affect scheduling;
no unavailable historical evidence probability is invented for those prior ages.

The multi-period formulation uses conditional cumulative forecast q_it. Binary
x_it chooses review; u_it is the not-yet-covered opportunity mass and z_it=u_it*x_it
uses the same exact bounded binary-product linearization. The corrected update is
u_i,t+1=u_it+(1-q_it)*x_it-z_it: without review it remains u_it, and with review it
becomes 1-q_it. Maximize sum_i,t value_i*(u_it-u_i,t+1). Thus repeated .5 evidence
has total .5 benefit, not .75. Capacity remains conservatively reserved for planned
reviews; the simulator executes only the first step and replans unresolved cases.
The legacy multiplicative update described below is retained only as historical
artifact context and is superseded by this section.

### Uncertainty domains in the corrected model

`robust_radius` is a radius in the solver's **conditional remaining-opportunity**
probability inputs. The robust monthly model maximizes the pessimistic endpoint
max(0, conditional_probability-radius). This is not the result of transforming a
same-radius interval on original cumulative evidence. For example, probabilities
.54 and .58 differ by .04, but after a negative review at .5 their conditional
opportunities differ by .08. Prior-review uncertainty also affects this conversion.

The ambiguous old `uncertainty_interval_coverage` field is replaced with:

- `raw_cumulative_probability_interval_coverage` and `_count`: all supplied
  case/month estimates before review conditioning, using the same numeric radius
  for descriptive comparison only, not the solver's asserted uncertainty domain.
- `completed_review_conditional_interval_coverage` and `_count`: comparison of
  estimated and true conditional opportunities at actually completed reviews,
  using their separately tracked review floors. Zero reviews reports count0 and
  null coverage, never perfect coverage. This is selection-conditioned and not
  population calibration, independent samples or a robust-benefit guarantee.

Metric scope strings and `robust_radius_domain` travel with the outputs. The
multi-period API, if explicitly given a radius, applies it to cumulative remaining
opportunities conditioned on reviews completed before that solve; it does not
claim the same interval remains valid after every hypothetical future review.
Historical CSV fields/figures remain unchanged under the legacy-artifact notice.

## Run

From the repository root after installing `research` and its dependencies:

```powershell
python -m pytest research/tests/test_rare.py
python -m biolens_research.rare_experiments --config research/configs/rare_benchmark.json --output research/results
python -m biolens_research.rare_experiments --warmstart-validation --output research/results
python -m biolens_research.rare_experiments --fairness-audit --output research/results
```

`rare.generate(RareConfig(...))` produces the reusable cohort and true/estimated probability matrices. `rare.simulate(data, policy)` runs an adaptive policy on that cohort. `rare_models` contains pure allocation models/policies, separate from the stateful simulator. All configuration parameters are dataclass fields. `rare_scale.json` requests 100,000 cases and 60 months; the benchmark runner measures that exact generator size independently of MILP scalability.

## Model

For case $i$ and month $t$, let $p_{it}$ be estimated diagnosis probability, $v_i$ clinical benefit, $c_i$ analyst hours, and $H$ monthly capacity. The static binary knapsack is

$$\max_x\sum_i p_{it}v_i x_i,\qquad \sum_i c_i x_i\le H,\quad x_i\in\{0,1\}.$$

The multi-period model tracks the probability $u_{it}$ that a case remains unresolved and linearizes $z_{it}=u_{it}x_{it}$ exactly using $0\le z\le u$, $z\le x$, $z\ge u+x-1$. Its objective is $\sum_{it}p_{it}v_i z_{it}$, with $u_{i0}=1$ and $u_{i,t+1}=u_{it}-p_{it}z_{it}$. Monthly capacity conservatively reserves hours for scheduled reviews even if earlier review diagnoses the case. Cooldown windows impose $\sum_{k=t}^{t+d-1}x_{ik}\le1$, capped at the horizon. Maximum-review bounds account for previous reviews. Cases still in cooldown receive future availability constraints. Optional urgency requires a first review by its deadline when that deadline falls inside the planning window. Infeasible urgency is reported, not silently relaxed.

The simulator implements receding-horizon optimization: only the first month's decisions are executed, diagnoses are Bernoulli draws from the *true* probability, diagnosed cases leave the pool, and all remaining cases are replanned next month. Default forecasts use only current and past estimates, with nonnegative clipped trends. `forecast_mode="oracle"` explicitly enables a perfect future estimated-evidence experiment; benchmark configuration uses causal `trend` forecasts.

The synthetic cohort contains five disease categories, three demographic groups, clinical values, lognormal review costs, previous analysis ages, and optional urgency deadlines. Linear evidence accumulation, gene-discovery jumps, diminishing returns, disease-specific rates, and random shocks are available separately or as a mixed cohort. ClinVar-like reclassifications and phenotype updates independently increase evidence. Probabilities remain bounded and nondecreasing; estimates add Gaussian uncertainty and systematic calibration bias.

## Policies, fairness, and uncertainty

The seven baselines are random, oldest, highest probability, severity, expected benefit, benefit per hour, and fixed-interval reanalysis. `benefit_per_hour` and `greedy` intentionally implement the same ranking; both names are benchmarked to make this equivalence explicit. The dynamic method is a tractable approximate priority index with an aging exploration term and a penalty for predicted benefit from waiting. It is a heuristic, not an exact dynamic-programming solution or a trained bandit.

Fair MILP requires each represented group to receive a minimum share of reviews and can constrain differences in per-case allocation rates. These constraints apply to the eligible pool, so the longitudinal realized disparity need not match a monthly eligible-pool bound. The zero-allocation solution remains allowed when capacity cannot satisfy a meaningful share; inspect hours and solver status. Group outputs include expected diagnoses, realized diagnoses, allocation, average waiting, and diagnostic opportunity. Fairness benefit loss is the matched static-MILP expected-benefit difference and may be negative under Monte Carlo effects or timed incumbents.

The robust MILP replaces $p$ by $\max(0,\hat p-\rho)$, the lower endpoint of a uniform probability interval. This is an interval worst-case objective under independent interval uncertainty. Simulation always uses a distinct true probability matrix. Noise, positive/negative calibration bias, and interval width are swept separately. Isotonic recalibration uses a separate seed and independent simulated cohort, never test outcomes; probability mean squared errors before and after calibration are exported.

## Evaluation and artifacts

`rare_benchmarks.csv` records expected diagnoses/clinical benefit, realized diagnoses, analyst hours, diagnoses per 1,000 hours, mean/median diagnosis month, worst unresolved waiting time, group disparity, runtime, solver failure count, and maximum incumbent gap. Runtime includes model construction and simulation; solver runtime is separately recorded. Diagnosis-time means exclude unresolved cases and use months since experiment entry; they are not censored survival estimates. Expected diagnosis totals sum conditional true probabilities for the actual realized trajectory and need not equal the realized Bernoulli outcomes.

`rare_monthly.csv` includes monthly capacity use, solver status and gap. `rare_groups.csv` gives all reference-method group outcomes. `rare_calibration.csv` documents independent calibration results. `rare_scale.csv` measures the 100,000-case/60-month generator. The manifest records every scenario and seed. Figures compare all methods, all nine sensitivity variables, and group outcomes. Sweeps include analyst capacity, cohort size, 12/24/60-month horizons, discovery rate, uncertainty, clinical weighting, review-cost spread, systematic bias, and uncertainty interval width.

All measurements come from executed runs. Seeds reproduce cohorts and Bernoulli draws; solver time limits can produce different valid incumbents across hardware and competing workloads. A time-limited feasible incumbent is not claimed optimal. The shared solver validates every variable bound and model constraint before accepting a result. Solver failure produces no review for that month and is visible in metrics.

The initial full sensitivity run used cold-start MILPs. `rare_warmstart.csv` repeats the matched reference across seeds 42–44, the low-capacity scenario, and the 5,000-case scenario using feasible greedy incumbents. `rare_replicates.png` shows the reference mean and sample standard deviation. These follow-up measurements distinguish failure to find an incumbent within a tight budget from poor allocation quality. Current models initialize all binary and continuous variables with feasible schedules before invoking HiGHS; urgency-constrained models omit that seed to avoid violating deadlines. Fairness-constrained models initialize the always-feasible zero schedule.

## Limitations

Probability dynamics and demographics are synthetic and unvalidated. Evidence increments omit many biological and clinical complexities. Probabilities are conditional opportunities at each attempted review, not a latent persistent diagnosis event shared across attempts. The cost of discovering new evidence is excluded. Allocation fairness is not identical to diagnosis equity. Common case/month random numbers reduce comparison noise but do not replace repeated-seed confidence intervals. Two-month default planning permits tractable 1,000-case studies and does not establish feasibility of joint optimization over 100,000 cases and 60 months. Increasing planning length can sharply increase model size and solve time. The benchmark is an exploratory single-seed study, not evidence of clinical superiority.

The exact unit-test discovery example establishes a setting where planning matters: two unit-cost cases, one review per month, one review per case, and probabilities $(.5,.9)$ and $(.4,.4)$. Greedy reviews the first case immediately and obtains expected benefit .9 across two months; joint optimization waits on its evidence jump, reviews the second case first, and achieves 1.3. General benchmark conclusions must be drawn from the exported measured values and gaps rather than extrapolated from this constructed example.

## Measured results and conclusions

The committed initial run contains 93 executed policy/scenario rows, 156 monthly reference rows, and 39 group rows. A further 15 warm-start runs include three independent reference seeds. All data are **SIMULATED**. These are expected clinical-benefit comparisons; the diagnosis count winner can differ because clinical severity is weighted.

| Reference method, seed 42 | Expected clinical benefit | Runtime, seconds |
|---|---:|---:|
| Random | 108.07 | 0.047 |
| Oldest | 107.12 | 0.042 |
| Probability | 217.83 | 0.044 |
| Severity | 145.10 | 0.043 |
| Expected benefit | 240.14 | 0.044 |
| Greedy / benefit per hour | 280.60 | 0.063 |
| Fixed interval | 185.16 | 0.056 |
| Static MILP | 280.00 | 4.30 |
| Multi-period MILP | 285.78 | 25.31 |
| Dynamic priority index | 276.74 | 0.154 |
| Fair MILP | 276.72 | 8.19 |
| Robust MILP | 283.59 | 5.70 |

Multi-period scheduling had the highest expected clinical benefit in the reference, both discovery-rate conditions, the 240-hour capacity condition, and the 60-month condition. Its 60-month result was 989.76 versus greedy 946.51, a 4.57% increase in this single seed. At 24 months, robust MILP led with 526.33 versus multi-period 519.86 and greedy 510.83. Robust MILP also led the clinical-weight and review-cost-spread sweeps. These rankings are limited to methods actually evaluated in each scenario; not every method was run in every sensitivity condition.

The warm-start reference mean across seeds 42–44 was 288.95 for multi-period versus 286.40 for greedy, a **0.89% average gain**. Individual paired gains were 4.09, 1.03, and 2.52 clinical-benefit units. A descriptive paired Student-t 95% interval for the mean gain is **[-1.25, 6.34]**, so three seeds do not establish a statistically reliable general advantage. Multi-period runtime was 20–23 seconds versus approximately .07 seconds for greedy; maximum reported gaps ranged from .86% to 1.70%. Thus greedy is the practical default in the tested 12-month setting. Planning can matter substantially for predictable evidence jumps (the exact counterexample) and offered a larger measured gain over a longer simulation, but the general tradeoff needs more seeds and longer planning-window studies.

Cold-start .5-second monthly limits failed to find incumbents in 12/12 static and 8/12 robust months at 5,000 cases. These points are marked explicitly in the sensitivity figure and are not interpreted as intrinsic poor allocation quality. Matched feasible warm starts eliminated those failures: greedy and static both achieved 511.91, while robust achieved 517.77. Static returned its supplied incumbent without a finite useful bound in some months, so optimality is not claimed. At 60-hour capacity, warm-start multi-period achieved 181.10 versus greedy 177.70 with no missing incumbents, reversing the misleading cold-start failure result.

Conservative probability intervals helped some conditions and harmed others. With positive calibration bias .15, robust achieved 279.64 versus greedy 271.56; with negative bias -.15, robust fell to 265.53 versus greedy 279.82. At noise .2, greedy led the tested methods. Independent isotonic calibration reduced probability MSE from .01578 to .00454 for negative bias and from .02871 to .00430 for positive bias. Robust radius tuning and calibration must be evaluated separately; a blanket pessimistic adjustment is not consistently beneficial.

The matched eligible-pool fairness audit measures an estimated-objective loss of 4.01 units across the 12 months, with no solver failures. Its fair solution gap reached 5.25%; this difference includes possible remaining fair-model optimization error. The initial longitudinal comparison lost 3.28 true expected-benefit units relative to the separately simulated static policy, a distinct metric affected by subsequent diagnoses and eligibility. The group audit exports both endpoint unresolved waiting and waiting at review. Fairness is an explicit tradeoff, not a guaranteed improvement in every realized demographic diagnosis rate.

The generator actually produced 100,000 cases over 60 months in .825 seconds on this run, with 313,280 evidence events and 48,000,000 bytes in the two float32 probability arrays. This excludes DataFrame/event overhead and demonstrates simulation generation, not a 6-million-binary-variable optimization benchmark.
