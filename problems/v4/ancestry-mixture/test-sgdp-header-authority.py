import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('authority', pathlib.Path(__file__).with_name('audit-sgdp-header.py'))
authority = importlib.util.module_from_spec(spec)
spec.loader.exec_module(authority)
PERMISSION = 'SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use'


class HeaderAuthorityTests(unittest.TestCase):
    def metadata(self, identifier='S_Pima-1', embargo='FullyPublic', flag='X'):
        return ('SGDP_ID\tPopulation_ID\tRegion\tEmbargo\t"'+PERMISSION+'"\tContributor\n'+
                identifier+'\tPima\tAmerica\t'+embargo+'\t'+flag+'\tJ\x9fri\n').encode('latin1')

    def test_nonascii_unused_contributor_preserved_identity_permissions_ascii(self):
        result = authority.audit(self.metadata(), ['S_Pima-1.DG'])
        self.assertEqual(result['authorizedHeaderSamples'], 1)
        self.assertEqual(result['americaPopulationCounts'], {'Pima': 1})
        self.assertFalse(result['independentFingerprintVerified'])

    def test_restricted_fuzzy_duplicate_and_missing_identity_rejected(self):
        for raw, names in ((self.metadata(flag='Y'), ['S_Pima-1.DG']),
                           (self.metadata(embargo='SignedLetterNoDelay'), ['S_Pima-1.DG']),
                           (self.metadata(), ['S_Pima-1']), (self.metadata(), ['S_Pima-2.DG']),
                           (self.metadata(), ['S_Pima-1.DG', 'S_Pima-1.DG'])):
            with self.assertRaises(ValueError):
                authority.audit(raw, names)


if __name__ == '__main__':
    unittest.main()
