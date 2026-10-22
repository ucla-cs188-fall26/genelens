"""Pinned original40 literal input-latency links, not causal/performance acceptance.

Read-only, exact-integer JSON; no subprocess, browser, download or input writes.
"""
import argparse
import base64
import hashlib
import importlib.util
import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('input_links_base', HERE / 'attribute-native-timeline.py')
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
EVENT_LIMIT = 200000
CANDIDATE_LIMIT = 20000
OUTPUT_LIMIT = 8 * 1024 * 1024
ID_NAMES = {'id', 'id2', 'bind_id', 'flow_id', 'trace_id', 'event_latency_id',
            'display_trace_id', 'surface_frame_trace_id'}


def exact_ids(value, identifier=False, depth=0):
    if depth > 32:
        raise ValueError('Candidate metadata depth exceeds bound')
    if type(value) is dict:
        for key, item in value.items():
            exact_ids(item, identifier or key in ID_NAMES, depth + 1)
    elif type(value) is list:
        for item in value:
            exact_ids(item, identifier, depth + 1)
    elif identifier and type(value) not in (str, int):
        raise ValueError('Identifiers must be exact integers or literal strings, never floats/bools')


def namespace(event):
    """Literal scope key only; keep tid in the raw row, not as async identity."""
    if 'id2' in event:
        identifier = event['id2']
        if type(identifier) is not dict or len(identifier) != 1:
            return None
        scope, value = next(iter(identifier.items()))
        if scope not in ('local', 'global'):
            return None
        identity = ['id2', scope, value, event['pid'] if scope == 'local' else None]
    elif 'id' in event:
        # Legacy id semantics are not upgraded to global identity.
        identity = ['id', event['id'], event['pid']]
    else:
        return None
    return json.dumps([event['name'], event.get('cat', ''), event.get('scope'),
                       event.get('s'), identity], sort_keys=True, separators=(',', ':'))


def latency_payload(event):
    args = event.get('args', {})
    if type(args) is not dict:
        raise ValueError('Candidate args must be an object')
    key = 'event_latency' if event['name'] == 'EventLatency' else 'chrome_latency_info'
    payload = args.get(key)
    if payload is not None and type(payload) is not dict:
        raise ValueError('Malformed latency payload')
    return payload


def latency_id(event):
    payload = latency_payload(event)
    field = 'event_latency_id' if event['name'] == 'EventLatency' else 'trace_id'
    if payload is None or field not in payload:
        return None
    value = payload[field]
    if type(value) is not int or not -(2 ** 63) <= value < 2 ** 63:
        raise ValueError('Latency identity requires an exact signed64-bit JSON integer')
    return value


def components(event):
    payload = latency_payload(event) or {}
    rows = payload.get('component_info', [])
    if type(rows) is not list or len(rows) > 256:
        raise ValueError('Bounded component records required')
    for row in rows:
        if type(row) is not dict or type(row.get('component_type')) is not str or len(row['component_type']) > 256 or type(row.get('time_us')) is not int or row['time_us'] < 0:
            raise ValueError('Malformed recorded component')
    original = [row['time_us'] for row in rows if row['component_type'] == 'COMPONENT_INPUT_EVENT_LATENCY_ORIGINAL']
    ordered = sorted(enumerate(rows), key=lambda pair: (pair[1]['time_us'], pair[0]))
    intervals = []
    for (_, left), (_, right) in zip(ordered, ordered[1:]):
        intervals.append({'from': left['component_type'], 'to': right['component_type'],
                          'startUs': left['time_us'], 'endUs': right['time_us'],
                          'recordedElapsedUs': right['time_us'] - left['time_us']})
    return original, intervals


def component_interval(event, start_name, end_name):
    rows = (latency_payload(event) or {}).get('component_info', [])
    starts = [row['time_us'] for row in rows if row['component_type'] == start_name]
    ends = [row['time_us'] for row in rows if row['component_type'] == end_name]
    result = {'from': start_name, 'to': end_name, 'recordedStartsUs': starts, 'recordedEndsUs': ends}
    result['status'] = ('missing' if not starts or not ends else
                        'ambiguous-components' if len(starts) != 1 or len(ends) != 1 else
                        'inverted' if ends[0] < starts[0] else 'recorded-interval')
    if result['status'] == 'recorded-interval':
        result['recordedElapsedUs'] = ends[0] - starts[0]
    return result


def keyboard_compatibility(candidates, joins, operations):
    """Additional literal-type view; never rewrites all-candidate ambiguity."""
    by_index = {row['traceIndex']: row for row in candidates}
    by_id = {row['latencyId']: row for row in joins}
    result = []
    endpoint_pairs = [
        ('COMPONENT_INPUT_EVENT_LATENCY_ORIGINAL', 'COMPONENT_INPUT_EVENT_LATENCY_FRAME_SWAP'),
        ('COMPONENT_INPUT_EVENT_LATENCY_RENDERING_SCHEDULED_MAIN', 'COMPONENT_INPUT_EVENT_LATENCY_RENDERER_SWAP'),
        ('COMPONENT_DISPLAY_COMPOSITOR_RECEIVED_FRAME', 'COMPONENT_INPUT_EVENT_GPU_SWAP_BUFFER')]
    for operation in operations:
        entry = {'id': operation['id'], 'originalAllCandidateStatus': operation['status'],
                 'status': 'not-interpreted-nonkeyboard', 'compatibleCandidates': []}
        if operation['kind'] != 'keyboard-substitution':
            result.append(entry)
            continue
        for index in operation['inputBeginTraceIndices']:
            row = by_index[index]
            event = row['rawEvent']
            if event['name'] != 'InputLatency::KeyDown':
                continue
            join = by_id.get(row['latencyId'])
            matched, incompatible = [], []
            for right in join['eventLatencyBeginTraceIndices'] if join else []:
                target = by_index[right]['rawEvent']
                (matched if (latency_payload(target) or {}).get('event_type') == 'KEY_PRESSED' else incompatible).append(right)
            coalesced = (latency_payload(event) or {}).get('is_coalesced')
            entry['compatibleCandidates'].append({
                'inputBeginTraceIndex': index, 'latencyId': row['latencyId'],
                'keyPressedEventLatencyBeginTraceIndices': matched,
                'otherTypeEventLatencyBeginTraceIndices': incompatible,
                'explicitIdStatus': join['status'] if join else 'unmatched',
                'windowAssociation': row['windowAssociation'], 'isCoalesced': coalesced,
                'recordedEndpointIntervals': [component_interval(event, left, right) for left, right in endpoint_pairs]})
        values = entry['compatibleCandidates']
        if not values:
            entry['status'] = 'unmatched-keydown'
        elif len(values) != 1:
            entry['status'] = 'ambiguous-keydowns'
        else:
            value = values[0]
            entry['status'] = ('unique-literal-kind-compatible' if
                value['explicitIdStatus'] == 'unique-explicit-id' and
                len(value['keyPressedEventLatencyBeginTraceIndices']) == 1 and
                value['windowAssociation'] == 'unique-window' and value['isCoalesced'] is False else
                'ambiguous-or-unmatched-kind-compatible')
        result.append(entry)
    return result


def linkage(trace, admitted):
    events = trace.get('traceEvents')
    if type(events) is not list or len(events) > EVENT_LIMIT:
        raise ValueError('Bounded complete trace required')
    operations = admitted.get('operations', [])
    if len(operations) != 40 or len({op['id'] for op in operations}) != 40:
        raise ValueError('Every original40 operation required')
    candidates, inputs, compositor = [], {}, {}
    for index, event in enumerate(events):
        if type(event) is not dict:
            raise ValueError('Malformed raw event')
        name = event.get('name', '')
        if type(name) is not str or not (name.startswith('InputLatency::') or name == 'EventLatency'):
            continue
        if len(candidates) >= CANDIDATE_LIMIT:
            raise ValueError('Candidate cap exceeded; no partial output')
        if any(type(event.get(key)) is not int for key in ('pid', 'tid')) or not base.finite(event.get('ts')) or event['ts'] < 0 or type(event.get('ph')) is not str or type(event.get('cat', '')) is not str:
            raise ValueError('Malformed candidate namespace/timestamp')
        exact_ids(event)
        identifier = latency_id(event)
        original, intervals = components(event)
        op_ids = []
        if len(original) == 1:
            # Original component time is in trace clock. Whole rendering-update
            # POSSIBLE windows preserve calibrated uncertainty/quantization.
            # Membership is not a claim that the event caused the operation.
            point = original[0] / 1000
            op_ids = [op['id'] for op in operations if
                      op['wholeRenderingUpdate']['traceClockWindowsMs']['possible'][0] <= point <=
                      op['wholeRenderingUpdate']['traceClockWindowsMs']['possible'][1]]
        row = {'traceIndex': index, 'rawEvent': event, 'latencyId': identifier,
               'originalComponentCount': len(original), 'possibleOperationIds': op_ids,
               'windowAssociation': 'unique-window' if len(op_ids) == 1 else 'ambiguous-windows' if op_ids else 'unmatched',
               'recordedComponentIntervals': intervals}
        candidates.append(row)
        if event['ph'] == 'b' and identifier is not None:
            group = compositor if name == 'EventLatency' else inputs
            group.setdefault(identifier, []).append(index)
    # Retain complete raw candidates including unknown phases, orphan ends,
    # outside-window events, duplicate IDs and coalesced records.
    by_index = {row['traceIndex']: row for row in candidates}
    joins = []
    for identifier in sorted(set(inputs) | set(compositor)):
        left, right = inputs.get(identifier, []), compositor.get(identifier, [])
        joins.append({'latencyId': identifier, 'inputBeginTraceIndices': left,
                      'eventLatencyBeginTraceIndices': right,
                      'status': 'unique-explicit-id' if len(left) == len(right) == 1 else
                                'ambiguous-duplicate-id' if len(left) > 1 or len(right) > 1 else 'unmatched'})
    stacks, pairs, orphan_ends, unpairable = {}, [], [], []
    for row in sorted(candidates, key=lambda row: (row['rawEvent']['ts'], row['traceIndex'])):
        event, index = row['rawEvent'], row['traceIndex']
        key = namespace(event)
        if event['ph'] not in ('b', 'e') or key is None:
            unpairable.append(index)
            continue
        stack = stacks.setdefault(key, [])
        if event['ph'] == 'b':
            stack.append(index)
        elif stack:
            begin = stack.pop()
            pairs.append({'beginTraceIndex': begin, 'endTraceIndex': index,
                          'literalNamespace': key,
                          'recordedElapsedUs': event['ts'] - by_index[begin]['rawEvent']['ts']})
        else:
            orphan_ends.append(index)
    op_rows = []
    for operation in operations:
        indices = [row['traceIndex'] for row in candidates if operation['id'] in row['possibleOperationIds']]
        begins = [index for index in indices if by_index[index]['rawEvent']['ph'] == 'b' and by_index[index]['rawEvent']['name'].startswith('InputLatency::')]
        op_rows.append({'id': operation['id'], 'layout': operation['layout'], 'kind': operation['kind'],
                        'traceClockWindowsMs': operation['wholeRenderingUpdate']['traceClockWindowsMs'],
                        'candidateTraceIndices': indices, 'inputBeginTraceIndices': begins,
                        'status': 'unique-window-input' if len(begins) == 1 and by_index[begins[0]]['windowAssociation'] == 'unique-window' else 'ambiguous-inputs' if begins else 'unmatched'})
    return {'traceEventCount': len(events), 'candidateCount': len(candidates),
            'candidates': candidates, 'explicitIdJoins': joins, 'operations': op_rows,
            'keyboardKindCompatibility': keyboard_compatibility(candidates, joins, op_rows),
            'literalNamespaceLifoPairs': pairs, 'orphanEndTraceIndices': orphan_ends,
            'orphanBeginTraceIndices': sorted(index for stack in stacks.values() for index in stack),
            'unpairableTraceIndices': unpairable}


def analyze(report_raw, validation_raw, report_sha, validation_sha, trace_sha):
    admitted = base.analyze(report_raw, validation_raw, report_sha, validation_sha)
    base.runner.policy.authorized(trace_sha, 'Explicit retained trace')
    if admitted['traceSha256'] != trace_sha:
        raise ValueError('Explicit trace identity mismatch')
    report = base.decode(report_raw)
    attachments = []
    def walk(suite):
        for spec in suite.get('specs', []):
            for test in spec.get('tests', []):
                for result in test.get('results', []):
                    attachments.extend(result.get('attachments', []))
        for child in suite.get('suites', []):
            walk(child)
    walk(report)
    raw = base64.b64decode(next(item for item in attachments if item.get('name') == 'browser-timeline-trace')['body'], validate=True)
    if hashlib.sha256(raw).hexdigest() != trace_sha:
        raise ValueError('Decoded trace SHA256 mismatch')
    result = {'schema': 'biolens-native-input-latency-links/1', 'diagnosticOnly': True,
              'performanceAcceptance': False, 'reportSha256': report_sha,
              'validationSha256': validation_sha, 'traceSha256': trace_sha,
              'originalMarks': admitted['originalMarks'],
              'inferredTraceClockOffsetMs': admitted['inferredTraceClockOffsetMs'],
              **linkage(base.decode(raw), admitted),
              'limitations': 'Exact integer JSON reader required; IDs beyond2^53 must never be parsed as floating Numbers. All40 original operations and all raw InputLatency/EventLatency candidates retained, including outside-window/coalesced/duplicate/unmatched/non-b/e events. Explicit payload-ID equality is not causal content inclusion. Operation association is possible calibrated-window membership, never nearest timestamp. Separate keyboardKindCompatibility is only literal InputLatency::KeyDown plus EventLatency.KEY_PRESSED type compatibility; it does not rewrite original ambiguity or establish causality. Nonkeyboard kinds are not interpreted; no click/MouseUp equivalence is inferred. Namespace LIFO pairs are literal matching, not version-verified emitter semantics. Component elapsed intervals and nested async intervals are not exclusive CPU/app/GPU/paint/photon cost; do not sum them. No new capture or performance acceptance.'}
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
