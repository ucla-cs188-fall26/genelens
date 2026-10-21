"""Read-only original40 timeline attribution with conservative clock/quantization bounds.

No browser, subprocess, gate, capture mutation, median offset or acceptance claim.
"""
import argparse
import base64
import hashlib
import importlib.util
import json
import math
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('timeline_attribution_policy', HERE / 'run-quiet-native-frozen.py')
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
REPORT_LIMIT = 64 * 1024 * 1024
OUTPUT_LIMIT = 2 * 1024 * 1024


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON key')
        result[key] = value
    return result


def decode(raw):
    return json.loads(raw.decode('utf-8-sig'), object_pairs_hook=unique,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError('Nonfinite JSON')))


def pinned(path, pin, limit):
    runner.policy.authorized(pin, 'Explicit retained artifact')
    path = pathlib.Path(path)
    if not path.is_absolute():
        raise ValueError('Absolute retained artifact path required')
    raw = runner.base.raw(path, limit)
    if hashlib.sha256(raw).hexdigest() != pin:
        raise ValueError('Retained artifact SHA256 mismatch')
    return raw


def interval_union(intervals, window):
    """Clipped union; nesting and overlapping category events never add twice."""
    if any(not finite(left) or not finite(right) or right < left for left, right in intervals):
        raise ValueError('Invalid complete-event interval')
    if window is None:
        return 0.0
    start, end = window
    if not finite(start) or not finite(end) or end < start:
        raise ValueError('Invalid clipping interval')
    clipped = sorted((max(start, left), min(end, right)) for left, right in intervals
                     if right > start and left < end)
    total, previous = 0.0, start
    for left, right in clipped:
        if right > left:
            total += max(0.0, right - max(left, previous))
            previous = max(previous, right)
    return total


def windows(entry, duration, offset, after_processing=False):
    low, high = offset
    if not all(finite(value) for value in (low, high, duration, *[entry.get(key) for key in ('startTime', 'processingStart', 'processingEnd')])) or low > high or duration < 0:
        raise ValueError('Invalid operation clock bounds')
    start = entry['processingEnd'] if after_processing else entry['startTime']
    finish_low = max(entry['processingEnd'], entry['startTime'] + duration - 4)
    finish_high = entry['startTime'] + duration + 4
    if not 0 <= entry['startTime'] <= entry['processingStart'] <= entry['processingEnd'] <= finish_high:
        raise ValueError('Invalid Event Timing bounds')
    certain = [start + high, finish_low + low]
    return {'certain': certain if certain[0] <= certain[1] else None,
            'possible': [start + low, finish_high + high]}


def bounded_text(value, limit):
    if type(value) is not str or len(value) > limit:
        raise ValueError('Unbounded or malformed task metadata')
    return value


def main_thread_tasks(trace, thread):
    tasks = []
    for event in trace['traceEvents']:
        if event.get('ph') != 'X' or [event.get('pid'), event.get('tid')] != thread:
            continue
        timestamp, duration = event.get('ts'), event.get('dur')
        if not finite(timestamp) or not finite(duration) or timestamp < 0 or duration < 0 or not finite(timestamp + duration):
            raise ValueError('Malformed main-thread complete event')
        name = bounded_text(event.get('name'), 2048)
        category = bounded_text(event.get('cat', ''), 4096)
        tasks.append({'name': name, 'category': category,
                      'interval': [timestamp / 1000, (timestamp + duration) / 1000],
                      'event': event})
    return tasks


def task_lead(event):
    """Retain only literal recorded fields; no source-map or CPU inference."""
    args = event.get('args', {})
    if type(args) is not dict:
        return {}
    data = args.get('data', {})
    if type(data) is not dict:
        return {}
    result = {}
    for key in ('url', 'functionName', 'scriptName', 'type'):
        if type(data.get(key)) is str:
            result[key] = bounded_text(data[key], 4096)
    for key in ('lineNumber', 'columnNumber', 'scriptId'):
        if key in data and type(data[key]) in (str, int):
            result[key] = bounded_text(data[key], 128) if type(data[key]) is str else data[key]
    stack = data.get('stackTrace')
    if type(stack) is list:
        result['stackPrefix'] = []
        for frame in stack[:8]:
            if type(frame) is not dict:
                raise ValueError('Malformed recorded stack frame')
            result['stackPrefix'].append({key: bounded_text(value, 4096) if type(value) is str else value
                                          for key, value in frame.items() if key in ('functionName', 'url', 'lineNumber', 'columnNumber') and type(value) in (str, int)})
        result['stackPrefixTruncated'] = len(stack) > 8
    return result


def summarize(tasks, window):
    certain, possible = window['certain'], window['possible']
    relevant = [task for task in tasks if task['interval'][1] > possible[0] and task['interval'][0] < possible[1]]
    intervals = [task['interval'] for task in relevant]
    certain_ms, possible_ms = interval_union(intervals, certain), interval_union(intervals, possible)
    grouped = {}
    for task in relevant:
        grouped.setdefault((task['name'], task['category']), []).append(task)
    leads = []
    for (name, category), group in grouped.items():
        spans = [task['interval'] for task in group]
        largest = max(group, key=lambda task: interval_union([task['interval']], possible))
        leads.append({'name': name, 'category': category, 'events': len(group),
                      'certainClippedUnionMs': interval_union(spans, certain),
                      'possibleClippedUnionMs': interval_union(spans, possible),
                      'recordedFirstEventCallsite': task_lead(group[0]['event']),
                      'largestIntersectingRecordedEvent': {
                          'traceIntervalMs': largest['interval'],
                          'certainClippedMs': interval_union([largest['interval']], certain),
                          'possibleClippedMs': interval_union([largest['interval']], possible),
                          'recordedCallsite': task_lead(largest['event'])}})
    leads.sort(key=lambda row: (-row['possibleClippedUnionMs'], row['name'], row['category']))
    certain_span = 0 if certain is None else certain[1] - certain[0]
    return {'traceClockWindowsMs': window, 'certainWindowSpanMs': certain_span,
            'possibleWindowSpanMs': possible[1] - possible[0],
            'allMainThreadCompleteEventsCertainUnionMs': certain_ms,
            'allMainThreadCompleteEventsPossibleUnionMs': possible_ms,
            'certainWindowUncoveredByCompleteEventsMs': max(0.0, certain_span - certain_ms),
            'possibleWindowUncoveredByCompleteEventsMs': max(0.0, possible[1] - possible[0] - possible_ms),
            'completeEventsIntersectingPossibleWindow': len(relevant),
            'observedTaskCategoryCount': len(grouped), 'topTaskCategories': leads[:20],
            'topTaskCategoriesTruncated': len(leads) > 20,
            'absenceMeaning': 'Unobserved task names/categories are unknown, not zero. Uncovered spans are gaps in selected complete-event coverage, not certified idle. Nested/category unions overlap and must not be added.'}


def analyze(report_raw, validation_raw, report_sha, validation_sha):
    if len(report_raw) > REPORT_LIMIT or len(validation_raw) > 1024 * 1024:
        raise ValueError('Input byte cap exceeded')
    for raw, pin in ((report_raw, report_sha), (validation_raw, validation_sha)):
        runner.policy.authorized(pin, 'Explicit analysis input')
        if hashlib.sha256(raw).hexdigest() != pin:
            raise ValueError('Analysis input SHA256 mismatch')
    report, validation = decode(report_raw), decode(validation_raw)
    discovered = runner.policy.manifest(report)
    if len(discovered) != 1 or discovered[0][1:] != (runner.policy.CASE, runner.policy.TITLE):
        raise ValueError('Exact original native test report identity required')
    results = []
    def walk(suite, depth=0):
        if depth > 32 or type(suite) is not dict:
            raise ValueError('Bounded report suites required')
        for spec in suite.get('specs', []):
            for test in spec.get('tests', []):
                if test.get('expectedStatus') != 'passed':
                    raise ValueError('Original expected passing test required')
                results.extend(test.get('results', []))
        for child in suite.get('suites', []):
            walk(child, depth + 1)
    walk(report)
    if report.get('errors') or len(results) != 1 or results[0].get('status') != 'passed' or results[0].get('retry') != 0:
        raise ValueError('One complete original nonretried report required')
    attachments = results[0].get('attachments', [])
    observed = [item for item in attachments if item.get('name') == 'event-timing-observations']
    if len(observed) != 1 or type(observed[0].get('body')) is not str or len(observed[0]['body']) > 12 * 1024 * 1024:
        raise ValueError('One bounded original observation required')
    observation = decode(base64.b64decode(observed[0]['body'], validate=True))
    runner.validate_observation(observation, timeline_diagnostic=True)
    details = runner.validate_timeline(attachments, observation)
    expected = {'timelineDiagnosticOnly': True, 'diagnosticOnly': True, 'quietNativeOnly': False,
                'strictAcceptance': False, 'originalOperations': 40, 'reportSha256': report_sha,
                'device': observation['device'], **details}
    if type(validation) is not dict or any(type(validation.get(key)) is not type(value) or validation[key] != value for key, value in expected.items()) or 'cpuDiagnosticOnly' in validation:
        raise ValueError('Validation receipt differs from independently replayed timeline checks')
    trace_attachment = next(item for item in attachments if item['name'] == 'browser-timeline-trace')
    trace = decode(base64.b64decode(trace_attachment['body'], validate=True))
    tasks = main_thread_tasks(trace, details['traceMainThread'])
    operations = []
    for operation in observation['operations']:
        entry = operation['entries'][0]
        operations.append({'id': operation['id'], 'layout': operation['layout'], 'kind': operation['kind'],
                           'eventTimingDurationMs': operation['duration'],
                           'wholeRenderingUpdate': summarize(tasks, windows(entry, operation['duration'], details['inferredTraceClockOffsetMs'])),
                           'afterNativeProcessing': summarize(tasks, windows(entry, operation['duration'], details['inferredTraceClockOffsetMs'], True))})
    return {'schema': 'biolens-native-timeline-attribution/1', 'diagnosticOnly': True,
            'performanceAcceptance': False, 'reportSha256': report_sha, 'validationSha256': validation_sha,
            **details, 'operations': operations,
            'limitations': 'All40 original operations retained. Conservative window intersection/envelope across validated clock-offset interval and Event Timing ±4ms quantization; no median offset. Complete-event clipped unions are browser timeline occupancy, not exclusive CPU, photon latency or proof of cause. Automation/browser work is retained without filtering; empty/missing categories remain unknown.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('report', 'report-sha256', 'validation', 'validation-sha256'):
        parser.add_argument('--' + name, required=True)
    args = parser.parse_args()
    result = analyze(pinned(args.report, args.report_sha256, REPORT_LIMIT),
                     pinned(args.validation, args.validation_sha256, 1024 * 1024),
                     args.report_sha256, args.validation_sha256)
    output = json.dumps(result, sort_keys=True, allow_nan=False, separators=(',', ':'))
    if len(output.encode('utf-8')) > OUTPUT_LIMIT:
        raise ValueError('Attribution output cap exceeded; no partial output')
    print(output)


if __name__ == '__main__':
    main()
