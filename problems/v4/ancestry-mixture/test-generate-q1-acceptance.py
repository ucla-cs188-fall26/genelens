"""Synthetic metadata only; no actual datasets, genotype parsing or authority."""
import contextlib
import copy
import hashlib
import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('author_fixture',pathlib.Path(__file__).with_name('generate-q1-acceptance.py'))
author=importlib.util.module_from_spec(spec);spec.loader.exec_module(author)

class AuthorTests(unittest.TestCase):
 def fixture(self,root):
  files={key:root/key for key in author.gate.FILES}
  for path in files.values(): path.write_bytes(b'SIMULATED')
  hashes={key:'a'*64 for key in files}
  hashes.update(author.REFERENCE_SHA,semanticReport=author.SEMANTIC_SHA,independentArtifactReceipt=author.ARTIFACT_SHA)
  samples=[f'SIMULATED-PUBLIC-{index}' for index in range(278)]
  arrays={key:hashes[key] for key in ('dosage','GP','PL','AD','GP-mask','PL-mask','AD-mask')}
  protocol={'schema':'biolens-approved-native-source-protocol/1','approval':'source-qc-only-not-fit','config':copy.deepcopy(author.gate._protocol.PROPOSED)}
  semantic={'stage':'full23770','status':'passed','completeIndependentSemanticComparison':True,'sampleOrder':samples,
   'derivedArraySha256':arrays,'markerOrderSha256':hashes['markerOrder'],'sourcePins':{'extractionReportSha256':hashes['extractionReport']}}
  artifact={'artifactVerificationPassed':True,'semanticReportSha256':author.SEMANTIC_SHA,'targets':23770,'samples':278,'fitApproved':False}
  metadata={files['approvedProtocol']:protocol,files['semanticReport']:semantic,files['independentArtifactReceipt']:artifact,
   files['extractionReport']:{'sampleOrder':samples,'arraySha256':arrays}}
  stack=contextlib.ExitStack()
  stack.enter_context(patch.object(author.gate,'ROOT_ACCEPTANCE_SHA256',None))
  stack.enter_context(patch.object(author.gate,'ARCHIVE',root))
  stack.enter_context(patch.object(author.gate,'ACCEPTANCE',root/'acceptance.json'))
  stack.enter_context(patch.object(author.gate,'FILES',files))
  stack.enter_context(patch.object(author.gate,'PROTOCOL',files['approvedProtocol']))
  stack.enter_context(patch.object(author.gate,'digest',side_effect=lambda path:hashes[next(key for key,value in files.items() if value==path)]))
  stack.enter_context(patch.object(author.gate,'bounded_json',side_effect=lambda path,*args:metadata[path]))
  return stack,hashes,protocol

 def test_synthetic_metadata_write_does_not_anchor_or_start_q1(self):
  with tempfile.TemporaryDirectory() as directory:
   root=pathlib.Path(directory)
   stack,_,_=self.fixture(root)
   with stack:
    result=author.run()
    self.assertFalse(result['gateAnchored']);self.assertFalse(result['q1Started']);self.assertFalse(result['fitApproved'])
    self.assertIsNone(author.gate.ROOT_ACCEPTANCE_SHA256)
    self.assertEqual(result['sha256'],hashlib.sha256((root/'acceptance.json').read_bytes()).hexdigest())
    with self.assertRaises(ValueError): author.run()

 def test_changed_reference_or_proposed_protocol_rejects_before_output(self):
  for invalid in ('reference','protocol'):
   with tempfile.TemporaryDirectory() as directory:
    root=pathlib.Path(directory)
    stack,hashes,protocol=self.fixture(root)
    with stack:
     if invalid=='reference': hashes['referenceDosage']='b'*64
     else: protocol['approval']='PROPOSED'
     with self.assertRaises(ValueError): author.run()
     self.assertFalse((root/'acceptance.json').exists())

if __name__=='__main__': unittest.main()
