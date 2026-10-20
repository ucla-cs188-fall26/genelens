"""Read-only full-census audit. Stdout JSON only; never writes evidence/results."""
import argparse
from collections import Counter
import hashlib
import io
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
PARTITION_CAP = 2 * 1024**3
GLOBAL_READ_CAP = 8 * 1024**3
GLOBAL_EXPANDED_CAP = 4 * 1024**3
JSON_CAP = 64 * 1024**2
ENTRY_CAP = 100000
TRACE_CAP = 256 * 1024**2


class MeteredArchiveBuffer(io.RawIOBase):
    """One acquired archive; charge every returned container byte, including seeks."""
    def __init__(self, data, consume):
        super().__init__()
        self.view = memoryview(data)
        self.position = 0
        self.consume = consume

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        position = offset if whence == 0 else self.position + offset if whence == 1 else len(self.view) + offset if whence == 2 else -1
        require(position >= 0, 'Invalid archive seek')
        self.position = position
        return position

    def read(self, size=-1):
        require(not self.closed, 'Archive buffer is closed')
        count = max(0, len(self.view) - self.position)
        if size is not None and size >= 0:
            count = min(count, size)
        self.consume(count)  # Before copying/returning any bytes, even repeated reads.
        result = self.view[self.position:self.position + count].tobytes()
        self.position += count
        return result

    def close(self):
        if not self.closed:
            self.view.release()
        super().close()


class MeteredArchiveFile(io.RawIOBase):
    """Meter original file reads; retain one bounded image and unique coverage."""
    def __init__(self, source, size, consume, can_read):
        super().__init__()
        require(integer(size) and size <= TRACE_CAP, 'Trace archive compressed size cap exceeded')
        self.source, self.size = source, size
        self.consume, self.can_read = consume, can_read
        self.position, self.coverage = 0, []
        self.image = bytearray(size)

    def readable(self):
        return not self.closed

    def seekable(self):
        return not self.closed

    def tell(self):
        require(not self.closed, 'Archive file is closed')
        return self.position

    def seek(self, offset, whence=0):
        require(not self.closed, 'Archive file is closed')
        position = offset if whence == 0 else self.position + offset if whence == 1 else self.size + offset if whence == 2 else -1
        require(type(position) is int and position >= 0, 'Invalid archive seek')
        self.position = position  # Like a regular file, seeking past EOF is legal.
        return position

    def read(self, size=-1):
        require(not self.closed, 'Archive file is closed')
        count = max(0, self.size - self.position)
        if size is not None and size >= 0:
            count = min(count, size)
        self.can_read(count)
        if not count:
            return b''
        self.source.seek(self.position)
        value = self.source.read(count)
        self.consume(len(value))  # Charge even bytes that expose a mutation.
        require(len(value) == count, 'Trace shrank during file validation')
        start, end = self.position, self.position + count
        for left, right in self.coverage:
            a, b = max(left, start), min(right, end)
            if a < b:
                require(self.image[a:b] == value[a-start:b-start], 'Trace overlapping bytes changed')
        if count:
            self.image[start:end] = value
            merged = []
            for left, right in self.coverage:
                if right < start:
                    merged.append((left, right))
                elif end < left:
                    merged.append((start, end));start, end = left, right
                else:
                    start, end = min(start, left), max(end, right)
            merged.append((start, end))
            require(len(merged) <= ENTRY_CAP, 'Archive coverage interval cap exceeded')
            self.coverage = merged
        self.position += count
        return value

    def complete_digest(self):
        require(not self.closed, 'Archive file is closed')
        cursor, holes = 0, []
        for start, end in self.coverage:
            if cursor < start:
                holes.append((cursor, start))
            cursor = end
        if cursor < self.size:
            holes.append((cursor, self.size))
        for start, end in holes:
            self.seek(start)
            while self.position < end:
                self.read(min(65536, end-self.position))
        require(self.coverage == ([(0, self.size)] if self.size else []), 'Incomplete trace byte coverage')
        self.can_read(1)
        self.source.seek(self.size)
        extra = self.source.read(1)
        self.consume(len(extra))
        require(not extra, 'Trace grew during file validation')
        return hashlib.sha256(self.image).hexdigest()

    def close(self):
        if not self.closed:
            self.image = None
            self.coverage = None
            self.source = None
        super().close()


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


def validate_json_depth(value):
    pending, visited = [(value, 0)], 0
    while pending:
        item, depth = pending.pop()
        visited += 1
        require(depth <= 64 and visited <= ENTRY_CAP, 'JSON depth/node cap exceeded')
        if isinstance(item, dict):
            pending.extend((child, depth + 1) for child in item.values())
        elif isinstance(item, list):
            pending.extend((child, depth + 1) for child in item)


class Audit:
    def __init__(self, root, exact_metered_traces=False, exact_metered_file_traces=False, approved_expanded_cap_5gib=False):
        require(not (exact_metered_traces and exact_metered_file_traces), 'Choose one exact trace read method')
        self.root = Path(os.path.abspath(root))
        self.read_bytes = 0
        self.expanded_bytes = 0
        require(type(approved_expanded_cap_5gib) is bool, 'Expanded-budget approval must be explicit boolean')
        self.approved_expanded_cap_5gib = approved_expanded_cap_5gib
        self.expanded_cap = 5 * 1024**3 if approved_expanded_cap_5gib else GLOBAL_EXPANDED_CAP
        self.zip_entries = 0
        self.traversal_entries = 0
        self.partition_active = False
        self.part_read_bytes = 0
        self.part_expanded_bytes = 0
        self.exact_metered_traces = exact_metered_traces
        self.exact_metered_file_traces = exact_metered_file_traces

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

    def begin_partition(self):
        self.partition_active = True
        self.part_read_bytes = 0
        self.part_expanded_bytes = 0

    def can_read(self, size):
        require(integer(size) and self.read_bytes + size <= GLOBAL_READ_CAP, 'Global 8 GiB accounted-read cap exceeded')
        if self.partition_active:
            require(self.part_read_bytes + size <= PARTITION_CAP, 'Partition 2 GiB accounted-read cap exceeded')

    def consume(self, size):
        self.can_read(size)
        self.read_bytes += size
        if self.partition_active:
            self.part_read_bytes += size

    def digest(self, path, expected_bytes=None):
        path = self.safe(path)
        before = path.stat()
        if expected_bytes is not None:
            require(integer(expected_bytes) and before.st_size == expected_bytes,
                    f'Pinned file byte count changed: {path.relative_to(self.root)}; expected {expected_bytes}, observed {before.st_size}')
        self.can_read(before.st_size)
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
        require(size <= JSON_CAP, 'JSON size cap exceeded')
        self.can_read(size + 1)
        with path.open('rb') as stream:
            raw = stream.read(size + 1)
        self.consume(len(raw))
        require(len(raw) == size, 'JSON file changed during read')
        value = json.loads(raw.decode('utf-8-sig'), object_pairs_hook=unique_object)
        validate_json_depth(value)
        return value

    def exists(self, name):
        path = self.root / relative_name(name)
        # lexists also detects dangling symlinks and rejects them through safe().
        if os.path.lexists(path):
            self.safe(path)
            return True
        return False

    def traces(self, folder):
        pending, found = [self.root / relative_name(folder)], set()
        while pending:
            directory = self.safe(pending.pop(), directory=True)
            require(len(directory.relative_to(self.root).parts) <= 64, 'Traversal depth cap exceeded')
            with os.scandir(directory) as entries:
                for entry in entries:
                    self.traversal_entries += 1
                    require(self.traversal_entries + self.zip_entries <= ENTRY_CAP, 'Aggregate traversal/ZIP entry cap exceeded')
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
        require(path.stat().st_size <= TRACE_CAP, 'Trace archive compressed size cap exceeded')
        # Conservatively reserve two archive lengths for ZIP container reads
        # (central directory/end records plus compressed member traversal).
        # The budget below is accounted content/reservation, not OS I/O telemetry.
        self.consume(2 * path.stat().st_size)
        with zipfile.ZipFile(path) as archive:
            self.validate_members(archive)

    def validate_members(self, archive):
        members = archive.infolist()
        self.zip_entries += len(members)
        require(self.zip_entries + self.traversal_entries <= ENTRY_CAP, 'Aggregate traversal/ZIP entry cap exceeded')
        names = [member.filename for member in members]
        require(len(names) == len(set(names)), 'Duplicate ZIP member names')
        prospective = sum(member.file_size for member in members)
        require(self.expanded_bytes + prospective <= self.expanded_cap
                and self.part_expanded_bytes + prospective <= PARTITION_CAP, 'Prospective expansion cap exceeded')
        self.can_read(prospective)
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
                    self.part_expanded_bytes += len(block)
                    require(count <= member.file_size and self.expanded_bytes <= self.expanded_cap
                            and self.part_expanded_bytes <= PARTITION_CAP, 'Actual ZIP expansion cap exceeded')
            require(count == member.file_size, 'ZIP member size mismatch')
            # ZipExtFile verifies each member CRC on complete EOF traversal.

    def exact_file_trace(self, path):
        path = self.safe(path)
        before = path.stat()
        size = before.st_size
        require(size <= TRACE_CAP, 'Trace archive compressed size cap exceeded')
        common = lambda info: (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns,
                               getattr(info, 'st_birthtime_ns', None))
        identity = lambda info: (*common(info), info.st_ctime_ns)
        with path.open('rb', buffering=0) as source:
            opened = os.fstat(source.fileno())
            require(common(opened) == common(before), 'Trace changed before file validation')
            with MeteredArchiveFile(source, size, self.consume, self.can_read) as stream:
                with zipfile.ZipFile(stream) as archive:
                    self.validate_members(archive)
                checksum = stream.complete_digest()
                require(identity(os.fstat(source.fileno())) == identity(opened)
                        and identity(self.safe(path).stat()) == identity(before), 'Trace changed during file validation')
        return {'bytes': size, 'sha256': checksum}

    def exact_trace(self, path):
        path = self.safe(path)
        before = path.stat()
        size = before.st_size
        require(size <= TRACE_CAP, 'Trace archive compressed size cap exceeded')
        self.can_read(size + 1)  # Includes a bounded growth/EOF probe.
        # Windows path.stat and fstat can report different ctime semantics.
        # Cross-method comparison uses only common fields; EACH method keeps
        # its own full timestamp baseline, with no tolerance or dropped guard.
        common = lambda info: (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns,
                               getattr(info, 'st_birthtime_ns', None))
        identity = lambda info: (*common(info), info.st_ctime_ns)
        data = bytearray(size)  # One compressed acquisition, never a trace collection cache.
        checksum = hashlib.sha256()
        with path.open('rb', buffering=0) as source:
            opened = os.fstat(source.fileno())
            require(common(opened) == common(before),
                    f'Trace changed before acquisition: path={identity(before)!r}; fd={identity(opened)!r}')
            view = memoryview(data)
            count = 0
            try:
                while count < size:
                    length = min(65536, size - count)
                    self.can_read(length)
                    acquired = source.readinto(view[count:count + length])
                    require(acquired > 0, 'Trace shrank during acquisition')
                    self.consume(acquired)
                    checksum.update(view[count:count + acquired])
                    count += acquired
            finally:
                view.release()
            self.can_read(1)
            extra = source.read(1)
            self.consume(len(extra))
            require(not extra, 'Trace grew during acquisition')
            require(identity(os.fstat(source.fileno())) == identity(opened)
                    and identity(self.safe(path).stat()) == identity(before), 'Trace changed during acquisition')
            with MeteredArchiveBuffer(data, self.consume) as buffer:
                with zipfile.ZipFile(buffer) as archive:
                    self.validate_members(archive)
            require(identity(os.fstat(source.fileno())) == identity(opened)
                    and identity(self.safe(path).stat()) == identity(before), 'Trace changed during validation')
        return {'bytes': size, 'sha256': checksum.hexdigest()}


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


def expected_partitions(full_cases):
    files = sorted({case['file'] for case in full_cases})
    groups, current_files, current_cases = [], [], []
    for filename in files:
        require(re.fullmatch(r'[A-Za-z0-9_.-]+\.spec\.js', filename) is not None
                and '..' not in filename, 'Unsafe whole-file discovery name')
        cases = [case for case in full_cases if case['file'] == filename]
        if current_cases and len(current_cases) + len(cases) > 24:
            groups.append((current_files, current_cases, False))
            current_files, current_cases = [], []
        if len(cases) > 24:
            groups.append(([filename], cases, True))
        else:
            current_files.append(filename)
            current_cases.extend(cases)
    if current_cases:
        groups.append((current_files, current_cases, False))
    return groups


def exact_zero(value):
    return type(value) is int and value == 0


def cleanup_status(record, partition=None, require_all=False):
    require(isinstance(record, dict), 'Cleanup record must be an object')
    require(record.get('phase') == 'browser', 'Cleanup phase must be browser')
    require(type(record.get('launcherExitCode')) is int
            and type(record.get('remainingPortListeners')) is int
            and type(record.get('samples')) is int
            and isinstance(record.get('remainingOwned'), list)
            and isinstance(record.get('tracked'), list), 'Malformed cleanup receipt')
    if partition is not None:
        require(record.get('partition') == partition and type(record.get('launched')) is bool,
                'Cleanup partition identity mismatch')
    return (exact_zero(record['remainingPortListeners'])
            and record['samples'] > 0 and not record['remainingOwned']
            and (partition is None or record['launched'])
            and (not require_all or record.get('allPartitionsAttempted') is True))


def check_report_cases(actual, expected):
    same_identities(expected, identities(actual, len(expected)))
    failures, traces = [], []
    for spec in actual:
        require(isinstance(spec.get('tests'), list) and len(spec['tests']) == 1, 'Expected one project-test per case')
        case = spec['tests'][0]
        require(case.get('expectedStatus') == 'passed'
                and isinstance(case.get('results'), list) and len(case['results']) == 1, 'Skipped/multiple-attempt case')
        attempt = case['results'][0]
        require(exact_zero(attempt.get('retry')), 'Missing/changed original retry0')
        if case.get('status') != 'expected' or attempt.get('status') != 'passed' or attempt.get('errors') or attempt.get('error'):
            failures.append({'id': spec['id'], 'file': spec['file'], 'title': spec['title'], 'line': spec['line'],
                             'status': attempt.get('status'), 'error': attempt.get('error'), 'errors': attempt.get('errors', [])})
        attachments = [item for item in attempt.get('attachments', []) if item.get('name') == 'trace']
        require(len(attachments) == 1 and isinstance(attachments[0].get('path'), str), 'Expected one original trace')
        traces.append(attachments[0]['path'])
    return failures, traces


def source_pin_result(name, pin, actual_bytes, actual_sha, diagnose=False):
    require(integer(pin['bytes']), 'Invalid pinned byte count')
    if actual_bytes == pin['bytes'] and actual_sha.lower() == pin['sha256'].lower():
        return None
    violation = {'path': name, 'expectedBytes': pin['bytes'], 'actualBytes': actual_bytes,
                 'expectedSha256': pin['sha256'].lower(), 'actualSha256': actual_sha.lower()}
    require(diagnose, 'Source/dist raw pin changed: ' + name)
    return violation


def preparation_cleanup_status(record):
    require(isinstance(record, dict) and record.get('phase') == 'preparation-or-verification',
            'Expected preparation cleanup, not browser execution evidence')
    require(type(record.get('launcherExitCode')) is int and type(record.get('remainingPortListeners')) is int
            and type(record.get('samples')) is int and isinstance(record.get('remainingOwned'), list)
            and isinstance(record.get('tracked'), list) and record.get('allPartitionsAttempted') is False,
            'Malformed preparation cleanup receipt')
    return exact_zero(record['launcherExitCode']) and exact_zero(record['remainingPortListeners']) and record['samples'] >= 2 and not record['remainingOwned']


def audit_capture(capture, runtime_commit, plan_sha, expected_cases, expected_files, progress, diagnose_pins=False, preflight_only=False, exact_metered_traces=False, exact_metered_file_traces=False, approved_expanded_cap_5gib=False):
    require(not (diagnose_pins and preflight_only), 'Preparation cannot diagnose away a failed source pin')
    require(integer(expected_cases, 1) and expected_cases <= ENTRY_CAP
            and integer(expected_files, 1) and expected_files <= 10000, 'Invalid predeclared census')
    require(re.fullmatch(r'[0-9a-f]{40}', runtime_commit) is not None, 'Invalid runtime commit')
    require(re.fullmatch(r'[0-9a-f]{64}', plan_sha) is not None, 'Invalid plan hash')
    audit = Audit(CAPTURE_BASE / capture_name(capture), exact_metered_traces=exact_metered_traces, exact_metered_file_traces=exact_metered_file_traces, approved_expanded_cap_5gib=approved_expanded_cap_5gib)
    progress.update({'expandedBudgetBytes': audit.expanded_cap, 'approvedExpandedCap5GiB': audit.approved_expanded_cap_5gib,
                     'expandedBudgetAuthority': 'Explicit user-approved CLI opt-in; separately recorded audit, not a replacement for prior failures.' if approved_expanded_cap_5gib else 'Original default 4 GiB; no expansion-budget opt-in.'})
    progress['traceReadMethod'] = 'exact-metered-file-v1' if exact_metered_file_traces else 'exact-metered-buffer-v1' if exact_metered_traces else 'conservative-reservation-v1'
    progress['readBudgetSemantics'] = ('Every returned original-file ZIP byte including rereads + uncovered original bytes for complete SHA + EOF probe + expanded member bytes; unchanged caps.' if exact_metered_file_traces else
                                     'Compressed acquisition + every returned seekable-buffer byte + expanded member bytes; unchanged caps.'
                                     if exact_metered_traces else 'Two compressed archive lengths reserved for CRC container reads + separate digest + expanded bytes.')
    if approved_expanded_cap_5gib:
        progress['readBudgetSemantics'] += ' Explicit exception: global expansion is user-approved 5 GiB for this separate audit; all other caps remain unchanged.'
    require(audit.digest(audit.root / 'plan.json') == plan_sha, 'Root-reviewed plan hash mismatch')
    plan = audit.load('plan.json')
    require(plan['profile'] == 'full-census-v1' and plan['runtimeCommit'] == runtime_commit, 'Runtime/profile mismatch')
    require(plan['rootExpectedCases'] == plan['fullCases'] == expected_cases
            and plan['rootExpectedFiles'] == plan['fullFiles'] == expected_files, 'Predeclared full census mismatch')
    settings = {'ack': 'original default', 'renderer': 'SwiftShader', 'diagnostics': 'all8OFF', 'retries': 0,
                'trace': 'on', 'port': 3114, 'viewport': [1440, 1000], 'deadlines': 'original unchanged',
                'partitionTarget': 24, 'policy': 'ordinal sorted whole files; only indivisible file over24 may exceed target',
                'freshData': 'new empty data/temp directory per partition'}
    require(plan['settings'] == settings, 'Frozen settings changed')
    pinned_full = identities(plan['full'], expected_cases)
    pin_counts = {}
    source_violations = []
    progress['sourcePinViolations'] = source_violations
    for label, directory in [('sources', 'snapshot'), ('dist', 'snapshot/dist')]:
        pins = plan[label]
        require(isinstance(pins, dict) and 0 < len(pins) <= ENTRY_CAP, 'Invalid source/dist inventory')
        for name, pin in pins.items():
            relative_name(name)
            require(re.fullmatch(r'[0-9a-fA-F]{64}', pin['sha256']) is not None, 'Invalid rawSHA pin')
            path = audit.safe(audit.root / directory / name)
            # Diagnostic mode still reads/hashes every input under the same caps;
            # it reports violations, NEVER exempts paths or permits success.
            checksum = audit.digest(path, None if diagnose_pins else pin['bytes'])
            violation = source_pin_result(directory + '/' + name, pin, path.stat().st_size, checksum, diagnose_pins)
            if violation is not None:
                source_violations.append(violation)
        pin_counts[label] = len(pins)
    launcher_name = 'problems/v4/run-full-census-frozen.ps1'
    require(launcher_name in plan['sources']
            and plan['sources'][launcher_name]['sha256'].lower() == plan['launcherSha256'].lower(),
            'Executing launcher rawSHA must equal required committed snapshot source pin')
    require(re.fullmatch(r'[0-9a-fA-F]{64}', plan['launcherSha256']) is not None, 'Invalid launcher pin')
    require(audit.digest(audit.root / 'snapshot' / launcher_name) == plan['launcherSha256'].lower(), 'Frozen launcher bytes changed')
    entries = plan['entryAssets']
    require(isinstance(entries, list) and len(entries) == len(set(entries)) == 3
            and all(re.fullmatch(r'[A-Za-z0-9_-]+\.js', name) and 'assets/' + name in plan['dist'] for name in entries),
            'Missing/invalid compiled entry assets')
    manifest = plan['fullManifest']
    require(manifest['name'] == 'full-discovery.json', 'Full manifest name changed')
    require(audit.digest(audit.root / manifest['name'], manifest['bytes']) == manifest['sha256'].lower(), 'Full discovery pin changed')
    full_items = specs(audit.load(manifest['name']))
    full = identities(full_items, expected_cases)
    same_identities(pinned_full, full)
    require(len({item['file'] for item in full.values()}) == expected_files, 'Actual full file count changed')
    for case in full_items:
        require(isinstance(case.get('tests'), list) and len(case['tests']) == 1, 'Full discovery project multiplicity changed')
    groups = expected_partitions(full_items)
    require(isinstance(plan['partitions'], list) and len(plan['partitions']) == len(groups), 'Partition count changed')
    union, partitions = [], []
    for number, (part, group) in enumerate(zip(plan['partitions'], groups), 1):
        files, expected_items, exception = group
        require(type(part['number']) is int and part['number'] == number and part['files'] == files
                and part['caseFiles'] == ['e2e/' + filename for filename in files]
                and type(part['wholeFileException']) is bool and part['wholeFileException'] == exception,
                'Ordinal whole-file packing/exception mismatch')
        expected = identities(expected_items, len(expected_items))
        same_identities(expected, identities(part['cases'], len(expected)))
        name = 'partition%02d-discovery.json' % number
        require(part['manifest'] == name, 'Partition manifest identity changed')
        require(audit.digest(audit.root / name, part['manifestBytes']) == part['manifestSha256'].lower(), 'Partition manifest pin changed')
        discovered = specs(audit.load(name))
        same_identities(expected, identities(discovered, len(expected)))
        require(all(isinstance(case.get('tests'), list) and len(case['tests']) == 1 for case in discovered),
                'Partition discovery project multiplicity changed')
        union.extend(discovered)
        partitions.append((part, expected))
    same_identities(full, identities(union, expected_cases))
    progress.update({'sourceAndAssetPins': pin_counts, 'allDiscoveryAndPartitions': 'PASS', 'partitionCount': len(partitions)})
    if preflight_only:
        require(not source_violations, 'Preparation source pins must all match')
        for forbidden in ('execution-started.json', 'partition-results.json', 'owned-process-observations.json',
                          'browser-cleanup-error.json', 'cleanup-error.json'):
            require(not audit.exists(forbidden), 'Prior execution/error evidence forbids a fresh preparation GO: ' + forbidden)
        require(preparation_cleanup_status(audit.load('preparation-process-observations.json')),
                'Preparation cleanup did not pass')
        progress.update({'preparationOnly': True, 'preparationIntegrity': 'PASS', 'integrity': 'NOT_EXECUTED',
                         'runtimeCommit': runtime_commit, 'planSha256': plan_sha, 'cases': expected_cases,
                         'files': expected_files, 'preparationCleanupRecorded': True,
                         'allTraceCRCs': 'NOT_EXECUTED', 'accountedReadBudgetBytes': audit.read_bytes})
        return 0
    marker = audit.load('execution-started.json')
    require(marker['runtimeCommit'] == runtime_commit and marker['planSha256'].lower() == plan_sha
            and marker['partitions'] == len(partitions) and marker['singleOriginalAttempt'] is True, 'Original GO marker changed')
    summary = audit.load('partition-results.json')
    require(summary['profile'] == 'full-census-v1' and summary['runtimeCommit'] == runtime_commit
            and summary['allPartitionsAttempted'] is True and type(summary['launcherExitCode']) is int
            and isinstance(summary['partitions'], list) and len(summary['partitions']) == len(partitions), 'Partition terminal summary incomplete')
    final_cleanup = audit.load('owned-process-observations.json')
    final_clean = cleanup_status(final_cleanup, require_all=True) and not audit.exists('browser-cleanup-error.json')
    progress['preparationFailureRetained'] = audit.exists('cleanup-error.json')
    all_reported, all_traces, functional_failures, report_errors, receipts = [], set(), [], [], []
    all_launched = all_clean = all_launcher_passed = True
    for (part, expected), terminal in zip(partitions, summary['partitions']):
        audit.begin_partition()
        number = part['number']
        folder = 'partition%02d' % number
        require(type(terminal.get('number')) is int and terminal['number'] == number
                and terminal['expectedCases'] == len(expected) and type(terminal.get('launched')) is bool
                and type(terminal.get('launcherExitCode')) is int, 'Partition summary identity changed')
        launched = terminal['launched']
        all_launched = all_launched and launched
        if not launched:
            progress.update({'allPartitionsLaunched': False, 'unlaunchedPartition': number})
        # Missing report/trace evidence is an integrity failure, never executed coverage.
        report = audit.load(folder + '/report.json')
        require(terminal.get('reportIdentityVerified') is True, 'Launcher did not verify this original report identity')
        projects = report['config']['projects']
        require(isinstance(projects, list) and len(projects) == 1 and exact_zero(projects[0].get('retries')),
                'Report project/retry configuration changed')
        actual = specs(report)
        failures, trace_names = check_report_cases(actual, expected)
        require(isinstance(report.get('errors'), list), 'Missing report errors list')
        functional_failures.extend(dict(failure, partition=number) for failure in failures)
        report_errors.extend({'partition': number, 'error': error} for error in report['errors'])
        progress.update({'failures': functional_failures, 'reportErrors': report_errors})
        failure_ids = identities([{key: failure[key] for key in ('id', 'title', 'file', 'line')} for failure in failures], len(failures))
        same_identities(failure_ids, identities(terminal['failedCases'], len(failures)))
        all_reported.extend(actual)
        traces = []
        for name in trace_names:
            path = Path(name)
            require(path.is_absolute(), 'Trace attachment must be absolute')
            path = audit.safe(path)
            require(path.name == 'trace.zip' and path.is_relative_to(audit.root / folder / 'attempt1'),
                    'Trace outside its exact partitionNN/attempt1')
            traces.append(path)
        require(len(set(traces)) == len(expected) and not set(traces).intersection(all_traces), 'Missing/duplicate/cross-partition trace')
        require(audit.traces(folder + '/attempt1') == set(traces), 'Original partition trace inventory mismatch')
        all_traces.update(traces)
        trace_receipts = []
        for path in traces:
            if audit.exact_metered_file_traces:
                trace_receipts.append({'path': str(path.relative_to(audit.root)), **audit.exact_file_trace(path)})
            elif audit.exact_metered_traces:
                trace_receipts.append({'path': str(path.relative_to(audit.root)), **audit.exact_trace(path)})
            else:
                audit.crc(path)
                trace_receipts.append({'path': str(path.relative_to(audit.root)), 'bytes': path.stat().st_size, 'sha256': audit.digest(path)})
        cleanup = audit.load(folder + '/owned-process-observations.json')
        clean = cleanup_status(cleanup, number) and not audit.exists(folder + '/browser-cleanup-error.json')
        require(cleanup['launcherExitCode'] == terminal['launcherExitCode']
                and cleanup['launched'] == launched and terminal.get('cleanupRecorded') is True, 'Partition cleanup/terminal mismatch')
        helper_passed = exact_zero(terminal.get('helperExitCode'))
        launcher_passed = exact_zero(terminal['launcherExitCode'])
        all_clean = all_clean and clean
        all_launcher_passed = all_launcher_passed and helper_passed and launcher_passed and not terminal.get('error')
        receipts.append({'partition': number, 'cases': len(expected), 'launched': launched, 'helperPassed': helper_passed,
                         'launcherPassed': launcher_passed, 'cleanupPassed': clean, 'functionalFailures': len(failures),
                         'reportErrors': len(report['errors']), 'reportSha256': audit.digest(audit.root / folder / 'report.json'),
                         'accountedReadBudgetBytes': audit.part_read_bytes, 'expandedBytes': audit.part_expanded_bytes, 'traces': trace_receipts})
        progress['partitions'] = receipts
    same_identities(full, identities(all_reported, expected_cases))
    require(len(all_traces) == expected_cases, 'Full original trace count mismatch')
    functional_passed = not functional_failures and not report_errors
    launcher_passed = all_launcher_passed and exact_zero(summary['launcherExitCode']) and exact_zero(final_cleanup['launcherExitCode'])
    progress.update({'integrity': 'FAIL' if source_violations else 'PASS', 'profile': 'full-census-v1', 'runtimeCommit': runtime_commit, 'planSha256': plan_sha,
                     'cases': expected_cases, 'files': expected_files, 'fullIdentityAndAttempts': 'PASS', 'allTraceCRCs': 'PASS',
                     'allPartitionsLaunched': all_launched, 'functionalPassed': functional_passed,
                     'cleanupRecorded': all_clean and final_clean, 'launcherPassed': launcher_passed,
                     'entries': audit.zip_entries + audit.traversal_entries, 'zipEntries': audit.zip_entries,
                     'expandedBytes': audit.expanded_bytes, 'accountedReadBudgetBytes': audit.read_bytes,
                     'cleanupLimit': 'Recorded periodic ancestry sampling cannot prove absence of every short-lived orphan; audit never kills a process.'})
    if source_violations:
        return 2
    return 0 if functional_passed and launcher_passed and all_launched and all_clean and final_clean else 1


def positive(value):
    number = int(value)
    if number <= 0:
        raise argparse.ArgumentTypeError('Expected positive predeclared census')
    return number


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--capture-name', required=True)
    parser.add_argument('--runtime-commit', required=True)
    parser.add_argument('--plan-sha', required=True)
    parser.add_argument('--expected-cases', required=True, type=positive)
    parser.add_argument('--expected-files', required=True, type=positive)
    parser.add_argument('--approved-expanded-cap-5gib', action='store_true',
                        help='Explicit user-approved separate audit with 5 GiB global expansion only; original 4 GiB default and every other cap/gate remain unchanged.')
    trace_modes = parser.add_mutually_exclusive_group()
    trace_modes.add_argument('--exact-metered-traces', action='store_true',
                        help='Opt in to one bounded compressed acquisition/SHA and exactly metered seekable-buffer ZIP/CRC reads, with all existing budgets unchanged.')
    trace_modes.add_argument('--exact-metered-file-traces', action='store_true',
                            help='Opt in to exactly metered original-file ZIP reads plus only uncovered SHA bytes; unchanged budgets, identities and CRC validation.')
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--diagnose-after-pin-failure', action='store_true',
                        help='Continue collecting bounded report/trace diagnostics after source-pin mismatches; integrity remains FAIL and exit is nonzero.')
    modes.add_argument('--preflight-only', action='store_true',
                       help='Verify exact prepared inputs/discovery/packing and preparation cleanup only; no browser or trace acceptance.')
    args = parser.parse_args()
    progress = {'integrity': 'FAIL', 'functionalPassed': False, 'cleanupRecorded': False, 'launcherPassed': False,
                'allPartitionsLaunched': False, 'failures': [], 'reportErrors': [], 'partitions': []}
    try:
        code = audit_capture(args.capture_name, args.runtime_commit, args.plan_sha, args.expected_cases, args.expected_files, progress, args.diagnose_after_pin_failure, args.preflight_only, args.exact_metered_traces, args.exact_metered_file_traces, args.approved_expanded_cap_5gib)
    except Exception as error:
        progress.update({'integrity': 'FAIL', 'errorType': type(error).__name__, 'error': str(error)})
        code = 2
    print(json.dumps(progress, indent=2))
    return code


if __name__ == '__main__':
    sys.exit(main())
