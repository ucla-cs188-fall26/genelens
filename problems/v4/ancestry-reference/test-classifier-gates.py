"""Pure metadata/acceptance fixtures only; no NumPy imports or training."""
import importlib.util
import pathlib
import unittest
import copy
spec=importlib.util.spec_from_file_location('classifier_gates',pathlib.Path(__file__).with_name('validate-classifier.py'))
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
predictor_spec=importlib.util.spec_from_file_location('numeric_predictor',pathlib.Path(__file__).with_name('numeric-predictor.py'))
predictor=importlib.util.module_from_spec(predictor_spec)
predictor_spec.loader.exec_module(predictor)


class Gates(unittest.TestCase):
    def test_total_missingness_boundary_and_negative_qc(self):
        total=23770
        for existing in (0,100,2377):
            additional=module.additional_missing_count(total,existing,.1)
            self.assertEqual(existing+additional,2377)
            self.assertGreaterEqual((total-existing-additional)/total,.9)
        self.assertLess((total-module.additional_missing_count(total,0,.25))/total,.9)
    def test_assigned_class_confidence_not_unrelated_maximum(self):
        self.assertEqual(predictor.assigned_confidence([.9,.1],1),.1)
    def test_prediction_unknown_before_any_numeric_model_load(self):
        self.assertEqual(predictor.predict('does-not-exist',{},[], 'hg19',[])['classification'],'UNKNOWN')
        declared={'validated':True,'numericRuntimeParityVerified':True}
        for assembly,markers,dosages in [('hg38',[],[]),('hg19',[],[]),('hg19',None,None)]:
            self.assertEqual(predictor.predict('does-not-exist',declared,dosages,assembly,markers)['classification'],'UNKNOWN')
    def test_explicit_criteria_all_dropout_results_required(self):
        criteria={'minBalancedAccuracy':.9,'maxBrierScore':.2,'minConfidentCoverage':.9}
        metrics=[{'markerDropoutFraction':fraction,'qcRejectedFraction':1 if fraction==.25 else 0,'holdoutSamples':752,'logLoss':.1,'balancedAccuracy':.95,'brierScore':.1,'confidentCoverage':0 if fraction==.25 else .95} for fraction in (0,.1,.25)]
        train,holdout=list(range(1752)),list(range(1752,2504))
        self.assertTrue(module.validation_gate(metrics,criteria,train,holdout))
        self.assertFalse(module.validation_gate(metrics,None,train,holdout))
        self.assertFalse(module.validation_gate([],criteria,train,holdout))
        self.assertFalse(module.validation_gate(metrics,criteria))
        metrics[-1]['balancedAccuracy']=.89
        self.assertTrue(module.validation_gate(metrics,criteria,train,holdout))
        for index in (0,1):
            bad=copy.deepcopy(metrics);bad[index]['balancedAccuracy']=.89
            self.assertFalse(module.validation_gate(bad,criteria,train,holdout))
        bad=copy.deepcopy(metrics);bad[-1]['qcRejectedFraction']=.99
        self.assertFalse(module.validation_gate(bad,criteria,train,holdout))
        bad=copy.deepcopy(metrics);bad[-1]['balancedAccuracy']=float('nan')
        self.assertFalse(module.validation_gate(bad,criteria,train,holdout))

    def test_positive_identity_and_malformed_proofs(self):
        ids=[f'sample-{row}' for row in range(2504)]
        sites=[f'{chrom}:{index+1}:A:G' for chrom in ('1','22') for index in range(32)]
        fresh={'upstreamCommit':module.inspector.COMMIT,'artifacts':{'matrix':{'sha256':'observed'}}}
        url='https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/source'
        report={'schema':'biolens-reference-fingerprint-check/1','identityScope':module.IDENTITY_SCOPE,'identityUnverified':False,'reference':fresh,'markers':sites,'ranges':[{'url':url,'start':0,'end':9,'sha256':'a'*64}],'validators':{url:['etag',None,10]},'headers':{chrom:{'samples':ids,'sha256':'b'*64} for chrom in ('1','22')},'comparison':{'allRowsExactUniqueOrdered':True,'fingerprintRows':[{'matrixRow':row,'declaredSample':sample,'matchedSamples':[sample],'status':'exact-ordered-match'} for row,sample in enumerate(ids)]}}
        report['availabilityPolicy']='biolens-official-marker-availability/2-64'
        report['slotSelections']=[{'plannedRow':row,'plannedMarker':marker,'selectedRow':row,'selectedMarker':marker,'candidates':[{'row':row,'marker':marker,'selected':True,'officialColumnSha256':'c'*64}]} for row,marker in enumerate(sites)]
        module.require_identity(report,fresh,ids,sites)
        mutations=[lambda x:x['markers'].reverse(),lambda x:x['comparison'].update(allRowsExactUniqueOrdered=False),lambda x:x['validators'].clear(),lambda x:x['ranges'][0].update(end=10),lambda x:x['headers']['1']['samples'].__setitem__(1,ids[0]),lambda x:x['comparison']['fingerprintRows'][0].update(status='collision')]
        for mutate in mutations:
            bad=copy.deepcopy(report);mutate(bad)
            with self.assertRaises(ValueError):module.require_identity(bad,fresh,ids,sites)

    def test_bad_metrics_partitions_and_partial_criteria(self):
        criteria={'minBalancedAccuracy':.9,'maxBrierScore':.2,'minConfidentCoverage':.9}
        train,holdout=list(range(1752)),list(range(1752,2504))
        metrics=[{'markerDropoutFraction':fraction,'qcRejectedFraction':1 if fraction==.25 else 0,'holdoutSamples':752,'logLoss':.1,'balancedAccuracy':.95,'brierScore':.1,'confidentCoverage':0 if fraction==.25 else .95} for fraction in (0,.1,.25)]
        for mutate in (lambda x:x[1].update(markerDropoutFraction=0),lambda x:x[0].pop('logLoss'),lambda x:x[2].update(logLoss=float('nan')),lambda x:x[0].update(holdoutSamples=0)):
            bad=copy.deepcopy(metrics);mutate(bad);self.assertFalse(module.validation_gate(bad,criteria,train,holdout))
        self.assertFalse(module.validation_gate(metrics,{'minBalancedAccuracy':.9},train,holdout))
        self.assertFalse(module.validation_gate(metrics,criteria,train+[0],holdout))
        metrics[-1]['balancedAccuracy']=float('nan')
        self.assertFalse(module.validation_gate(metrics,criteria,train,holdout))

    def test_unverified_or_changed_artifacts_rejected(self):
        ids=[f'sample-{row}' for row in range(2504)]
        fresh={'upstreamCommit':module.inspector.COMMIT,'artifacts':{'matrix':{'sha256':'old'}}}
        report={'schema':'biolens-reference-fingerprint-check/1','identityUnverified':True,'identityScope':module.IDENTITY_SCOPE,'reference':fresh}
        with self.assertRaises(ValueError):module.require_identity(report,fresh,ids)
        report['identityUnverified']=False
        changed={'upstreamCommit':module.inspector.COMMIT,'artifacts':{'matrix':{'sha256':'new'}}}
        with self.assertRaisesRegex(ValueError,'hash/provenance'):module.require_identity(report,changed,ids)


if __name__=='__main__':unittest.main()
