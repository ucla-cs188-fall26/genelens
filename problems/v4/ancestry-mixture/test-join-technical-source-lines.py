"""Synthetic-only tests; no dataset or local graph decoding."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('technical_join', Path(__file__).with_name('join-technical-source-lines.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class JoinTests(unittest.TestCase):
    def fixture(self, values=('sample', 'sample')):
        header = ['#ENA_FILE_PATH', 'SAMPLE_ID', 'SAMPLE_NAME', 'EXPERIMENT_ID', 'LIBRARY_NAME', 'RUN_ID']
        rows = []
        groups = []
        for i, value in enumerate(values):
            cells = ['file', value, 'name'+str(i), 'experiment', 'library', 'run'+str(i)]
            rows.append({'sourceLine': 24+i, 'values': cells, 'fields': dict(zip(header, cells))})
            groups.append({'sampleId': value, 'sampleName': cells[2], 'experimentId': 'experiment', 'libraryName': 'library', 'sourceLines': [24+i], 'runs': [cells[-1]]})
        inspection = {'kind': 'technical-metadata-only', 'header': header, 'rows': rows, 'technicalGroups': groups, 'tableLayout': {'format': 'igsr-sequence-index-preamble-v1', 'headerLine': 23, 'preamble': [{'sourceLine': i, 'rawLine': '##SIMULATED='+str(i)} for i in range(1, 23)]}}
        targets = {'kind': 'technical-target-projection', 'records': [{'namespace': 'simulated-sgdp', 'sourcePointer': '/opaqueSgdpMetadataRows/0', 'sourceLine': 2, 'fields': {'Sample_ID': 'sample', 'library': 'library'}}]}
        return inspection, targets

    def call(self, inspection, targets, pairs=None, reviewed=None):
        raw, target = m.encode(inspection), m.encode(targets)
        authority = {'evidenceMode': 'SIMULATED', 'fieldPairs': pairs if pairs is not None else [{'inspectionField': 'SAMPLE_ID', 'targetNamespace': 'simulated-sgdp', 'targetField': 'Sample_ID'}]}
        for key, value in [('inspection', raw), ('targets', target)]:
            authority[key] = {'bytes': len(value), 'sha256': hashlib.sha256(value).hexdigest()}
        if reviewed is not None:
            authority['evidenceMode'] = 'ROOT_REVIEWED_METADATA'
            authority['reviewedInspection'] = reviewed
        return m.join_technical_source_lines(raw, target, authority)

    def test_exact_duplicates_and_immutability(self):
        inspection, targets = self.fixture()
        original = copy.deepcopy((inspection, targets))
        result = self.call(inspection, targets)
        self.assertEqual([row['sourceLine'] for row in result['rows']], [24, 25])
        self.assertEqual(result['candidateLinks'], 2)
        self.assertEqual(result['rows'][0]['targets'][0]['sourcePointer'], '/opaqueSgdpMetadataRows/0')
        self.assertTrue(all(value is False for value in result['claims'].values()))
        self.assertEqual((inspection, targets), original)

    def test_namespace_literal_and_ambiguity(self):
        inspection, targets = self.fixture(('sample', 'Sample', 'sample.DG', 'sample;other'))
        other = copy.deepcopy(targets['records'][0]);other['sourcePointer'] = '/second'
        targets['records'].append(other)
        result = self.call(inspection, targets)
        self.assertEqual([row['status'] for row in result['rows']], ['ambiguous-many', 'unmatched', 'unmatched', 'unmatched'])
        self.assertEqual(self.call(inspection, targets, [{'inspectionField': 'SAMPLE_ID', 'targetNamespace': 'foreign', 'targetField': 'Sample_ID'}])['candidateLinks'], 0)
        self.assertEqual(self.call(inspection, targets, [])['rows'], [])
        empty = self.call(inspection, targets, [])
        self.assertEqual(empty['comparisonStatus'], 'NO_REVIEWED_FIELD_PAIRS')
        self.assertEqual((empty['inspectedRowCount'], empty['targetRecordCount'], empty['pairCount']), (4, 2, 0))
        self.assertEqual(empty['provenance'], 'PINNED_RECEIPT_ONLY_NOT_RAW_ROW_REVALIDATION')
        self.assertRegex(empty['authoritySha256'], '^[0-9a-f]{64}$')

    def test_provenance_and_groups_fail_closed(self):
        for change in ['line', 'fields', 'group', 'foreign', 'runs', 'duplicate-target']:
            inspection, targets = self.fixture()
            if change == 'line': inspection['rows'][1]['sourceLine'] = 24
            if change == 'fields': inspection['rows'][0]['fields']['SAMPLE_ID'] = 'different'
            if change == 'group': inspection['technicalGroups'].pop()
            if change == 'foreign': inspection['technicalGroups'][0]['sourceLines'] = [900]
            if change == 'runs': inspection['technicalGroups'][0]['runs'] = ['foreign']
            if change == 'duplicate-target': targets['records'].append(copy.deepcopy(targets['records'][0]))
            with self.subTest(change=change), self.assertRaises(ValueError): self.call(inspection, targets)

    def test_default_authority_and_exact_pins(self):
        with self.assertRaises(ValueError): m.join_technical_source_lines(b'{}', b'{}')
        with self.assertRaises(ValueError): m.join_technical_source_lines(b'{}', b'{}', {'evidenceMode': 'SIMULATED', 'fieldPairs': [], 'inspection': {'bytes': 2, 'sha256': '0'*64}})
        with self.assertRaises(ValueError): m.bounded_json(b'{"x":1,"x":2}')
        with self.assertRaises(ValueError): m.bounded_json(b'['*65+b'0'+b']'*65)

    def test_limits_fail_without_truncation(self):
        inspection, targets = self.fixture()
        with self.assertRaises(ValueError): self.call(inspection, targets, [{}]*9)
        for name, value in [('LINK_LIMIT', 1), ('OUTPUT_LIMIT', m.FAILURE_RESERVE+10), ('INPUT_LIMIT', 3)]:
            old = getattr(m, name)
            try:
                setattr(m, name, value)
                with self.subTest(limit=name), self.assertRaises(ValueError): self.call(inspection, targets)
            finally: setattr(m, name, old)

    def test_plain_header_simulated_fixture_remains_supported(self):
        inspection, targets = self.fixture(('sample',))
        inspection.pop('tableLayout');inspection['rows'][0]['sourceLine'] = 2;inspection['technicalGroups'][0]['sourceLines'] = [2]
        self.assertEqual(self.call(inspection, targets)['rows'][0]['sourceLine'], 2)

    def test_identical_raw_rows_preserved_in_one_group(self):
        inspection, targets = self.fixture()
        inspection['rows'][1] = copy.deepcopy(inspection['rows'][0]);inspection['rows'][1]['sourceLine'] = 25
        inspection['technicalGroups'] = [inspection['technicalGroups'][0]]
        inspection['technicalGroups'][0]['sourceLines'] = [24, 25]
        result = self.call(inspection, targets)
        self.assertEqual([row['sourceLine'] for row in result['rows']], [24, 25])
        self.assertEqual(result['candidateLinks'], 2)

    def test_actual_shaped_wrapper_and_strict_reviewed_contract(self):
        inspection, targets = self.fixture(('sample',))
        actual_header = ['#ENA_FILE_PATH', 'MD5SUM', 'RUN_ID', 'STUDY_ID', 'STUDY_NAME', 'CENTER_NAME', 'SUBMISSION_ID', 'SUBMISSION_DATE', 'SAMPLE_ID', 'SAMPLE_NAME', 'POPULATION', 'EXPERIMENT_ID', 'INSTRUMENT_PLATFORM', 'INSTRUMENT_MODEL', 'LIBRARY_NAME', 'RUN_NAME', 'LIBRARY_LAYOUT', 'PAIRED_FASTQ', 'READ_COUNT', 'BASE_COUNT', 'ANALYSIS_GROUP']
        fields = inspection['rows'][0]['fields']
        inspection['header'] = actual_header
        inspection['rows'][0]['fields'] = {name: fields.get(name, '') for name in actual_header}
        inspection['rows'][0]['values'] = [fields.get(name, '') for name in actual_header]
        path = 'data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index'
        source = {'evidenceMode': 'ROOT_REVIEWED_METADATA', 'repository': 'igsr/1000Genomes_data_indexes', 'path': path, 'commit': 'a'*40, 'sha256': 'b'*64, 'byteLength': 50, 'url': 'https://raw.githubusercontent.com/igsr/1000Genomes_data_indexes/'+'a'*40+'/'+path}
        inspection['source'] = source
        inspection['claims'] = {key: False for key in ['donorIdentity', 'independence', 'identicalReads', 'eligibility', 'permission', 'candidateFiltering', 'genotypes', 'modelFit']}
        wrapper = {'status': 'INSPECTED_TECHNICAL_METADATA_ONLY', 'input': {'path': 'SIMULATED/raw', 'bytes': 50, 'sha256': 'b'*64}, 'sourcePins': [{'role': role, 'path': 'SIMULATED/'+role, 'bytes': 1, 'sha256': 'c'*64} for role in ['inspector', 'entry', 'authority']], 'limitations': ['SIMULATED'], 'result': inspection}
        reviewed = {'input': copy.deepcopy(wrapper['input']), 'sourcePins': copy.deepcopy(wrapper['sourcePins']), 'source': copy.deepcopy(source), 'header': list(inspection['header']), 'preamble': copy.deepcopy(inspection['tableLayout']['preamble']), 'rowCount': 1, 'groupCount': 1}
        self.assertEqual(self.call(wrapper, targets, reviewed=reviewed)['candidateLinks'], 1)
        for change in ['source', 'claim', 'preamble', 'bool-line', 'float-line', 'source-pin', 'float-header', 'float-preamble']:
            altered = copy.deepcopy(wrapper)
            if change == 'source': altered['result']['source']['commit'] = 'd'*40
            if change == 'claim': altered['result']['claims']['donorIdentity'] = True
            if change == 'preamble': altered['result']['tableLayout']['preamble'][0]['rawLine'] = '##changed'
            if change == 'bool-line': altered['result']['rows'][0]['sourceLine'] = True
            if change == 'float-line': altered['result']['rows'][0]['sourceLine'] = 24.0
            if change == 'source-pin': altered['sourcePins'][0]['sha256'] = 'd'*64
            if change == 'float-header': altered['result']['tableLayout']['headerLine'] = 23.0
            if change == 'float-preamble': altered['result']['tableLayout']['preamble'][0]['sourceLine'] = 1.0
            with self.subTest(change=change), self.assertRaises(ValueError): self.call(altered, targets, reviewed=reviewed)

    def test_authority_global_budget_cycles_and_canonical_identity(self):
        base = {'evidenceMode': 'SIMULATED', 'fieldPairs': [], 'inspection': {'bytes': 0, 'sha256': 'a'*64}, 'targets': {'bytes': 0, 'sha256': 'b'*64}}
        m.validate_authority(base)
        for change in ['dag', 'cycle', 'integer', 'bytes']:
            value = copy.deepcopy(base)
            if change == 'dag':
                shared = ['small']*64
                value['fieldPairs'] = [shared]*64
            if change == 'cycle': value['fieldPairs'].append(value['fieldPairs'])
            if change == 'integer': value['inspection']['bytes'] = 10**100
            if change == 'bytes': value['fieldPairs'] = ['x'*4096]*8
            with self.subTest(change=change), self.assertRaises(ValueError): m.validate_authority(value)
        reverse = dict(reversed(list(base.items())))
        self.assertEqual(hashlib.sha256(m.encode(base)).digest(), hashlib.sha256(m.encode(reverse)).digest())

    def typed_projection(self):
        projection_spec = importlib.util.spec_from_file_location('pure_projection', Path(__file__).with_name('project-technical-targets.py'))
        projection = importlib.util.module_from_spec(projection_spec);projection_spec.loader.exec_module(projection)
        graph = {'schema': 'biolens-identifier-evidence-graph/2', 'technicalFieldAuthority': {}, 'canonicalDonorsChosen': False, 'relatednessClosureProved': False, 'sealApproved': False, 'fitApproved': False, 'sourceInventories': {
            'inventory': [{'vcfColumn': 9, 'sourceSampleId': 'SIMULATED', 'metadata': {'sourceSampleId': 'SIMULATED', 'metadataLine': 4}}],
            'metadataOnlyRows': [], 'basePanelRows': [{'sourceSampleId': 'SIMULATED', 'originalFields': ['SIMULATED']}],
            'opaqueSgdpMetadataRows': [{'SGDP_ID': 'SIMULATED', 'Sample_ID': 'SIMULATED', 'Sample_ID(Aliases)': 'SIMULATED;OPAQUE'}],
            'sgdpRepresentationEdges': [{'anchorId': 'SIMULATED.DG', 'metadataId': 'SIMULATED', 'sgdpLine': 2, 'kind': 'explicit-anchor-representation-only'}]}}
        raw = projection.encode(graph)
        return projection.project_technical_targets(raw, {'evidenceMode': 'SIMULATED', 'graph': {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}, 'counts': dict.fromkeys(projection.NAMESPACES, 1)})

    def test_pure_projection_to_sidecar_preserves_all_typed_lineage(self):
        targets = self.typed_projection();original = copy.deepcopy(targets)
        inspection, _ = self.fixture(('SIMULATED',))
        pairs = [{'inspectionField': 'SAMPLE_ID', 'targetNamespace': namespace, 'targetField': field} for namespace, field in [('vcf-source', 'sourceSampleId'), ('sample-metadata', 'sourceSampleId'), ('base-panel', '0'), ('sgdp-original', 'Sample_ID'), ('public-anchor-representation', 'metadataId')]]
        result = self.call(inspection, targets, pairs)
        self.assertEqual(result['candidateLinks'], 5);self.assertEqual(result['targetRecordCount'], 5)
        self.assertEqual(result['targetProjectionLineage']['graphPin'], targets['graphPin'])
        self.assertEqual(result['targetProjectionLineage']['counts'], targets['counts'])
        matches = {row['targets'][0]['namespace']: row['targets'][0] for row in result['rows']}
        self.assertIsNone(matches['vcf-source']['sourceLine']);self.assertEqual(matches['vcf-source']['sourceColumn'], 9)
        self.assertEqual(matches['vcf-source']['provenance'], 'vcf-header-zero-based-column-not-physical-line', 'first sample is zero-based index9 after nine fixed fields')
        self.assertIsNone(matches['base-panel']['sourceLine']);self.assertEqual(matches['base-panel']['rowOrdinal'], 1)
        self.assertIsNone(matches['public-anchor-representation']['sourceLine']);self.assertEqual(matches['public-anchor-representation']['referencedSgdpLine'], 2)
        self.assertEqual(matches['sample-metadata']['sourceLine'], 4);self.assertEqual(matches['sgdp-original']['sourceLine'], 2)
        self.assertEqual(targets, original)
        matches['vcf-source']['sourceColumn'] = 999
        result['targetProjectionLineage']['counts']['vcf-source'] = 99
        self.assertEqual(targets, original)

    def test_typed_schema_forgery_and_legacy_null_line_rejected(self):
        inspection, _ = self.fixture(('SIMULATED',))
        for change in ['schema', 'count', 'claim', 'pin', 'authority', 'namespace', 'tag', 'boolean', 'physical', 'pointer', 'duplicate']:
            targets = self.typed_projection()
            if change == 'schema': targets['schema'] = 'unknown'
            if change == 'count': targets['counts']['vcf-source'] = 2
            if change == 'claim': targets['claims']['permission'] = True
            if change == 'pin': targets['graphPin']['bytes'] = True
            if change == 'authority': targets['authoritySha256'] = 'bad'
            if change == 'namespace': targets['records'][0]['namespace'] = 'foreign'
            if change == 'tag': targets['records'][0]['rowOrdinal'] = 1
            if change == 'boolean': targets['records'][0]['sourceColumn'] = True
            if change == 'physical': targets['records'][0]['sourceLine'] = 1
            if change == 'pointer': targets['records'][0]['sourcePointer'] = '/sourceInventories/inventory/1'
            if change == 'duplicate':
                targets['records'].append(copy.deepcopy(targets['records'][0]));targets['counts']['vcf-source'] += 1
            with self.subTest(change=change), self.assertRaises(ValueError): self.call(inspection, targets)
        _, legacy = self.fixture()
        legacy['records'][0]['sourceLine'] = None
        with self.assertRaises(ValueError): self.call(inspection, legacy)

    def test_legacy_identity_contract_and_output_authority_detachment(self):
        inspection, targets = self.fixture(('sample',))
        second = copy.deepcopy(targets['records'][0]);second['namespace'] = 'other-namespace'
        targets['records'].append(second)
        result = self.call(inspection, targets)
        self.assertEqual(result['targetRecordCount'], 2)
        targets['records'].append(copy.deepcopy(second))
        with self.assertRaises(ValueError): self.call(inspection, targets)
        targets['records'].pop()
        raw, target = m.encode(inspection), m.encode(targets)
        authority = {'evidenceMode': 'SIMULATED', 'fieldPairs': [{'inspectionField': 'SAMPLE_ID', 'targetNamespace': 'simulated-sgdp', 'targetField': 'Sample_ID'}], 'inspection': {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}, 'targets': {'bytes': len(target), 'sha256': hashlib.sha256(target).hexdigest()}}
        original = copy.deepcopy(authority)
        result = m.join_technical_source_lines(raw, target, authority)
        result['sourcePins']['inspection']['bytes'] = 0
        result['sourcePins']['targets']['sha256'] = 'changed'
        result['rows'][0]['fieldPair']['targetNamespace'] = 'changed'
        self.assertEqual(authority, original)


if __name__ == '__main__':
    unittest.main()
