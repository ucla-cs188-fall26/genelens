"""Generated fixtures only. No captures, browser, subprocess or measured cost."""
import hashlib
import importlib.util
import json
import pathlib
import unittest
from unittest.mock import patch

HERE = pathlib.Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), HERE / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


m = load('inventory-native-timeline')
fixtures = load('test-attribute-native-timeline')


class Tests(unittest.TestCase):
    def fixture(self, mutate=None):
        source = fixtures.Tests('test_all40_retained_first_key_union_not_nested_category_sum')
        values = source.fixture(mutate)
        return (*values, json.loads(values[1])['traceSha256'])

    def test_full40_replayed_and_literal_thread_phase_inventory_not_cpu_sum(self):
        def mutate(trace, observation, metadata):
            trace['traceEvents'] += [
                {'name': 'BeginMainFrame', 'cat': 'frame', 'ph': 'B', 'pid': 1, 'tid': 3,
                 'ts': 50101000, 'id2': {'local': 'frame-7'}},
                {'name': 'BeginMainFrame', 'cat': 'frame', 'ph': 'E', 'pid': 1, 'tid': 3,
                 'ts': 50140000, 'args': {'data': {'frame': 'frame-7', 'layerTreeId': 42}}},
                {'name': 'DrawFrame', 'cat': 'frame', 'ph': 'I', 'pid': 2, 'tid': 4,
                 'ts': 50120000, 'args': {'data': {'frame': 'frame-7'}}}]
        result = m.expand_inventory(m.analyze(*self.fixture(mutate)))
        self.assertFalse(result['performanceAcceptance'])
        self.assertEqual(len(result['operations']), 40)
        self.assertEqual(result['operations'][0]['id'], 'Studio-key-0')
        self.assertEqual(result['operations'][20]['id'], 'Immersive-key-0')
        self.assertEqual(sum(row['count'] for row in result['literalEventInventory']), result['eventCount'])
        rows = result['selectedEvents']
        self.assertEqual(len({row['traceIndex'] for row in rows}), len(rows))
        self.assertEqual(rows, sorted(rows, key=lambda row: (row['traceIntervalMs'][0], row['traceIndex'])))
        begin = next(row for row in rows if row['name'] == 'BeginMainFrame' and row['phase'] == 'B')
        self.assertEqual(begin['traceIntervalMs'][0], begin['traceIntervalMs'][1], 'No inferred B/E duration')
        self.assertEqual(begin['literalIdentifiers'], {'id2.local': 'frame-7'})
        self.assertFalse(begin['mainThread'])
        draw = next(row for row in rows if row['name'] == 'DrawFrame')
        self.assertEqual(draw['thread'], [2, 4])
        self.assertEqual(draw['literalIdentifiers'], {'args.data.frame': 'frame-7'})
        first = result['operations'][0]
        self.assertIn(begin['traceIndex'], first['orderedTraceIndices'])
        self.assertIn(draw['traceIndex'], first['orderedTraceIndices'])
        self.assertLessEqual(first['mainCompleteEventCoverage']['wholePossibleUnionMs'], 60)
        self.assertGreater(result['operations'][1]['mainCompleteEventCoverage']['postKeydownPossibleUnknownGapMs'], 0)
        self.assertIn('not idle/GPU/photon', result['limitations'])

    def test_edge_contacts_kept_but_do_not_create_positive_occupancy(self):
        self.assertTrue(m.contacts([0, 1], [1, 2]))
        self.assertTrue(m.contacts([2, 2], [1, 2]))
        self.assertFalse(m.contacts([0, 0.9], [1, 2]))
        self.assertFalse(m.contacts([1, 2], None))
        self.assertEqual(m.base.interval_union([[0, 1], [2, 2]], [1, 2]), 0)

    def test_raw_report_validation_and_trace_hashes_required(self):
        values = self.fixture()
        for index in (2, 3, 4):
            changed = list(values); changed[index] = '0' * 64
            with self.subTest(index=index), self.assertRaises(ValueError):
                m.analyze(*changed)
        receipt = json.loads(values[1]); receipt['originalOperations'] = 39
        raw = json.dumps(receipt).encode()
        with self.assertRaises(ValueError):
            m.analyze(values[0], raw, values[2], hashlib.sha256(raw).hexdigest(), values[4])

    def test_literal_identifiers_do_not_copy_payload_or_join_across_processes(self):
        event = {'id2': {'global': 'a'}, 'args': {'data': {'frame': 'f', 'sequence_id': 3,
                 'request': {'secretPayload': 'not exported'}, 'stackTrace': [{'frame': 'not traversed'}]}}}
        self.assertEqual(m.literal_ids(event), {'id2.global': 'a', 'args.data.frame': 'f', 'args.data.sequence_id': 3})
        with self.assertRaises(ValueError):
            m.literal_ids({'args': {'data': {'frame': ['not a scalar']}}})

    def test_malformed_complete_event_and_caps_fail_without_partial_output(self):
        with self.assertRaises(ValueError):
            m.event_record({'name': 'Paint', 'ph': 'X', 'pid': 1, 'tid': 2, 'ts': 10, 'dur': -1}, 0, [1, 2])
        values = self.fixture()
        for name in ('EVENT_LIMIT', 'GROUP_LIMIT', 'SELECTED_LIMIT', 'OUTPUT_LIMIT'):
            with self.subTest(name=name), patch.object(m, name, 0), self.assertRaises(ValueError):
                m.analyze(*values)

    def test_factoring_roundtrip_all_fields_types_unicode_and_all40(self):
        def mutate(trace, observation, metadata):
            trace['traceEvents'].append({'name': 'Literal µ frame', 'cat': 'render', 'ph': 'X',
                'pid': 3, 'tid': 7, 'ts': 50101000, 'dur': 250,
                'id2': {'local': '17', 'global': 17}, 'args': {'data': {
                    'frame': '17', 'layer_id': 17.0,
                    'url': 'file:///scene-µ.js', 'functionName': 'render',
                    'stackTrace': [{'functionName': 'α', 'url': 'file:///scene-µ.js',
                                    'lineNumber': 12, 'columnNumber': 4}]}}})
        values = self.fixture(mutate)
        # Capture the complete original schema1 payload BEFORE factoring. This
        # changes representation only in a generated pure fixture, not admission.
        with patch.object(m, 'factor_inventory', side_effect=lambda value: value):
            original = m.analyze(*values)
        encoded = m.analyze(*values)
        self.assertEqual(encoded['schema'], m.FACTORED_SCHEMA)
        roundtripped = m.expand_inventory(json.loads(json.dumps(encoded, allow_nan=False)))
        self.assertEqual(roundtripped, original, 'Every original field/value and row retained')
        self.assertEqual(len(roundtripped['operations']), 40)
        row = next(row for row in roundtripped['selectedEvents'] if row['name'] == 'Literal µ frame')
        self.assertIs(type(row['literalIdentifiers']['id2.local']), str)
        self.assertIs(type(row['literalIdentifiers']['id2.global']), int)
        self.assertIs(type(row['literalIdentifiers']['args.data.layer_id']), float)
        self.assertEqual(row['thread'], [3, 7])
        self.assertEqual(row['recordedCallsite']['stackPrefix'][0]['functionName'], 'α')

    def test_repeated_metadata_fits_without_raising_cap_or_removing_rows(self):
        with patch.object(m, 'factor_inventory', side_effect=lambda value: value):
            original = m.analyze(*self.fixture())
        template = original['selectedEvents'][0]
        original['selectedEvents'] = [{**template, 'traceIndex': index,
            'name': 'Repeated renderer event ' + 'x' * 512,
            'recordedCallsite': {'url': 'file:///scene-' + 'x' * 1024 + '.js',
                                 'functionName': 'render'},
            'literalIdentifiers': {'args.data.frame': 'same-frame', 'id2.local': 'same-id'}}
            for index in range(12000)]
        original['selectedEventCount'] = 12000
        raw_size = len(json.dumps(original, allow_nan=False).encode())
        encoded = m.factor_inventory(original)
        self.assertGreater(raw_size, m.OUTPUT_LIMIT)
        self.assertLess(len(json.dumps(encoded, allow_nan=False).encode()), m.OUTPUT_LIMIT)
        self.assertEqual(m.OUTPUT_LIMIT, 8 * 1024 * 1024)
        self.assertEqual(m.expand_inventory(encoded), original)
        self.assertEqual(len(encoded['selectedEvents']), 12000)

    def test_malformed_factored_references_columns_and_metadata_fail_closed(self):
        encoded = m.analyze(*self.fixture())
        mutations = [lambda value: value['encoding']['eventColumns'].append('unknown'),
                     lambda value: value['selectedEvents'][0].__setitem__(3, -1),
                     lambda value: value['selectedEvents'][0].__setitem__(1, True),
                     lambda value: value['selectedEvents'][0].pop(),
                     lambda value: value['encoding']['metadata'][0].__setitem__(0, 'unknown-tag')]
        for mutate in mutations:
            value = json.loads(json.dumps(encoded))
            mutate(value)
            with self.assertRaises(ValueError):
                m.expand_inventory(value)


if __name__ == '__main__':
    unittest.main()
