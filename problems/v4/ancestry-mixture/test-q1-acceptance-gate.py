import copy
import hashlib
import importlib.util
import json
import pathlib
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('gate',pathlib.Path(__file__).with_name('q1-acceptance-gate.py'))
gate=importlib.util.module_from_spec(spec)
import sys
sys.modules[spec.name]=gate
spec.loader.exec_module(gate)

class GateTests(unittest.TestCase):
    def fixture(self):
        hashes={key:'a'*64 for key in gate.FILES}
        samples=[f'PUBLIC{i}' for i in range(278)]
        protocol={'schema':'biolens-approved-native-source-protocol/1','approval':'source-qc-only-not-fit','config':copy.deepcopy(gate._protocol.PROPOSED)}
        receipt={'schema':'biolens-q1-root-acceptance/1','approvedFor':'caller-only-source-qc-not-fit',
                 'fileSha256':hashes,'publicSampleOrder':samples,'counts':{'markers':23770,'referenceSamples':2504,'publicSamples':278},
                 'protocolIdentitySha256':hashlib.sha256(json.dumps(protocol,sort_keys=True,separators=(',',':')).encode()).hexdigest()}
        semantic={'stage':'full23770','status':'passed','completeIndependentSemanticComparison':True,'sampleOrder':samples,
                  'derivedArraySha256':{key:hashes[key] for key in ('dosage','GP','PL','AD','GP-mask','PL-mask','AD-mask')},'markerOrderSha256':hashes['markerOrder']}
        artifact={'artifactVerificationPassed':True,'semanticReportSha256':hashes['semanticReport'],'targets':23770,'samples':278,'fitApproved':False}
        return receipt,protocol,semantic,artifact
    def test_pure_simulated_valid_document_does_not_issue_authority(self):
        self.assertTrue(gate.validate_document(*self.fixture()))
        with self.assertRaises(ValueError): gate.reverify(True)
    def test_missing_anchor_precedes_all_file_access(self):
        with patch.object(gate,'ROOT_ACCEPTANCE_SHA256',None),patch.object(pathlib.Path,'open',side_effect=AssertionError('file accessed')):
            with self.assertRaises(ValueError): gate.verify_root_acceptance()
    def test_tampered_pilot_rejected_and_boolean_counts(self):
        for target,key,value in ((2,'stage','pilot20'),(2,'status','rejected'),(3,'targets',True),
                                 (3,'semanticReportSha256','b'*64),(0,'approvedFor','fit')):
            values=list(self.fixture()); values[target][key]=value
            with self.assertRaises(ValueError): gate.validate_document(*values)

if __name__=='__main__': unittest.main()
