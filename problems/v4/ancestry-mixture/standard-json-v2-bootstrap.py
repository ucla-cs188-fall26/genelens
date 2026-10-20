"""Fixed SOURCE bootstrap only. No CLI, payload intake, supervisor or actual GO.

Trusted outer prefix must execute retained pinned bootstrap bytes and externally
prepay the WHOLE closure before execution. Supplied receipts are not proof of
that execution/prepayment. No arbitrary source paths, pyc or fallback loader.
"""
import hashlib
import os
import re
import stat
import sys
from types import ModuleType, MappingProxyType

PROFILE = 'candidate-standard-json-v2'
TOTAL_LIMIT = 128*1024*1024
SECONDARY_LIMIT = 36*1024*1024
SOURCE_LIMIT = 65536
BOOTSTRAP_NAME = '_biolens_standard_json_v2_bootstrap'
FILES = MappingProxyType({
    'bootstrap': ('standard-json-v2-bootstrap.py', BOOTSTRAP_NAME),
    'accounting': ('standard-json-v2-entry-accounting.py', '_biolens_standard_json_v2_entry_accounting'),
    'resource': ('standard-json-resource-v2.py', '_biolens_standard_json_resource_v2'),
    'reader': ('standard-json-v2-pinned-reader.py', '_biolens_standard_json_v2_pinned_reader'),
    'output': ('standard-json-v2-exclusive-output.py', '_biolens_standard_json_v2_exclusive_output'),
    'inventory': ('standard-json-v2-graph-inventory.py', '_biolens_standard_json_v2_graph_inventory'),
    'projector': ('project-technical-targets.py', '_biolens_standard_json_v2_projector'),
    'join': ('join-technical-source-lines.py', '_biolens_standard_json_v2_join'),
    'inner': ('standard-json-v2-inner.py', '_biolens_standard_json_v2_inner'),
})
_claimed = False
PREFIX_CLASSES = MappingProxyType({
    'nineSources': (2600313,1420656),
    'sourcePathSnapshots': (1648272,1648272),
    'prefixAndCommand': (177921,177921),
    'framedPlan': (147630,147630),
    'boundedDiagnostics': (61446,61446),
    'interpreterHash': (1048641,64),
    'callerAndFrameHashes': (192,192),
    'prefixTerminal': (2048,2048),
    'callerPlanCanonicalization': (32768,32768),
    'callerQuotingTemporaries': (96000,96000),
    'fragmentedStdin': (16420,16420),
})
HOST_CLASSES=MappingProxyType({
    'hostMetadataPlans':(148323,99168),
    'hostSourceVerification':(1322330,15680),
    'hostControllerStartup':(212992,106496),
    'hostExecutableStreams':(263296,1152),
    'hostPathSnapshots':(3731312,3731312),
    'identityRawCommands':(3544128,3544128),
    'identityExecutablePaths':(1216512,1216512),
    'identityMetadata':(9216,9216),
    'identityQueries':(18432,18432),
    'driverArgumentsAndExpectedCommands':(581632,581632),
    'outerPublication':(329414,198336),
})

def _prefix_contract(value):
    _keys(value,('schema','prefixPin','interpreterPin'),'Exact trusted caller prefix contract')
    if value['schema'] not in ('biolens-trusted-prefix-contract/1','biolens-trusted-prefix-contract/2'): raise ValueError('Unknown trusted prefix contract')
    for key,maximum in (('prefixPin',8192),('interpreterPin',1048576)):
        pin=value[key];_keys(pin,('bytes','sha256'),'Exact trusted caller pin')
        if type(pin['bytes']) is not int or not 0<pin['bytes']<=maximum or type(pin['sha256']) is not str or not re.fullmatch('[a-f0-9]{64}',pin['sha256']): raise ValueError('Bounded trusted caller pin')


def _keys(value, keys, message):
    if type(value) is not dict or set(value) != set(keys): raise ValueError(message)

def _same(value, expected):
    if type(value) is not type(expected): return False
    if type(expected) is dict:
        return set(value)==set(expected) and all(_same(value[key],item) for key,item in expected.items())
    return value==expected


def _pins(value):
    _keys(value, FILES, 'Exactly nine fixed source roles required')
    result = {}
    for role, pin in value.items():
        _keys(pin, ('bytes', 'sha256'), 'No authority-selected source paths')
        if type(pin['bytes']) is not int or not 0 < pin['bytes'] <= SOURCE_LIMIT or type(pin['sha256']) is not str or not re.fullmatch('[a-f0-9]{64}', pin['sha256']):
            raise ValueError('Exact lower-only fixed source pin')
        result[role] = (pin['bytes'], pin['sha256'])
    return result


def source_prepayment(source_pins, *, limit=TOTAL_LIMIT, secondary_limit=SECONDARY_LIMIT, trusted_prefix_contract=None):
    """Pure formula only, NOT proof anyone prepaid a source read/exec.

    Every role: N+1 read, N retained copy, N logical UTF8 text, N logical compile,
    SHA hex64. Logical text/compile/hash are also secondary. Bootstrap additionally
    prepays TWO base64 ASCII buffers and N decoded output (also secondary), plus
    THREE64-byte hash outputs (outer source pin, prefix decoded pin, self check).
    Source parser/code objects/Unicode backing/RSS are explicitly not certified.
    """
    pins = _pins(source_pins)
    if type(limit) is not int or not 0 <= limit <= TOTAL_LIMIT or type(secondary_limit) is not int or not 0 <= secondary_limit <= SECONDARY_LIMIT:
        raise ValueError('Lower-only128/36MiB source profile')
    roles, total, secondary = {}, 0, 0
    for role, (size, _sha) in pins.items():
        encoded = 4*((size+2)//3) if role == 'bootstrap' else 0
        extra = 2*encoded+size if role == 'bootstrap' else 0
        digest = 192 if role == 'bootstrap' else 64
        charge = {'readWithProbe': size+1, 'retainedCopy': size, 'logicalDecode': size, 'logicalCompile': size, 'sha256Hex': digest, 'base64AsciiCopies': 2*encoded, 'base64Decoded': size if role == 'bootstrap' else 0}
        roles[role] = charge
        total += 4*size+1+digest+extra
        secondary += 2*size+digest+extra
    result={'profile': PROFILE, 'limit': limit, 'secondaryLimit': secondary_limit, 'roles': roles, 'used': total, 'secondaryUsed': secondary}
    if trusted_prefix_contract is not None:
        _prefix_contract(trusted_prefix_contract)
        classes={**PREFIX_CLASSES,**(HOST_CLASSES if trusted_prefix_contract['schema'].endswith('/2') else {})}
        maximum,secondary_maximum=PREFIX_CLASSES['nineSources']
        if total>maximum or secondary>secondary_maximum: raise ValueError('Actual source grants exceed maximum source pool')
        result['fixedMaximum']={'classes':{name:{'total':pair[0],'secondary':pair[1]} for name,pair in classes.items()},'unusedSourceHeadroom':{'total':maximum-total,'secondary':secondary_maximum-secondary},'trustedPrefixContract':{'schema':trusted_prefix_contract['schema'],**{key:dict(trusted_prefix_contract[key]) for key in ('prefixPin','interpreterPin')}}}
        total=sum(pair[0] for pair in classes.values());secondary=sum(pair[1] for pair in classes.values())
        result.update(used=total,secondaryUsed=secondary)
    if total > limit or secondary > secondary_limit: raise ValueError('Prepaid source closure exceeds lower-only ceilings')
    return result


def _ordinary(info, directory):
    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0)&1024 or not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)):
        raise ValueError('Ordinary nonreparse source object required')


def _own(info):
    return tuple((key, getattr(info, key)) for key in ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_birthtime_ns', 'st_birthtime') if hasattr(info, key))


def _cross(path_info, fd_info):
    keys = ['st_dev', 'st_ino', 'st_size', 'st_mtime_ns']
    keys += [key for key in ('st_birthtime_ns', 'st_birthtime') if hasattr(path_info, key) and hasattr(fd_info, key)]
    if any(getattr(path_info, key) != getattr(fd_info, key) for key in keys): raise ValueError('Source path/FD identity disagreement')


class FixedSourceBootstrap:
    """One pool/attempt per canonical bootstrap module instance, even on failure.

    Role grants spend prepaid allowances, NOT an additional reservation ledger.
    The actual accounting BootstrapPreledger is created only after its verified
    source executes, seeded once, then performs its sole canonical handoff.
    """
    def __init__(self, *, source_pins, bootstrap_raw, prepayment, observe=None, trusted_prefix_contract=None):
        global _claimed
        if _claimed: raise ValueError('Bootstrap pool already claimed; fresh reviewed process required')
        _claimed = True
        self._state = 'failed'
        self._preledger = None
        self._grants = {role: {'read': False, 'exec': False} for role in FILES}
        self._verified = {}
        if sys.modules.get(BOOTSTRAP_NAME) is None or sys.modules[BOOTSTRAP_NAME].__dict__ is not globals():
            raise ValueError('Exact canonical bootstrap execution namespace required')
        self._pins = _pins(source_pins)
        _keys(prepayment, ('profile', 'limit', 'secondaryLimit', 'roles', 'used', 'secondaryUsed')+(('fixedMaximum',) if trusted_prefix_contract is not None else ()), 'Exact upfront prepayment input required')
        expected = source_prepayment(source_pins, limit=prepayment['limit'], secondary_limit=prepayment['secondaryLimit'],trusted_prefix_contract=trusted_prefix_contract)
        _keys(prepayment['roles'], FILES, 'Exact role allowance records')
        for role, charges in prepayment['roles'].items():
            _keys(charges, expected['roles'][role], 'Exact allocation classes')
            if any(type(count) is not int for count in charges.values()): raise ValueError('Integer allocation counts, not booleans')
        if type(prepayment['used']) is not int or type(prepayment['secondaryUsed']) is not int: raise ValueError('Exact integer prepaid totals')
        if not _same(prepayment,expected): raise ValueError('Exact fixed-source allowance formula required')
        # Private primitive snapshot: caller mutation cannot alter the seeded cost.
        self._used, self._secondary = expected['used'], expected['secondaryUsed']
        self._limit, self._secondary_limit = expected['limit'], expected['secondaryLimit']
        if type(bootstrap_raw) is not bytes or len(bootstrap_raw) != self._pins['bootstrap'][0]: raise ValueError('Supplied retained bootstrap bytes required')
        if observe is not None and not callable(observe): raise ValueError('Trusted fixture observer type')
        self._bootstrap_raw, self._observe = bootstrap_raw, observe
        filename = os.path.abspath(__file__)
        if os.path.basename(filename) != FILES['bootstrap'][0] or not os.path.isabs(__file__): raise ValueError('Fixed absolute bootstrap __file__ required')
        self._directory = os.path.dirname(filename)
        if trusted_prefix_contract is not None and (len(self._directory)>448 or self._directory.count('/')+self._directory.count('\\')>31): raise ValueError('Trusted source path/depth ceiling')
        self._state = 'prepared'

    @property
    def state(self): return self._state

    def _event(self, stage, role, path):
        if self._observe: self._observe(stage, role, path)

    def _read(self, role):
        if self._state != 'loading' or role not in self._grants or role == 'bootstrap' or self._grants[role]['read']:
            self._state = 'failed'
            raise ValueError('Source role read grant unavailable/spent')
        self._grants[role]['read'] = True
        size, sha = self._pins[role]
        path = os.path.join(self._directory, FILES[role][0])
        ancestors, cursor = [], self._directory
        while True:
            info = os.lstat(cursor);_ordinary(info, True);ancestors.append((cursor, _own(info)))
            parent = os.path.dirname(cursor)
            if parent == cursor: break
            cursor = parent
        before = os.lstat(path);_ordinary(before, False)
        if before.st_size != size: raise ValueError('Exact source length before open')
        fd, primary = None, None
        try:
            self._event('before-open', role, path)
            fd = os.open(path, os.O_RDONLY|getattr(os, 'O_BINARY', 0))
            fd_before = os.fstat(fd);_ordinary(fd_before, False);_cross(before, fd_before)
            self._event('before-read', role, path)
            raw = os.read(fd, size+1)
            if type(raw) is not bytes or len(raw) != size: raise ValueError('Short/extra fixed source read')
            retained = memoryview(raw).tobytes()  # separately prepaid retained copy
            if hashlib.sha256(retained).hexdigest() != sha: raise ValueError('Fixed source SHA mismatch')
            self._event('after-read', role, path)
            after, fd_after = os.lstat(path), os.fstat(fd)
            _ordinary(after, False);_ordinary(fd_after, False)
            if _own(before) != _own(after) or _own(fd_before) != _own(fd_after): raise ValueError('Source changed during read')
            _cross(after, fd_after)
            for ancestor, identity in ancestors:
                info = os.lstat(ancestor);_ordinary(info, True)
                if _own(info) != identity: raise ValueError('Source ancestor changed')
            self._verified[role] = retained
            return retained
        except BaseException as error:
            primary = error
            raise
        finally:
            if fd is not None:
                try: os.close(fd)
                except Exception:
                    if primary is None: raise
                    primary.add_note('Source FD cleanup failed; physical cleanup not certified.')

    def _execute(self, role, raw):
        if self._state != 'loading' or role not in self._grants or self._grants[role]['exec'] or not self._grants[role]['read'] or self._verified.get(role) is not raw:
            self._state = 'failed'
            raise ValueError('Exact retained verified execution grant required')
        self._grants[role]['exec'] = True
        filename, name = FILES[role]
        if name in sys.modules: raise ValueError('Unknown preexisting source cache entry')
        path = os.path.join(self._directory, filename)
        raw.decode('utf-8', errors='strict')  # separately prepaid logical text
        module = ModuleType(name)
        module.__file__, module.__package__ = path, ''
        sys.modules[name] = module
        self._event('before-exec', role, path)
        exec(compile(raw, path, 'exec'), module.__dict__)
        self._event('after-exec', role, path)
        if sys.modules.get(name) is not module or module.__file__ != path: raise ValueError('Source execution cache identity changed')
        return module

    def start(self):
        if self._state != 'prepared': raise ValueError('Bootstrap pool retired/failed; no reuse or retry')
        self._state = 'loading'
        codec = None
        try:
            # Self was executed by the outer prefix. Never reread/reexecute it.
            self._grants['bootstrap'] = {'read': True, 'exec': True}
            if hashlib.sha256(self._bootstrap_raw).hexdigest() != self._pins['bootstrap'][1]: raise ValueError('Retained bootstrap pin mismatch')
            if any(name in sys.modules for role, (_filename, name) in FILES.items() if role != 'bootstrap'):
                raise ValueError('Unknown preexisting fixed closure cache')
            retained, loaded = {'bootstrap': self._bootstrap_raw}, {}
            raw = self._read('accounting');retained['accounting'] = raw
            loaded['accounting'] = self._execute('accounting', raw)
            accounting = loaded['accounting']
            self._preledger = accounting.BootstrapPreledger(limit=self._limit, secondary_limit=self._secondary_limit)
            self._preledger.reserve(self._used-self._secondary)
            self._preledger.reserve(self._secondary, secondary=True)
            for role in ('resource', 'reader', 'output', 'inventory', 'projector', 'join', 'inner'):
                raw = self._read(role);retained[role] = raw;loaded[role] = self._execute(role, raw)
            if sys.modules.get(BOOTSTRAP_NAME) is None or sys.modules[BOOTSTRAP_NAME].__dict__ is not globals(): raise ValueError('Bootstrap cache retired before handoff')
            for role, module in loaded.items():
                filename, name = FILES[role]
                if sys.modules.get(name) is not module or module.__file__ != os.path.join(self._directory, filename): raise ValueError('Loaded closure cache changed before handoff')
            codec = self._preledger.handoff()
            if type(codec) is not loaded['resource'].ResourceCodec or type(codec.budget) is not loaded['resource'].LogicalBufferBudget or codec.budget.limit != self._limit or codec.budget.secondary_limit != self._secondary_limit or codec.budget.used != self._used or codec.budget.secondary_used != self._secondary: raise ValueError('Single handoff counter/type/ceiling mismatch')
            self._state = 'retired'
            return {'codec': codec, 'modules': {role: loaded[role] for role in ('resource', 'accounting', 'reader', 'output', 'projector', 'join')},
                    'inner': loaded['inner'], 'inventory': loaded['inventory'], 'retained_sources': retained,
                    'inner_sources': {role: retained[role] for role in ('resource', 'accounting', 'reader', 'output', 'projector', 'join', 'inner')},
                    'sourcePins': {role: {'bytes': size, 'sha256': sha} for role, (size, sha) in self._pins.items()},
                    'prepaidCounters': {'used': self._used, 'secondaryUsed': self._secondary},
                    'externalExecutionAndPrepaymentProved': False, 'actualEntryGO': False}
        except BaseException:
            self._state = 'failed'
            if codec is not None: codec.fail()
            if self._preledger is not None: self._preledger.fail()
            raise
