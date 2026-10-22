"""Read-only ui34 successor audit. Stdout JSON only; no capture/result writes."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import zipfile

if not __debug__:
    raise RuntimeError('Optimized Python cannot execute this audit')

CAPTURE_BASE = Path('D:/BioLens-Verification-Archive/captures')
CASE_COUNTS = {
    'v4-automatic-save-retry.spec.js': 4,
    'v4-run-snapshot-inspection.spec.js': 4,
    'v4-adaptive-tutorial.spec.js': 2,
    'v4-exact-scene-targets.spec.js': 4,
    'v4-annotation-rename-conflict.spec.js': 2,
    'v4-annotation-endpoint-drafts.spec.js': 2,
    'v4-annotation-endpoint-surfaces.spec.js': 4,
    'v4-annotation-interval-edit.spec.js': 6,
    'v4-annotation-inspection.spec.js': 2,
    'v4-annotation-filter-focus.spec.js': 2,
    'v4-modal-focus.spec.js': 2,
}
BYTE_CAP = 2 * 1024**3
JSON_CAP = 64 * 1024**2
ENTRY_CAP = 100000
OWNERSHIP_COUNTS = {
    'v4-auth-session-ownership.spec.js': 4,
    'v4-custom-broad-highlights.spec.js': 4,
    'v4-custom-observed-gene-regions.spec.js': 2,
    'v4-manual-annotation-draft-ownership.spec.js': 2,
    'v4-transition-intents.spec.js': 6,
    'workspace.spec.js': 2,
    'v4-producer-lineage.spec.js': 2,
    'v4-pin-placement-ownership.spec.js': 4,
}
PROFILES = {
    'completion15-v1': (689, 171, {
        'v4-annotation-tombstone-restore.spec.js': 2,
        'v4-generation-lost-ack.spec.js': 2,
        'v4-orf-candidate-disclosure.spec.js': 2,
        'v4-mixed-resource-recovery.spec.js': 1,
        'v4-resolved-annotation-undo.spec.js': 2,
        'v4-project-annotation-manager-browse.spec.js': 2,
        'v4-training-history.spec.js': 2,
        'v4-evidence-retrieval-controls.spec.js': 2,
    }),
    'completion-performance1-v1': (689, 171, {'v4-browser-benchmark.spec.js': 1}),
    'regression18-v1': (672, 165, {
        'v4-construct-browse-return.spec.js': 2,
        'v4-continuity.spec.js': 6,
        'v4-cross-level-highlight.spec.js': 4,
        'v4-indel-domain-pan.spec.js': 2,
        'v4-lowercase-result-handoff.spec.js': 2,
        'v4-reference-ownership.spec.js': 2,
    }),
    'editor-manager6-v1': (672, 165, {'v4-broad-lod-working-editor.spec.js': 4, 'v4-project-annotation-manager-browse.spec.js': 2}),
    'editor4-v1': (670, 164, {'v4-broad-lod-working-editor.spec.js': 4}),
    'repairs60-v1': (660, 162, {
        'chromosome-popup.spec.js': 11,
        'genomic-context.spec.js': 1,
        'scene-selection.spec.js': 1,
        'scene-workspace.spec.js': 1,
        'v4-chromosome-metadata-ownership.spec.js': 2,
        'v4-chromosome-metadata-toolbar.spec.js': 6,
        'v4-editor-prefix-recovery.spec.js': 2,
        'v4-evidence-lane-pages.spec.js': 2,
        'v4-evidence-legend-details.spec.js': 4,
        'v4-exact-tools-dock-coexistence.spec.js': 8,
        'v4-inline-preparation-original-operation.spec.js': 2,
        'v4-motif-annotation-batch.spec.js': 4,
        'v4-numeric-preparation-recovery.spec.js': 10,
        'v4-viewport-note-edge-preparation.spec.js': 4,
        'workspace.spec.js': 2,
    }),
    'ui34-v1': (550, 133, CASE_COUNTS),
    'ownership26-v1': (586, 145, OWNERSHIP_COUNTS),
    'interaction30-v1': (590, 146, {**OWNERSHIP_COUNTS, 'v4-cross-level-highlight.spec.js': 4}),
}
PROFILES['repairs66-v1'] = (666, 163, {
    **PROFILES['repairs60-v1'][2],
    'chromosome-popup.spec.js': 15,
    'v4-saved-annotation-card-presentation.spec.js': 2,
})
PROFILES['generation-recovery17-v1'] = (691, 172, {
    **PROFILES['completion15-v1'][2],
    'v4-generation-recovery-archive.spec.js': 2,
})
PROFILES['computation-intent21-v1'] = (695, 173, {
    **PROFILES['generation-recovery17-v1'][2],
    'v4-computation-completion-intent.spec.js': 4,
})
PROFILES['exact-gesture23-v1'] = (695, 173, {
    **PROFILES['computation-intent21-v1'][2],
    'v4-cross-geometry-selection.spec.js': 2,
})
PROFILES['visible-contact34-v1'] = (695, 173, {
    **PROFILES['exact-gesture23-v1'][2],
    'helix-highlights.spec.js': 3,
    'spec2-immersive.spec.js': 8,
})
PROFILES['visible-contact64-v1'] = (695, 173, {
    **PROFILES['visible-contact34-v1'][2],
    'v4-gesture-matrix.spec.js': 30,
})
PROFILES['visible-contact66-v1'] = (695, 173, {
    **PROFILES['visible-contact64-v1'][2],
    'v4-optimization-invocation-race.spec.js': 2,
})
PROFILES['visible-contact69-v1'] = (695, 173, {
    **PROFILES['visible-contact66-v1'][2],
    'v4-touch-pinch-continuity.spec.js': 3,
})
PROFILES['compact-recovery71-v1'] = (697, 174, {
    **PROFILES['visible-contact69-v1'][2],
    'v4-compact-source-recovery.spec.js': 2,
})

PROFILES['af-intent73-v1'] = (699, 175, {
    **PROFILES['compact-recovery71-v1'][2],
    'v4-alphafold-manual-intent.spec.js': 2,
})

PROFILES['stationary-tooltip2-v1'] = (701, 176, {'v4-stationary-tooltip-layout.spec.js': 2})
PROFILES['dense-annotations2-v1'] = (703, 177, {'v4-dense-scene-annotations.spec.js': 2})
PROFILES['exon-overflow2-v1'] = (705, 178, {'v4-exon-overflow.spec.js': 2})
PROFILES['annotation-exon4-v1'] = (705, 178, {'v4-dense-scene-annotations.spec.js': 2, 'v4-exon-overflow.spec.js': 2})
PROFILES['readable-annotation-exon8-v1'] = (709, 180, {'v4-dense-scene-annotations.spec.js': 2, 'v4-exon-overflow.spec.js': 2, 'v4-annotation-caption-density.spec.js': 2, 'v4-exon-overflow-scroll.spec.js': 2})
PROFILES['transcript-context2-v1'] = (709, 180, {'v4-exon-overflow.spec.js': 2})
PROFILES['structure-residue2-v1'] = (711, 181, {'v4-structure-residue-inventory.spec.js': 2})
PROFILES['feature-inventory6-v1'] = (713, 181, {'v4-native-selection-sync.spec.js': 6})
PROFILES['transcript-context2-v2'] = (713, 181, {'v4-exon-overflow.spec.js': 2})
PROFILES['workflow-core102-v1'] = (725, 187, {'v4-browsing-working-ownership.spec.js':2,'v4-import-staging.spec.js':4,'v4-native-selection-sync.spec.js':6,'v4-annotation-endpoint-drafts.spec.js':2,'v4-draft-difference.spec.js':2,'v4-automatic.spec.js':10,'v4-gc-summary.spec.js':2,'v4-transcripts-scales.spec.js':8,'v4-variants.spec.js':2,'v4-pending-guide-freshness.spec.js':2,'v4-primer-pair-selection.spec.js':4,'v4-context-input-ownership.spec.js':2,'v4-proposals.spec.js':4,'v4-compound-recovery.spec.js':4,'v4-sync-pause.spec.js':2,'v4-tool-parity.spec.js':46})
PROFILES['af3-atlas-detail6-v1'] = (725, 187, {'v4-af3-declaration-recovery.spec.js': 2, 'v4-atlas-gene-recovery.spec.js': 2, 'v4-chromosome-gene-recovery.spec.js': 2})
PROFILES['af3-atlas-recovery4-v1'] = (723, 186, {'v4-af3-declaration-recovery.spec.js': 2, 'v4-atlas-gene-recovery.spec.js': 2})
PROFILES['working-af3-recovery4-v1'] = (721, 185, {'v4-working-transcript-disclosure.spec.js': 2, 'v4-af3-declaration-recovery.spec.js': 2})
PROFILES['variant-working-pending6-v1'] = (719, 184, {'v4-variant-change-disclosure.spec.js': 2, 'v4-working-transcript-disclosure.spec.js': 2, 'v4-graphics-pending-retry.spec.js': 2})
PROFILES['transcript-variant-recovery10-v1'] = (715, 182, {'v4-exon-overflow.spec.js': 2, 'v4-variant-change-disclosure.spec.js': 2, 'v4-graphics-draft-recovery.spec.js': 2, 'v4-graphics-recovery-reachability.spec.js': 4})
PROFILES['variant-changes2-v1'] = (715, 182, {'v4-variant-change-disclosure.spec.js': 2})
PROFILES['transcript-context2-v3'] = (715, 182, {'v4-exon-overflow.spec.js': 2})

PROFILES['viewport-note82-v1'] = (699, 175, {
    **PROFILES['af-intent73-v1'][2],
    'v4-viewport-note-edge-preparation.spec.js': 4,
    'freeform-annotations.spec.js': 1,
    'v4-gesture-cancellation.spec.js': 4,
})


def require(condition, message):
    if not condition:
        raise ValueError(message)


def integer(value, minimum=0):
    return type(value) is int and value >= minimum


def capture_name(value):
    require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,120}', value) is not None
            and '..' not in value, 'Invalid single capture name')
    return value


def relative_name(value):
    require(isinstance(value, str) and value and '\\' not in value and ':' not in value,
            'Invalid inventory path')
    parts = PurePosixPath(value).parts
    require(not value.startswith('/') and all(part not in ('', '.', '..') for part in value.split('/'))
            and len(parts) <= 64, 'Invalid inventory path components')
    return value


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'Duplicate JSON object key')
        result[key] = value
    return result


class Audit:
    def __init__(self, root):
        self.root = Path(os.path.abspath(root))
        self.read_bytes = 0
        self.expanded_bytes = 0
        self.zip_entries = 0

    def safe(self, path, directory=False):
        path = Path(os.path.abspath(path))
        require(path.is_relative_to(self.root), 'Audit path escapes capture')
        for ancestor in (path, *path.parents):
            info = ancestor.lstat()
            require(not stat.S_ISLNK(info.st_mode)
                    and not getattr(info, 'st_file_attributes', 0) & 0x400
                    and not ancestor.is_junction(), 'Symlink/reparse path rejected')
        mode = path.lstat().st_mode
        require(stat.S_ISDIR(mode) if directory else stat.S_ISREG(mode), 'Unexpected filesystem object')
        return path

    def consume(self, size):
        self.read_bytes += size
        require(self.read_bytes <= BYTE_CAP, 'Aggregate actual read cap exceeded (2 GiB)')

    def digest(self, path, expected_bytes=None):
        path = self.safe(path)
        before = path.stat()
        if expected_bytes is not None:
            require(integer(expected_bytes) and before.st_size == expected_bytes, 'Pinned file byte count changed')
        require(before.st_size <= BYTE_CAP - self.read_bytes, 'Prospective aggregate read cap exceeded')
        checksum = hashlib.sha256()
        count = 0
        with path.open('rb') as stream:
            while block := stream.read(65536):
                count += len(block)
                self.consume(len(block))
                checksum.update(block)
        after = path.stat()
        require(count == before.st_size == after.st_size and before.st_mtime_ns == after.st_mtime_ns,
                'File changed during audit read')
        return checksum.hexdigest()

    def load(self, name):
        path = self.safe(self.root / relative_name(name))
        size = path.stat().st_size
        require(size <= JSON_CAP and size <= BYTE_CAP - self.read_bytes, 'JSON read cap exceeded')
        with path.open('rb') as stream:
            raw = stream.read(size + 1)
        self.consume(len(raw))
        require(len(raw) == size, 'JSON file changed during read')
        return json.loads(raw.decode('utf-8-sig'), object_pairs_hook=unique_object)

    def exists(self, name):
        path = self.root / relative_name(name)
        # lexists also detects dangling symlinks and rejects them through safe().
        if os.path.lexists(path):
            self.safe(path)
            return True
        return False

    def traces(self):
        pending, found, visited = [self.root / 'part1'], set(), 0
        while pending:
            directory = self.safe(pending.pop(), directory=True)
            require(len(directory.relative_to(self.root).parts) <= 64, 'Traversal depth cap exceeded')
            with os.scandir(directory) as entries:
                for entry in entries:
                    visited += 1
                    require(visited <= ENTRY_CAP, 'Traversal entry cap exceeded')
                    path = Path(entry.path)
                    info = entry.stat(follow_symlinks=False)
                    require(not stat.S_ISLNK(info.st_mode)
                            and not getattr(info, 'st_file_attributes', 0) & 0x400
                            and not path.is_junction(), 'Traversal symlink/reparse rejected')
                    if stat.S_ISDIR(info.st_mode):
                        pending.append(path)
                    else:
                        self.safe(path)
                        if path.name == 'trace.zip':
                            found.add(path)
        return found

    def crc(self, path):
        path = self.safe(path)
        require(path.stat().st_size <= 256 * 1024**2, 'Trace archive compressed size cap exceeded')
        # Conservatively reserve two archive lengths for ZIP container reads
        # (central directory/end records plus compressed member traversal).
        # The budget below is accounted content/reservation, not OS I/O telemetry.
        self.consume(2 * path.stat().st_size)
        with zipfile.ZipFile(path) as archive:
            members = archive.infolist()
            self.zip_entries += len(members)
            require(self.zip_entries <= ENTRY_CAP, 'Aggregate ZIP entry cap exceeded')
            names = [member.filename for member in members]
            require(len(names) == len(set(names)), 'Duplicate ZIP member names')
            prospective = sum(member.file_size for member in members)
            require(self.expanded_bytes + prospective <= BYTE_CAP
                    and self.read_bytes + prospective <= BYTE_CAP, 'Prospective aggregate decompression/read cap exceeded')
            for member in members:
                relative_name(member.filename.rstrip('/'))
                mode = member.external_attr >> 16
                require(stat.S_IFMT(mode) in (0, stat.S_IFREG, stat.S_IFDIR), 'ZIP symlink/special member rejected')
                require(not member.flag_bits & 1, 'Encrypted ZIP entry rejected')
                count = 0
                with archive.open(member) as stream:
                    while block := stream.read(65536):
                        count += len(block)
                        self.consume(len(block))
                        self.expanded_bytes += len(block)
                        require(count <= member.file_size and self.expanded_bytes <= BYTE_CAP,
                                'Actual ZIP expansion cap exceeded')
                require(count == member.file_size, 'ZIP member size mismatch')
                # ZipExtFile verifies each member CRC on complete EOF traversal.


def specs(root):
    result, pending, seen = [], [(root, 0)], 0
    while pending:
        suite, depth = pending.pop()
        seen += 1
        require(isinstance(suite, dict) and depth <= 64 and seen <= ENTRY_CAP, 'Suite traversal cap/type failure')
        current = suite.get('specs', [])
        require(isinstance(current, list) and all(isinstance(item, dict) for item in current), 'Invalid specs')
        result.extend(current)
        require(len(result) <= ENTRY_CAP, 'Spec count cap exceeded')
        children = suite.get('suites', [])
        require(isinstance(children, list), 'Invalid suites')
        pending.extend((child, depth + 1) for child in reversed(children))
    return result


def identities(items, count):
    require(isinstance(items, list) and len(items) == count, 'Unexpected case count')
    indexed = {}
    for item in items:
        require(isinstance(item, dict) and isinstance(item.get('id'), str) and item['id'], 'Missing case identity')
        require(item['id'] not in indexed, 'Duplicate case identity')
        require(isinstance(item.get('title'), str) and isinstance(item.get('file'), str)
                and integer(item.get('line'), 1), 'Missing exact case metadata')
        indexed[item['id']] = {key: item[key] for key in ('id', 'title', 'file', 'line')}
    return indexed


def same_identities(expected, actual):
    require(expected == actual, 'Case ID/title/file/line identity mismatch')


def audit_report_attempts(audit, selected, selected_count):
    """Shared bounded report/attempt/CRC proof; no source or cleanup authority."""
    report = audit.load('report.json')
    actual = specs(report)
    same_identities(selected, identities(actual, selected_count))
    projects = report['config']['projects']
    require(isinstance(projects, list) and projects and all(type(project.get('retries')) is int and project['retries'] == 0 for project in projects), 'Report retry configuration changed')
    traces, failures = [], []
    for spec in actual:
        require(len(spec['tests']) == 1, 'Expected exactly one project case per identity')
        case = spec['tests'][0]
        require(case['expectedStatus'] == 'passed' and len(case['results']) == 1, 'Skipped/multiple-attempt case')
        attempt = case['results'][0]
        require(type(attempt['retry']) is int and attempt['retry'] == 0, 'Retried case')
        if case['status'] != 'expected' or attempt['status'] != 'passed' or attempt.get('errors') or attempt.get('error'):
            failures.append({'id': spec['id'], 'file': spec['file'], 'title': spec['title'], 'status': attempt['status'], 'error': attempt.get('error'), 'errors': attempt.get('errors', [])})
        attachments = [item for item in attempt['attachments'] if item.get('name') == 'trace']
        require(len(attachments) == 1, 'Expected one trace per attempt')
        trace = Path(attachments[0]['path'])
        require(trace.is_absolute(), 'Trace attachment path must be absolute')
        trace = audit.safe(trace)
        require(trace.is_relative_to(audit.root / 'part1') and trace.name == 'trace.zip', 'Trace attachment outside original attempt output')
        traces.append(trace)
    require(len(set(traces)) == selected_count and audit.traces() == set(traces), 'Trace inventory mismatch')
    receipts = []
    for trace in traces:
        audit.crc(trace)
        receipts.append({'path': str(trace.relative_to(audit.root)), 'bytes': trace.stat().st_size, 'sha256': audit.digest(trace)})
    return report, failures, receipts


def audit_capture(capture, runtime_commit, plan_sha, profile='ui34-v1', preflight_only=False):
    require(type(preflight_only) is bool, 'Preflight mode must be an explicit boolean')
    require(profile in PROFILES, 'Unknown exact focused profile')
    full_cases, full_files, case_counts = PROFILES[profile]
    selected_count = sum(case_counts.values())
    audit = Audit(CAPTURE_BASE / capture_name(capture))
    require(re.fullmatch(r'[0-9a-f]{40}', runtime_commit) is not None, 'Invalid runtime commit')
    require(re.fullmatch(r'[0-9a-f]{64}', plan_sha) is not None, 'Invalid plan hash')
    require(audit.digest(audit.root / 'plan.json') == plan_sha, 'Plan hash mismatch')
    plan = audit.load('plan.json')
    require(plan['runtimeCommit'] == runtime_commit and plan['selectionProfile'] == profile, 'Runtime/profile mismatch')
    require(plan['fullCases'] == full_cases and plan['fullFiles'] == full_files, 'Pinned full census mismatch')
    expected_scope = plan['expectedDiscovery']
    require(expected_scope == {'fullCases': full_cases, 'fullFiles': full_files, 'selectedCases': selected_count, 'caseCounts': case_counts}, 'Expected profile census mismatch')
    require(sorted(plan['caseFiles']) == sorted('e2e/' + name for name in case_counts), 'Whole-file selection mismatch')
    require(plan.get('serverSocketDiagnostic','OFF') == 'OFF', 'Server socket diagnostic scope changed')
    settings = plan['settings']
    require(settings == {'ack': 'original default', 'renderer': 'SwiftShader', 'diagnostics': 'all8OFF', 'retries': 0, 'trace': 'on', 'port': 3114, 'viewport': [1440, 1000], 'deadlines': 'original unchanged'}, 'Original runtime settings changed')
    selected_expected = identities(plan['selected'], selected_count)
    require(Counter(item['file'] for item in selected_expected.values()) == case_counts, 'Selected per-file count mismatch')
    pin_counts = {}
    for label, directory in [('sources', 'snapshot'), ('dist', 'snapshot/dist')]:
        pins = plan[label]
        require(isinstance(pins, dict) and 0 < len(pins) <= ENTRY_CAP, 'Invalid source/dist pin inventory')
        for name, pin in pins.items():
            relative_name(name)
            require(re.fullmatch(r'[0-9a-fA-F]{64}', pin['sha256']) is not None, 'Invalid raw pin')
            require(audit.digest(audit.root / directory / name, pin['bytes']) == pin['sha256'].lower(), 'Source/dist raw pin mismatch: ' + name)
        pin_counts[label] = len(pins)
    for label, name in [('full', 'full-discovery.json'), ('selected', 'selected-discovery.json')]:
        require(audit.digest(audit.root / name) == plan['manifests'][label].lower(), 'Manifest raw pin mismatch')
    full = identities(specs(audit.load('full-discovery.json')), full_cases)
    require(len({item['file'] for item in full.values()}) == full_files, 'Actual full discovery file count mismatch')
    selected = identities(specs(audit.load('selected-discovery.json')), selected_count)
    same_identities(selected_expected, selected)
    same_identities(selected, {identity: full[identity] for identity in selected})
    if preflight_only:
        return {
            'integrity': 'PASS', 'preflightOnly': True,
            'scope': 'prepared-source-dist-plan-and-discovery-only',
            'sourceAndAssetPins': pin_counts, 'identityAndDiscovery': 'PASS',
            'identityAndAttempts': 'NOT_EVALUATED', 'allTraceCRCs': 'NOT_EVALUATED',
            'profile': profile, 'runtimeCommit': runtime_commit, 'planSha256': plan_sha,
            'cases': selected_count, 'fullCases': full_cases, 'fullFiles': full_files,
            'functionalPassed': False, 'cleanupRecorded': False, 'launcherPassed': False,
            'browserAcceptance': 'NOT_EVALUATED',
            'accountedReadBudgetBytes': audit.read_bytes,
            'limitation': 'Preparation integrity only. No runtime report, attempts, trace CRCs, browser cleanup or functional/performance acceptance was inspected.',
        }, 0
    report, failures, receipts = audit_report_attempts(audit, selected, selected_count)
    cleanup_recorded = launcher_passed = False
    if audit.exists('owned-process-observations.json'):
        cleanup = audit.load('owned-process-observations.json')
        cleanup_recorded = (cleanup.get('phase') == 'browser' and type(cleanup.get('remainingPortListeners')) is int
                            and cleanup['remainingPortListeners'] == 0 and integer(cleanup.get('samples'), 1))
        launcher_passed = type(cleanup.get('launcherExitCode')) is int and cleanup['launcherExitCode'] == 0
    cleanup_recorded = cleanup_recorded and not audit.exists('browser-cleanup-error.json')
    functional_passed = not failures and not report['errors']
    report_sha = audit.digest(audit.root / 'report.json')
    output = {'integrity': 'PASS', 'sourceAndAssetPins': pin_counts, 'identityAndAttempts': 'PASS', 'allTraceCRCs': 'PASS',
              'profile': profile, 'runtimeCommit': runtime_commit, 'planSha256': plan_sha, 'cases': selected_count,
              'functionalPassed': functional_passed, 'failures': failures, 'reportErrors': report['errors'], 'stats': report['stats'],
              'entries': audit.zip_entries, 'expandedBytes': audit.expanded_bytes, 'accountedReadBudgetBytes': audit.read_bytes,
              'reportSha256': report_sha, 'traces': receipts,
              'cleanupRecorded': cleanup_recorded, 'launcherPassed': launcher_passed,
              'preparationFailureRetained': audit.exists('cleanup-error.json'),
              'cleanupLimit': 'Recorded periodic ancestry sampling cannot prove absence of every short-lived orphan; no process is killed by this audit.'}
    return output, 0 if functional_passed and cleanup_recorded and launcher_passed else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--capture-name', required=True)
    parser.add_argument('--runtime-commit', required=True)
    parser.add_argument('--plan-sha', required=True)
    parser.add_argument('--profile', choices=tuple(PROFILES), default='ui34-v1')
    parser.add_argument('--preflight-only', action='store_true', default=False,
                        help='Validate prepared pins/discovery only; never certifies browser execution or functional acceptance')
    args = parser.parse_args()
    try:
        output, code = audit_capture(args.capture_name, args.runtime_commit, args.plan_sha, args.profile, preflight_only=args.preflight_only)
    except Exception as error:
        output, code = {'integrity': 'FAIL', 'errorType': type(error).__name__, 'error': str(error),
                        'functionalPassed': False, 'cleanupRecorded': False, 'launcherPassed': False}, 2
    print(json.dumps(output, indent=2))
    return code


if __name__ == '__main__':
    sys.exit(main())
