import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('authority', pathlib.Path(__file__).with_name('pedigree-authority.py'))
authority = importlib.util.module_from_spec(spec)
spec.loader.exec_module(authority)
HEADER = 'Family ID\tIndividual ID\tPaternal ID\tMaternal ID\tGender\tPhenotype\tPopulation\tRelationship\tSiblings\tSecond Order\tThird Order\tChildren\tOther Comments\tphase 3 genotypes\trelated genotypes\tomni genotypes\taffy_genotypes'


def row(sample, family, siblings='0', comment='0'):
    return '\t'.join([family, sample, '0', '0', '1', '0', 'p', 'unrel', siblings, '0', '0', '0', comment, '1', '0', '1', '1'])


class AuthorityTests(unittest.TestCase):
    def test_named_relatives_annotations_and_external_bridge_retained(self):
        raw = ('\n'.join([HEADER, row('HG00001', 'one', 'HG00099, 2nd order to HG00002'),
                         row('HG00002', 'two', 'HG00099')])).encode()
        parsed = authority.parse(raw, ['HG00001', 'HG00002'])
        self.assertEqual(parsed['relatedComponents'], [[0, 1]])
        self.assertEqual(parsed['externalRelationIds'], ['HG00099'])
        self.assertEqual(len(parsed['relationAnnotations']), 1)

    def test_missing_or_duplicate_ids_rejected(self):
        for raw in ('\n'.join([HEADER, row('HG00001', 'one')]),
                    '\n'.join([HEADER, row('HG00001', 'one'), row('HG00001', 'two')])):
            with self.assertRaises(ValueError):
                authority.parse(raw.encode(), ['HG00001', 'HG00002'])

    def test_unresolved_relation_not_silently_ignored_and_comments_retained(self):
        with self.assertRaises(ValueError):
            authority.parse(('\n'.join([HEADER, row('HG00001', 'one', 'unknown')])).encode(), ['HG00001'])
        parsed = authority.parse(('\n'.join([HEADER, row('HG00001', 'one', comment='cryptic related')])).encode(), ['HG00001'])
        self.assertEqual(parsed['comments'], [{'sample': 'HG00001', 'comment': 'cryptic related'}])


if __name__ == '__main__':
    unittest.main()
