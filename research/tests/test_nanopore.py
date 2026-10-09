import json
import numpy as np
import pytest
from biolens_research.nanopore import (Config,Hypothesis,Genome,Molecule,BayesianSV,
    SV_TYPES,POLICIES,entropy,crossing_probability,expected_information_gain,simulate,web_run)


def test_all_genome_transformations_and_error():
    rng=np.random.default_rng(3); genome=Genome(100,rng)
    expected={"reference":100,"deletion":90,"insertion":110,"inversion":100,"duplication":110,"translocation":100}
    for kind in SV_TYPES:
        h=Hypothesis(kind,20,30)
        assert len(genome.haplotype(h))==expected[kind]
        assert len(genome.sequence_read(h,5,80,-1,rng,error=.1))==80
    h=Hypothesis("reference",0,0)
    assert genome.sequence_read(h,0,100,1,rng,error=0)==genome.reference
    assert all(a!=b for a,b in zip(genome.reference,genome.sequence_read(h,0,100,1,rng,error=1)))

def test_web_sampling_and_policy_time_observations():
    result=web_run({'config':{'duration':120,'pores':16,'seed':12},'policy':'random'})
    assert result['synthetic_reference']['sequence_available'] is False
    for name, sample in result['sampling'].items():
        assert sample['returned']==len(result[name])
        assert sample['partial']==(sample['total']>sample['returned'])
        assert sample['returned']<=500
    assert result['reads']
    for read in result['reads']:
        decision=read['decision']
        assert decision['decision_time']<=read['time']
        assert {'source','variant_allele','length','evidence','correct_posterior'}.isdisjoint(decision)
        assert sum(decision['posterior'])==pytest.approx(1)


def test_orientation_and_conditional_length():
    c=Config()
    assert crossing_probability(1000,1,1500,c)==1
    assert crossing_probability(1000,-1,1500,c)==0
    assert crossing_probability(2000,-1,1000,c)>0
    assert crossing_probability(1000,1,50000,c)<crossing_probability(1000,1,5000,c)


def test_exact_expected_entropy_and_bayes_convergence():
    hs=[Hypothesis("reference",0,0),Hypothesis("deletion",50000,60000)]
    model=BayesianSV(hs,.08)
    assert 0<model.information(50000)<entropy(model.posterior)
    m=Molecule(49000,1,2000,1,True,49000)
    assert expected_information_gain(m,model,Config())>0
    for _ in range(8):model.update(50000,1)
    assert model.posterior[1]>.999
    assert model.information(50000)<.001


@pytest.mark.parametrize("policy",POLICIES)
def test_policies_reproducible_and_duration(policy):
    c=Config(duration=20,pores=2,genome_size=30000)
    hs=[Hypothesis("reference",0,0),Hypothesis("deletion",15000,16000)]
    metrics,trace,reads,_=simulate(c,hs,policy=policy)
    again=simulate(c,hs,policy=policy)
    assert metrics["bases_sequenced"]==again[0]["bases_sequenced"]
    assert trace.time.max()<=c.duration
    assert metrics["bases_sequenced"]<=c.duration*c.pores*c.speed
    assert all(trace.filter(like="posterior_").sum(axis=1).round(10)==1)
    assert (reads.bases<=reads.length).all()


def test_rare_alleles_less_informative_and_web_json():
    ref=Hypothesis("reference",0,0)
    assert BayesianSV([ref,Hypothesis("deletion",10000,12000,allele_fraction=.1)],.08).information(10000)<BayesianSV([ref,Hypothesis("deletion",10000,12000)],.08).information(10000)
    json.dumps(web_run({"config":{"duration":5}}),allow_nan=False)


def test_candidate_locations_distinguishable():
    model=BayesianSV([Hypothesis("deletion",10000,12000),Hypothesis("deletion",20000,22000)],.05)
    for _ in range(4): model.update(10000,1)
    assert model.posterior[0]>.99

def test_deadline_during_rejection_recovery_does_not_sequence_bases():
    hypotheses=[Hypothesis('reference',0,0),Hypothesis('deletion',10000,12000)]
    config=Config(duration=2.1,pores=1,prefix=800,speed=450,mapping_delay=0,decision_delay=0,recovery=1,accept_probability=0)
    rejected=simulate(config,hypotheses,policy='random')
    assert rejected[0]['bases_sequenced']==800
    assert rejected[0]['irrelevant_fraction']==1
    assert rejected[2].empty
    accepted=simulate(config,hypotheses,policy='sequence_all')
    assert accepted[0]['bases_sequenced']==945

def test_physical_coverage_counts_every_junction_crossing():
    hypotheses=[Hypothesis('reference',0,0),Hypothesis('deletion',15000,16000)]
    config=Config(duration=60,pores=2,genome_size=30000)
    metrics,_,reads,coverage=simulate(config,hypotheses,policy='sequence_all')
    expected={breakpoint:sum(0<(breakpoint-row.start)*row.strand<=row.bases for row in reads.itertuples()) for breakpoint in [15000,16000]}
    assert expected==dict(zip(coverage.breakpoint,coverage.completed_reads))
    assert (coverage.reads>=coverage.completed_reads).all()
    assert sum(expected.values())>metrics['informative_reads']

@pytest.mark.parametrize('duration',[.5,2.1])
def test_partial_segments_count_physical_junctions_without_evidence(duration):
    config=Config(duration=duration,pores=1,genome_size=30000,prefix=800,speed=450,mapping_delay=0,decision_delay=0,recovery=1,accept_probability=0)
    rng=np.random.default_rng(config.seed)
    rng.lognormal(np.log(config.read_median),config.read_sigma)
    start=int(rng.integers(config.genome_size));strand=int(rng.choice([-1,1]))
    a,b=sorted([start+strand*100,start+strand*200])
    metrics,trace,reads,coverage=simulate(config,[Hypothesis('reference',0,0),Hypothesis('deletion',a,b)],policy='random')
    assert list(coverage.reads)==[1,1]
    assert list(coverage.completed_reads)==[0,0]
    assert metrics['informative_reads']==0 and trace.empty and reads.empty
