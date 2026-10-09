# Adaptive nanopore SV research prototype

This package investigates whether an online breakpoint-information policy can resolve a finite set of structural-variant hypotheses with fewer sequenced bases or less elapsed time. It runs entirely on CPU without nanopore hardware, aligners, or external executables. It is a hypothesis-discovery simulation, not a validated SV caller.

The separate fixed-deadline calibration evaluator is documented in
[nanopore-calibration.md](nanopore-calibration.md). It preserves these historical
benchmark artifacts and evaluates all-policy matched/mismatched synthetic trials
with proper scores and explicit sample uncertainty. Its implementation alone is
not a measured calibration result or real-world calibration validation.

## Reproduce

From the repository root, install `python -m pip install -e ./research` and run `python -m biolens_research.experiments nanopore --config research/configs/nanopore.json --output research/results` (see central CLI help for current flag spelling). The stable Python API is:

```python
import json
from pathlib import Path
from biolens_research.nanopore_experiments import run
run(Path("research/results"), json.loads(Path("research/configs/nanopore.json").read_text()))
```

`quick=True` uses one seed while retaining all scenarios and factor levels. The checked-in configuration uses seeds 42, 43, and 44. Run tests with `python -m pytest research/tests/test_nanopore.py`. `web_run(payload)` accepts simulation config, policy, optional hypothesis dictionaries, and truth index, and returns finite JSON values with compact read and posterior records.

## Components and development progression

`nanopore.py` contains nucleotide genome transformations, molecule metadata, the length-survival model, Bayesian experiment channel, seven policies, and a heap-based concurrent pore simulator. `nanopore_experiments.py` defines scenarios, factor sweeps, CSV output, and plots. Tests begin with a small chromosome, deletion versus reference, length and orientation, entropy and updating, then test all genome transformations, all policies, location ambiguity, low-frequency evidence, resource limits, reproducibility, and JSON integration.

The genome utility builds a configurable random chromosome and materializes reference, deletion, insertion, inversion, tandem duplication, or segment-relocation translocation haplotypes. Insertions use a deterministic synthetic donor. Translocation is intrachromosomal relocation, not a two-chromosome reciprocal rearrangement. Optional `sequence_read` emits substitutions at a specified error rate and reverse-complements negative-strand molecules. Fast benchmarks avoid materializing nucleotide strings; each molecule records its reference start, strand, length, true hypothesis source, true allele state, and noisy prefix mapping estimate. Ground truth is never given to the policy.

## Model and derivation

The mutually exclusive candidate hypotheses have type, start/end breakpoints, size, prior, allele fraction, confidence metadata, positional uncertainty, and required-evidence metadata. The posterior is a categorical distribution over these whole hypotheses, including reference. It does not model independent coexisting SVs.

Let `p_k` be the posterior and `C[k,y;b]` the probability of evidence label `y` at tested breakpoint `b` under hypothesis `k`. Labels are reference, deletion, insertion, inversion, duplication, and translocation. With sequencing-channel error `e`, allele fraction `a_k`, and positional specificity `g_k(b)=exp(-(b-start_k)^2/(2 max(1,uncertainty_k)^2))`, the channel is a mixture of uniform noise `e/6`, reference evidence of mass `(1-e)(1-a_k g_k)`, and type-specific evidence of mass `(1-e)a_k g_k`. Reference hypotheses emit reference evidence plus uniform noise. This is a synthetic surrogate for junction/orientation/copy-number features, not a nucleotide-derived observation likelihood. Confidence and evidence-type fields describe candidates; they do not secretly change the likelihood.

Here distance in positional specificity is the distance to the nearer start or end junction, so both junctions can supply evidence. For an observed label, Bayes' rule gives `p'_k = p_k C[k,y;b] / sum_j p_j C[j,y;b]`. With entropy in bits `H(p)=-sum_k p_k log2(p_k)`, the expected entropy reduction at a breakpoint is calculated exactly across all six possible observations:

`I(b)=H(p)-sum_y (sum_k p_k C[k,y;b]) H(p(.|y,b))`.

Lengths satisfy `log L ~ Normal(log median, sigma^2)`. For strand `s` and mapped start `x`, distance to a breakpoint is `d=s(b-x)`. A breakpoint behind the molecule has crossing probability zero. For forward distances, conditional survival given the prefix of length `q` is

`P(cross b | L>=q) = S(max(d,q))/S(q)`.

The probability is conditioned only on surviving the prefix; the policy never receives true total molecule length. Approximate information combines prospective breakpoints in strand order: `IG ≈ sum_i remaining_i P(cross b_i) I(b_i)`, with `remaining` multiplied by `1-P(cross b_i)` after each candidate. This bounded first-event approximation is efficient but treats nested crossing probabilities as if independent; it is exact for a single candidate junction and can over/underestimate multi-junction utility. The simulator emits at most one evidence observation per read, at its first crossed candidate start or end. Duplicated-copy coordinates, actual split alignments, and multiple junction observations are not yet modeled.

Expected additional sequencing time is `(E[L | L>=q]-q)/speed`. The truncated lognormal mean is `median exp(sigma^2/2) Phi(z+sigma)/Phi(z)`, where `z=(log median-log q)/sigma`. Retain a molecule when `IG / expected additional seconds` exceeds the configured utility threshold. Fixed prefix, mapping, decision, and recovery costs are charged by the simulator. The utility threshold is an opportunity-cost heuristic, not a globally optimal control solution.

## Streaming and baselines

Each pore receives a molecule, sequences its prefix, incurs mapping and decision delay, and either completes the remainder or pays recovery time. A chronological heap synchronizes events across pores and updates the common posterior after evidence is delivered. Full and partial deadline reads count toward the bases budget; unfinished reads do not supply completed evidence and are counted as unclassified/irrelevant bases in the fraction metric. Rejected molecules sequence no additional bases during pore recovery, including recovery interrupted by the deadline. Breakpoint `reads` coverage counts every physically traversed junction, including partial deadline segments; `completed_reads` reports the subset whose read processing completed. Physical coverage can exceed the informative-read count because a molecule can cross multiple junctions while the Bayesian likelihood uses only its first evidence event. Prefixes can supply evidence even on rejected molecules when processing completes. Pores are finite; total duration, length variation, speed, rejection overhead, mapping and decision delay are configurable. Wall-clock decision computation is measured separately from the explicit simulated decision delay.

The seven policies are sequence-all, Bernoulli acceptance, fixed target windows (20 kb centered on candidate starts), near-breakpoint windows (10 kb), balancing a 20-bin read-start yield histogram, a sitewise information surrogate that retains uncertain prefixes immediately near candidate starts, and SV expected information per second. The `coverage` baseline attributes each molecule's sequenced yield to its start bin; it does not represent physical genomic base coverage or per-base pileup. This histogram is internal to that heuristic and is separate from exported physical breakpoint-crossing coverage. The SNP/sitewise baseline is an explicitly named approximation, not a full SNP genotype entropy caller.

## Experiments, metrics, and figures

Nine scenarios cover deletion/reference, reference-only negative controls, deletion/inversion, duplication/reference, alternative breakpoint positions, heterozygous SV, low allele fraction, insertion, and translocation. All seven policies are evaluated on each scenario and each seed. One-factor sweeps vary SV size, breakpoint uncertainty, allele fraction, chromosome size, length median and dispersion, evidence error, number of candidates, prior quality, pore count, recovery penalty, mapping delay, and decision delay. The manifest records parameters and seeds. Single-factor experiments are controlled comparisons, not a full factorial interaction analysis.

`nanopore_benchmarks.csv` contains per-run time and bases to 0.95 correct posterior, total sequenced bases, informative reads, irrelevant fraction, correct posterior, bits gained, bits per megabase/minute, computational overhead, calls and confusion counts. Unreached thresholds are missing values (right-censored), never zero. Precision and sensitivity in `nanopore_summary.csv` are aggregated from confusion counts; reference-only negative controls contribute false-positive calls but not to the sensitivity denominator. Final posterior entropy can increase after surprising observations, so realized information can be negative even though expected information is nonnegative. Successful-only mean bases figures must be interpreted alongside confidence success rates; they are not unbiased survival estimates.

The figures show posterior versus time, information versus time, accepted/rejected genome tracks with sequenced spans, breakpoint read coverage, successful-run bases to confidence, policy information per megabase, length effects, and rare/heterozygous allele effects. Full traces and per-policy example read/coverage CSVs support inspection. Threshold identification is measured online; final confident calls determine confusion counts.

The checked-in full benchmark contains 1,008 runs: 189 scenario-policy-seed comparisons and 819 factor-sweep comparisons. All CSVs and figures were regenerated after correcting deadline rejection accounting and all-junction physical coverage. Under the configured 120-second, four-pore budget, SV-information sampling reaches the correct confidence threshold in 23/27 scenario runs (20/24 positive cases), compared with 22/27 (19/24 positive cases) for sequence-all. Mean realized bits per megabase across scenario runs are 5.137 versus 4.069; the accounting correction changes the former slightly from the earlier 5.135 measurement without changing confidence counts. Near-breakpoint and fixed-window sampling also reach 23/27, so this configuration does not establish a unique confidence advantage over positional policies. No false-positive calls occur in the three negative-control seeds, a sample far too small to establish real specificity. These are descriptive synthetic results, not statistical superiority claims.

## Assumptions and interpretation

Reads arrive uniformly in reference coordinates with independent lognormal lengths and strands. Prefix mapping is a Gaussian coordinate perturbation. Alleles are drawn at the configured fraction. The synthetic likelihood matches the benchmark channel; real calibration errors, systematic mapping bias, repeats, indels, chimeras, fragmentation boundaries, capture bias, and platform-specific timing are absent. Molecules may extend beyond chromosome ends in this coordinate experiment; the nucleotide utility wraps its chromosome for long materialized sequences. SV size changes the separation of start/end junctions but does not change allele fragmentation, coverage, or actual sequence alignment. Therefore that sweep only measures simplified junction geometry. Type discrimination is deliberately easy once a junction is observed, while low-frequency alleles and competing locations create harder cases.

An adaptive policy can spend fewer bases on background yet lose time to repeated prefix/recovery costs; no superiority is guaranteed. Results should be read as behavior of this stated synthetic model. Hardware-ready policies would require multi-junction and alignment likelihoods, calibrated posterior validation, open-world hypotheses, realistic reference/haplotype coordinate transforms, confidence calibration and false-positive controls. FASTQ/BAM/minimap2/NanoSim integrations are optional future work and are not needed for the core experiment.
