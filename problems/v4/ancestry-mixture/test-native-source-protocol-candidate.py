"""Pure metadata fixtures only; no real source/QC/model execution."""
import importlib.util
import json
import pathlib
import unittest

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('candidate_protocol',HERE/'protocol-qc.py')
protocol = importlib.util.module_from_spec(spec)
spec.loader.exec_module(protocol)


class CandidateTests(unittest.TestCase):
 def test_proposal_is_exact_config_not_approval(self):
  document = json.loads((HERE/'native-source-protocol-proposed-v1.json').read_bytes())
  self.assertEqual(set(document),{'schema','approval','config'})
  self.assertEqual(document['schema'],'biolens-approved-native-source-protocol/1')
  self.assertEqual(document['approval'],'PROPOSED')
  self.assertNotEqual(document['approval'],'source-qc-only-not-fit')
  self.assertTrue(protocol.validate(document['config']))
  self.assertEqual(document['config'],protocol.PROPOSED)

 def test_source_qc_approval_does_not_change_configuration_or_authorize_fit(self):
  proposed=json.loads((HERE/'native-source-protocol-proposed-v1.json').read_bytes())
  approved=json.loads((HERE/'approved-native-source-protocol-v1.json').read_bytes())
  self.assertEqual(set(approved),{'schema','approval','config'})
  self.assertEqual(approved['schema'],proposed['schema'])
  self.assertEqual(approved['approval'],'source-qc-only-not-fit')
  self.assertEqual(approved['config'],proposed['config'])
  self.assertEqual(approved['config']['status'],'proposed-not-fit-approved')
  self.assertTrue(protocol.validate(approved['config']))


if __name__ == '__main__': unittest.main()
