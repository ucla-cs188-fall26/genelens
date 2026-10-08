"""Reproducible experiments; generated results are simulation, not clinical evidence."""
import json
from dataclasses import asdict
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from .nanopore import Config, Hypothesis, POLICIES, simulate


def scenarios(config):
    b = config.genome_size//2
    ref = Hypothesis("reference",0,0)
    return {
        "deletion_reference": [ref,Hypothesis("deletion",b,b+10000)],
        "reference_only": [ref,Hypothesis("deletion",b,b+10000)],
        "deletion_inversion": [ref,Hypothesis("deletion",b,b+10000),Hypothesis("inversion",b,b+10000)],
        "duplication_normal": [ref,Hypothesis("duplication",b,b+10000)],
        "breakpoint_locations": [ref,Hypothesis("deletion",b,b+10000),Hypothesis("deletion",b+6000,b+16000)],
        "heterozygous": [ref,Hypothesis("deletion",b,b+10000,allele_fraction=.5)],
        "low_fraction": [ref,Hypothesis("deletion",b,b+10000,allele_fraction=.1)],
        "insertion": [ref,Hypothesis("insertion",b,b+10000)],
        "translocation": [ref,Hypothesis("translocation",b,b+10000)],
    }


def run(output: Path, config: dict | None = None, quick=False):
    output = Path(output); output.mkdir(parents=True,exist_ok=True)
    supplied = config or {}
    base = Config(**supplied.get("simulation", supplied if "simulation" not in supplied else {}))
    seeds = supplied.get("seeds", [42,43,44]) if "simulation" in supplied else [42,43,44]
    if quick: seeds = seeds[:1]
    rows, trace_frames = [], []
    tracks = None
    for name, hypotheses in scenarios(base).items():
        for seed in seeds:
            cfg = Config(**(asdict(base)|{"seed":seed}))
            for policy in POLICIES:
                metrics,trace,reads,coverage = simulate(cfg,hypotheses,truth=0 if name == "reference_only" else 1,policy=policy)
                rows.append(metrics|{"scenario":name,"experiment":"scenario","value":name})
                trace_frames.append(trace.assign(scenario=name,policy=policy,seed=seed))
                if name == "deletion_reference" and seed == seeds[0]:
                    trace.to_csv(output/f"nanopore_trace_{policy}.csv",index=False)
                    reads.to_csv(output/f"nanopore_reads_{policy}.csv",index=False)
                    coverage.assign(policy=policy).to_csv(output/f"nanopore_coverage_{policy}.csv",index=False)
                    if policy == "sv_information": tracks = reads
    sweeps = {
        "sv_size": [1000,10000,30000], "breakpoint_uncertainty": [0,1000,5000],
        "allele_fraction": [.1,.5,1.0], "genome_size": [100000,200000,500000],
        "read_median": [4000,12000,30000], "read_sigma": [.3,.6,1.0],
        "error": [.02,.08,.2], "candidate_count": [2,4,8],
        "prior_quality": [.05,.5,.9], "pores": [1,4,8],
        "recovery": [.1,.4,2.0], "mapping_delay": [.01,.05,.5],
        "decision_delay": [.001,.002,.1],
    }
    for factor, values in sweeps.items():
        for value in values:
            for seed in seeds:
                parameters = asdict(base)|{"seed":seed}
                if factor in parameters: parameters[factor] = value
                cfg = Config(**parameters)
                b=cfg.genome_size//2
                prior = value if factor == "prior_quality" else .5
                sv = Hypothesis("deletion",b,b+int(value if factor == "sv_size" else 10000),prior=prior,
                                allele_fraction=value if factor == "allele_fraction" else 1,
                                uncertainty=value if factor == "breakpoint_uncertainty" else 0)
                hypotheses=[Hypothesis("reference",0,0,prior=1-prior),sv]
                if factor == "candidate_count":
                    hypotheses += [Hypothesis("inversion",b+i*2000,b+i*2000+1000,prior=1/value) for i in range(int(value)-2)]
                for policy in POLICIES:
                    metrics,_,_,_ = simulate(cfg,hypotheses,policy=policy)
                    rows.append(metrics|{"scenario":"deletion_reference","experiment":factor,"value":value})
    results=pd.DataFrame(rows)
    results.to_csv(output/"nanopore_benchmarks.csv",index=False)
    pd.concat(trace_frames,ignore_index=True).to_csv(output/"nanopore_posteriors.csv",index=False)
    (output/"nanopore_manifest.json").write_text(json.dumps({"simulation":asdict(base),"seeds":seeds,"quick":quick,"sweeps":sweeps},indent=2))
    def save(name):
        plt.tight_layout(); plt.savefig(output/f"nanopore_{name}.png",dpi=140); plt.close()
    for column,name,label in [("correct_posterior","posterior","P(correct hypothesis)"),("information","information_time","Information (bits)")]:
        plt.figure(figsize=(8,4))
        for policy in POLICIES:
            t=pd.read_csv(output/f"nanopore_trace_{policy}.csv")
            plt.plot(t.time,t[column],label=policy)
        plt.xlabel("Sequencing time (seconds)");plt.ylabel(label);plt.legend(fontsize=7);save(name)
    plt.figure(figsize=(9,4))
    for accepted,color in [(True,"tab:green"),(False,"tab:red")]:
        subset=tracks[tracks.accepted==accepted]
        plt.scatter(subset.start,subset.time,c=color,s=10,label="accepted" if accepted else "rejected",alpha=.6)
        for row in subset.head(150).itertuples():
            plt.plot([row.start,row.start+row.strand*row.bases],[row.time,row.time],color=color,alpha=.2)
    plt.axvline(base.genome_size//2,color="black",linestyle="--");plt.xlabel("Reference coordinate (bp)");plt.ylabel("Time (seconds)");plt.legend();save("genome_track")
    plt.figure(figsize=(8,4))
    coverage=pd.concat([pd.read_csv(output/f"nanopore_coverage_{p}.csv") for p in POLICIES])
    coverage_totals=coverage.groupby("policy").reads.sum().reindex(POLICIES)
    plt.bar(coverage_totals.index,coverage_totals.values);plt.xticks(rotation=30,ha="right");plt.ylabel("Breakpoint-crossing reads (both junctions)");save("breakpoint_coverage")
    scenario=results[results.experiment=="scenario"]
    for metric,name,label in [("bases_to_confidence","bases_confidence","Bases to confidence (successful runs only)"),("information_per_megabase","policy_comparison","Bits per megabase")]:
        plt.figure(figsize=(8,4)); means=scenario.groupby("policy")[metric].mean().reindex(POLICIES)
        plt.bar(means.index,means.values);plt.xticks(rotation=30,ha="right");plt.ylabel(label);save(name)
    for factor,name in [("read_median","read_length"),("allele_fraction","allele_fraction")]:
        plt.figure(figsize=(8,4)); subset=results[results.experiment==factor]
        for policy in POLICIES:
            data=subset[subset.policy==policy].groupby("value").correct_posterior.mean()
            plt.plot(pd.to_numeric(data.index),data.values,"o-",label=policy)
        plt.xlabel(factor);plt.ylabel("Final P(correct)");plt.legend(fontsize=7);save(name)
    summary=scenario.groupby("policy").agg(runs=("seed","size"),confidence_success=("time_to_confidence",lambda s:s.notna().mean()),
        mean_bits_per_mb=("information_per_megabase","mean"),true_positives=("true_positive","sum"),false_positives=("false_positive","sum"),false_negatives=("false_negative","sum"))
    summary["precision"]=summary.true_positives/(summary.true_positives+summary.false_positives).replace(0,np.nan)
    summary["sensitivity"]=summary.true_positives/(summary.true_positives+summary.false_negatives)
    summary.to_csv(output/"nanopore_summary.csv")
    return {"runs":len(results),"output":str(output),"summary":summary.reset_index().replace({np.nan:None}).to_dict("records")}
