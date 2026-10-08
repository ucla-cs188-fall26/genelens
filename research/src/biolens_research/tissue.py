"""Joint tissue/depth experiment design with exact nonlinear enumeration and MILP."""
from dataclasses import dataclass, field, replace, asdict
from itertools import product
from time import perf_counter
import numpy as np
import pandas as pd
from scipy.stats import poisson, nbinom
from scipy.special import expit
import pyomo.environ as pyo
from .solver import solve

@dataclass
class Gene:
    gene:str
    prior:float=.1
    clinical_weight:float=1.0
    abnormality:str='splicing'
    min_reads:int=20
    transcript_abundance:float=1.0

@dataclass
class Tissue:
    name:str
    invasiveness:float=0
    collection_cost:float=0
    preparation_cost:float=100
    feasible:bool=True
    clinical_risk:float=0
    turnaround:float=7

@dataclass
class TissueConfig:
    budget:float=1500
    max_tissues:int=2
    max_invasiveness:float=5
    max_turnaround:float=30
    depth_options:tuple=(30,50,100,200,500)
    cost_per_million:float=3
    detection_model:str='negative_binomial'
    dispersion:float=5
    sigmoid_scale:float=5
    splice_read_multiplier:float=2
    ase_read_multiplier:float=1.5
    usable_read_fraction:float=.03
    coverage_grid:int=20
    cost_penalty:float=0
    invasiveness_penalty:float=0
    turnaround_penalty:float=0
    risk_penalty:float=0
    robustness_sigma:float=0
    seed:int=42
    time_limit:float=15

DEFAULT_TISSUES=[Tissue('blood',1,30,100,turnaround=2),Tissue('fibroblast',2,100,150,turnaround=21),Tissue('muscle',5,400,200,clinical_risk=1,turnaround=7),Tissue('lymphoblastoid',2,150,200,turnaround=14)]

def synthetic_expression(genes,tissues=DEFAULT_TISSUES,seed=42,heterogeneity=1.5):
    rng=np.random.default_rng(seed);rows=[]
    tissue_peaks=rng.integers(0,len(tissues),len(genes))
    for i,g in enumerate(genes):
        baseline=rng.lognormal(0,1)
        for j,t in enumerate(tissues):
            tpm=float(baseline*np.exp(rng.normal(0,.35)+heterogeneity*(j==tissue_peaks[i])))
            rows.append({'gene':g.gene,'tissue':t.name,'median_TPM':tpm,'expression_variability':float(rng.uniform(.1,.6)),'source':'SIMULATED'})
    return pd.DataFrame(rows)

def import_expression(file):
    """Small prepared GTEx-style long CSV, not the entire GTEx matrix."""
    frame=pd.read_csv(file)
    required={'gene','tissue','median_TPM'}
    if not required.issubset(frame.columns):raise ValueError('Expression CSV requires gene, tissue, median_TPM.')
    if frame.duplicated(['gene','tissue']).any():raise ValueError('Duplicate gene/tissue expression rows.')
    for col in ['median_TPM','expression_variability']:
        if col not in frame:frame[col]=0.0
        frame[col]=pd.to_numeric(frame[col],errors='raise')
        if not np.isfinite(frame[col]).all() or (frame[col]<0).any():raise ValueError('Expression values and variability must be finite and nonnegative.')
    if 'source' not in frame:frame['source']='IMPORTED; provenance supplied by user'
    return frame

def import_gtex_gct(file,tissue_mapping=None,gene_mapping=None):
    """Import a small GTEx median-TPM GCT subset (two header lines).

    Mappings optionally translate GTEx tissue names and versioned Ensembl IDs.
    No download is performed and original input path is recorded as provenance.
    """
    wide=pd.read_csv(file,sep='\t',skiprows=2)
    if 'Name' not in wide or 'Description' not in wide:raise ValueError('GTEx GCT requires Name and Description columns.')
    rows=[]
    for _,row in wide.iterrows():
        identifier=str(row['Name']).split('.')[0]
        gene=(gene_mapping or {}).get(identifier,row['Description'] if pd.notna(row['Description']) else identifier)
        for column in wide.columns:
            if column in ('Name','Description'):continue
            tissue=(tissue_mapping or {}).get(column,column)
            value=float(row[column])
            if not np.isfinite(value) or value<0:raise ValueError('TPM must be finite and nonnegative.')
            rows.append({'gene':gene,'tissue':tissue,'median_TPM':value,'expression_variability':0.0,'source':f'GTEx-style GCT input: {file}; variability not supplied'})
    frame=pd.DataFrame(rows)
    if frame.duplicated(['gene','tissue']).any():raise ValueError('Mappings create duplicate gene/tissue rows.')
    return frame

def patient_from_json(data):
    genes=[Gene(**{k:v for k,v in g.items() if k in Gene.__dataclass_fields__}) for g in data['candidate_genes']]
    tissues=[Tissue(**t) for t in data.get('tissues',[asdict(t) for t in DEFAULT_TISSUES])]
    config=TissueConfig(**{k:v for k,v in data.items() if k in TissueConfig.__dataclass_fields__})
    validate(genes,tissues,config)
    return genes,tissues,config

def validate(genes,tissues,config):
    if not genes or len({g.gene for g in genes})!=len(genes):raise ValueError('Candidate genes must be nonempty and unique.')
    if any(not np.isfinite([g.prior,g.clinical_weight,g.min_reads,g.transcript_abundance]).all() or g.prior<0 or g.prior>1 or g.min_reads<1 or g.clinical_weight<0 or g.transcript_abundance<0 or g.abnormality not in ('splicing','expression','allele-specific expression') for g in genes):raise ValueError('Invalid candidate genes.')
    if sum(g.prior for g in genes)>1+1e-8:raise ValueError('Causal gene priors must sum to at most one.')
    if len({t.name for t in tissues})!=len(tissues) or any(not np.isfinite([t.invasiveness,t.collection_cost,t.preparation_cost,t.clinical_risk,t.turnaround]).all() or min(t.invasiveness,t.collection_cost,t.preparation_cost,t.clinical_risk,t.turnaround)<0 for t in tissues):raise ValueError('Invalid tissues.')
    numbers=[config.budget,config.max_tissues,config.max_invasiveness,config.max_turnaround,config.cost_per_million,config.robustness_sigma,config.cost_penalty,config.invasiveness_penalty,config.turnaround_penalty,config.risk_penalty]
    if not np.isfinite(numbers).all() or min(numbers)<0 or config.max_tissues!=int(config.max_tissues):raise ValueError('Invalid constraints or penalties.')
    if not config.depth_options or any(not np.isfinite(d) or d<=0 for d in config.depth_options) or len(set(config.depth_options))!=len(config.depth_options):raise ValueError('Depths must be distinct positive million-read values.')
    parameters=[config.dispersion,config.sigmoid_scale,config.splice_read_multiplier,config.ase_read_multiplier,config.usable_read_fraction,config.time_limit]
    if not np.isfinite(parameters).all() or min(parameters)<=0:raise ValueError('Detection parameters must be finite and positive.')

def detection_probability(gene,tpm,depth,config,variability=0):
    if not np.isfinite([tpm,depth,variability]).all() or min(tpm,depth,variability)<0:raise ValueError('Expression, depth and variability must be finite and nonnegative.')
    conservative=tpm*np.exp(-config.robustness_sigma*variability)
    mean=conservative*depth*gene.transcript_abundance*config.usable_read_fraction
    threshold=gene.min_reads*(config.splice_read_multiplier if gene.abnormality=='splicing' else config.ase_read_multiplier if gene.abnormality=='allele-specific expression' else 1)
    if config.detection_model=='poisson':return float(poisson.sf(np.ceil(threshold)-1,mean))
    if config.detection_model=='negative_binomial':
        dispersion=config.dispersion/(1+variability)
        return float(nbinom.sf(np.ceil(threshold)-1,dispersion,dispersion/(dispersion+mean)))
    if config.detection_model=='sigmoid':return float(expit((mean-threshold)/config.sigmoid_scale)) if mean>0 else 0.0
    raise ValueError('Unknown detection model.')

def options(genes,tissues,expression,config):
    validate(genes,tissues,config)
    if expression.duplicated(['gene','tissue']).any():raise ValueError('Duplicate gene/tissue expression rows.')
    expression=expression.copy()
    if 'expression_variability' not in expression:expression['expression_variability']=0.0
    if not np.isfinite(expression[['median_TPM','expression_variability']].to_numpy()).all() or (expression[['median_TPM','expression_variability']]<0).any().any():raise ValueError('Invalid expression values.')
    indexed=expression.set_index(['gene','tissue']);result=[]
    for tissue in tissues:
        if not tissue.feasible or tissue.turnaround>config.max_turnaround:continue
        for depth in config.depth_options:
            probabilities=[]
            for gene in genes:
                try:row=indexed.loc[(gene.gene,tissue.name)]
                except KeyError:raise ValueError(f'Missing expression for {gene.gene} / {tissue.name}.')
                probabilities.append(detection_probability(gene,float(row.median_TPM),float(depth),config,float(row.expression_variability)))
            result.append({'tissue':tissue.name,'depth':float(depth),'cost':tissue.collection_cost+tissue.preparation_cost+depth*config.cost_per_million,'invasiveness':tissue.invasiveness,'turnaround':tissue.turnaround,'risk':tissue.clinical_risk,'probabilities':np.array(probabilities)})
    return result

def feasible_design(design,config):
    return len(design)<=config.max_tissues and len(set(o['tissue'] for o in design))==len(design) and sum(o['cost'] for o in design)<=config.budget+1e-6 and sum(o['invasiveness'] for o in design)<=config.max_invasiveness+1e-6 and max([o['turnaround'] for o in design],default=0)<=config.max_turnaround

def evaluate(design,genes,config):
    detection=1-np.prod([1-o['probabilities'] for o in design],axis=0) if design else np.zeros(len(genes));utility=float(np.dot(detection,[g.prior*g.clinical_weight for g in genes]));cost=sum(o['cost'] for o in design);invasiveness=sum(o['invasiveness'] for o in design);turnaround=max([o['turnaround'] for o in design],default=0);risk=sum(o['risk'] for o in design)
    score=utility-config.cost_penalty*cost-config.invasiveness_penalty*invasiveness-config.turnaround_penalty*turnaround-config.risk_penalty*risk
    return {'selected':[{k:v for k,v in o.items() if k!='probabilities'} for o in design],'utility':utility,'cost':float(cost),'invasiveness':float(invasiveness),'turnaround':float(turnaround),'risk':float(risk),'objective':score,'per_gene':{g.gene:float(p) for g,p in zip(genes,detection)},'gene_coverage':float(np.mean(detection>=.5)) if genes else 0,'tissues':len(design)}

def enumerate_designs(opts,config):
    names=sorted(set(o['tissue'] for o in opts));by_tissue=[[None]+[o for o in opts if o['tissue']==t] for t in names]
    if np.prod([len(x) for x in by_tissue])>2000000:raise ValueError('Exact enumeration exceeds two million designs; use the MILP approximation.')
    for choices in product(*by_tissue):
        design=[o for o in choices if o is not None]
        if feasible_design(design,config):yield design

def optimize_exact(genes,tissues,expression,config):
    start=perf_counter();opts=options(genes,tissues,expression,config);best=None;count=0
    for design in enumerate_designs(opts,config):
        value=evaluate(design,genes,config);count+=1
        if best is None or value['objective']>best['objective']+1e-12 or abs(value['objective']-best['objective'])<1e-12 and value['cost']<best['cost']:best=value
    return {**best,'status':'optimal','optimal':True,'feasible':True,'method':'Exact discrete nonlinear enumeration','runtime':perf_counter()-start,'designs_evaluated':count,'explanation':'Evaluated every feasible tissue/depth combination with the exact independent-observation union probability; this is optimal for the supplied discrete model.'}

def optimize_milp(genes,tissues,expression,config):
    opts=options(genes,tissues,expression,config);n=len(opts);grid=config.coverage_grid
    if grid<2 or grid>200 or int(grid)!=grid:raise ValueError('Coverage grid must be an integer from 2 to 200.')
    m=pyo.ConcreteModel();m.I=pyo.RangeSet(0,n-1) if n else pyo.Set(initialize=[]);m.G=pyo.RangeSet(0,len(genes)-1);m.K=pyo.RangeSet(1,grid-1);m.x=pyo.Var(m.I,domain=pyo.Binary);m.y=pyo.Var(m.G,m.K,domain=pyo.Binary);m.time=pyo.Var(bounds=(0,config.max_turnaround));m.rules=pyo.ConstraintList()
    # log survival is additive. y[g,k] encodes reaching k/grid union probability.
    for g in m.G:
        log_gain=pyo.quicksum(float(-np.log(max(1e-12,1-opts[i]['probabilities'][g])))*m.x[i] for i in m.I)
        for k in m.K:
            threshold=-np.log(max(1e-12,1-k/grid));m.rules.add(log_gain>=float(threshold)*m.y[g,k])
            if k>1:m.rules.add(m.y[g,k]<=m.y[g,k-1])
    for tissue in tissues:
        ids=[i for i,o in enumerate(opts) if o['tissue']==tissue.name]
        if ids:m.rules.add(pyo.quicksum(m.x[i] for i in ids)<=1)
    if n:
        m.rules.add(pyo.quicksum(opts[i]['cost']*m.x[i] for i in m.I)<=config.budget);m.rules.add(pyo.quicksum(m.x[i] for i in m.I)<=config.max_tissues);m.rules.add(pyo.quicksum(opts[i]['invasiveness']*m.x[i] for i in m.I)<=config.max_invasiveness)
        for i in m.I:m.rules.add(m.time>=opts[i]['turnaround']*m.x[i])
    m.objective=pyo.Objective(expr=pyo.quicksum(genes[g].prior*genes[g].clinical_weight/grid*m.y[g,k] for g in m.G for k in m.K)-pyo.quicksum((config.cost_penalty*opts[i]['cost']+config.invasiveness_penalty*opts[i]['invasiveness']+config.risk_penalty*opts[i]['risk'])*m.x[i] for i in m.I)-config.turnaround_penalty*m.time,sense=pyo.maximize)
    solved=solve(m,config.time_limit);chosen=[opts[i] for i in m.I if solved['feasible'] and pyo.value(m.x[i])>.5];value=evaluate(chosen,genes,config)
    return {**value,**{k:v for k,v in solved.items() if k!='objective'},'objective':value['objective'],'approximate_objective':solved['objective'],'method':'Log-survival threshold MILP','utility_error_bound':sum(g.prior*g.clinical_weight for g in genes)/grid,'explanation':'MILP maximizes a staircase lower bound on union detection probability. The displayed utility is recomputed exactly for the selected design; the grid error bound applies to objective approximation, not biological uncertainty.'}

BASELINES=['blood_only','fibroblast_only','muscle_only','highest_expression','cheapest','deepest_single','equal_split','greedy']
def baseline(genes,tissues,expression,config,policy):
    opts=options(genes,tissues,expression,config);start=perf_counter();design=[]
    single=[o for o in opts if feasible_design([o],config)]
    if policy.endswith('_only'):names=[policy[:-5]]
    elif policy=='highest_expression':
        usable=expression[expression.tissue.isin({o['tissue'] for o in single}) & expression.gene.isin({g.gene for g in genes})]
        names=[usable.groupby('tissue').median_TPM.mean().idxmax()] if len(usable) else []
    elif policy=='cheapest':names=[min(single,key=lambda o:o['cost'])['tissue']] if single else []
    else:names=[]
    if names:
        choices=[o for o in single if o['tissue'] in names]
        if choices:design=[max(choices,key=lambda o:evaluate([o],genes,config)['objective'])]
    elif policy=='deepest_single' and single:design=[max(single,key=lambda o:(o['depth'],evaluate([o],genes,config)['utility']))]
    elif policy=='equal_split':
        available=[t for t in tissues if t.feasible and t.turnaround<=config.max_turnaround][:config.max_tissues]
        limit=config.budget/max(1,len(available))
        for t in available:
            choices=[o for o in opts if o['tissue']==t.name and o['cost']<=limit and feasible_design(design+[o],config)]
            if choices:design.append(max(choices,key=lambda o:o['depth']))
    elif policy=='greedy':
        while True:
            choices=[o for o in opts if feasible_design(design+[o],config)]
            if not choices:break
            current=evaluate(design,genes,config)['objective'];option=max(choices,key=lambda o:(evaluate(design+[o],genes,config)['objective']-current)/max(1,o['cost']))
            if evaluate(design+[option],genes,config)['objective']<=current+1e-12:break
            design.append(option)
    elif policy not in BASELINES:raise ValueError('Unknown tissue baseline.')
    return {**evaluate(design,genes,config),'status':'baseline','method':policy,'runtime':perf_counter()-start,'feasible':True}

def pareto(genes,tissues,expression,config):
    values=[evaluate(d,genes,config) for d in enumerate_designs(options(genes,tissues,expression,config),config)]
    return [v for v in values if not any(w['utility']>=v['utility'] and w['cost']<=v['cost'] and w['invasiveness']<=v['invasiveness'] and w['turnaround']<=v['turnaround'] and (w['utility']>v['utility'] or w['cost']<v['cost'] or w['invasiveness']<v['invasiveness'] or w['turnaround']<v['turnaround']) for w in values)]

def simulate_success(design_result,genes,seed=42,patients=100):
    rng=np.random.default_rng(seed);priors=np.array([g.prior for g in genes]);none=max(0,1-priors.sum());prob=np.append(priors,none);prob/=prob.sum();causes=rng.choice(len(genes)+1,patients,p=prob);detection=np.array([design_result['per_gene'][g.gene] for g in genes]+[0]);success=rng.random(patients)<detection[causes];diagnoses=int(success.sum());return {'realized_diagnoses':diagnoses,'realized_success_rate':diagnoses/patients,'cost_per_diagnosis':design_result['cost']*patients/diagnoses if diagnoses else None,'utility_per_dollar':design_result['utility']/design_result['cost'] if design_result['cost'] else 0}

def web_run(payload):
    """JSON adapter shared by command line and local research web service."""
    data=dict(payload.get('patient',payload))
    data.update(payload.get('config',{}))
    if 'candidate_genes' not in data:
        data['candidate_genes']=[{'gene':'GENE1','prior':.45},{'gene':'GENE2','prior':.3},{'gene':'GENE3','prior':.15}]
    genes,tissues,config=patient_from_json(data)
    expression=pd.DataFrame(payload['expression']) if 'expression' in payload else synthetic_expression(genes,tissues,config.seed)
    method=payload.get('method','exact')
    if method=='exact':result=optimize_exact(genes,tissues,expression,config)
    elif method=='milp':result=optimize_milp(genes,tissues,expression,config)
    elif method in BASELINES:result=baseline(genes,tissues,expression,config,method)
    else:raise ValueError('Unknown tissue optimization method.')
    result['expression_source']='USER-SUPPLIED' if 'expression' in payload else 'SIMULATED'
    result['limitations']='Experimental model only; no clinical validation; tissue observation independence assumed.'
    return result
