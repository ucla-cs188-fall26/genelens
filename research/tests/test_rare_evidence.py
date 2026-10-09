import itertools
import numpy as np
import pandas as pd
import pytest
from biolens_research.rare_evidence import conditional_opportunity,cumulative_forecast,MODEL_VERSION
from biolens_research.rare import RareConfig,RareData,simulate
from biolens_research.rare_models import multiperiod_milp

def test_negative_review_conditions_only_new_evidence():
    assert conditional_opportunity(.5,.5)==0
    assert conditional_opportunity(.75,.5)==pytest.approx(.5)
    assert conditional_opportunity(.3,.5)==0
    assert conditional_opportunity(1,1)==0
    assert np.array_equal(cumulative_forecast([[.5,.3,.75]],[.5]),[[0,0,.5]])
    with pytest.raises(ValueError):conditional_opportunity(float('nan'),0)

def cohort(probabilities,seed=0):
    values=np.array([probabilities],dtype=float)
    config=RareConfig(cases=1,months=len(probabilities),seed=seed,capacity=1,cooldown=1,max_reviews=len(probabilities),fixed_interval=1)
    cases=pd.DataFrame({'case_id':['one'],'review_hours':[1.],'clinical_value':[1.],'group':['A'],'initial_wait':[0],'urgency_month':[-1]})
    return RareData(cases,values,values.copy(),pd.DataFrame(),config)

def test_simulator_keeps_failed_review_failed_until_new_evidence_arrives():
    # Choose a known latent threshold in (.5,.9), independently of simulator code.
    seed=next(s for s in range(100) if .5<np.random.default_rng(s+100).random()<.9)
    result=simulate(cohort([.5,.5,.9],seed),'oldest')
    reviews=result['allocations']
    assert reviews.diagnosed.tolist()==[False,False,True]
    assert reviews.p_true.tolist()==pytest.approx([.5,0,.8])
    assert result['metrics']['model_version']==MODEL_VERSION
    unchanged=simulate(cohort([.5,.5,.5],seed),'oldest')
    assert unchanged['metrics']['realized_diagnoses']==0
    assert unchanged['monthly'].expected_diagnoses.tolist()==pytest.approx([.5,0,0])

def test_same_evidence_two_review_model_has_half_not_three_quarters_benefit():
    cases=cohort([.5,.5]).cases
    result=multiperiod_milp(cases,np.array([[.5,.5]]),1,cooldown=1,max_reviews=2,time_limit=2)
    assert result['optimal'] and result['objective']==pytest.approx(.5)
    # New evidence remains valuable; union of opportunities reaches .8, not .9.
    result=multiperiod_milp(cases,np.array([[.5,.8]]),1,cooldown=1,max_reviews=2,time_limit=2)
    assert result['optimal'] and result['objective']==pytest.approx(.8)

def test_multiperiod_matches_independent_schedule_enumeration():
    probabilities=np.array([[.2,.5,.8],[.4,.4,.6]])
    cases=pd.DataFrame({'review_hours':[1.,1.],'clinical_value':[2.,1.],'group':['A','B'],'urgency_month':[-1,-1]})
    scores=[]
    for schedule in itertools.product([-1,0,1],repeat=3):
        scores.append(sum(cases.clinical_value.iloc[i]*max([probabilities[i,t] for t,pick in enumerate(schedule) if pick==i]+[0]) for i in range(2)))
    result=multiperiod_milp(cases,probabilities,1,cooldown=1,max_reviews=3,time_limit=2)
    assert result['optimal'] and result['objective']==pytest.approx(max(scores))
