"""Pure prerequisite seams, not an executable bootstrap or filesystem writer."""
import json
import os
import sys
from types import MappingProxyType

PROFILE = 'candidate-standard-json-v2'
TOTAL_LIMIT = 128*1024*1024
SECONDARY_LIMIT = 36*1024*1024
OUTPUT_LIMIT = 4*1024*1024
FAILURE_RESERVE = 16384
STAGES = ('authority', 'source', 'input', 'graph', 'inspection', 'projection', 'join', 'output', 'internal')


def _canonical():
    # Source loading/pinning is a future externally trusted bootstrap obligation.
    # This pure seam reads NO sibling file and never creates a fallback module.
    module = sys.modules.get('_biolens_standard_json_resource_v2')
    expected = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standard-json-resource-v2.py')
    if module is None or os.path.normcase(os.path.abspath(getattr(module, '__file__', ''))) != os.path.normcase(expected) or module.PROFILE != PROFILE:
        raise ValueError('Preinstalled canonical resource module required')
    return module


class BootstrapPreledger:
    """Monotonic lower-only counters; no source I/O or accounting-free startup."""
    def __init__(self, *, limit=TOTAL_LIMIT, secondary_limit=SECONDARY_LIMIT):
        if type(limit) is not int or not 0 <= limit <= TOTAL_LIMIT or type(secondary_limit) is not int or not 0 <= secondary_limit <= SECONDARY_LIMIT:
            raise ValueError('Lower-only bootstrap profile limits')
        self._limit, self._secondary_limit = limit, secondary_limit
        self._used = self._secondary_used = 0
        self._state = 'open'

    @property
    def limit(self): return self._limit
    @property
    def secondary_limit(self): return self._secondary_limit
    @property
    def used(self): return self._used
    @property
    def secondary_used(self): return self._secondary_used
    @property
    def state(self): return self._state

    def reserve(self, count, *, secondary=False):
        if self.state != 'open': raise ValueError('Bootstrap preledger retired or failed')
        if type(count) is not int or count < 0 or type(secondary) is not bool or count > self.limit-self.used or secondary and count > self.secondary_limit-self.secondary_used:
            self._state = 'failed'
            raise ValueError('Bootstrap cumulative logical buffer limit')
        self._used += count
        if secondary: self._secondary_used += count

    def fail(self):
        if self.state == 'open': self._state = 'failed'

    def handoff(self):
        if self.state != 'open': raise ValueError('Bootstrap handoff already retired or failed')
        self._state = 'transferring'
        try:
            module = _canonical()
            budget = module.LogicalBufferBudget(PROFILE, limit=self.limit, secondary_limit=self.secondary_limit)
            budget.reserve(self.used-self.secondary_used)
            budget.reserve(self.secondary_used, secondary=True)
            codec = module.ResourceCodec(budget)
        except Exception:
            self._state = 'failed'
            raise
        self._state = 'retired'
        return codec


class PrechargedFailureOutput:
    """Injected writer receives exact bytes once and returns actual count.

    A writer must NOT copy, retry, serialize or claim filesystem ownership here.
    Future exclusive writer/ancestor/fd verification is a separate prerequisite.
    Every requested success write is charged before callback, including partial
    failures; failure writing consumes its full pre-reserved allowance once.
    """
    def __init__(self, codec, *, output_limit=OUTPUT_LIMIT):
        module = _canonical()
        if type(codec) is not module.ResourceCodec or type(codec.budget) is not module.LogicalBufferBudget:
            raise ValueError('Exact canonical resource codec required')
        self.codec = codec
        self._limit = output_limit
        self._success_used = 0
        self._failure_spent = False
        self._templates = {}
        def prepare():
            if type(output_limit) is not int or not FAILURE_RESERVE <= output_limit <= OUTPUT_LIMIT:
                raise ValueError('Lower-only output cap with failure headroom required')
            for stage in STAGES:
                value = {'profile': PROFILE, 'status': 'failed', 'stage': stage, 'scientificAcceptance': False, 'incomplete': True}
                size = codec.precharge_json(value, output_limit=FAILURE_RESERVE)
                text = json.dumps(value, sort_keys=True, ensure_ascii=True, allow_nan=False, separators=(',', ':'))
                if len(text) != size: raise ValueError('Failure template size mismatch')
                self._templates[stage] = text.encode('ascii')
            codec.budget.reserve(FAILURE_RESERVE)  # future one-shot failure write
        codec._guard(prepare)
        self._templates = MappingProxyType(self._templates)

    @property
    def limit(self): return self._limit
    @property
    def success_used(self): return self._success_used
    @property
    def failure_spent(self): return self._failure_spent

    def template(self, stage):
        if type(stage) is not str or stage not in self._templates:
            raise ValueError('Fixed failure stage required')
        return self._templates[stage]

    def publish_success(self, payload, writer):
        def publish():
            if self.failure_spent or type(payload) is not bytes or not callable(writer) or len(payload) > self.limit-FAILURE_RESERVE-self.success_used:
                raise ValueError('Success output exceeds reserved publication allowance')
            self.codec.budget.reserve(len(payload))
            self._success_used += len(payload)
            count = writer(payload)
            if type(count) is not int or count != len(payload):
                self.codec.fail()
                return False
            return True
        return self.codec._guard(publish)

    def publish_failure(self, payload, writer):
        if self.failure_spent: raise ValueError('Failure publication already consumed')
        # Any attempt consumes the capability, including invalid payload/writer.
        self._failure_spent = True
        if not any(payload is value for value in self._templates.values()) or not callable(writer):
            raise ValueError('Exact precharged catalog byte identity required')
        # No codec/budget call, formatting or replacement bytes on poisoned path.
        count = writer(payload)
        return type(count) is int and count == len(payload)
