import copy
import hashlib
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('projection', Path(__file__).with_name('project-technical-targets.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class ProjectionTests(unittest.TestCase):
    def fixture(self):
        return {'schema': 'biolens-identifier-evidence-graph/2', 'technicalFieldAuthority': {}, 'canonicalDonorsChosen': False, 'relatednessClosureProved': False, 'sealApproved': False, 'fitApproved': False, 'sourceInventories': {
            'inventory': [{'vcfColumn': 9, 'sourceSampleId': 'vcf', 'metadata': {'sourceSampleId': 'vcf', 'metadataLine': 7}}],
            'metadataOnlyRows': [{'sourceSampleId': 'metadata-only', 'metadataLine': 8}],
            'basePanelRows': [{'sourceSampleId': 'base', 'originalFields': ['base', 'population', '']}],
            'opaqueSgdpMetadataRows': [{'SGDP_ID': 'sgdp', 'Sample_ID': 'literal.DG', 'Illumina_ID': 'literal', 'Sample_ID(Aliases)': 'a;b', 'library_type': 'category'}],
            'sgdpRepresentationEdges': [{'anchorId': 'sgdp.DG', 'metadataId': 'sgdp', 'sgdpLine': 2, 'kind': 'explicit-anchor-representation-only'}]}}

    def call(self, document, **kwargs):
        raw = m.encode(document)
        authority = {'evidenceMode': 'SIMULATED', 'graph': {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}, 'counts': dict(zip(m.NAMESPACES, [1, 2, 1, 1, 1]))}
        authority.update(kwargs)
        return m.project_technical_targets(raw, authority)

    def test_all_namespaces_exact_provenance_and_no_mutation(self):
        graph = self.fixture();original = copy.deepcopy(graph)
        result = self.call(graph)
        self.assertEqual(len(result['records']), 6)
        self.assertEqual(graph, original)
        records = result['records']
        self.assertEqual(records[0]['sourceColumn'], 9);self.assertIsNone(records[0]['sourceLine'])
        self.assertEqual(records[0]['provenance'], 'vcf-header-zero-based-column-not-physical-line', 'first sample index9 follows nine fixed VCF fields; not one-based column10')
        self.assertEqual(records[1]['sourceLine'], 7);self.assertEqual(records[2]['sourceLine'], 8)
        self.assertIsNone(records[3]['sourceLine']);self.assertEqual(records[3]['rowOrdinal'], 1)
        self.assertEqual(records[4]['fields']['Sample_ID(Aliases)'], 'a;b')
        self.assertEqual(records[4]['fields']['Sample_ID'], 'literal.DG')
        self.assertIsNone(records[5]['sourceLine']);self.assertEqual(records[5]['referencedSgdpLine'], 2)
        self.assertEqual(records[5]['fields']['anchorId'], 'sgdp.DG')
        self.assertTrue(all(value is False for value in result['claims'].values()))
        for record in records: self.assertTrue(record['sourcePointer'].startswith('/sourceInventories/'))

    def test_authority_schema_pin_and_census_fail_closed(self):
        with self.assertRaises(ValueError): m.project_technical_targets(b'{}')
        with self.assertRaises(ValueError): self.call(self.fixture(), counts=dict.fromkeys(m.NAMESPACES, 0))
        with self.assertRaises(ValueError): self.call(self.fixture(), graph={'bytes': 1, 'sha256': '0'*64})
        with self.assertRaises(ValueError): m.decode(b'{"a":1,"a":2}')
        with self.assertRaises(ValueError): m.decode(b'['*65+b'0'+b']'*65)

    def test_source_and_scientific_mismatches_rejected(self):
        for change in ['science', 'column', 'line', 'anchor', 'duplicate', 'missing']:
            graph = self.fixture();inventory = graph['sourceInventories']
            if change == 'science': graph['fitApproved'] = True
            if change == 'column': inventory['inventory'][0]['vcfColumn'] = 9.0
            if change == 'line': inventory['metadataOnlyRows'][0]['metadataLine'] = True
            if change == 'anchor': inventory['sgdpRepresentationEdges'][0]['sgdpLine'] = 3
            if change == 'duplicate': inventory['opaqueSgdpMetadataRows'] *= 2
            if change == 'missing': inventory.pop('metadataOnlyRows')
            with self.subTest(change=change), self.assertRaises(ValueError): self.call(graph)

    def test_caps_and_explicit_reviewed_mode(self):
        self.assertEqual(self.call(self.fixture(), evidenceMode='ROOT_REVIEWED_METADATA')['counts']['sgdp-original'], 1)
        for name, limit in [('INPUT_LIMIT', 5), ('OUTPUT_LIMIT', m.RESERVE+5)]:
            old = getattr(m, name)
            try:
                setattr(m, name, limit)
                with self.assertRaises(ValueError): self.call(self.fixture())
            finally: setattr(m, name, old)

    def test_duplicate_source_identities_and_physical_lines_reject_without_collapsing(self):
        for change in ['vcf', 'metadata-id', 'metadata-line', 'base', 'anchor']:
            graph = self.fixture();inventory = graph['sourceInventories']
            if change == 'vcf':
                second = copy.deepcopy(inventory['inventory'][0]);second['vcfColumn'] = 10;second['metadata'] = None
                inventory['inventory'].append(second)
            if change == 'metadata-id': inventory['metadataOnlyRows'][0]['sourceSampleId'] = 'vcf'
            if change == 'metadata-line': inventory['metadataOnlyRows'][0]['metadataLine'] = 7
            if change == 'base': inventory['basePanelRows'].append(copy.deepcopy(inventory['basePanelRows'][0]))
            if change == 'anchor': inventory['sgdpRepresentationEdges'].append(copy.deepcopy(inventory['sgdpRepresentationEdges'][0]))
            with self.subTest(change=change), self.assertRaisesRegex(ValueError, 'Duplicate'): self.call(graph)

    def test_null_line_provenance_remains_distinct_from_physical_metadata_lines(self):
        records = self.call(self.fixture())['records']
        indexed = {record['namespace']: record for record in records}
        for namespace in ['vcf-source', 'base-panel', 'public-anchor-representation']:
            self.assertIsNone(indexed[namespace]['sourceLine'])
        self.assertEqual(indexed['vcf-source']['sourceColumn'], 9)
        self.assertEqual(indexed['base-panel']['rowOrdinal'], 1)
        self.assertEqual(indexed['public-anchor-representation']['referencedSgdpLine'], 2)
        self.assertEqual(indexed['sgdp-original']['sourceLine'], 2)

    def test_lower_only_output_ceiling_preserves_default_and_rejects_invalid_limits(self):
        document = self.fixture();raw = m.encode(document)
        authority = {'evidenceMode': 'SIMULATED', 'graph': {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}, 'counts': dict(zip(m.NAMESPACES, [1, 2, 1, 1, 1]))}
        default = m.project_technical_targets(raw, authority)
        explicit = m.project_technical_targets(raw, authority, output_limit=m.OUTPUT_LIMIT)
        self.assertEqual(m.encode(default), m.encode(explicit))
        smaller = m.project_technical_targets(raw, authority, output_limit=65536)
        self.assertEqual(m.encode(default), m.encode(smaller))
        with self.assertRaisesRegex(ValueError, 'output cap'):
            m.project_technical_targets(raw, authority, output_limit=m.RESERVE+1)
        for invalid in [True, False, m.RESERVE, 0, -1, 65536.0, m.OUTPUT_LIMIT+1]:
            with self.subTest(limit=invalid), self.assertRaises(ValueError):
                m.project_technical_targets(raw, authority, output_limit=invalid)


if __name__ == '__main__': unittest.main()
