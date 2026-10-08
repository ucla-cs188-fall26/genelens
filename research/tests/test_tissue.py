from dataclasses import replace
import numpy as np
import pandas as pd
import pytest
from biolens_research.tissue import *

@pytest.fixture
def case():
    genes=[Gene('A',.6,min_reads=5),Gene('B',.3,min_reads=5,abnormality='expression')]
    return genes,DEFAULT_TISSUES,synthetic_expression(genes),TissueConfig()

@pytest.mark.parametrize('model',['poisson','negative_binomial','sigmoid'])
def test_detection(case,model):
    genes,_,_,config=case;config=replace(config,detection_model=model)
    values=[detection_probability(genes[0],4,d,config) for d in (0,30,100,500)]
    assert values[0]==0 and all(0<=p<=1 for p in values)
    assert values==sorted(values)
    assert detection_probability(genes[0],4,100,replace(config,robustness_sigma=2),.5)<=values[2]

def test_union_and_constraints(case):
    genes,tissues,expression,config=case
    opts=options(genes,tissues,expression,config)
    a,b=opts[0],next(o for o in opts if o['tissue']=='fibroblast')
    result=evaluate([a,b],genes,config)
    assert result['per_gene']['A']==pytest.approx(1-(1-a['probabilities'][0])*(1-b['probabilities'][0]))
    assert not feasible_design([a,a],config)
    assert not feasible_design([a],replace(config,budget=0))

def test_exact_milp_bound(case):
    genes,tissues,expression,config=case
    exact=optimize_exact(*case);milp=optimize_milp(*case)
    assert exact['optimal'] and milp['optimal']
    assert milp['utility']<=exact['utility']+1e-8
    assert exact['utility']-milp['utility']<=milp['utility_error_bound']+1e-7
    assert milp['approximate_objective']<=milp['utility']+1e-8

@pytest.mark.parametrize('policy',BASELINES)
def test_baselines_feasible(case,policy):
    result=baseline(*case,policy)
    assert result['cost']<=case[-1].budget and result['invasiveness']<=case[-1].max_invasiveness
    assert len({s['tissue'] for s in result['selected']})==result['tissues']

def test_pareto(case):
    frontier=pareto(*case)
    assert frontier
    for a in frontier:
        assert not any(b['utility']>=a['utility'] and b['cost']<=a['cost'] and b['invasiveness']<=a['invasiveness'] and b['turnaround']<=a['turnaround'] and (b['utility']>a['utility'] or b['cost']<a['cost'] or b['invasiveness']<a['invasiveness'] or b['turnaround']<a['turnaround']) for b in frontier)

def test_import_patient_validation(tmp_path):
    path=tmp_path/'expression.csv';pd.DataFrame({'gene':['A'],'tissue':['blood'],'median_TPM':[3]}).to_csv(path,index=False)
    assert import_expression(path).expression_variability.iloc[0]==0
    genes,tissues,config=patient_from_json({'candidate_genes':[{'gene':'A','prior':.5}],'budget':800})
    assert config.budget==800 and genes[0].abnormality=='splicing'
    with pytest.raises(ValueError):patient_from_json({'candidate_genes':[{'gene':'A','prior':2}]})

def test_empty_available_and_simulation(case):
    genes,tissues,expression,config=case
    result=optimize_exact(genes,[replace(t,feasible=False) for t in tissues],expression,config)
    assert result['utility']==0 and result['selected']==[]
    assert simulate_success(result,genes)['realized_diagnoses']==0

def test_gct_subset(tmp_path):
    path=tmp_path/'subset.gct'
    path.write_text('#1.2\n1\t2\nName\tDescription\tWhole Blood\tMuscle - Skeletal\nENSG1.4\tA\t3.5\t8\n')
    result=import_gtex_gct(path,{'Whole Blood':'blood','Muscle - Skeletal':'muscle'})
    assert list(result.tissue)==['blood','muscle']
    assert list(result.median_TPM)==[3.5,8]
    assert result.source.str.contains('variability not supplied').all()

def test_adapter(case):
    result=web_run({'candidate_genes':[{'gene':'A','prior':.5}],'config':{'budget':500},'method':'milp'})
    assert result['feasible'] and result['expression_source']=='SIMULATED'
    assert set(result['per_gene'])=={'A'}
