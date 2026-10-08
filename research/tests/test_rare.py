import numpy as np
import pandas as pd
import pytest
from biolens_research.rare import RareConfig,generate,simulate,static_milp,multiperiod_milp,forecast,calibrate,POLICIES

def cases():
    return pd.DataFrame({'review_hours':[2.,3.,2.],'clinical_value':[1.,2.,1.], 'group':['A','B','C'],'urgency_month':[-1,-1,-1]})

def test_static_exact_and_fairness():
    c=cases();r=static_milp(c,[.8,.9,.7],4)
    assert r['optimal'] and r['selected']==[1]
    r=static_milp(c,[.8,.9,.7],7,fairness_min_share=1/3)
    assert r['selected']==[0,1,2]
    assert not static_milp(c,[.8,.9,.7],1,urgency=[0])['feasible']

def test_joint_schedule_cooldown_limit_urgency():
    c=cases();c['available_in']=[1,0,0];c['max_remaining']=[1,1,1];c.loc[0,'urgency_month']=1
    r=multiperiod_milp(c,np.full((3,3),.8),4,cooldown=2,enforce_urgency=True)
    assert r['feasible'] and (0,1) in r['schedule']
    assert len({i for i,t in r['schedule']})==len(r['schedule'])
    assert all(sum(c.review_hours.iloc[i] for i,k in r['schedule'] if k==t)<=4 for t in range(3))

def test_reproducible_causal_and_calibration():
    d=generate(RareConfig(cases=40,months=12));e=generate(d.config)
    assert np.array_equal(d.true_probability,e.true_probability)
    assert np.all(np.diff(d.true_probability,axis=1)>=0)
    assert forecast(d,np.arange(4),0,3).shape==(4,3)
    a=forecast(d,np.arange(4),2,3);d.estimated_probability[:,3:]=0
    assert np.array_equal(a,forecast(d,np.arange(4),2,3))
    assert np.all(np.diff(calibrate([.1,.2,.3,.4],[0,1,0,1]).predict([.1,.2,.3,.4]))>=0)

@pytest.mark.parametrize('policy',POLICIES)
def test_simulation_budget_and_outcomes(policy):
    d=generate(RareConfig(cases=20,months=4,capacity=8,time_limit=2,planning_horizon=2))
    r=simulate(d,policy);assert (r['monthly'].hours<=8+1e-6).all()
    assert r['metrics']['realized_diagnoses']<=20
    if len(r['allocations']):
        for _,a in r['allocations'].groupby('case_id'):
            assert len(a)<=3 and (np.diff(a.month)>=3).all()

def test_invalid_parameters():
    with pytest.raises(ValueError):generate(RareConfig(cooldown=0))

def test_multiperiod_can_defer_discovery_case():
    c=cases().iloc[:2].copy();c['review_hours']=1.;c['clinical_value']=1.
    r=multiperiod_milp(c,np.array([[.5,.9],[.4,.4]]),1,cooldown=2,max_reviews=1)
    assert r['optimal'] and set(r['schedule'])=={(1,0),(0,1)}
    assert r['objective']==pytest.approx(1.3)
    assert static_milp(c,[.5,.4],1)['selected']==[0]

def test_overdue_urgency_enforced_now():
    c=cases().iloc[:1].copy();c['urgency_month']=1
    r=multiperiod_milp(c,np.array([[.1,.9]]),2,current_month=2,enforce_urgency=True)
    assert r['feasible'] and r['selected']==[0]

@pytest.mark.parametrize('policy,cohort,time_limit',[('static_milp',1000,.5),('multiperiod_milp',100,.05)])
def test_piped_json_bridge_does_not_alias_solver_streams(policy,cohort,time_limit):
    # A real piped subprocess catches the Windows native-capture deadlock;
    # invoking web_run directly does not exercise it.
    import json,os,subprocess,sys
    from pathlib import Path
    root=Path(__file__).resolve().parents[2]
    env=dict(os.environ,PYTHONPATH=str(root/'research'/'src'))
    payload={'config':{'cases':cohort,'months':2,'time_limit':time_limit,'planning_horizon':2},'policy':policy}
    process=subprocess.run([sys.executable,'-m','biolens_research.api','rare'],input=json.dumps(payload),text=True,capture_output=True,env=env,cwd=root,timeout=20)
    assert process.returncode==0,process.stderr
    result=json.loads(process.stdout)
    assert result['metrics']['solver_failures']==0
    assert result['metrics']['policy']==policy
