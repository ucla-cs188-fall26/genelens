"""Fixed-deadline synthetic posterior calibration; never clinical validation."""
import argparse
import json
import hashlib
import importlib.metadata
from dataclasses import asdict,replace
from pathlib import Path
import numpy as np
import pandas as pd
from .nanopore import Config,Hypothesis,POLICIES,simulate

def normalized_prior(values,size):
    prior=np.asarray(values,dtype=float)
    if prior.shape!=(size,) or not np.isfinite(prior).all() or np.any(prior<=0):
        raise ValueError('Provide one finite positive prior weight per hypothesis.')
    total=prior.sum()
    if not np.isfinite(total) or total<=0:raise ValueError('Prior total must be finite and positive.')
    return prior/total

def proper_scores(posterior,truth):
    p=np.asarray(posterior,dtype=float)
    if p.ndim!=1 or not len(p) or not np.isfinite(p).all() or np.any(p<0) or not np.isclose(p.sum(),1,atol=1e-10) or not 0<=truth<len(p):
        raise ValueError('Invalid posterior or truth index.')
    target=np.zeros(len(p));target[truth]=1
    return {'brier':float(np.sum((p-target)**2)),
            'log_loss':float(-np.log(p[truth])) if p[truth]>0 else float('inf')}

def wilson_interval(successes,count):
    if count==0:return None,None
    z=1.959963984540054;p=successes/count;denom=1+z*z/count
    middle=(p+z*z/(2*count))/denom
    radius=z*np.sqrt(p*(1-p)/count+z*z/(4*count*count))/denom
    return float(max(0,middle-radius)),float(min(1,middle+radius))

def score_summary(values,rng,bootstrap=1000):
    values=np.asarray(values,dtype=float);n=len(values);finite=values[np.isfinite(values)]
    result={'n':n,'finite_count':len(finite),'infinite_count':int(np.isinf(values).sum()),
            'mean':float(values.mean()) if n else None,'ci_low':None,'ci_high':None}
    # An infinite log score is substantive. Do not omit it to report a finite mean.
    if n>1 and len(finite)==n:
        means=np.array([rng.choice(values,n,replace=True).mean() for _ in range(bootstrap)])
        result['ci_low'],result['ci_high']=map(float,np.quantile(means,[.025,.975]))
    return result

def reliability(rows,bins,classes):
    results=[]
    for target in ['top_label',*range(classes)]:
        buckets=[[] for _ in range(bins)]
        for row in rows:
            p=row['posterior'];index=int(np.argmax(p)) if target=='top_label' else target
            forecast=float(p[index]);outcome=int(row['truth']==index)
            buckets[min(bins-1,int(forecast*bins))].append((forecast,outcome))
        for index,bucket in enumerate(buckets):
            n=len(bucket);successes=sum(pair[1] for pair in bucket);low,high=wilson_interval(successes,n)
            results.append({'target':str(target),'bin':index,'lower':index/bins,'upper':(index+1)/bins,
                'count':n,'mean_forecast':sum(pair[0] for pair in bucket)/n if n else None,
                'observed_frequency':successes/n if n else None,'wilson95_low':low,'wilson95_high':high})
    return results

def plot_calibration(output,reliability_frame,score_frame,conditions,policies,classes):
    """Separate policy/condition facets; never pool correlated class outcomes."""
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    outputs=[]
    targets=['top_label',*[str(i) for i in range(classes)]]
    for condition_index,condition in enumerate(conditions):
        for target in targets:
            columns=min(3,len(policies));rows=(len(policies)+columns-1)//columns
            fig,axes=plt.subplots(rows,columns,figsize=(5*columns,4.3*rows),squeeze=False)
            for index,policy in enumerate(policies):
                ax=axes.flat[index]
                data=reliability_frame[(reliability_frame.condition==condition['name'])&(reliability_frame.policy==policy)&(reliability_frame.target==target)]
                populated=data[data['count']>0];empty=data[data['count']==0]
                ax.plot([0,1],[0,1],linestyle='--',color='gray',linewidth=1,label='Identity (not fitted)')
                if len(populated):
                    ax.vlines(populated.mean_forecast,populated.wilson95_low,populated.wilson95_high,color='tab:blue',linewidth=1.5,label='Pointwise Wilson 95%')
                    ax.scatter(populated.mean_forecast,populated.observed_frequency,color='tab:blue',s=30)
                    for row in populated.itertuples():ax.annotate(f'n={row.count}',(row.mean_forecast,row.observed_frequency),xytext=(3,6),textcoords='offset points',fontsize=8)
                if len(empty):
                    ax.scatter((empty.lower+empty.upper)/2,np.full(len(empty),-.06),marker='x',color='gray',s=18,label='Empty bin (no estimate)')
                ax.set(xlim=(-.03,1.03),ylim=(-.1,1.08),xlabel='Mean forecast probability',ylabel='Observed outcome frequency',title=f'{policy} · runs={int(data["count"].sum())}')
                ax.grid(alpha=.15);ax.legend(fontsize=7,loc='lower right')
            for ax in axes.flat[len(policies):]:ax.set_visible(False)
            fig.suptitle(f'SIMULATED · {condition["name"]} ({condition["regime"]}) · {target}\nFixed deadline; descriptive conditional-bin uncertainty, not simultaneous bands',fontsize=12)
            fig.tight_layout(rect=(0,0,1,.94))
            filename=f'nanopore_calibration_condition_{condition_index}_{target}.png'
            fig.savefig(output/filename,dpi=160,metadata={'Software':'BioLens synthetic calibration evaluator'});plt.close(fig);outputs.append(filename)
        fig,axes=plt.subplots(1,2,figsize=(max(12,len(policies)*1.6),5.5))
        for ax,score in zip(axes,['brier','log_loss']):
            for index,policy in enumerate(policies):
                row=score_frame[(score_frame.condition==condition['name'])&(score_frame.policy==policy)&(score_frame.score==score)].iloc[0]
                if np.isfinite(row['mean']):
                    ax.scatter(index,row['mean'],color='tab:blue')
                    if pd.notna(row.ci_low) and pd.notna(row.ci_high):ax.vlines(index,row.ci_low,row.ci_high,color='tab:blue')
                    ax.annotate(f'n={int(row.n)}',(index,row['mean']),xytext=(2,7),textcoords='offset points',fontsize=8)
                else:
                    # Label in axes coordinates: infinity has no invented finite height.
                    ax.text(index,.88,f'∞ loss\n{int(row.infinite_count)} / {int(row.n)} runs',transform=ax.get_xaxis_transform(),ha='center',fontsize=8)
            ax.set_xticks(range(len(policies)),policies,rotation=35,ha='right');ax.set_xlim(-.5,len(policies)-.5)
            ax.set_ylabel('Multiclass Brier (sum; lower is better)' if score=='brier' else 'Natural-log loss (lower is better)')
            ax.grid(axis='y',alpha=.2)
        fig.suptitle(f'SIMULATED · {condition["name"]} ({condition["regime"]})\nFixed-deadline score means; run-bootstrap 95%, unavailable at n=1 or infinite loss',fontsize=12)
        fig.tight_layout(rect=(0,0,1,.89));filename=f'nanopore_calibration_condition_{condition_index}_scores.png'
        fig.savefig(output/filename,dpi=160,metadata={'Software':'BioLens synthetic calibration evaluator'});plt.close(fig);outputs.append(filename)
    return outputs

def run(output,config=None,quick=False):
    supplied=config or {};base=Config(**supplied.get('simulation',{}))
    hypotheses=[Hypothesis(**h) for h in supplied.get('hypotheses',[
        {'kind':'reference','start':0,'end':0,'prior':.5},
        {'kind':'deletion','start':base.genome_size//2,'end':base.genome_size//2+10000,'prior':.5}])]
    prior=normalized_prior([h.prior for h in hypotheses],len(hypotheses))
    policies=supplied.get('policies',list(POLICIES))
    if not policies or len(set(policies))!=len(policies) or any(p not in POLICIES for p in policies):raise ValueError('Choose unique registered policies.')
    repeats=supplied.get('replicates',100);bins=supplied.get('bins',10);bootstrap=supplied.get('bootstrap',1000)
    if not isinstance(repeats,int) or not 1<=repeats<=10000 or not isinstance(bins,int) or not 2<=bins<=100 or not isinstance(bootstrap,int) or not 100<=bootstrap<=10000:raise ValueError('Invalid replicate, bin or bootstrap bound.')
    if quick:repeats=min(repeats,3)
    conditions=supplied.get('conditions',[{'name':'matched'}])
    if not conditions or len({c.get('name') for c in conditions})!=len(conditions):raise ValueError('Conditions need distinct names.')
    output=Path(output);output.mkdir(parents=True,exist_ok=True)
    rows=[];summaries=[];reliability_rows=[];declared=[]
    seed=supplied.get('seed',42)
    for condition_index,condition in enumerate(conditions):
        if not isinstance(condition.get('name'),str) or not condition['name']:raise ValueError('Name each condition.')
        generating_prior=normalized_prior(condition.get('truth_prior',prior),len(hypotheses))
        inference_prior=normalized_prior(condition.get('inference_prior',prior),len(hypotheses))
        observation_error=float(condition.get('observation_error',base.error))
        if not np.isfinite(observation_error) or not 0<=observation_error<1:raise ValueError('Invalid observation channel error.')
        inferred=[replace(h,prior=float(inference_prior[i])) for i,h in enumerate(hypotheses)]
        regime='matched' if np.array_equal(generating_prior,inference_prior) and observation_error==base.error else 'mismatched'
        declared.append({**condition,'regime':regime,'truth_prior':generating_prior.tolist(),'inference_prior':inference_prior.tolist(),'assumed_error':base.error,'observation_error':observation_error})
        # Replicates independent; policies deliberately paired on truth/read seeds.
        streams=np.random.SeedSequence([seed,condition_index]).spawn(repeats)
        trials=[]
        for stream in streams:
            truth_stream,read_stream=stream.spawn(2)
            trials.append((int(np.random.default_rng(truth_stream).choice(len(hypotheses),p=generating_prior)),int(read_stream.generate_state(1)[0])))
        for policy in policies:
            group=[]
            for replicate,(truth,read_seed) in enumerate(trials):
                metrics,trace,_,_=simulate(replace(base,seed=read_seed),inferred,truth,policy,observation_error=observation_error)
                posterior=[float(trace.iloc[-1][f'posterior_{i}']) for i in range(len(hypotheses))] if len(trace) else inference_prior.tolist()
                row={'condition':condition['name'],'regime':regime,'policy':policy,'replicate':replicate,'seed':read_seed,'truth':truth,'deadline':base.duration,'posterior':posterior,'completed_reads':len(trace),'informative_reads':metrics['informative_reads'],**proper_scores(posterior,truth)}
                rows.append(row);group.append(row)
            rng=np.random.default_rng(np.random.SeedSequence([seed,condition_index,POLICIES.index(policy),987]))
            for score in ['brier','log_loss']:summaries.append({'condition':condition['name'],'regime':regime,'policy':policy,'score':score,**score_summary([r[score] for r in group],rng,bootstrap)})
            reliability_rows.extend({'condition':condition['name'],'regime':regime,'policy':policy,**r} for r in reliability(group,bins,len(hypotheses)))
    frame=pd.DataFrame([{**row,'posterior':json.dumps(row['posterior'])} for row in rows])
    frame.to_csv(output/'nanopore_calibration_runs.csv',index=False)
    pd.DataFrame(summaries).to_csv(output/'nanopore_calibration_scores.csv',index=False)
    pd.DataFrame(reliability_rows).to_csv(output/'nanopore_calibration_reliability.csv',index=False)
    figures=plot_calibration(output,pd.DataFrame(reliability_rows),pd.DataFrame(summaries),declared,policies,len(hypotheses)) if supplied.get('figures',True) else []
    sources={name:hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest() for name in ['nanopore_calibration.py','nanopore.py']}
    manifest={'schema':'biolens-nanopore-calibration/1','source_sha256':sources,'libraries':{name:importlib.metadata.version(name) for name in ['numpy','pandas','scipy']},'seed':seed,'replicates_per_policy_condition':repeats,'simulation':asdict(base),'hypotheses':[asdict(h) for h in hypotheses],'conditions':declared,'policies':policies,'bins':bins,'bootstrap':bootstrap,'evaluation':'One posterior per independent run at fixed simulation duration; no confidence-based stopping or dropping no-read runs.','uncertainty':'Per-bin descriptive pointwise Wilson95 conditional on the realized bin membership; score mean percentile bootstrap95 across independent replicates. Policies share trial seeds, not independent samples across policies.','limitations':'Synthetic finite hypotheses only, not clinical or real-world calibration. Brier is sum over classes; log loss uses natural logs, infinite scores are retained. Empty bins and n=1 mean uncertainty remain unavailable; intervals are not simultaneous.'}
    manifest['figures']=figures
    manifest['figure_library']=importlib.metadata.version('matplotlib') if figures else None
    (output/'nanopore_calibration_manifest.json').write_text(json.dumps(manifest,indent=2))
    return {'runs':frame,'scores':pd.DataFrame(summaries),'reliability':pd.DataFrame(reliability_rows),'manifest':manifest}

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--config',type=Path);parser.add_argument('--output',type=Path,default=Path('research/results/calibration'));parser.add_argument('--quick',action='store_true')
    args=parser.parse_args();run(args.output,json.loads(args.config.read_text()) if args.config else None,args.quick)

if __name__=='__main__':main()
