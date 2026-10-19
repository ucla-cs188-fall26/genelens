"""Synthetic opt-in accounting integration only; no actual metadata reads/GO."""
import copy
import hashlib
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    exec(compile(spec.loader.get_source(name), str(spec.origin), 'exec'), module.__dict__)
    return module


p = load('resource_projection_test', 'project-technical-targets.py')
j = load('resource_join_test', 'join-technical-source-lines.py')
r = load('resource_factory_test', 'standard-json-resource-v2.py').canonical_resource_module()


def codec(limit=r.TOTAL_LIMIT):
    return r.ResourceCodec(r.LogicalBufferBudget(r.PROFILE, limit=limit))


def graph(count=2):
    return {'schema': 'biolens-identifier-evidence-graph/2', 'technicalFieldAuthority': {},
            'canonicalDonorsChosen': False, 'relatednessClosureProved': False,
            'sealApproved': False, 'fitApproved': False, 'sourceInventories': {
                'inventory': [{'vcfColumn': i+9, 'sourceSampleId': 'v'+str(i),
                               'metadata': {'sourceSampleId': 'v'+str(i), 'metadataLine': i+7}}
                              for i in range(count)],
                'metadataOnlyRows': [{'sourceSampleId': 'metadata-only', 'metadataLine': count+7}],
                'basePanelRows': [{'sourceSampleId': 'base', 'originalFields': ['base', 'café', '']}],
                'opaqueSgdpMetadataRows': [{'SGDP_ID': 'sgdp', 'Sample_ID': 'same', 'Aliases': 'x;y'}],
                'sgdpRepresentationEdges': [{'anchorId': 'anchor', 'metadataId': 'sgdp', 'sgdpLine': 2,
                                             'kind': 'explicit-anchor-representation-only'}]}}


def projection(document, resource=None):
    raw = p.encode(document)
    count = len(document['sourceInventories']['inventory'])
    authority = {'evidenceMode': 'SIMULATED', 'graph': pin(raw),
                 'counts': dict(zip(p.NAMESPACES, [count, count+1, 1, 1, 1]))}
    return p.project_technical_targets(raw, authority, output_limit=4*1024*1024,
                                       resource_codec=resource)


def pin(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def inspection():
    header = ['SAMPLE_ID', 'SAMPLE_NAME', 'EXPERIMENT_ID', 'LIBRARY_NAME', 'RUN_ID']
    values = [['same', 'name', 'experiment', 'library', 'run'],
              ['unmatched', 'name2', 'experiment2', 'library2', 'run2']]
    return {'kind': 'technical-metadata-only', 'header': header,
            'rows': [{'sourceLine': i+2, 'values': row, 'fields': dict(zip(header, row))}
                     for i, row in enumerate(values)],
            'technicalGroups': [{'sampleId': row[0], 'sampleName': row[1], 'experimentId': row[2],
                                 'libraryName': row[3], 'sourceLines': [i+2], 'runs': [row[4]]}
                                for i, row in enumerate(values)]}


def sidecar(targets, resource=None, inspected=None):
    raw = j.encode(inspection() if inspected is None else inspected)
    target_raw = p.encode(targets)
    authority = {'evidenceMode': 'SIMULATED', 'inspection': pin(raw), 'targets': pin(target_raw),
                 'fieldPairs': [{'inspectionField': 'SAMPLE_ID', 'targetNamespace': 'sgdp-original',
                                 'targetField': 'Sample_ID'}]}
    return j.join_technical_source_lines(raw, target_raw, authority, resource_codec=resource)


class ResourceAdapterTests(unittest.TestCase):
    def test_default_and_shared_codec_exact_bytes_all_namespaces_no_mutation(self):
        document = graph(100); original = copy.deepcopy(document); budget = codec()
        expected = projection(document)
        actual = projection(document, budget)
        self.assertEqual(p.encode(actual), p.encode(expected))
        first = budget.budget.used
        joined = sidecar(actual, budget)
        self.assertEqual(j.encode(joined), j.encode(sidecar(expected)))
        self.assertGreater(budget.budget.used, first)
        self.assertEqual(document, original)
        self.assertEqual(len(actual['records']), 204)
        self.assertEqual([row['status'] for row in joined['rows']], ['unique-literal-candidate', 'unmatched'])
        self.assertTrue(all(value is False for value in joined['claims'].values()))

    def test_canonical_fixed_sibling_identity_and_forged_facade_rejection(self):
        value = codec()
        self.assertIs(p._codec(value), value); self.assertIs(j._codec(value), value)
        self.assertIs(r.create_resource_codec().budget.__class__, r.LogicalBufferBudget)
        for fake in [object(), {'precharge_json': lambda _: None}]:
            with self.assertRaises(ValueError): projection(graph(), fake)
            with self.assertRaises(ValueError): sidecar(projection(graph()), fake)

    def test_one_original_loads_per_document_and_repeated_charges(self):
        raw = p.encode(graph()); value = codec(); original_loads = p.json.loads
        with patch.object(p.json, 'loads', wraps=original_loads) as loads:
            p.decode(raw, value)
            self.assertEqual(loads.call_count, 1)
        before = value.budget.used
        p.decode(raw, value)
        self.assertGreaterEqual(value.budget.used-before, 2*len(raw))
        before = value.budget.used
        first = p.encode({'same': 'é'}, value); second = p.encode({'same': 'é'}, value)
        self.assertEqual(first, second)
        self.assertEqual(value.budget.used-before, 4*len(first))

    def test_fail_before_dumps_and_no_refund_after_failed_stage(self):
        value = codec(0)
        with patch.object(p.json, 'dumps', side_effect=AssertionError('must not serialize')) as dumps:
            with self.assertRaises(ValueError): p.encode({'x': 'value'}, value)
            dumps.assert_not_called()
        self.assertTrue(value.budget.failed)
        with self.assertRaises(ValueError): value.precharge_utf8('', 1)
        value = codec(64)
        with self.assertRaises(ValueError): projection(graph(), value)
        self.assertTrue(value.budget.failed); self.assertEqual(value.budget.used, 64)

    def test_utf8_join_strip_hash_and_scalar_reservations(self):
        value = codec()
        self.assertEqual(value.precharge_utf8('é😀', 6), 6)
        self.assertEqual(value.precharge_join(['é', 'x'], '\t', 4), 4)
        value.precharge_strip('\u2003x\u2003')
        value.reserve_ascii(64)
        before = value.budget.used
        self.assertEqual(value.parse_int('-123'), -123)
        self.assertEqual(value.budget.used-before, 8)
        self.assertEqual(value.budget.used, 6+4+7+64+8)
        for bad in ['\ud800', '\udfff']:
            bad_codec = codec()
            with self.assertRaises(ValueError): bad_codec.precharge_utf8(bad, 16384)
            self.assertTrue(bad_codec.budget.failed)

    def test_numeric_nonfinite_duplicate_depth_and_structural_guards(self):
        for raw in [b'{"x":1,"x":2}', b'{"x":1e999}', b'{"x":NaN}',
                    b'['*65+b'0'+b']'*65, b'{"x":'+b'1'*4097+b'}']:
            value = codec()
            # Public adapter wrapper also poisons syntax/duplicate errors.
            authority = {'evidenceMode': 'SIMULATED', 'graph': pin(raw),
                         'counts': dict.fromkeys(p.NAMESPACES, 0)}
            with self.subTest(raw=raw[:20]), self.assertRaises(ValueError):
                p.project_technical_targets(raw, authority, output_limit=65536, resource_codec=value)
            self.assertTrue(value.budget.failed)
        value = codec()
        with self.assertRaises(ValueError): value.precharge_decode(b'[1,2]', node_limit=1)
        self.assertTrue(value.budget.failed)

    def test_original_schema_census_claim_provenance_validators_still_run(self):
        for change in ['science', 'column', 'line', 'anchor', 'missing']:
            document = graph()
            if change == 'science': document['fitApproved'] = True
            if change == 'column': document['sourceInventories']['inventory'][0]['vcfColumn'] = 10
            if change == 'line': document['sourceInventories']['metadataOnlyRows'][0]['metadataLine'] = True
            if change == 'anchor': document['sourceInventories']['sgdpRepresentationEdges'][0]['sgdpLine'] = 3
            if change == 'missing': document['sourceInventories'].pop('basePanelRows')
            value = codec()
            with self.subTest(change=change), self.assertRaises((ValueError, KeyError)):
                projection(document, value)
            self.assertTrue(value.budget.failed)
        inspected = inspection(); inspected['rows'][0]['values'][0] = '\u2003same'
        inspected['rows'][0]['fields']['SAMPLE_ID'] = '\u2003same'
        value = codec()
        with self.assertRaisesRegex(ValueError, 'Unresolved required field'):
            sidecar(projection(graph()), value, inspected)
        self.assertTrue(value.budget.failed)

    def test_ambiguous_literal_matches_retained_and_group_failure_not_filtered(self):
        document = graph(); document['sourceInventories']['opaqueSgdpMetadataRows'].append({'SGDP_ID': 'sgdp2', 'Sample_ID': 'same'})
        raw = p.encode(document); authority = {'evidenceMode': 'SIMULATED', 'graph': pin(raw),
            'counts': dict(zip(p.NAMESPACES, [2, 3, 1, 2, 1]))}
        targets = p.project_technical_targets(raw, authority, output_limit=65536, resource_codec=codec())
        result = sidecar(targets, codec())
        self.assertEqual(result['rows'][0]['status'], 'ambiguous-many')
        self.assertEqual(len(result['rows'][0]['targets']), 2)
        inspected = inspection(); inspected['technicalGroups'][0]['sourceLines'] = [2, 3]
        value = codec()
        with self.assertRaises(ValueError): sidecar(targets, value, inspected)
        self.assertTrue(value.budget.failed)

    def test_explicit_new_projection_cap_and_no_default_authority(self):
        document = graph(); raw = p.encode(document)
        authority = {'evidenceMode': 'SIMULATED', 'graph': pin(raw), 'counts': dict(zip(p.NAMESPACES, [2, 3, 1, 1, 1]))}
        value = codec()
        with self.assertRaisesRegex(ValueError, 'Explicit NEW projection'):
            p.project_technical_targets(raw, authority, resource_codec=value)
        self.assertTrue(value.budget.failed)
        with self.assertRaises(ValueError): p.project_technical_targets(raw, resource_codec=codec(), output_limit=65536)
        with self.assertRaises(ValueError): j.join_technical_source_lines(b'{}', b'{}', resource_codec=codec())

    def test_direct_decode_helpers_poison_postprecharge_syntax_duplicate_utf8_failures(self):
        for decode in [p.decode, j.bounded_json]:
            for raw in [b'{"x":}', b'{"x":1,"x":2}', b'"\xff"']:
                value = codec()
                with self.subTest(helper=decode.__name__, raw=raw), self.assertRaises((ValueError, UnicodeError)):
                    decode(raw, resource_codec=value)
                self.assertTrue(value.budget.failed)
                # Complete raw/text reservations stand, including failed parse.
                charged = value.budget.used
                self.assertGreaterEqual(charged, 2*len(raw))
                with self.assertRaises(ValueError): value.precharge_utf8('', 1)
                self.assertEqual(value.budget.used, charged)

    def test_direct_encode_helpers_poison_serializer_failure_without_refunds(self):
        document = {'SIMULATED': 'unchanged data'}
        expected = p.encode(document)
        for encode in [p.encode, j.encode]:
            value = codec()
            with patch.object(p.json, 'dumps', side_effect=RuntimeError('post-reservation encoder failure')) as dumps:
                with self.subTest(helper=encode.__module__), self.assertRaisesRegex(RuntimeError, 'post-reservation'):
                    encode(document, resource_codec=value)
                self.assertEqual(dumps.call_count, 1)
            self.assertTrue(value.budget.failed)
            self.assertEqual(value.budget.used, 2*len(expected))
            charged = value.budget.used
            with self.assertRaises(ValueError): encode(document, resource_codec=value)
            self.assertEqual(value.budget.used, charged)
            # Legacy no-codec path retains its output and no poisoned shared state.
            self.assertEqual(encode(document), expected)


if __name__ == '__main__':
    unittest.main()
