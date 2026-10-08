# BioLens research prototypes

Three independent, CPU-runnable research projects implement the specifications in `problems/`. They share a validated Pyomo/HiGHS solver adapter and a reproducible command-line interface. The browser's **Research prototypes** tab runs the same implementations and exposes checked-in benchmark artifacts.

## Install and verify

```powershell
py -3.13 -m venv .venv --system-site-packages
.venv\Scripts\python.exe -m pip install -e "./research[test]"
.venv\Scripts\python.exe -m pytest research/tests -q
.venv\Scripts\python.exe -m biolens_research.experiments --help
```

Use the interpreter appropriate to your platform; `BIOLENS_PYTHON` can override the browser server's Python executable. No GPU or sequencing hardware is required for these three projects.

## Reproduce benchmarks

```powershell
.venv\Scripts\python.exe -m biolens_research.experiments rare --config research/configs/rare_benchmark.json --output research/results
.venv\Scripts\python.exe -m biolens_research.experiments tissue --config research/configs/tissue.json --output research/results
.venv\Scripts\python.exe -m biolens_research.experiments nanopore --config research/configs/nanopore.json --output research/results
```

Use a different output directory to preserve the published runs. `--quick` provides smaller verification experiments. The rare full sensitivity suite can take several minutes; MILP time limits and failed/no-incumbent runs are reported, not hidden.

## Reports and provenance

- [Rare-disease reanalysis scheduling](docs/rare.md): calibrated prediction, baselines, static/multi-period scheduling, fairness and robustness.
- [Joint tissue and RNA-sequencing design](docs/tissue.md): exact nonlinear and MILP designs, baselines, Pareto tradeoffs, cohort and sensitivity experiments.
- [Adaptive nanopore SV sampling](docs/nanopore.md): Bayesian hypothesis updating, online information policy, seven baselines, factor sweeps and plots.

`data/` contains explicitly synthetic patient/expression fixtures. Tissue imports also accept user-supplied GTEx-style expression data. `configs/` records seeds and experiment settings; `results/` contains real generated CSVs, figures and manifests. `notebooks/` is for inspecting those results, not implementing core algorithms.

These are research prototypes with simulation-based evidence, not clinically validated decision tools. The reports state model assumptions, approximation errors and cases where proposed methods do not outperform baselines.
