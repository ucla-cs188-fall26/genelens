"""Generated offline traces only; no captured-artifact reads or process execution."""
import base64
import copy
import hashlib
import importlib.util
import json
import pathlib
import unittest

HERE = pathlib.Path(__file__).resolve().parent


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), HERE / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


m = load('attribute-native-timeline')
fixtures = load('test-quiet-native-frozen')


class Tests(unittest.TestCase):
    def fixture(self, mutate=None):
        source = fixtures.Tests('test_timeline_complete_real_mark_contract_and_conservative_clock_bounds')
        trace, observation, metadata, encode = source.timeline_evidence()
        for operation in observation['operations']:
            operation['layout'] = operation['id'].split('-')[0]
            operation['kind'] = 'keyboard-substitution' if '-key-' in operation['id'] else 'dock-toggle'
        # Nested/overlapping complete events on the actual mark thread. One
        # distinct-thread event demonstrates that no renderer-thread work is
        # silently relabelled as main-thread work.
        trace['traceEvents'] += [
            {'name': 'RunTask', 'cat': 'devtools.timeline', 'ph': 'X', 'pid': 1, 'tid': 2,
             'ts': 50100000, 'dur': 60000},
            {'name': 'FunctionCall', 'cat': 'devtools.timeline', 'ph': 'X', 'pid': 1, 'tid': 2,
             'ts': 50101000, 'dur': 20000, 'args': {'data': {'url': 'http://fixture/app.js', 'lineNumber': 10}}},
            {'name': 'Layout', 'cat': 'devtools.timeline', 'ph': 'X', 'pid': 1, 'tid': 2,
             'ts': 50115000, 'dur': 15000},
            {'name': 'OtherThread', 'cat': 'devtools.timeline', 'ph': 'X', 'pid': 1, 'tid': 3,
             'ts': 50100000, 'dur': 60000}]
        if mutate:
            mutate(trace, observation, metadata)
        attachments = encode()
        attachments.append({'name': 'event-timing-observations', 'contentType': 'application/json',
                            'body': base64.b64encode(json.dumps(observation).encode()).decode()})
        report = {'specs': [{'id': 'original-id', 'file': m.runner.policy.CASE,
                            'title': m.runner.policy.TITLE, 'tests': [{'expectedStatus': 'passed',
                            'results': [{'status': 'passed', 'retry': 0, 'attachments': attachments}]}]}]}
        report_raw = json.dumps(report).encode(); report_sha = hashlib.sha256(report_raw).hexdigest()
        details = m.runner.validate_timeline(attachments, observation)
        validation = {'timelineDiagnosticOnly': True, 'diagnosticOnly': True, 'quietNativeOnly': False,
                      'strictAcceptance': False, 'originalOperations': 40, 'reportSha256': report_sha,
                      'device': observation['device'], **details}
        validation_raw = json.dumps(validation).encode()
        return report_raw, validation_raw, report_sha, hashlib.sha256(validation_raw).hexdigest()

    def test_all40_retained_first_key_union_not_nested_category_sum(self):
        result = m.analyze(*self.fixture())
        self.assertEqual(len(result['operations']), 40)
        self.assertEqual(result['operations'][0]['id'], 'Studio-key-0')
        self.assertEqual(result['operations'][20]['id'], 'Immersive-key-0')
        self.assertFalse(result['performanceAcceptance']); self.assertEqual(result['originalMarks'], 122)
        first = result['operations'][0]['wholeRenderingUpdate']
        self.assertGreater(first['allMainThreadCompleteEventsPossibleUnionMs'], 50)
        self.assertLessEqual(first['allMainThreadCompleteEventsPossibleUnionMs'], 60)
        names = {item['name'] for item in first['topTaskCategories']}
        self.assertEqual(names, {'RunTask', 'FunctionCall', 'Layout'})
        self.assertGreater(sum(item['possibleClippedUnionMs'] for item in first['topTaskCategories']), first['allMainThreadCompleteEventsPossibleUnionMs'])
        function = next(item for item in first['topTaskCategories'] if item['name'] == 'FunctionCall')
        self.assertEqual(function['recordedFirstEventCallsite'], {'url': 'http://fixture/app.js', 'lineNumber': 10})
        self.assertGreater(result['operations'][1]['wholeRenderingUpdate']['possibleWindowUncoveredByCompleteEventsMs'], 0)
        self.assertEqual(result['operations'][1]['wholeRenderingUpdate']['topTaskCategories'], [])
        self.assertIn('unknown', result['operations'][1]['wholeRenderingUpdate']['absenceMeaning'])

    def test_window_intersection_and_envelope_keep_offset_and_quantization(self):
        entry = {'startTime': 100, 'processingStart': 102, 'processingEnd': 105}
        whole = m.windows(entry, 24, [1000, 1002])
        self.assertEqual(whole, {'certain': [1102, 1120], 'possible': [1100, 1130]})
        self.assertEqual(m.windows(entry, 24, [1000, 1002], True), {'certain': [1107, 1120], 'possible': [1105, 1130]})
        narrow = m.windows(entry, 8, [1000, 1020], True)
        self.assertIsNone(narrow['certain']); self.assertEqual(narrow['possible'], [1105, 1132])
        self.assertEqual(m.interval_union([(1105, 1132)], narrow['certain']), 0)

    def test_union_holes_overlap_repeated_intervals_and_boundary_clipping(self):
        spans = [(0, 10), (2, 4), (0, 10), (8, 12), (20, 22)]
        self.assertEqual(m.interval_union(spans, [1, 21]), 12)
        self.assertEqual(m.interval_union(spans, [12, 20]), 0)
        for spans, window in (([(1, 0)], [0, 2]), ([(0, float('nan'))], [0, 2]), ([], [2, 1])):
            with self.subTest(spans=spans, window=window), self.assertRaises(ValueError):
                m.interval_union(spans, window)

    def test_report_and_validation_raw_pins_and_replayed_receipt_must_match(self):
        report, validation, report_sha, validation_sha = self.fixture()
        for args in ((report, validation, '0' * 64, validation_sha),
                     (report, validation, report_sha, '0' * 64)):
            with self.assertRaises(ValueError): m.analyze(*args)
        for field, value in (('inferredTraceClockOffsetMs', [0, 1]), ('traceSha256', '0' * 64),
                             ('originalOperations', 39), ('strictAcceptance', True), ('traceBytes', 1)):
            changed = json.loads(validation); changed[field] = value; raw = json.dumps(changed).encode()
            with self.subTest(field=field), self.assertRaises(ValueError):
                m.analyze(report, raw, report_sha, hashlib.sha256(raw).hexdigest())

    def test_report_tamper_cannot_hide_missing_operation_or_partial_trace(self):
        report, validation, report_sha, validation_sha = self.fixture()
        for mutation in ('operation', 'partial', 'unknown', 'test-identity', 'retry'):
            value = json.loads(report); spec = value['specs'][0]; result = spec['tests'][0]['results'][0]
            if mutation == 'test-identity': spec['file'] = 'other.spec.js'
            elif mutation == 'retry': result['retry'] = 1
            elif mutation == 'unknown': result['attachments'].append({'name': 'main-thread-cpu-profile', 'body': 'e30='})
            else:
                attachment = next(item for item in result['attachments'] if item['name'] == 'event-timing-observations')
                observation = json.loads(base64.b64decode(attachment['body']))
                if mutation == 'operation': observation['operations'].pop(0)
                else: observation['timelineInstrumentation']['truncated'] = True
                attachment['body'] = base64.b64encode(json.dumps(observation).encode()).decode()
            raw = json.dumps(value).encode()
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                m.analyze(raw, validation, hashlib.sha256(raw).hexdigest(), validation_sha)

    def test_malformed_task_clock_bounds_and_metadata_fail_closed(self):
        for event in ({'ts': 0, 'dur': -1}, {'ts': float('inf'), 'dur': 1}, {'ts': 1, 'dur': 2, 'name': 'x' * 2049}):
            trace = {'traceEvents': [{'name': 'Task', 'cat': 'devtools.timeline', 'ph': 'X', 'pid': 1, 'tid': 2, **event}]}
            with self.subTest(event=event), self.assertRaises(ValueError): m.main_thread_tasks(trace, [1, 2])
        entry = {'startTime': 100, 'processingStart': 102, 'processingEnd': 105}
        for duration, offset in ((-1, [0, 1]), (24, [2, 1]), (float('nan'), [0, 1])):
            with self.assertRaises(ValueError): m.windows(entry, duration, offset)


if __name__ == '__main__':
    unittest.main()
