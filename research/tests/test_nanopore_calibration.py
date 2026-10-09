import json
import numpy as np
import pytest
from biolens_research.nanopore import Config,Hypothesis,simulate
from biolens_research.nanopore_calibration import proper_scores,normalized_prior,reliability,score_summary,run

def test_proper_scores_against_analytic_values_and_infinite_loss():
    assert proper_scores([.25,.75],1)==pytest.approx({'brier':.125,'log_loss':-np.log(.75)})
    assert proper_scores([0,1],1)=={'brier':0,'log_loss':0}
    assert np.isinf(proper_scores([0,1],0)['log_loss'])
    for bad in [[np.nan,1],[-1,2],[.1,.2]]:
        with pytest.raises(ValueError):proper_scores(bad,0)
    for bad in [[0,1],[-1,2],[np.inf,1],[np.nan,1]]:
        with pytest.raises(ValueError):normalized_prior(bad,2)

def test_reliability_keeps_empty_bins_and_counts_one_outcome_per_run_per_target():
    rows=[{'posterior':[.25,.75],'truth':1},{'posterior':[.25,.75],'truth':0}]
    bins=reliability(rows,4,2)
    for target in ['top_label','0','1']:
        selected=[b for b in bins if b['target']==target]
        assert sum(b['count'] for b in selected)==2
        for b in selected:
            if not b['count']:assert b['observed_frequency'] is None and b['wilson95_low'] is None
            else:assert b['observed_frequency']==.5 and b['wilson95_low']<.5<b['wilson95_high']
    assert score_summary([1],np.random.default_rng(1))['ci_low'] is None
    score=score_summary([1,np.inf],np.random.default_rng(1))
    assert score['infinite_count']==1 and np.isinf(score['mean']) and score['ci_high'] is None

def test_fixed_deadline_no_read_runs_use_prior_and_preserve_seeded_truth_and_artifacts(tmp_path):
    config={'seed':7,'replicates':8,'bootstrap':100,'bins':4,'figures':False,
        'simulation':{'duration':.00001,'pores':1},
        'hypotheses':[{'kind':'reference','start':0,'end':0,'prior':.7},{'kind':'deletion','start':100,'end':200,'prior':.3}],
        'conditions':[{'name':'matched'},{'name':'prior_shift','truth_prior':[.1,.9]},{'name':'channel_shift','observation_error':.4}]}
    previous=tmp_path/'nanopore_benchmarks.csv';previous.write_text('old artifact')
    a=run(tmp_path,config);b=run(tmp_path/'repeat',config)
    assert previous.read_text()=='old artifact'
    assert a['runs'].equals(b['runs']) and a['scores'].equals(b['scores'])
    assert len(a['runs'])==8*7*3
    assert (a['runs'].completed_reads==0).all()
    assert all(json.loads(p)==pytest.approx([.7,.3]) for p in a['runs'].posterior)
    assert [c['regime'] for c in a['manifest']['conditions']]==['matched','mismatched','mismatched']
    for _,group in a['runs'].groupby('condition'):
        pairs=[g[['truth','seed']].reset_index(drop=True) for _,g in group.groupby('policy')]
        assert all(pair.equals(pairs[0]) for pair in pairs)
    assert all(len(value)==64 for value in a['manifest']['source_sha256'].values())

def test_channel_default_preserves_existing_simulation_and_invalid_mismatch_rejects():
    config=Config(genome_size=2000,read_median=3000,prefix=100,duration=60,pores=1,seed=4)
    hypotheses=[Hypothesis('reference',0,0),Hypothesis('deletion',700,1300)]
    original=simulate(config,hypotheses)
    explicit=simulate(config,hypotheses,observation_error=config.error)
    assert original[0]['informative_reads']>0
    for field in ['correct_posterior','bases_sequenced','informative_reads']:
        assert original[0][field]==explicit[0][field]
    assert original[1].equals(explicit[1])
    assert original[2]['evidence'].equals(explicit[2]['evidence'])
    mismatched=simulate(config,hypotheses,observation_error=.8)
    assert mismatched[0]['informative_reads']>0
    assert config.error==.08  # The inference/policy channel was not changed.
    assert not original[2]['evidence'].equals(mismatched[2]['evidence'])
    assert not original[1].equals(mismatched[1])
    for invalid in [-.1,1,np.nan,np.inf]:
        with pytest.raises(ValueError):simulate(config,hypotheses,observation_error=invalid)

def test_figure_outputs_separate_conditions_and_targets_without_inventing_empty_bin_accuracy(tmp_path):
    from biolens_research.nanopore_calibration import plot_calibration
    import pandas as pd
    rows=[{'posterior':[.25,.75],'truth':1}]
    bins=pd.DataFrame([{'condition':'demo','policy':'sequence_all',**row} for row in reliability(rows,3,2)])
    scores=pd.DataFrame([{'condition':'demo','policy':'sequence_all','score':name,**score_summary([value],np.random.default_rng(1))} for name,value in [('brier',.125),('log_loss',float('inf'))]])
    outputs=plot_calibration(tmp_path,bins,scores,[{'name':'demo','regime':'mismatched'}],['sequence_all'],2)
    assert len(outputs)==4
    assert all((tmp_path/name).read_bytes().startswith(b'\x89PNG') for name in outputs)
    assert bins.loc[bins['count']==0,'observed_frequency'].isna().all()
