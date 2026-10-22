"""Pure diagnostic emitter controls; no model, data, subprocess or network."""
import importlib.util
import json
from pathlib import Path
import unittest


def load():
 spec=importlib.util.spec_from_file_location('classifier_stage_diagnostic',Path(__file__).with_name('classifier_stage_diagnostic.py'))
 module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module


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


if __name__=='__main__':unittest.main()
