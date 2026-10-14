"""Pure source-stage checks; no public data, NumPy, DLL or network access."""
import importlib.util
import pathlib
import tempfile
import unittest
import contextlib
import io
import json
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('full',pathlib.Path(__file__).with_name('sgdp-independent-full.py'))
full = importlib.util.module_from_spec(spec)
spec.loader.exec_module(full)


class FullTests(unittest.TestCase):
 def test_budget_and_hashed_stream(self):
  with tempfile.TemporaryDirectory() as directory:
   budget = full.OutputBudget(100)
   journal = full.Journal(pathlib.Path(directory)/'rows.jsonl',budget)
   journal.append({'row':0}); journal.append({'row':1})
   result = journal.close()
   raw = (pathlib.Path(directory)/'rows.jsonl').read_bytes()
   self.assertEqual(result['records'],2)
   self.assertEqual(result['sha256'],full.hashlib.sha256(raw).hexdigest())
   self.assertEqual(result['bytes'],len(raw))
   with self.assertRaises(ValueError): budget.reserve(100)

 def test_exact_all_targets(self):
  targets = full.full_targets([f'1:{row+1}:A:C' for row in range(23770)])
  self.assertEqual(targets[-1]['row'],23769)
  for invalid in (['1:1:A:C'],['1:1:A:C']*23770):
   with self.assertRaises(ValueError): full.full_targets(invalid)

 def test_counts_literal_and_complete(self):
  target = {'row':0,'marker':'1:1:A:C'}
  def comparison():
   return {**target,'GTcomparison':{'exactCount':278,'documentedFirstPhaseNormalizationCount':0,'mismatchCount':0,'dosageMismatchCount':0},'fields':{tag:{'counts':{'comparedCells':278*width}} for tag,width in (('GP',3),('PL',3),('AD',2))}}
  totals = full.ComparisonTotals(); totals.add(comparison(),target)
  self.assertTrue(totals.clean())
  with self.assertRaises(ValueError): totals.add(comparison(),target)
  for invalid in (-1,True,277.0):
   value = comparison(); value['GTcomparison']['exactCount'] = invalid
   with self.assertRaises(ValueError): full.ComparisonTotals().add(value,target)
  value = comparison(); value['fields']['PL']['counts']['integer-value'] = -1
  with self.assertRaises(ValueError): full.ComparisonTotals().add(value,target)

 def test_failure_reserve_cannot_be_used_by_science(self):
  budget = full.OutputBudget(100,reserve=30)
  budget.reserve(70)
  with self.assertRaises(ValueError): budget.reserve(1)
  budget.finalizing = True; budget.reserve(30)
  with self.assertRaises(ValueError): budget.reserve(1)

 def test_short_writes_are_rejected(self):
  class ShortWriter:
   def __enter__(self): return self
   def __exit__(self,*args): pass
   def write(self,raw): return len(raw)-1
  with patch('builtins.open',return_value=ShortWriter()):
   with self.assertRaisesRegex(OSError,'Short evidence write'): full.OutputBudget().binary(pathlib.Path('unused'),b'ab')
  with tempfile.TemporaryDirectory() as directory:
   journal = full.Journal(pathlib.Path(directory)/'x',full.OutputBudget())
   real = journal.output
   journal.output = ShortWriter()
   try:
    with self.assertRaisesRegex(OSError,'Short journal write'): journal.append({'row':1})
    self.assertEqual(journal.records,0)
   finally: real.close()

 def test_boolean_row_cannot_alias_zero(self):
  target = {'row':0,'marker':'1:1:A:C'}
  with self.assertRaisesRegex(ValueError,'row-marker'): full.ComparisonTotals().add({'row':False,'marker':'1:1:A:C'},target)

 def test_original_census_exact_markers_counts_and_footer(self):
  targets = full.full_targets([f'1:{row+1}:A:C' for row in range(23770)])
  report = {'schema':'biolens-sgdp-fixed-extraction-report/1','state':'complete-fixed-extraction','allFixedSiteStatusesResolved':True,'sampleOrder':['public'],'statuses':[{'marker':target['marker'],'status':'present'} for target in targets],'statusCounts':{'present':23770}}
  footer = {'kind':'footer','statusCount':23770}
  self.assertEqual(full.validate_original_census(report,targets,['public'],footer)['present'],23770)
  report['statuses'][0]['status'] = 'unresolved'
  with self.assertRaises(ValueError): full.validate_original_census(report,targets,['public'],footer)
  report['statuses'][0]['status'] = 'present'; report['statusCounts']['present'] = True
  with self.assertRaises(ValueError): full.validate_original_census(report,targets,['public'],footer)
  report['statusCounts']['present'] = 23770; footer['statusCount'] = False
  with self.assertRaises(ValueError): full.validate_original_census(report,targets,['public'],footer)

 def test_actual_failure_finalizer_preserves_all_rows_and_manifests(self):
  targets = full.full_targets([f'1:{row+1}:A:C' for row in range(23770)])
  samples = [f'PUBLIC_{row}' for row in range(278)]
  pins = {'derivedArraySha256':{},'markerOrderSha256':'marker','publicAuthoritySha256':'authority'}
  class FakeSource:
   def __init__(self,*args,**kwargs): self.bytes=0; self.interval_keys=set()
   def covered_end(self,*args): return 65536
  class FakeNative:
   def __enter__(self): return self
   def __exit__(self,*args): pass
  with tempfile.TemporaryDirectory() as directory:
   destination = pathlib.Path(directory)/'new'
   with patch.object(full,'DEST',destination), patch.object(full,'preflight',return_value=(pins,samples,targets,{},[],{str(i):(b'header',b'index') for i in range(1,23)},None)), patch.object(full.pilot,'RangeSource',FakeSource), patch.object(full.pilot.native,'NativeDecoder',FakeNative), patch.object(full.pilot.bcf,'point_chunks',return_value=([(0,65536)],[])), patch.object(full.pilot,'select_opaque',side_effect=ValueError('Injected selection failure')), contextlib.redirect_stdout(io.StringIO()):
    self.assertEqual(full.execute(pathlib.Path('fixture')),1)
   report = json.loads((destination/'semantic-report.json').read_bytes())
   self.assertEqual(report['status'],'rejected'); self.assertFalse(report['completeIndependentSemanticComparison'])
   self.assertEqual(report['statusCounts'],{'unresolved':23770})
   rows = [json.loads(line) for line in (destination/'outcomes.jsonl').read_bytes().splitlines()]
   self.assertEqual(len(rows),23770); self.assertEqual({row['row'] for row in rows},set(range(23770)))
   for artifact in report['artifacts'].values():
    raw = (destination/artifact['file']).read_bytes()
    self.assertEqual(artifact['bytes'],len(raw)); self.assertEqual(artifact['records'],len(raw.splitlines()))
    self.assertEqual(artifact['sha256'],full.hashlib.sha256(raw).hexdigest())


if __name__ == '__main__': unittest.main()
