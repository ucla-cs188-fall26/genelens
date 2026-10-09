"""Event-driven adaptive sampling with a finite Bayesian SV experiment model.

The evidence channel is deliberately synthetic; no aligner or SV caller is implied.
"""
from __future__ import annotations

from dataclasses import dataclass
import heapq
import time
import numpy as np
import pandas as pd
from scipy.special import ndtr

SV_TYPES = ("reference", "deletion", "insertion", "inversion", "duplication", "translocation")
POLICIES = ("sequence_all", "random", "target_intervals", "breakpoint", "coverage", "sitewise", "sv_information")


@dataclass(frozen=True)
class Hypothesis:
    kind: str
    start: int
    end: int
    prior: float = 1.0
    allele_fraction: float = 1.0
    confidence: float = 1.0
    uncertainty: float = 0.0
    evidence_types: tuple[str, ...] = ("junction", "orientation", "copy_number")

    def __post_init__(self):
        if self.kind not in SV_TYPES or self.end < self.start:
            raise ValueError("Invalid structural variant")
        if self.prior <= 0 or not 0 <= self.allele_fraction <= 1:
            raise ValueError("Prior must be positive and allele fraction in [0,1]")

    @property
    def size(self):
        return self.end - self.start


@dataclass
class Config:
    seed: int = 42
    genome_size: int = 200_000
    pores: int = 4
    duration: float = 240.0
    speed: float = 450.0
    prefix: int = 800
    read_median: float = 12_000
    read_sigma: float = 0.6
    error: float = 0.08
    mapping_delay: float = 0.05
    decision_delay: float = 0.002
    recovery: float = 0.4
    threshold: float = 0.95
    utility_threshold: float = 0.001
    accept_probability: float = 0.3
    mapping_sd: float = 100

    def __post_init__(self):
        if min(self.genome_size, self.pores, self.duration, self.speed, self.prefix, self.read_median, self.read_sigma) <= 0:
            raise ValueError("Simulation dimensions must be positive")
        if not 0 <= self.error < 1 or not 0 < self.threshold < 1:
            raise ValueError("Invalid error or confidence threshold")
        if min(self.mapping_delay,self.decision_delay,self.recovery,self.mapping_sd,self.utility_threshold) < 0:
            raise ValueError("Delays, uncertainty and utility threshold must be nonnegative")
        if not 0 <= self.accept_probability <= 1:
            raise ValueError("Acceptance probability must be in [0,1]")


def entropy(p):
    p = np.asarray(p, dtype=float)
    return float(-np.sum(p[p > 0] * np.log2(p[p > 0])))


def reverse_complement(sequence):
    return sequence.translate(str.maketrans("ACGT", "TGCA"))[::-1]


class Genome:
    def __init__(self, size, rng):
        self.reference = "".join(rng.choice(list("ACGT"), size))

    def haplotype(self, sv: Hypothesis):
        a, b = sv.start, sv.end
        seq = self.reference
        if not 0 <= a <= b <= len(seq):
            raise ValueError("Breakpoints outside chromosome")
        segment = seq[a:b]
        if sv.kind == "deletion": return seq[:a] + seq[b:]
        if sv.kind == "insertion": return seq[:a] + ("ACGT" * ((b-a+3)//4))[:b-a] + seq[a:]
        if sv.kind == "inversion": return seq[:a] + reverse_complement(segment) + seq[b:]
        if sv.kind == "duplication": return seq[:b] + segment + seq[b:]
        if sv.kind == "translocation": return seq[:a] + seq[b:] + segment
        return seq

    def sequence_read(self, sv, start, length, strand, rng, error=0.08):
        """Optional nucleotide materialization, separate from fast evidence simulation."""
        sequence = self.haplotype(sv)
        start %= len(sequence)
        text = (sequence * (2 + length // len(sequence)))[start:start+length]
        if strand < 0: text = reverse_complement(text)
        bases = np.array(list(text))
        mask = rng.random(len(bases)) < error
        # Substitute with a different base, so the supplied rate is the error rate.
        for i in np.flatnonzero(mask):
            bases[i] = rng.choice([b for b in "ACGT" if b != bases[i]])
        return "".join(bases)


@dataclass
class Molecule:
    start: int
    strand: int
    length: int
    source: int
    variant_allele: bool
    mapped_start: float


def crossing_probability(start, strand, breakpoint, config: Config):
    """Conditional lognormal survival given the molecule reached its prefix."""
    distance = (breakpoint - start) * strand
    if distance <= 0: return 0.0
    survival = lambda x: ndtr((np.log(config.read_median)-np.log(x))/config.read_sigma)
    return float(survival(max(distance, config.prefix)) / survival(config.prefix))


class BayesianSV:
    def __init__(self, hypotheses, error):
        self.hypotheses = tuple(hypotheses)
        self.posterior = np.array([h.prior for h in hypotheses], dtype=float)
        self.posterior /= self.posterior.sum()
        self.error = error

    def channel(self, breakpoint):
        """Rows are hypotheses; columns are six evidence labels."""
        channel = np.full((len(self.hypotheses), len(SV_TYPES)), self.error / len(SV_TYPES))
        for i, h in enumerate(self.hypotheses):
            distance = min(abs(breakpoint-h.start),abs(breakpoint-h.end))
            proximity = np.exp(-0.5 * (distance / max(1, h.uncertainty))**2)
            active = h.allele_fraction * proximity if h.kind != "reference" else 0.0
            channel[i, 0] += (1-self.error)*(1-active)
            channel[i, SV_TYPES.index(h.kind)] += (1-self.error)*active
        return channel

    def information(self, breakpoint):
        channel = self.channel(breakpoint)
        marginal = self.posterior @ channel
        conditional = sum(marginal[j]*entropy(self.posterior*channel[:, j]/marginal[j])
                          for j in range(len(SV_TYPES)) if marginal[j] > 0)
        return max(0.0, entropy(self.posterior)-conditional)

    def update(self, breakpoint, label):
        self.posterior *= self.channel(breakpoint)[:, label]
        self.posterior /= self.posterior.sum()


def expected_information_gain(molecule, model, config):
    # One independent evidence event per read; take the first predicted junction.
    candidates = sorted(set(b for h in model.hypotheses if h.kind != "reference" for b in (h.start,h.end)),
                        key=lambda b: (b-molecule.mapped_start)*molecule.strand)
    remaining = 1.0
    gain = 0.0
    for b in candidates:
        probability = crossing_probability(molecule.mapped_start, molecule.strand, b, config)
        gain += remaining * probability * model.information(b)
        remaining *= 1-probability
    return gain


def expected_remaining_time(config):
    z=(np.log(config.read_median)-np.log(config.prefix))/config.read_sigma
    mean_conditional = config.read_median*np.exp(config.read_sigma**2/2)*ndtr(z+config.read_sigma)/ndtr(z)
    return max(0, mean_conditional-config.prefix)/config.speed


def simulate(config: Config, hypotheses, truth=1, policy="sv_information", *, observation_error=None):
    # Evaluation-only channel mismatch: policies/inference retain config.error.
    data_error=config.error if observation_error is None else float(observation_error)
    if not np.isfinite(data_error) or not 0<=data_error<1:raise ValueError('Observation error must be finite and in [0,1).')
    if policy not in POLICIES: raise ValueError("Unknown sampling policy")
    if not 0 <= truth < len(hypotheses): raise ValueError("Invalid true hypothesis")
    rng = np.random.default_rng(config.seed)
    model = BayesianSV(hypotheses, config.error)
    initial_entropy = entropy(model.posterior)
    breakpoints = sorted(set(b for h in hypotheses if h.kind != "reference" for b in (h.start,h.end)))
    # Yield attributed to molecule-start bins, not physical per-base coverage.
    start_bin_yield = np.zeros(20, dtype=int)
    bp_coverage = {b: 0 for b in breakpoints}
    completed_bp_coverage = {b: 0 for b in breakpoints}
    queue, serial = [], 0
    records, traces = [], []
    bases, informative, irrelevant = 0, 0, 0
    overhead = 0.0
    decisions = {}
    reached_time = reached_bases = np.nan
    start_clock = time.perf_counter()

    def arrive(pore, t):
        nonlocal serial
        length = max(1, int(rng.lognormal(np.log(config.read_median), config.read_sigma)))
        start = int(rng.integers(config.genome_size))
        molecule = Molecule(start, int(rng.choice([-1, 1])), length, truth,
                            bool(rng.random() < hypotheses[truth].allele_fraction),
                            float(start+rng.normal(0, config.mapping_sd)))
        ready = t + min(length, config.prefix)/config.speed + config.mapping_delay
        serial += 1
        heapq.heappush(queue, (ready, serial, "prefix", pore, molecule, t, False))

    for pore in range(config.pores): arrive(pore, 0.0)
    while queue:
        t, _, event, pore, m, arrival, accepted = heapq.heappop(queue)
        if t > config.duration:
            # Account bases actually sequenced by the deadline, including unfinished reads.
            if event == "prefix": partial = min(m.length, config.prefix, max(0, int((config.duration-arrival)*config.speed)))
            elif not accepted:
                # An ejected molecule stops at its prefix. Recovery occupies
                # the pore but does not sequence additional molecule bases.
                partial = min(m.length, config.prefix)
            else: partial = min(m.length, config.prefix + max(0, int((config.duration-arrival-min(m.length,config.prefix)/config.speed-config.mapping_delay-config.decision_delay)*config.speed)))
            bases += max(0, partial)
            irrelevant += max(0, partial)
            start_bin_yield[min(19, m.start*20//config.genome_size)] += max(0,partial)
            for breakpoint in breakpoints:
                if 0<(breakpoint-m.start)*m.strand<=partial:bp_coverage[breakpoint] += 1
            continue
        if event == "prefix":
            decision_start = time.perf_counter()
            index = min(19, max(0, int(m.mapped_start/config.genome_size*20)))
            distance = min((abs(m.mapped_start-b) for b in breakpoints), default=np.inf)
            gain = expected_information_gain(m, model, config) if policy == "sv_information" else 0
            accepted = {
                "sequence_all": lambda: True,
                "random": lambda: rng.random() < config.accept_probability,
                "target_intervals": lambda: any(b-10_000 <= m.mapped_start <= b+10_000 for b in breakpoints),
                "breakpoint": lambda: distance < 5000,
                "coverage": lambda: start_bin_yield[index] <= np.median(start_bin_yield),
                "sitewise": lambda: distance < config.prefix and entropy(model.posterior) > 0.01,
                "sv_information": lambda: gain/max(expected_remaining_time(config),1e-9) > config.utility_threshold,
            }[policy]()
            overhead += time.perf_counter()-decision_start
            if m.length <= config.prefix: accepted = True
            decisions[pore] = dict(decision_time=t, mapped_start=m.mapped_start,
                                   strand=m.strand, observed_prefix=min(m.length, config.prefix),
                                   posterior=model.posterior.tolist(), information_gain=gain,
                                   expected_remaining_seconds=expected_remaining_time(config),
                                   accepted=bool(accepted), policy=policy)
            delay = config.decision_delay + ((m.length-min(m.length, config.prefix))/config.speed if accepted else config.recovery)
            serial += 1
            heapq.heappush(queue, (t+delay, serial, "finish", pore, m, arrival, accepted))
        else:
            read_bases = m.length if accepted else min(m.length, config.prefix)
            bases += read_bases
            start_bin_yield[min(19, m.start*20//config.genome_size)] += read_bases
            crossed = [b for b in breakpoints if 0 < (b-m.start)*m.strand <= read_bases]
            observed = None
            if crossed:
                for traversed in crossed:
                    bp_coverage[traversed] += 1
                    completed_bp_coverage[traversed] += 1
                breakpoint = min(crossed, key=lambda b: abs(b-m.start))
                channel = model.channel(breakpoint)[truth].copy()
                # Simulated allele identity is known to the simulator only.
                if not m.variant_allele:
                    channel = np.full(len(SV_TYPES), data_error/len(SV_TYPES)); channel[0] += 1-data_error
                else:
                    active = hypotheses[truth]
                    distance = min(abs(breakpoint-active.start),abs(breakpoint-active.end))
                    proximity = np.exp(-0.5*(distance/max(1,active.uncertainty))**2)
                    channel = np.full(len(SV_TYPES),data_error/len(SV_TYPES))
                    channel[0] += (1-data_error)*(1-proximity)
                    channel[SV_TYPES.index(active.kind)] += (1-data_error)*proximity
                observed = int(rng.choice(len(SV_TYPES), p=channel))
                model.update(breakpoint, observed)
                informative += 1
            else: irrelevant += read_bases
            records.append(dict(time=t, pore=pore, start=m.start, strand=m.strand, length=m.length,
                                source=m.source, variant_allele=m.variant_allele, accepted=accepted,
                                bases=read_bases, informative=bool(crossed), evidence=observed,
                                decision=decisions.pop(pore, None)))
            traces.append(dict(time=t, correct_posterior=model.posterior[truth], entropy=entropy(model.posterior),
                               information=initial_entropy-entropy(model.posterior), bases=bases,
                               **{f"posterior_{i}":p for i,p in enumerate(model.posterior)}))
            if np.isnan(reached_time) and model.posterior[truth] >= config.threshold:
                reached_time, reached_bases = t, bases
            if t < config.duration: arrive(pore, t)
    call = int(np.argmax(model.posterior))
    confident = model.posterior[call] >= config.threshold
    true_positive = int(confident and call == truth and truth != 0)
    false_positive = int(confident and call != 0 and call != truth)
    info = initial_entropy-entropy(model.posterior)
    metrics = dict(policy=policy, seed=config.seed, time_to_confidence=reached_time, bases_to_confidence=reached_bases,
                   bases_sequenced=bases, informative_reads=informative, irrelevant_fraction=irrelevant/max(bases,1),
                   correct_posterior=model.posterior[truth], information_bits=info,
                   information_per_megabase=info/max(bases/1e6,1e-9), information_per_minute=info/(config.duration/60),
                   computational_overhead_seconds=overhead, wall_seconds=time.perf_counter()-start_clock,
                   true_positive=true_positive, false_positive=false_positive,
                   false_negative=int(truth != 0 and not true_positive), sensitivity=float(true_positive) if truth != 0 else np.nan,
                   precision=true_positive/max(true_positive+false_positive,1), accepted_reads=sum(r["accepted"] for r in records),
                   rejected_reads=sum(not r["accepted"] for r in records))
    return metrics, pd.DataFrame(traces), pd.DataFrame(records), pd.DataFrame({"breakpoint":bp_coverage.keys(),"reads":bp_coverage.values(),"completed_reads":completed_bp_coverage.values()})


def web_run(payload):
    config = Config(**payload.get("config", {}))
    hypotheses = [Hypothesis(**h) for h in payload["hypotheses"]] if "hypotheses" in payload else [
        Hypothesis("reference", 0, 0), Hypothesis("deletion", config.genome_size//2, config.genome_size//2+min(10000,config.genome_size//4))]
    metrics, trace, reads, coverage = simulate(config, hypotheses, payload.get("truth",1), payload.get("policy","sv_information"))
    sampling = {}
    def records(frame, name):
        indices = np.linspace(0, len(frame)-1, min(500, len(frame)), dtype=int) if len(frame) else []
        sampled = frame.iloc[indices]
        sampling[name] = dict(total=len(frame), returned=len(sampled), partial=len(sampled)<len(frame),
                              method="evenly spaced source row indices including endpoints", limit=500)
        return sampled.astype(object).where(pd.notna(sampled),None).to_dict("records")
    def scalar(v):
        if isinstance(v,np.generic): v=v.item()
        return None if isinstance(v,float) and not np.isfinite(v) else v
    return dict(status="ok", metrics={k:scalar(v) for k,v in metrics.items()},
                trace=records(trace, "trace"), reads=records(reads, "reads"), breakpoint_coverage=records(coverage, "breakpoint_coverage"),
                sampling=sampling, synthetic_reference=dict(id="synthetic-nanopore", length=config.genome_size,
                    sequence_available=False, coordinate_convention="0-based-half-open"),
                hypotheses=[dict(kind=h.kind, start=h.start, end=h.end, uncertainty=h.uncertainty, allele_fraction=h.allele_fraction) for h in hypotheses],
                limitations="Simulated coordinates on a synthetic chromosome. Base sequence is unavailable. Decision cards expose prefix-time observations only; separate evaluator records contain simulator truth.")
