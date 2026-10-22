"""Pure diagnostic emitter controls; no model, data, subprocess or network."""
import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from types import SimpleNamespace
from contextlib import ExitStack


def load():
 spec=importlib.util.spec_from_file_location('classifier_stage_diagnostic',Path(__file__).with_name('classifier_stage_diagnostic.py'))
 module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module


def wrapper_fixture(stage=None,fail_load=False):
 # Pure mechanical forwarding fixture: no numeric/scientific prediction occurs.
 spec=importlib.util.spec_from_file_location('predict_classifier_stage_test',Path(__file__).with_name('predict-classifier.py'))
 predictor=importlib.util.module_from_spec(spec);spec.loader.exec_module(predictor)
 identity={'validationSha256':'validation','paritySha256':'parity','artifactSha256':'artifact'}
 validation={'artifactSha256':'artifact','goldArtifactSha256':'gold','identityReportSha256':'identity'}
 parity={'numericRuntimeParityVerified':True,'candidateValidationSha256':'validation','candidateArtifactSha256':'artifact','goldArtifactSha256':'gold','identityReportSha256':'identity','outcomes':[{'fraction':fraction,'passed':True,'samples':752} for fraction in [0,.1,.25]],'tolerances':{'atol':1e-10,'rtol':1e-8}}
 documents={'model-manifest.json':({'model':identity},'manifest'),'validation.json':(validation,'validation'),'numeric-parity.json':(parity,'parity')}
 class File:
  def __init__(self,name):self.name=name
  def read_text(self):return 'controlled-marker\n'
 class Directory:
  def __truediv__(self,name):return File(name)
 arrays=object();result={'mechanical':'unchanged return identity'};calls=[];dosages=[0,1,2]
 def original_load(artifact,report):
  calls.append(('load',artifact,report))
  if fail_load:raise RuntimeError('controlled array load failure')
  return arrays
 def original_raw(value,values):
  calls.append(('raw',value,values));return result
 numeric=SimpleNamespace(load_numeric_model=original_load,raw_numeric_prediction=original_raw)
 def predict(artifact,report,supplied,assembly,markers):
  calls.append(('predict',artifact,report,supplied,assembly,markers))
  return numeric.raw_numeric_prediction(numeric.load_numeric_model(artifact,report),[supplied])
 numeric.predict=predict
 with ExitStack() as stack:
  stack.enter_context(patch.object(predictor,'read_json',side_effect=lambda path,*_:documents[path.name]))
  stack.enter_context(patch.object(predictor.importlib.util,'spec_from_file_location',return_value=SimpleNamespace(loader=SimpleNamespace(exec_module=lambda _:None))))
  stack.enter_context(patch.object(predictor.importlib.util,'module_from_spec',return_value=numeric))
  actual=predictor.infer(Directory(),{'model':identity,'dosages':dosages},stage=stage)
 return actual,result,calls,numeric,original_load,original_raw,arrays,dosages


class Tests(unittest.TestCase):
 def test_default_disabled_emitter_never_reads_clock_or_writes(self):
  def forbidden(*args):raise AssertionError('Disabled diagnostics performed work')
  emit=load().create_stage_diagnostic(False,sink=forbidden,clock=forbidden)
  emit('startup');emit('stdin-begin')

 def test_whitelisted_monotonic_stage_records_have_no_payload_and_are_bounded(self):
  writes=[];ticks=iter([1000000000,1000000000,1002000000,1003000000])
  emit=load().create_stage_diagnostic(True,sink=writes.append,clock=lambda:next(ticks))
  emit('startup');emit('stdin-begin');emit('stdin-end')
  records=[json.loads(line.removeprefix('BIOLENS_CLASSIFIER_STAGE ')) for line in writes]
  self.assertEqual(records,[{'stage':'startup','elapsedMs':0},{'stage':'stdin-begin','elapsedMs':2},{'stage':'stdin-end','elapsedMs':3}])
  self.assertTrue(all(set(record)=={'stage','elapsedMs'} for record in records));self.assertTrue(all(len(line)<=256 for line in writes))
  emit('unknown-private-stage');self.assertEqual(len(writes),3)

 def test_diagnostic_sink_failure_cannot_change_scientific_control_flow(self):
  def broken(_):raise OSError('controlled stderr failure')
  emit=load().create_stage_diagnostic(True,sink=broken,clock=lambda:1000000000)
  emit('startup');emit('stdin-begin')

 def test_actual_numeric_wrappers_forward_exact_arguments_and_return_identity_only_when_opted_in(self):
  plain=wrapper_fixture()
  self.assertIs(plain[0],plain[1]);self.assertIs(plain[3].load_numeric_model,plain[4]);self.assertIs(plain[3].raw_numeric_prediction,plain[5])
  stages=[];actual,result,calls,numeric,original_load,original_raw,arrays,dosages=wrapper_fixture(stages.append)
  self.assertIs(actual,result);self.assertEqual(stages,['import-numeric-begin','import-numeric-end','evidence-begin','evidence-end','array-load-begin','array-load-end','predict-begin','predict-end'])
  self.assertEqual(calls[0][0],'predict');self.assertIs(calls[0][3],dosages);self.assertEqual(calls[0][4:],[ 'GRCh37',['controlled-marker'] ])
  self.assertEqual(calls[1][1].name,'classifier.npz');self.assertTrue(calls[1][2]['numericRuntimeParityVerified']);self.assertIs(calls[2][1],arrays);self.assertIs(calls[2][2][0],dosages)
  self.assertIsNot(numeric.load_numeric_model,original_load);self.assertIsNot(numeric.raw_numeric_prediction,original_raw)

 def test_failed_wrapped_operation_propagates_original_error_without_inventing_end_stage(self):
  stages=[]
  with self.assertRaisesRegex(RuntimeError,'controlled array load failure'):wrapper_fixture(stages.append,fail_load=True)
  self.assertEqual(stages,['import-numeric-begin','import-numeric-end','evidence-begin','evidence-end','array-load-begin'])


if __name__=='__main__':unittest.main()
