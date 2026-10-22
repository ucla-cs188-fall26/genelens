"""Generated fixtures only; no retained captures, browser or subprocess."""
import copy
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


m = load('link-native-input-latency')
fixtures = load('test-attribute-native-timeline')
BIG = -3344828189850441613


def input_event(identifier=BIG, timestamp=50101000, phase='b'):
    return {'name': 'InputLatency::KeyDown', 'cat': 'benchmark,latencyInfo',
            'ph': phase, 'pid': 7, 'tid': 8, 'id': '0x3a', 'ts': timestamp,
            'args': {'chrome_latency_info': {'trace_id': identifier,
                'is_coalesced': False, 'component_info': [
                    {'component_type': 'COMPONENT_INPUT_EVENT_LATENCY_ORIGINAL', 'time_us': timestamp},
                    {'component_type': 'COMPONENT_INPUT_EVENT_LATENCY_RENDERER_MAIN', 'time_us': timestamp + 300},
                    {'component_type': 'COMPONENT_INPUT_EVENT_LATENCY_FRAME_SWAP', 'time_us': timestamp + 20000}]}}}


def compositor_event(identifier=BIG, timestamp=50101000, phase='b'):
    return {'name': 'EventLatency', 'cat': 'cc,benchmark,input', 'ph': phase,
            'pid': 1, 'tid': 3, 'id2': {'local': '0x2a'}, 'ts': timestamp,
            'args': {'event_latency': {'event_latency_id': identifier,
                'display_trace_id': BIG - 1, 'surface_frame_trace_id': BIG - 2,
                'event_type': 'KEY_PRESSED', 'has_high_latency': True}}}


class Tests(unittest.TestCase):
    def fixture(self, extra=None, mutation=None):
        def mutate(trace, observation, metadata):
            trace['traceEvents'] += copy.deepcopy(extra or [])
            if mutation:
                mutation(trace, observation, metadata)
        source = fixtures.Tests('test_all40_retained_first_key_union_not_nested_category_sum')
        values = source.fixture(mutate)
        return (*values, json.loads(values[1])['traceSha256'])

    def analyze(self, extra=None, mutation=None):
        return m.analyze(*self.fixture(extra, mutation))

    def test_real_all40_admission_and_exact_big_integer_cross_process_join(self):
        events = [input_event(), compositor_event(), input_event(phase='e', timestamp=50121000),
                  compositor_event(phase='e', timestamp=50121000)]
        result = self.analyze(events)
        self.assertEqual(len(result['operations']), 40)
        self.assertEqual(result['originalMarks'], 122)
        self.assertFalse(result['performanceAcceptance'])
        self.assertEqual(result['candidateCount'], 4)
        self.assertEqual(result['candidates'][0]['rawEvent'], events[0])
        decoded = json.loads(json.dumps(result))
        self.assertEqual(decoded['candidates'][0]['latencyId'], BIG)
        self.assertIs(type(decoded['candidates'][0]['latencyId']), int)
        self.assertEqual(result['explicitIdJoins'][0]['status'], 'unique-explicit-id')
        self.assertEqual(result['explicitIdJoins'][0]['latencyId'], BIG)
        self.assertEqual(result['operations'][0]['status'], 'unique-window-input')
        self.assertEqual(result['operations'][1]['status'], 'unmatched')
        intervals = result['candidates'][0]['recordedComponentIntervals']
        self.assertEqual([row['recordedElapsedUs'] for row in intervals], [300, 19700])
        self.assertEqual(len(result['literalNamespaceLifoPairs']), 2)

    def test_float_precision_loss_exponent_and_boolean_ids_rejected_not_coerced(self):
        for identifier in (float(BIG), 1.0, True, '123'):
            with self.subTest(identifier=identifier), self.assertRaises(ValueError):
                self.analyze([input_event(identifier)])
        event = input_event()
        event['id'] = float(2 ** 54)
        with self.assertRaises(ValueError):
            self.analyze([event])
        for invalid in (2 ** 63, -(2 ** 63) - 1):
            with self.assertRaises(ValueError):
                self.analyze([compositor_event(invalid)])

    def test_duplicate_coalesced_outside_unknown_phase_and_orphans_all_retained(self):
        duplicate = input_event()
        duplicate['args']['chrome_latency_info']['is_coalesced'] = True
        events = [input_event(), duplicate, compositor_event(), input_event(BIG + 1, 90000000),
                  compositor_event(BIG + 2, 49900000, 'e'), compositor_event(BIG + 3, 90000000, 'n')]
        result = self.analyze(events)
        self.assertEqual(result['candidateCount'], len(events))
        self.assertEqual([row['rawEvent'] for row in result['candidates']], events)
        join = next(row for row in result['explicitIdJoins'] if row['latencyId'] == BIG)
        self.assertEqual(join['status'], 'ambiguous-duplicate-id')
        self.assertEqual(result['operations'][0]['status'], 'ambiguous-inputs')
        self.assertEqual(result['candidates'][3]['possibleOperationIds'], [])
        self.assertTrue(result['orphanEndTraceIndices'])
        self.assertTrue(result['orphanBeginTraceIndices'])
        self.assertTrue(result['unpairableTraceIndices'])

    def test_raw_namespace_not_id_alone_pairs_and_cross_thread_async_retained(self):
        start = input_event()
        wrong_process = input_event(phase='e', timestamp=50102000)
        wrong_process['pid'] = 99
        wrong_category = input_event(phase='e', timestamp=50103000)
        wrong_category['cat'] = 'other'
        end = input_event(phase='e', timestamp=50104000)
        end['tid'] = 90
        result = self.analyze([start, wrong_process, wrong_category, end])
        self.assertEqual(len(result['literalNamespaceLifoPairs']), 1)
        self.assertEqual(result['literalNamespaceLifoPairs'][0]['recordedElapsedUs'], 3000)
        self.assertEqual(len(result['orphanEndTraceIndices']), 2)
        self.assertEqual(result['candidates'][-1]['rawEvent']['tid'], 90)

    def test_window_membership_not_nearest_and_ambiguous_windows_preserved(self):
        admitted = {'operations': [{'id': str(index), 'layout': 'generated', 'kind': 'generated',
                    'wholeRenderingUpdate': {'traceClockWindowsMs': {
                        'possible': [50100, 50120] if index < 2 else [60000 + index, 60000 + index + 1],
                        'certain': None}}} for index in range(40)]}
        result = m.linkage({'traceEvents': [input_event(), input_event(BIG + 1, 50121000)]}, admitted)
        self.assertEqual(result['candidates'][0]['possibleOperationIds'], ['0', '1'])
        self.assertEqual(result['candidates'][0]['windowAssociation'], 'ambiguous-windows')
        self.assertEqual(result['operations'][0]['status'], 'ambiguous-inputs')
        self.assertEqual(result['operations'][1]['status'], 'ambiguous-inputs')
        self.assertEqual(result['candidates'][1]['possibleOperationIds'], [], 'No nearest-operation assignment')
        self.assertEqual(len(result['operations']), 40)

    def test_duplicate_original_components_not_guessed_and_order_retained(self):
        event = input_event()
        rows = event['args']['chrome_latency_info']['component_info']
        rows.append(copy.deepcopy(rows[0]))
        result = self.analyze([event])
        self.assertEqual(result['candidates'][0]['originalComponentCount'], 2)
        self.assertEqual(result['candidates'][0]['possibleOperationIds'], [])
        self.assertEqual(result['candidates'][0]['rawEvent'], event)

    def test_all_original_pins_receipt_and_caps_fail_closed(self):
        values = self.fixture([input_event(), compositor_event()])
        for index in (2, 3, 4):
            changed = list(values)
            changed[index] = '0' * 64
            with self.subTest(index=index), self.assertRaises(ValueError):
                m.analyze(*changed)
        for field in ('originalOperations', 'originalMarks'):
            receipt = json.loads(values[1])
            receipt[field] = 1
            raw = json.dumps(receipt).encode()
            with self.subTest(field=field), self.assertRaises(ValueError):
                m.analyze(values[0], raw, values[2], hashlib.sha256(raw).hexdigest(), values[4])
        for cap in ('OUTPUT_LIMIT', 'CANDIDATE_LIMIT', 'EVENT_LIMIT'):
            with patch.object(m, cap, 0), self.assertRaises(ValueError):
                m.analyze(*values)

    def test_real_original_validator_rejects_missing_operation_censoring_and_loss(self):
        def missing(trace, observation, metadata):
            observation['operations'].pop()
        def censored(trace, observation, metadata):
            observation['operations'][0]['status'] = 'censored'
        def loss(trace, observation, metadata):
            metadata['dataLossOccurred'] = True
        for mutation in (missing, censored, loss):
            with self.subTest(mutation=mutation.__name__), self.assertRaises(ValueError):
                self.analyze([input_event()], mutation)

    def test_separate_keyboard_kind_view_preserves_original_keyup_ambiguity_all40(self):
        up = input_event(BIG + 1)
        up['name'] = 'InputLatency::KeyUp'
        released = compositor_event(BIG + 1)
        released['args']['event_latency']['event_type'] = 'KEY_RELEASED'
        events = [input_event(), compositor_event(), up, released]
        result = self.analyze(events)
        self.assertEqual(result['operations'][0]['status'], 'ambiguous-inputs')
        self.assertEqual(len(result['keyboardKindCompatibility']), 40)
        first = result['keyboardKindCompatibility'][0]
        self.assertEqual(first['originalAllCandidateStatus'], 'ambiguous-inputs')
        self.assertEqual(first['status'], 'unique-literal-kind-compatible')
        values = first['compatibleCandidates']
        self.assertEqual(len(values), 1)
        self.assertEqual(values[0]['latencyId'], BIG)
        self.assertEqual([row['recordedElapsedUs'] for row in values[0]['recordedEndpointIntervals']
                          if row['status'] == 'recorded-interval'], [20000])
        self.assertEqual(result['keyboardKindCompatibility'][1]['status'], 'unmatched-keydown')
        clicks = [row for row in result['keyboardKindCompatibility'] if row['status'] == 'not-interpreted-nonkeyboard']
        self.assertEqual(len(clicks), 20)
        self.assertEqual([row['rawEvent'] for row in result['candidates']], events)

    def test_duplicate_and_inverted_endpoints_preserve_raw_without_inventing_duration(self):
        for mode in ('duplicate-start', 'duplicate-end', 'inverted'):
            event = input_event()
            rows = event['args']['chrome_latency_info']['component_info']
            if mode == 'duplicate-start':
                rows.append(copy.deepcopy(rows[0]))
            elif mode == 'duplicate-end':
                rows.append(copy.deepcopy(rows[-1]))
            else:
                rows[-1]['time_us'] = rows[0]['time_us'] - 1
            with self.subTest(mode=mode):
                result = self.analyze([event, compositor_event()])
                interval = m.component_interval(event, 'COMPONENT_INPUT_EVENT_LATENCY_ORIGINAL',
                                                'COMPONENT_INPUT_EVENT_LATENCY_FRAME_SWAP')
                self.assertEqual(interval['status'], 'inverted' if mode == 'inverted' else 'ambiguous-components')
                self.assertNotIn('recordedElapsedUs', interval)
                if mode == 'duplicate-start':
                    self.assertEqual(result['candidates'][0]['possibleOperationIds'], [])
                    self.assertEqual(result['keyboardKindCompatibility'][0]['compatibleCandidates'], [])
                self.assertEqual(result['candidates'][0]['rawEvent'], event)
                self.assertEqual(len(result['operations']), 40)
                self.assertFalse(result['performanceAcceptance'])

    def test_kind_compatibility_never_hides_wrong_type_duplicates_coalescing_or_missing_components(self):
        wrong = compositor_event()
        wrong['args']['event_latency']['event_type'] = 'KEY_RELEASED'
        coalesced = input_event()
        coalesced['args']['chrome_latency_info']['is_coalesced'] = True
        for events in ([input_event(), wrong], [input_event(), compositor_event(), compositor_event()],
                       [coalesced, compositor_event()]):
            with self.subTest(events=events):
                result = self.analyze(events)
                self.assertEqual(result['keyboardKindCompatibility'][0]['status'],
                                 'ambiguous-or-unmatched-kind-compatible')
                self.assertEqual(result['candidateCount'], len(events))
        result = self.analyze([input_event(), compositor_event(), input_event(BIG + 1)])
        self.assertEqual(result['keyboardKindCompatibility'][0]['status'], 'ambiguous-keydowns')
        event = input_event()
        event['args']['chrome_latency_info']['component_info'].pop()
        result = self.analyze([event, compositor_event()])
        interval = result['keyboardKindCompatibility'][0]['compatibleCandidates'][0]['recordedEndpointIntervals'][0]
        self.assertEqual(interval['status'], 'missing')
        self.assertNotIn('recordedElapsedUs', interval)


if __name__ == '__main__':
    unittest.main()
