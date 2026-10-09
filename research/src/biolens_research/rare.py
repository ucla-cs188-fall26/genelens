"""Resource-constrained rare-disease reanalysis: models, policies, simulator."""
from dataclasses import dataclass
from time import perf_counter
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from .rare_evidence import conditional_opportunity, cumulative_forecast, probability_interval_coverage, MODEL_VERSION

@dataclass
class RareConfig:
    cases:int=1000
    months:int=12
    capacity:float=120.0
    seed:int=42
    dynamics:str="mixed"
    discovery_rate:float=0.08
    uncertainty:float=0.08
    calibration_bias:float=0.0
    review_log_sigma:float=0.55
    clinical_weight:float=1.0
    cooldown:int=3
    max_reviews:int=3
    planning_horizon:int=4
    time_limit:float=15.0
    robust_radius:float=0.0  # Conditional remaining-opportunity units at solver entry.
    fairness_min_share:float=0.0
    max_allocation_disparity:float|None=None
    fixed_interval:int=12
    enforce_urgency:bool=False
    forecast_mode:str="trend"
    solver_warmstart:bool=True

@dataclass
class RareData:
    cases:pd.DataFrame
    true_probability:np.ndarray
    estimated_probability:np.ndarray
    evidence:pd.DataFrame
    config:RareConfig

def generate(config:RareConfig)->RareData:
    if not 1<=config.cases<=100000 or not 1<=config.months<=60 or config.capacity<0:
        raise ValueError("Use 1–100,000 cases, 1–60 months and nonnegative capacity.")
    if config.cooldown<1 or config.max_reviews<1 or config.planning_horizon<1 or config.uncertainty<0 or config.review_log_sigma<0:
        raise ValueError("Intervals/review counts must be positive; uncertainty and cost spread nonnegative.")
    if not all(np.isfinite(v) for v in [config.capacity,config.discovery_rate,config.uncertainty,config.calibration_bias,config.review_log_sigma,config.clinical_weight,config.robust_radius,config.time_limit]) or not 0<=config.discovery_rate<=1 or config.robust_radius<0 or config.time_limit<=0 or config.fixed_interval<1 or (config.max_allocation_disparity is not None and config.max_allocation_disparity<0):
        raise ValueError("Rates, intervals, time limits, and uncertainty bounds must be finite and valid.")
    if not 0<=config.fairness_min_share<=1/3 or config.forecast_mode not in ['trend','oracle']:
        raise ValueError("Fairness share must be in [0,1/3]; forecast_mode is trend or oracle.")
    rng=np.random.default_rng(config.seed)
    n,h=config.cases,config.months
    categories=rng.integers(0,5,n)
    base=rng.beta(1.5,15,n)
    age=rng.integers(0,36,n)
    hours=np.clip(rng.lognormal(1.1,config.review_log_sigma,n),.5,24)
    values=(rng.uniform(.5,2.5,n))**config.clinical_weight
    cases=pd.DataFrame({"case_id":[f"case-{i}" for i in range(n)],"category":categories,"group":rng.choice(["A","B","C"],n,p=[.5,.3,.2]),"review_hours":hours,"clinical_value":values,"initial_wait":age,"urgency_month":np.where(rng.random(n)<.02,rng.integers(1,h+1,n),-1)})
    types=["linear","jump","diminishing","disease_specific","shocks"]
    if config.dynamics not in types+["mixed"]:raise ValueError("Unknown evidence dynamics.")
    assignment=rng.integers(0,len(types),n) if config.dynamics=="mixed" else np.full(n,types.index(config.dynamics))
    cases['evidence_dynamics']=[types[i] for i in assignment]
    true=np.zeros((n,h),dtype=np.float32);events=[]
    evidence=base.copy()
    for t in range(h):
        linear=.006*(assignment==0)
        discoveries=(rng.random(n)<config.discovery_rate)*(assignment==1)
        diminishing=.05*np.exp(-t/8)*(assignment==2)
        specific=(.002+.003*categories)*(assignment==3)
        shocks=(rng.random(n)<config.discovery_rate*.5)*(assignment==4)*rng.uniform(.04,.2,n)
        increment=linear+discoveries*rng.uniform(.05,.22,n)+diminishing+specific+shocks
        reclassifications=rng.random(n)<config.discovery_rate*.2
        phenotypes=rng.random(n)<config.discovery_rate*.15
        evidence=np.clip(evidence+increment+reclassifications*.025+phenotypes*.02,0,.95)
        true[:,t]=evidence
        for label,mask in [("gene_discovery",discoveries),("clinvar_like_reclassification",reclassifications),("phenotype_update",phenotypes),("random_shock",shocks>0)]:
            for i in np.flatnonzero(mask):events.append({"case_id":f"case-{i}","month":t,"event":label,"probability":float(evidence[i])})
    estimated=np.clip(true+rng.normal(config.calibration_bias,config.uncertainty,true.shape),0,.99).astype(np.float32)
    return RareData(cases,true,estimated,pd.DataFrame(events,columns=['case_id','month','event','probability']),config)

def calibrate(estimated, observed):
    """Optional independent calibration-data fit; never uses test outcomes."""
    return IsotonicRegression(out_of_bounds="clip").fit(np.asarray(estimated),np.asarray(observed))

from .rare_models import static_milp, multiperiod_milp, ranked_policy

POLICIES=["random","oldest","probability","severity","benefit","benefit_per_hour","greedy","fixed_interval","static_milp","multiperiod_milp","dynamic","fair_milp","robust_milp"]

def forecast(data, ids, month, length, mode='trend'):
    """Causal persistence/trend forecast, with explicitly optional oracle experiment."""
    if mode=='oracle':return data.estimated_probability[ids,month:month+length]
    current=data.estimated_probability[ids,month]
    slope=(current-data.estimated_probability[ids,max(0,month-3)])/max(1,min(month,3))
    return np.clip(current[:,None]+np.clip(slope,0,.04)[:,None]*np.arange(length),0,.99)

def simulate(data:RareData,policy:str,config:RareConfig|None=None):
    start=perf_counter()
    config=config or data.config
    if policy not in POLICIES:raise ValueError('Unknown rare-disease policy.')
    cases=data.cases.copy();n,h=data.true_probability.shape
    rng=np.random.default_rng(config.seed+100);latent=rng.random(n)
    # One latent evidence threshold per case. A completed negative review cannot
    # become positive on identical evidence merely by drawing another random coin.
    true_evidence=np.maximum.accumulate(data.true_probability,axis=1)
    estimated_evidence=np.maximum.accumulate(data.estimated_probability,axis=1)
    reviewed_true=np.zeros(n);reviewed_estimated=np.zeros(n)
    unresolved=np.ones(n,dtype=bool);last=-cases.initial_wait.to_numpy()-1;reviews=np.zeros(n,dtype=int);diagnosed_at=np.full(n,np.nan)
    months=[];allocations=[];expected_by_group={g:0.0 for g in cases.group.unique()};runtime=0;gaps=[]
    for t in range(h):
        eligible=unresolved&(t-last>=config.cooldown)&(reviews<config.max_reviews)
        if policy=='fixed_interval':eligible&=(t-last>=config.fixed_interval)
        ids=np.flatnonzero(eligible);subset=cases.iloc[ids].reset_index(drop=True);p=conditional_opportunity(estimated_evidence[ids,t],reviewed_estimated[ids]);wait=t-last[ids]
        if len(ids)==0:selection=[];result={}
        elif policy=='multiperiod_milp':
            # Plan all unresolved cases, including cooldown-blocked future options.
            ids=np.flatnonzero(unresolved&(reviews<config.max_reviews));subset=cases.iloc[ids].reset_index(drop=True)
            subset['available_in']=np.maximum(0,config.cooldown-(t-last[ids]));subset['max_remaining']=config.max_reviews-reviews[ids]
            subset.loc[reviews[ids]>0,'urgency_month']=-1
            future=forecast(data,ids,t,min(h-t,config.planning_horizon),config.forecast_mode)
            future=np.maximum(future,estimated_evidence[ids,t,None])
            result=multiperiod_milp(subset,cumulative_forecast(future,reviewed_estimated[ids]),config.capacity,config.cooldown,config.max_reviews,time_limit=config.time_limit,current_month=t,enforce_urgency=config.enforce_urgency,warmstart=config.solver_warmstart)
            selection=[int(ids[i]) for i in result['selected']]
        elif policy in ['static_milp','fair_milp','robust_milp']:
            urgent=np.flatnonzero((subset.urgency_month.to_numpy()<=t)&(subset.urgency_month.to_numpy()>=0)&(reviews[ids]==0)).tolist() if config.enforce_urgency else None
            result=static_milp(subset,p,config.capacity,fairness_min_share=config.fairness_min_share if policy=='fair_milp' else 0,max_disparity=config.max_allocation_disparity if policy=='fair_milp' else None,robust_radius=config.robust_radius if policy=='robust_milp' else 0,time_limit=config.time_limit,urgency=urgent,warmstart=config.solver_warmstart)
            selection=[int(ids[i]) for i in result['selected']]
        else:
            future=np.maximum(forecast(data,ids,t,2,config.forecast_mode),estimated_evidence[ids,t,None])
            result={};selection=[int(ids[i]) for i in ranked_policy(subset,p,config.capacity,policy,rng,wait,cumulative_forecast(future,reviewed_estimated[ids])[:,-1])]
        fairness_loss=None
        if policy=='fair_milp' and len(ids) and result.get('feasible'):
            counterfactual=static_milp(subset,p,config.capacity,time_limit=max(5,config.time_limit))
            if counterfactual['feasible']:fairness_loss=counterfactual['objective']-result['objective']
        runtime+=result.get('runtime',0);gaps.append(result.get('gap'))
        chosen=np.array(selection,dtype=int);success=chosen[latent[chosen]<true_evidence[chosen,t]]
        true_opportunity=conditional_opportunity(true_evidence[chosen,t],reviewed_true[chosen])
        estimated_opportunity=conditional_opportunity(estimated_evidence[chosen,t],reviewed_estimated[chosen])
        expected=float(true_opportunity.sum());benefit=float((true_opportunity*cases.clinical_value.to_numpy()[chosen]).sum());hours=float(cases.review_hours.to_numpy()[chosen].sum())
        for index,i in enumerate(chosen):
            group=cases.group.iloc[i];expected_by_group[group]+=float(true_opportunity[index]);allocations.append({'case_id':cases.case_id.iloc[i],'month':t,'group':group,'wait':int(t-last[i]),'diagnosed':bool(i in success),'p_hat':float(estimated_opportunity[index]),'p_true':float(true_opportunity[index]),'evidence_probability':float(true_evidence[i,t]),'estimated_evidence_probability':float(estimated_evidence[i,t]),'prior_reviewed_evidence':float(reviewed_true[i]),'review_hours':float(cases.review_hours.iloc[i])})
        reviewed_true[chosen]=true_evidence[chosen,t];reviewed_estimated[chosen]=estimated_evidence[chosen,t]
        unresolved[success]=False;diagnosed_at[success]=t+1;last[chosen]=t;reviews[chosen]+=1
        months.append({'month':t,'policy':policy,'selected':len(chosen),'expected_diagnoses':expected,'expected_benefit':benefit,'realized_diagnoses':len(success),'hours':hours,'unresolved':int(unresolved.sum()),'runtime':result.get('runtime',0),'gap':result.get('gap'),'solver_status':result.get('status','not_applicable'),'feasible':result.get('feasible',True),'fairness_objective_loss':fairness_loss})
    monthly=pd.DataFrame(months);allocation=pd.DataFrame(allocations);total_hours=monthly.hours.sum();diagnoses=int((~unresolved).sum());waiting=h-last[unresolved];groups=[]
    for group in sorted(cases.group.unique()):
        mask=cases.group.to_numpy()==group;selected=allocation[allocation.group==group] if len(allocation) else pd.DataFrame();groups.append({'group':group,'cases':int(mask.sum()),'expected_diagnoses':expected_by_group[group],'realized_diagnoses':int((mask&~unresolved).sum()),'allocation':len(selected),'mean_wait':float(selected.wait.mean()) if len(selected) else float(h+cases.initial_wait[mask].mean()),'diagnostic_opportunity':float((~unresolved)[mask].mean())})
    group_frame=pd.DataFrame(groups);allocation_rates=group_frame.allocation/group_frame.cases
    group_frame['expected_diagnostic_opportunity']=group_frame.expected_diagnoses/group_frame.cases
    group_frame['mean_review_wait']=group_frame['mean_wait']
    group_frame['mean_wait']=[float(np.mean(h-last[(cases.group.to_numpy()==group)&unresolved])) if np.any((cases.group.to_numpy()==group)&unresolved) else 0.0 for group in group_frame.group]
    metrics={'policy':policy,'seed':config.seed,'cases':n,'months':h,'capacity':config.capacity,'expected_diagnoses':float(monthly.expected_diagnoses.sum()),'expected_benefit':float(monthly.expected_benefit.sum()),'realized_diagnoses':diagnoses,'analyst_hours':float(total_hours),'diagnoses_per_1000_hours':diagnoses/total_hours*1000 if total_hours else 0,'mean_time_to_diagnosis':float(np.nanmean(diagnosed_at)) if diagnoses else None,'median_time_to_diagnosis':float(np.nanmedian(diagnosed_at)) if diagnoses else None,'worst_wait':int(waiting.max()) if len(waiting) else 0,'allocation_disparity':float(allocation_rates.max()-allocation_rates.min()),'worst_group_diagnosis_probability':float(group_frame.diagnostic_opportunity.min()),'runtime':runtime,'max_solver_gap':max((g for g in gaps if g is not None),default=None),'data_source':'SIMULATED'}
    metrics.update(runtime=perf_counter()-start,solver_runtime=runtime,solver_failures=int((~monthly.feasible).sum()),forecast_mode=config.forecast_mode,worst_group_expected_diagnostic_opportunity=float(group_frame.expected_diagnostic_opportunity.min()))
    raw_coverage=probability_interval_coverage(data.estimated_probability,data.true_probability,config.robust_radius)
    conditional_coverage=probability_interval_coverage(allocation.p_hat if len(allocation) else [],allocation.p_true if len(allocation) else [],config.robust_radius)
    metrics['robust_radius_domain']='Conditional remaining-evidence opportunity at solver entry; not a transformed cumulative-evidence interval.'
    metrics['raw_cumulative_probability_interval_coverage']=raw_coverage['coverage']
    metrics['raw_cumulative_probability_interval_count']=raw_coverage['count']
    metrics['raw_cumulative_probability_interval_scope']='All supplied case/month estimates before review conditioning; descriptive use of same numeric radius only.'
    metrics['completed_review_conditional_interval_coverage']=conditional_coverage['coverage']
    metrics['completed_review_conditional_interval_count']=conditional_coverage['count']
    metrics['completed_review_conditional_interval_scope']='Completed reviews only, conditional on prior failed reviews; selection-conditioned diagnostic, not population coverage or a robustness guarantee.'
    metrics['solver_warmstart']=config.solver_warmstart
    metrics['model_version']=MODEL_VERSION
    metrics['review_semantics']='Completed negative review exhausts current evidence; independent logistics failures are not modeled.'
    metrics['fairness_objective_loss']=float(monthly.fairness_objective_loss.sum()) if policy=='fair_milp' else None
    if len(allocation):allocation['time_since_last_analysis']=allocation['wait']
    final_cases=cases.copy();final_cases['unresolved']=unresolved;final_cases['last_analysis_month']=last;final_cases['time_since_last_analysis']=h-last;final_cases['review_count']=reviews;final_cases['diagnosis_month']=diagnosed_at
    final_cases['reviewed_true_evidence']=reviewed_true;final_cases['reviewed_estimated_evidence']=reviewed_estimated
    return {'metrics':metrics,'monthly':monthly,'allocations':allocation,'groups':group_frame,'final_cases':final_cases}

def web_run(payload):
    """Small synchronous simulation response for the research web bridge."""
    import json
    cfg=RareConfig(**payload.get('config',{}))
    result=simulate(generate(cfg),payload.get('policy','greedy'))
    frames={k:v for k,v in result.items() if isinstance(v,pd.DataFrame)}
    sampling={k:{'total':len(v),'returned':min(500,len(v)),'partial':len(v)>500,'method':'first source rows','limit':500} for k,v in frames.items()}
    return json.loads(json.dumps({'metrics':result['metrics'],'sampling':sampling,**{k:v.head(500).replace({np.nan:None}).to_dict(orient='records') for k,v in frames.items()}},default=lambda value:value.item() if hasattr(value,'item') else str(value)))
