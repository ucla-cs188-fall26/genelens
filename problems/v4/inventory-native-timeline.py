"""Pinned offline original40 event inventory; no execution or acceptance authority.

Replays the existing timeline validator/clock proof, retains literal event order
and identifiers, and does not infer causal links from matching frame identifiers.
"""
import argparse
import base64
import hashlib
import importlib.util
import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('inventory_timeline_base', HERE / 'attribute-native-timeline.py')
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
EVENT_LIMIT = 200000
GROUP_LIMIT = 8192
SELECTED_LIMIT = 30000
OUTPUT_LIMIT = 8 * 1024 * 1024
ID_KEYS = {'id', 'id2', 'bind_id', 'flow_id', 'frame', 'frameid', 'frame_id',
           'frame_tree_node_id', 'frametreenodeid', 'layerid',
           'layer_id', 'layertreeid', 'layer_tree_id', 'sequenceid', 'sequence_id',
           'sourceframenumber', 'trace_id'}


def literal_ids(event):
    """Only literal scalar identifiers, with their exact paths; no implicit joins."""
    found = {}
    def walk(value, path='', depth=0, identifier_context=False):
        if depth > 8:
            raise ValueError('Identifier metadata depth exceeds bound')
        if type(value) is not dict:
            return
        for key, item in value.items():
            if type(key) is not str or len(key) > 256:
                raise ValueError('Malformed metadata key')
            location = path + '.' + key if path else key
            if identifier_context or key.lower() in ID_KEYS:
                if type(item) in (str, int) or base.finite(item):
                    if type(item) is str:
                        base.bounded_text(item, 512)
                    found[location] = item
                elif type(item) is dict:
                    walk(item, location, depth + 1, True)
                elif item is not None:
                    raise ValueError('Nonliteral frame/flow identifier')
            elif type(item) is dict:
                walk(item, location, depth + 1)
            if len(found) > 64:
                raise ValueError('Identifier count exceeds bound')
    # Do not traverse arbitrary argument arrays or copy request payloads.
    walk({key: value for key, value in event.items() if key in ('id', 'id2', 'bind_id', 'flow_id', 'args')})
    return found


def event_record(event, index, main_thread):
    if type(event) is not dict:
        raise ValueError('Malformed trace event')
    name = base.bounded_text(event.get('name', ''), 2048)
    category = base.bounded_text(event.get('cat', ''), 4096)
    phase = base.bounded_text(event.get('ph', ''), 16)
    pid, tid = event.get('pid'), event.get('tid')
    if type(pid) is not int or type(tid) is not int:
        raise ValueError('Explicit integer thread identity required')
    timestamp = event.get('ts')
    if timestamp is None:
        return None
    if not base.finite(timestamp) or timestamp < 0:
        raise ValueError('Malformed event timestamp')
    end = timestamp
    if phase == 'X':
        duration = event.get('dur')
        if not base.finite(duration) or duration < 0 or not base.finite(timestamp + duration):
            raise ValueError('Malformed complete-event duration')
        end += duration
    return {'traceIndex': index, 'thread': [pid, tid], 'mainThread': [pid, tid] == main_thread,
            'name': name, 'category': category, 'phase': phase,
            'traceIntervalMs': [timestamp / 1000, end / 1000]}


def contacts(interval, window):
    # Include exact edge contacts; these do not establish positive overlap.
    return window is not None and interval[1] >= window[0] and interval[0] <= window[1]


def inventory(trace, attribution):
    events = trace.get('traceEvents')
    if type(events) is not list or len(events) > EVENT_LIMIT:
        raise ValueError('Bounded complete trace event list required')
    operations = attribution['operations']
    if len(operations) != 40 or len({operation['id'] for operation in operations}) != 40:
        raise ValueError('All40 unique operations required')
    main = attribution['traceMainThread']
    groups, records, missing_timestamp = {}, [], 0
    all_windows = [operation['wholeRenderingUpdate']['traceClockWindowsMs']['possible'] for operation in operations]
    for index, event in enumerate(events):
        row = event_record(event, index, main)
        key = (event.get('pid'), event.get('tid'), event.get('ph', ''), event.get('name', ''), event.get('cat', ''))
        groups[key] = groups.get(key, 0) + 1
        if len(groups) > GROUP_LIMIT:
            raise ValueError('Event inventory groups exceed bound; no partial output')
        if row is None:
            missing_timestamp += 1
            continue
        if not any(contacts(row['traceIntervalMs'], window) for window in all_windows):
            continue
        row['literalIdentifiers'] = literal_ids(event)
        row['recordedCallsite'] = base.task_lead(event)
        records.append(row)
        if len(records) > SELECTED_LIMIT:
            raise ValueError('Selected event count exceeds bound; no partial output')
    records.sort(key=lambda row: (row['traceIntervalMs'][0], row['traceIndex']))
    output_operations = []
    for operation in operations:
        whole = operation['wholeRenderingUpdate']
        post = operation['afterNativeProcessing']
        window = whole['traceClockWindowsMs']['possible']
        post_window = post['traceClockWindowsMs']['possible']
        selected = [row for row in records if contacts(row['traceIntervalMs'], window)]
        output_operations.append({'id': operation['id'], 'layout': operation['layout'], 'kind': operation['kind'],
            'eventTimingDurationMs': operation['eventTimingDurationMs'],
            'wholeWindow': whole['traceClockWindowsMs'], 'afterKeydownProcessingWindow': post['traceClockWindowsMs'],
            'orderedTraceIndices': [row['traceIndex'] for row in selected],
            'afterKeydownOrderedTraceIndices': [row['traceIndex'] for row in selected if contacts(row['traceIntervalMs'], post_window)],
            'edgeContactTraceIndices': [row['traceIndex'] for row in selected if row['traceIntervalMs'][1] == window[0] or row['traceIntervalMs'][0] == window[1]],
            'mainCompleteEventCoverage': {
                'wholeCertainUnionMs': whole['allMainThreadCompleteEventsCertainUnionMs'],
                'wholePossibleUnionMs': whole['allMainThreadCompleteEventsPossibleUnionMs'],
                'postKeydownCertainUnionMs': post['allMainThreadCompleteEventsCertainUnionMs'],
                'postKeydownPossibleUnionMs': post['allMainThreadCompleteEventsPossibleUnionMs'],
                'postKeydownCertainUnknownGapMs': post['certainWindowUncoveredByCompleteEventsMs'],
                'postKeydownPossibleUnknownGapMs': post['possibleWindowUncoveredByCompleteEventsMs']}})
    return {'eventCount': len(events), 'eventsWithoutTimestamp': missing_timestamp,
            'eventsOutsideAllPossibleOperationWindows': len(events) - missing_timestamp - len(records),
            'selectedEventCount': len(records), 'selectedEvents': records,
            'literalEventInventory': [{'thread': [pid, tid], 'phase': phase, 'name': name, 'category': category, 'count': count}
                for (pid, tid, phase, name, category), count in sorted(groups.items())],
            'operations': output_operations}


def analyze(report_raw, validation_raw, report_sha, validation_sha, trace_sha):
    # This independently replays all40/122 marks, clock interval, original case,
    # trace completeness, byte caps, retry0 and exact validation/report binding.
    admitted = base.analyze(report_raw, validation_raw, report_sha, validation_sha)
    base.runner.policy.authorized(trace_sha, 'Explicit original trace SHA256')
    if admitted['traceSha256'] != trace_sha:
        raise ValueError('Explicit trace identity differs from validated receipt')
    report = base.decode(report_raw)
    attachments = []
    def collect(suite):
        for spec in suite.get('specs', []):
            for test in spec.get('tests', []):
                for result in test.get('results', []):
                    attachments.extend(result.get('attachments', []))
        for child in suite.get('suites', []):
            collect(child)
    collect(report)
    item = next(item for item in attachments if item.get('name') == 'browser-timeline-trace')
    raw = base64.b64decode(item['body'], validate=True)
    if hashlib.sha256(raw).hexdigest() != trace_sha:
        raise ValueError('Decoded original trace SHA256 mismatch')
    result = {'schema': 'biolens-native-timeline-literal-inventory/1', 'diagnosticOnly': True,
        'performanceAcceptance': False, 'reportSha256': report_sha, 'validationSha256': validation_sha,
        'traceSha256': trace_sha, 'originalMarks': admitted['originalMarks'],
        'traceMainThread': admitted['traceMainThread'], 'inferredTraceClockOffsetMs': admitted['inferredTraceClockOffsetMs'],
        **inventory(base.decode(raw), admitted),
        'limitations': 'All40 original operations and every trace phase/thread inventory retained. Event table retains all threads/phases contacting any conservative operation window, including automation and exact edge contacts. Only complete-X main-thread interval unions describe coverage, never exclusive CPU; nested categories must not be summed. Non-X points are not paired into durations. Literal frame/layer/flow identifiers are not causal links, unique across processes or proof of presentation. Unknown gaps are not idle/GPU/photon latency. afterKeydown excludes only the recorded keydown handler, not later native input/default actions. No cross-capture timestamp fusion or latency acceptance.'}
    if len(json.dumps(result, allow_nan=False).encode('utf8')) > OUTPUT_LIMIT:
        raise ValueError('Output cap exceeded; no partial output')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('report', 'report-sha256', 'validation', 'validation-sha256', 'trace-sha256'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    result = analyze(base.pinned(args.report, args.report_sha256, base.REPORT_LIMIT),
        base.pinned(args.validation, args.validation_sha256, 1024 * 1024),
        args.report_sha256, args.validation_sha256, args.trace_sha256)
    print(json.dumps(result, sort_keys=True, allow_nan=False, separators=(',', ':')))


if __name__ == '__main__':
    main()
