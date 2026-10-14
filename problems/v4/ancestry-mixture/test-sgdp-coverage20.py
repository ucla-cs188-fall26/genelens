import importlib.util
import pathlib
import struct
import unittest

HERE = pathlib.Path(__file__).parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE/filename)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


probe, bcf = load('probe', 'probe-sgdp-coverage20.py'), load('bcf', 'bcf-marker.py')


class CoverageQC(unittest.TestCase):
    def test_missing_and_invalid_fields_are_not_doses(self):
        record = {'fields': {5: {'kind': 1, 'values': [[2, 2], [0, 2]]},
                            7: {'kind': 5, 'values': [[1., 0., 0.], [None]]},
                            9: {'kind': 1, 'values': [[0, 10, 20], [-1, 0, 1]]},
                            10: {'kind': 1, 'values': [[None], [1, 2]]}}}
        result = probe.quality(bcf, record, ['a', 'b'], {'a': 'America', 'b': 'Africa'})
        self.assertEqual(result['dosageCounts'], {'0': 1, 'None': 1})
        self.assertEqual(result['formatQC']['GP']['missingSamples'], 1)
        self.assertEqual(result['formatQC']['PL']['invalidSamples'], 1)
        self.assertEqual(result['formatQC']['AD']['completeSamples'], 1)
        record['fields'][7]['values'][0] = [.8, .8, .1]
        self.assertEqual(probe.quality(bcf, record, ['a', 'b'], {'a':'America', 'b':'Africa'})['formatQC']['GP']['invalidSamples'], 1)

    def test_site_identity_zero_based_and_no_genotype_inference(self):
        shared = struct.pack('<3iIHHI', 0, 10910339, 1, 0x7f800001, 0, 2, 278)+b'\x07\x17C\x17G'
        self.assertEqual(probe.site_identity(bcf, shared), (10910340, ['C', 'G']))
        with self.assertRaises(ValueError):
            probe.site_identity(bcf, shared[:-1])


if __name__ == '__main__':
    unittest.main()
