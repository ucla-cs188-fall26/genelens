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
