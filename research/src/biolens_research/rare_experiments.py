"""Reproducible simulated benchmarks; all result rows arise from actual execution."""
import argparse
import json
import hashlib
import importlib.metadata
import platform
from pathlib import Path
from dataclasses import replace,asdict
from time import perf_counter
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from .rare import RareConfig,generate,simulate,POLICIES,calibrate
from .rare_evidence import MODEL_VERSION


def experiment_provenance():
    """Identify the executed scientific model, not merely the plot generator."""
    names=['rare_experiments.py','rare.py','rare_evidence.py','rare_models.py','solver.py']
    return {'model_version':MODEL_VERSION,
        'source_sha256':{name:hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest() for name in names},
        'libraries':{name:importlib.metadata.version(name) for name in ['numpy','pandas','scipy','scikit-learn','pyomo','highspy','matplotlib']},
        'python':platform.python_version(),'platform':platform.platform(),
        'review_semantics':'A persistent latent threshold per case; failed completed reviews exhaust current cumulative evidence.',
        'robust_radius_domain':'Remaining-evidence opportunity conditioned on prior completed reviews, not raw cumulative probability.',
        'limitations':'Synthetic model and solver outcomes only; not clinical validation. Runtime depends on host and concurrent load.'}

def plot_sweeps(frame,output,warm=None):
    keys=['capacity','cases','months','discovery_rate','uncertainty','clinical_weight','review_log_sigma','calibration_bias','robust_radius']
    fig,axes=plt.subplots(3,3,figsize=(14,11))
    for ax,key in zip(axes.ravel(),keys):
        f=frame[frame.scenario.str.startswith(key+'=')]
        for policy,g in f.groupby('policy'):
            ax.plot(g[key],g.expected_benefit.where(g.solver_failures==0),'o-',label=policy)
            failed=g[g.solver_failures>0]
            if len(failed):
                ax.scatter(failed[key],failed.expected_benefit,marker='x',s=60,c='black')
                for _,row in failed.iterrows():ax.annotate(f"{int(row.solver_failures)} failed months",(row[key],row.expected_benefit),fontsize=6,xytext=(-55,7),textcoords='offset points')
        if warm is not None and key in ['capacity','cases']:
            matched=warm[warm.scenario==('low_capacity' if key=='capacity' else 'scale_5000')]
            if len(matched):ax.scatter(matched[key],matched.expected_benefit,marker='*',s=90,c='black',label='warm-start follow-up')
        ax.set(xlabel=key,ylabel='Expected clinical benefit');ax.legend(fontsize=6)
    fig.suptitle('SIMULATED sensitivity experiments; x = solver failures, stars = feasible warm starts');fig.tight_layout();fig.savefig(Path(output)/'rare_sweeps.png',dpi=180);plt.close(fig)

def run(output,config=None,quick=False):
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    cfg=RareConfig(**(config or json.loads(Path('research/configs/rare_benchmark.json').read_text())))
    if quick:cfg=replace(cfg,time_limit=min(cfg.time_limit,.2))
    rows=[];monthly=[];groups=[];calibration=[]
    sweeps={'capacity':[60,240],'cases':[2000,5000],'months':[24,60], 'discovery_rate':[.02,.2],'uncertainty':[0,.2],'clinical_weight':[0,2], 'review_log_sigma':[.15,1.0],'calibration_bias':[-.15,.15],'robust_radius':[0,.2]}
    scenarios=[('reference',cfg)] + [(f'{key}={value}',replace(cfg,**{key:value})) for key,values in sweeps.items() for value in values]
    for name,c in scenarios:
        data=generate(c)
        methods=POLICIES if name=='reference' else ['greedy','static_milp','dynamic','robust_milp']
        # Joint methods are additionally compared across capacity, horizon, and discovery changes.
        if name.startswith(('capacity=','months=','discovery_rate=')):methods=methods+['multiperiod_milp']
        for policy in methods:
            result=simulate(data,policy,c);row=result['metrics'];row.update(scenario=name,**{k:v for k,v in asdict(c).items() if k not in row});rows.append(row)
            if name=='reference':
                monthly.append(result['monthly'].assign(scenario=name));groups.append(result['groups'].assign(policy=policy))
            print(name,policy,round(row['expected_benefit'],3),row['solver_failures'],flush=True)
        if name.startswith('calibration_bias='):
            # Independent calibration cohort; simulated Bernoulli labels fit only there.
            train=generate(replace(c,seed=c.seed+1000,cases=2000));rng=np.random.default_rng(c.seed+2000)
            y=rng.random(train.true_probability.shape)<train.true_probability
            model=calibrate(train.estimated_probability.ravel(),y.ravel())
            before=float(np.mean((data.estimated_probability-data.true_probability)**2))
            data.estimated_probability=model.predict(data.estimated_probability.ravel()).reshape(data.true_probability.shape)
            result=simulate(data,'greedy',c);result['metrics'].update(scenario=name+' calibrated');rows.append(result['metrics'])
            calibration.append({'scenario':name,'independent_training_cases':2000,'probability_mse_before':before,'probability_mse_after':float(np.mean((data.estimated_probability-data.true_probability)**2))})
    frame=pd.DataFrame(rows);reference=frame[frame.scenario=='reference'];base=float(reference.loc[reference.policy=='static_milp','expected_benefit'].iloc[0])
    frame['benefit_lost_to_fairness']=np.where((frame.scenario=='reference')&(frame.policy=='fair_milp'),base-frame.expected_benefit,np.nan)
    frame.to_csv(output/'rare_benchmarks.csv',index=False);pd.concat(monthly).to_csv(output/'rare_monthly.csv',index=False);pd.concat(groups).to_csv(output/'rare_groups.csv',index=False);pd.DataFrame(calibration).to_csv(output/'rare_calibration.csv',index=False)
    reference.plot.bar(x='policy',y=['expected_benefit','realized_diagnoses'],figsize=(12,5));plt.title('SIMULATED rare-disease scheduling: 1,000 cases / 12 months');plt.tight_layout();plt.savefig(output/'rare_methods.png',dpi=180);plt.close()
    warm=pd.read_csv(output/'rare_warmstart.csv') if (output/'rare_warmstart.csv').exists() else None
    plot_sweeps(frame,output,warm)
    g=pd.concat(groups);g.pivot(index='group',columns='policy',values='expected_diagnoses').plot.bar(figsize=(12,5));plt.title('SIMULATED expected diagnoses by group');plt.tight_layout();plt.savefig(output/'rare_fairness.png',dpi=180);plt.close()
    start=perf_counter();large=generate(replace(cfg,cases=100000,months=60));pd.DataFrame([{'cases':100000,'months':60,'generation_seconds':perf_counter()-start,'probability_array_bytes':large.true_probability.nbytes+large.estimated_probability.nbytes,'evidence_events':len(large.evidence),'data_source':'SIMULATED'}]).to_csv(output/'rare_scale.csv',index=False)
    (output/'rare_manifest.json').write_text(json.dumps({**experiment_provenance(),'configuration':asdict(cfg),'scenarios':[{'name':name,'config':asdict(c)} for name,c in scenarios],'data_source':'SIMULATED','forecast':'causal trend; no future evidence supplied','solver':'Pyomo appsi HiGHS','calibration':'independent seed +1000 training cohort'},indent=2))
    return frame

def validate_warmstarts(output,config=None):
    """Matched incumbent validation and three independent-seed comparisons."""
    output=Path(output);cfg=RareConfig(**(config or json.loads(Path('research/configs/rare_benchmark.json').read_text())))
    cfg=replace(cfg,solver_warmstart=True)
    rows=[]
    scenarios=[('reference',replace(cfg,seed=seed)) for seed in [42,43,44]]+[('scale_5000',replace(cfg,cases=5000)),('low_capacity',replace(cfg,capacity=60))]
    for name,c in scenarios:
        data=generate(c)
        methods=['greedy','static_milp','multiperiod_milp'] if name!='scale_5000' else ['greedy','static_milp','robust_milp']
        for policy in methods:
            result=simulate(data,policy,c);row=result['metrics'];row.update(scenario=name,solver_warmstart=True);rows.append(row)
            print('warmstart',name,c.seed,policy,row['expected_benefit'],row['solver_failures'],flush=True)
    frame=pd.DataFrame(rows);frame.to_csv(output/'rare_warmstart.csv',index=False)
    (output/'rare_warmstart_manifest.json').write_text(json.dumps({**experiment_provenance(),'data_source':'SIMULATED','base_configuration':asdict(cfg),'reference_seeds':[42,43,44],'additional_scenarios':{'scale_5000':{'cases':5000},'low_capacity':{'capacity':60}},'solver_warmstart':True},indent=2))
    ref=frame[frame.scenario=='reference'];ref.groupby('policy').expected_benefit.agg(['mean','std']).plot.bar(y='mean',yerr='std',legend=False,figsize=(7,4));plt.title('SIMULATED: three seeds, feasible MILP warm starts');plt.ylabel('Expected clinical benefit (mean ± SD)');plt.tight_layout();plt.savefig(output/'rare_replicates.png',dpi=180);plt.close()
    return frame

def audit_fairness(output,config=None):
    output=Path(output);cfg=RareConfig(**(config or json.loads(Path('research/configs/rare_benchmark.json').read_text())))
    cfg=replace(cfg,solver_warmstart=True)
    result=simulate(generate(cfg),'fair_milp',cfg)
    pd.DataFrame([result['metrics']]).to_csv(output/'rare_fairness_audit.csv',index=False)
    result['monthly'].to_csv(output/'rare_fairness_monthly.csv',index=False)
    result['groups'].to_csv(output/'rare_fairness_groups.csv',index=False)
    (output/'rare_fairness_manifest.json').write_text(json.dumps({**experiment_provenance(),'data_source':'SIMULATED','configuration':asdict(cfg),'policy':'fair_milp'},indent=2))
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--config',default='research/configs/rare_benchmark.json')
    parser.add_argument('--output',default='research/results')
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--warmstart-validation',action='store_true')
    mode.add_argument('--fairness-audit',action='store_true')
    args=parser.parse_args();config=json.loads(Path(args.config).read_text())
    if args.warmstart_validation:validate_warmstarts(args.output,config)
    elif args.fairness_audit:audit_fairness(args.output,config)
    else:run(args.output,config)
