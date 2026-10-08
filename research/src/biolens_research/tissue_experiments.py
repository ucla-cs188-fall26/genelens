"""Reproducible simulated patient cohort, sweeps, sensitivity and Pareto artifacts."""
from dataclasses import replace, asdict
from pathlib import Path
import json
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from .tissue import (Gene,TissueConfig,DEFAULT_TISSUES,synthetic_expression,
                     optimize_exact,optimize_milp,baseline,BASELINES,pareto,simulate_success,options,evaluate)

def run(output='research/results',config=None,quick=False,seed=42,cohort_size=4):
    settings=config or {};seed=settings.get('seed',seed);cohort_size=settings.get('cohort_size',2 if quick else cohort_size)
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    rng=np.random.default_rng(seed);rows=[];sens=[]
    sweeps={'budget':[500,1000,2000], 'candidate_genes':[4,12,24],
            'uncertainty':[.2,1,5], 'heterogeneity':[.2,1.5,3],
            'sequencing_cost':[1,3,8], 'collection_penalty':[.5,1,3]}
    for sweep,levels in sweeps.items():
        for level in levels:
            for patient in range(cohort_size):
                case_seed=seed+patient
                local=np.random.default_rng(case_seed)
                count=int(level) if sweep=='candidate_genes' else 12
                concentration=level if sweep=='uncertainty' else 1
                weights=local.dirichlet(np.full(count,concentration))*.9
                genes=[Gene(f'GENE{i+1}',float(weights[i]),abnormality=['splicing','expression','allele-specific expression'][i%3]) for i in range(count)]
                tissues=[replace(t,collection_cost=t.collection_cost*(level if sweep=='collection_penalty' else 1)) for t in DEFAULT_TISSUES]
                config=TissueConfig(budget=level if sweep=='budget' else 1500,cost_per_million=level if sweep=='sequencing_cost' else 3)
                expression=synthetic_expression(genes,tissues,case_seed,level if sweep=='heterogeneity' else 1.5)
                methods={'exact':optimize_exact(genes,tissues,expression,config),'milp':optimize_milp(genes,tissues,expression,config)}
                methods.update({p:baseline(genes,tissues,expression,config,p) for p in BASELINES})
                for method,result in methods.items():
                    if not result['feasible']:raise RuntimeError(f'No verified solution: {method}')
                    metrics=simulate_success(result,genes,case_seed,patients=300)
                    rows.append({'source':'SIMULATED','sweep':sweep,'level':level,'patient':patient,'method':method,
                                 **{k:result[k] for k in ['utility','cost','invasiveness','turnaround','gene_coverage','tissues','runtime']},
                                 'expected_diagnostic_coverage':sum(g.prior*result['per_gene'][g.gene] for g in genes),
                                 'selection':json.dumps(result['selected']),**metrics})
    genes=[Gene(f'GENE{i+1}',float(p)) for i,p in enumerate(rng.dirichlet(np.ones(12))*.9)]
    config=TissueConfig();expression=synthetic_expression(genes,seed=seed)
    reference=optimize_exact(genes,DEFAULT_TISSUES,expression,config)
    cases=[('reference',genes,DEFAULT_TISSUES,expression,config),
           ('cheaper_sequencing',genes,DEFAULT_TISSUES,expression,replace(config,cost_per_million=1)),
           ('muscle_penalty',genes,DEFAULT_TISSUES,expression,replace(config,invasiveness_penalty=.2,risk_penalty=.5)),
           ('noisy_expression',genes,DEFAULT_TISSUES,expression.assign(median_TPM=expression.median_TPM*np.exp(rng.normal(0,.7,len(expression)))),config),
           ('robust_expression',genes,DEFAULT_TISSUES,expression,replace(config,robustness_sigma=2))]
    shifted=[replace(g,prior=genes[(i+1)%len(genes)].prior) for i,g in enumerate(genes)]
    cases.append(('top_candidate_changes',shifted,DEFAULT_TISSUES,expression,config))
    for tissue in DEFAULT_TISSUES:
        cases.append(('unavailable_'+tissue.name,genes,[replace(t,feasible=False) if t.name==tissue.name else t for t in DEFAULT_TISSUES],expression,config))
    for label,gs,ts,ex,cfg in cases:
        result=optimize_exact(gs,ts,ex,cfg)
        sens.append({'scenario':label,'source':'SIMULATED',**{k:result[k] for k in ['utility','cost','invasiveness','turnaround','risk','gene_coverage']},'selection':json.dumps(result['selected'])})
    frame=pd.DataFrame(rows);frame.to_csv(output/'tissue_cohort.csv',index=False)
    pd.DataFrame(sens).to_csv(output/'tissue_sensitivity.csv',index=False)
    robust=optimize_exact(genes,DEFAULT_TISSUES,expression,replace(config,robustness_sigma=2))
    robustness=[]
    for draw in range(100):
        perturbed=expression.assign(median_TPM=expression.median_TPM*np.exp(rng.normal(0,expression.expression_variability.to_numpy())))
        uncertain_options=options(genes,DEFAULT_TISSUES,perturbed,config)
        for label,design in [('nominal',reference),('conservative',robust)]:
            keys={(s['tissue'],s['depth']) for s in design['selected']}
            observed=evaluate([o for o in uncertain_options if (o['tissue'],o['depth']) in keys],genes,config)
            robustness.append({'source':'SIMULATED','draw':draw,'design':label,'utility':observed['utility'],'cost':observed['cost']})
    pd.DataFrame(robustness).to_csv(output/'tissue_robustness.csv',index=False)
    frontier=pd.DataFrame([{k:v for k,v in r.items() if k not in ('selected','per_gene')}|{'selection':json.dumps(r['selected'])} for r in pareto(genes,DEFAULT_TISSUES,expression,config)])
    frontier.to_csv(output/'tissue_pareto.csv',index=False)
    plt.rcParams.update({'font.size':10,'figure.dpi':150,'savefig.dpi':300})
    fig,axes=plt.subplots(2,3,figsize=(13,7))
    for ax,(sweep,_) in zip(axes.flat,sweeps.items()):
        subset=frame[frame.sweep==sweep]
        for method in ['exact','milp','blood_only','highest_expression','greedy']:
            summary=subset[subset.method==method].groupby('level').utility.agg(['mean','std'])
            ax.errorbar(summary.index,summary['mean'],yerr=summary['std'].fillna(0),label=method,marker='o',capsize=2)
        ax.set_xlabel(sweep.replace('_',' '));ax.set_ylabel('Expected utility');ax.grid(alpha=.2)
    axes[0,0].legend(fontsize=7);fig.suptitle('Simulated patient cohorts — mean ± between-patient SD');fig.tight_layout();fig.savefig(output/'tissue_sweeps.png');fig.savefig(output/'tissue_sweeps.pdf');plt.close(fig)
    summary=frame.groupby('method').utility.mean().sort_values()
    fig,ax=plt.subplots(figsize=(9,5));summary.plot.barh(ax=ax);ax.set_xlabel('Mean expected utility (SIMULATED)');fig.tight_layout();fig.savefig(output/'tissue_comparison.png');fig.savefig(output/'tissue_comparison.pdf');plt.close(fig)
    fig,ax=plt.subplots(figsize=(8,5));points=ax.scatter(frontier.cost,frontier.utility,c=frontier.invasiveness,s=30+frontier.turnaround*4,cmap='viridis',edgecolors='black');fig.colorbar(points,ax=ax,label='Invasiveness');ax.set_xlabel('Cost ($)');ax.set_ylabel('Expected utility');ax.set_title('Four-objective nondominated designs (SIMULATED)\nPoint size represents turnaround');fig.tight_layout();fig.savefig(output/'tissue_pareto.png');fig.savefig(output/'tissue_pareto.pdf');plt.close(fig)
    data=output.parent/'data';data.mkdir(exist_ok=True)
    expression.to_csv(data/'tissue_synthetic_expression.csv',index=False)
    (output/'tissue_example_result.json').write_text(json.dumps(reference,indent=2))
    (output/'tissue_manifest.json').write_text(json.dumps({'seed':seed,'cohort_size':cohort_size,'replicates_per_design':300,'rows':len(frame),'sweeps':sweeps,'source':'SIMULATED','limitations':'Model-generated outcomes, not patient observations; independent tissues; no clinical validation.'},indent=2))
    return frame

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser();parser.add_argument('--output',default='research/results');parser.add_argument('--seed',type=int,default=42);parser.add_argument('--cohort-size',type=int,default=4)
    args=parser.parse_args();run(args.output,seed=args.seed,cohort_size=args.cohort_size)
