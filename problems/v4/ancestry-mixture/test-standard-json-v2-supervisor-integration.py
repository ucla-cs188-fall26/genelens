"""OPT-IN generated Windows process probes; no retained payload or actual GO.

Root must explicitly set BIOLENS_RUN_GENERATED_SUPERVISOR=1 in its serialized
runtime slot. Tests launch ONLY copied reviewed source and generated fixture data
under one TemporaryDirectory. Timeout fixture uses a clearly synthetic driver;
it proves supervisor lifecycle handling, not real scientific-corpus feasibility.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
import uuid

HERE = Path(__file__).resolve().parent
ENABLED = os.name == 'nt' and os.environ.get('BIOLENS_RUN_GENERATED_SUPERVISOR') == '1'
LIVE_GENERATED_PROBE_OWNERS = []


def pin(raw):
    return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


def encoded(value):
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(',', ':')).encode('ascii')


@unittest.skipUnless(ENABLED, 'Root opt-in generated process authority required')
class SupervisorIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.base = Path(tempfile.mkdtemp(prefix='biolens-supervisor-probe-')).resolve()
        self.preserve_fixture = True
        self.owner_processes = []
        self.probe_receipts = []
        self.timer_fixture = False
        self.admission_fault = 'None'
        self.addCleanup(self.cleanup_fixture)
        self.node = shutil.which('node.exe')
        self.shell = shutil.which('powershell.exe')
        self.assertIsNotNone(self.node)
        self.assertIsNotNone(self.shell)
        name = 'biolens_generated_supervisor_prefix_fixture'
        spec = importlib.util.spec_from_file_location(name, HERE/'test-standard-json-v2-prefix.py')
        fixture = importlib.util.module_from_spec(spec)
        sys.modules[name] = fixture
        self.addCleanup(sys.modules.pop, name, None)
        spec.loader.exec_module(fixture)
        self.fixture = fixture
        self.plan, code = fixture.PrefixTests().plan(str(self.base))
        # Creating a sibling of the capture mutates a guarded ancestor's mtime.
        # Preallocate a distinct parent; the exclusive scientific leaf stays absent.
        output_parent = self.base/'output-parent'
        output_parent.mkdir()
        self.plan['outputLeaf'] = str(output_parent/'child-output')
        self.assertFalse(Path(self.plan['outputLeaf']).exists())
        self.source = Path(self.plan['sourceRoot'])
        for name in ('standard-json-v2-prefix.py', 'standard-json-v2-owned-caller.mjs',
                     'supervise-standard-json-v2.ps1', 'standard-json-v2-supervised-driver.mjs'):
            shutil.copyfile(HERE/name, self.source/name)
        self.assertEqual((self.source/'standard-json-v2-prefix.py').read_bytes(), code)
        self.plan['contract']['schema'] = 'biolens-trusted-prefix-contract/2'
        self.plan['prepayment'] = fixture.bootstrap.source_prepayment(
            self.plan['sourcePins'], trusted_prefix_contract=self.plan['contract'])
        self.plan_path = self.base/'prefix-plan.json'
        self.capture = self.base/'outer'
        self.save_plan()

    def cleanup_fixture(self):
        # Always retain root-owned probe receipts/evidence, including successful
        # runs. In particular, assertions cannot trigger deletion under a child.
        print(f'RETAINED GENERATED PROBE FIXTURE: {self.base}', file=sys.stderr)

    def save_plan(self):
        self.plan_path.write_bytes(encoded(self.plan))

    def invoke(self, *arguments):
        # Root-reviewed test-only owner, not subprocess.run's parent-only kill.
        # Neither Python timeout nor assertion failure authorizes killing a PID.
        source_names = ('supervise-standard-json-v2.ps1', 'standard-json-v2-supervised-driver.mjs',
                        'standard-json-v2-prefix.py', 'standard-json-v2-owned-caller.mjs')
        sources = {name: pin((self.source/name).read_bytes()) for name in source_names}
        args_data = json.dumps(['-CaptureDirectory', str(self.capture), *arguments], separators=(',', ':'))
        pins_data = json.dumps(sources, separators=(',', ':'))
        self.assertLessEqual(len(args_data)+len(pins_data), 4096)
        receipt_path = self.base/f'probe-owner-{uuid.uuid4().hex}.json'
        command = (
            [self.shell, '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
             '-File', str(HERE/'test-standard-json-v2-supervisor-owned-probe.ps1'),
             '-ProbeRoot', str(self.base), '-Supervisor', str(self.source/'supervise-standard-json-v2.ps1'),
             '-ArgumentsJson', args_data, '-ExpectedSourcesJson', pins_data,
             '-NodeExe', self.node, '-PythonExe', str(Path(sys.executable).resolve()),
             '-ReceiptPath', str(receipt_path)]
            + (['-TimerOnlyFixture'] if self.timer_fixture else [])
            + (['-AdmissionFault', self.admission_fault] if self.admission_fault != 'None' else []))
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=self.source)
        self.owner_processes.append(process)
        try:
            stdout, stderr = process.communicate(timeout=65)
        except subprocess.TimeoutExpired:
            self.preserve_fixture = True
            LIVE_GENERATED_PROBE_OWNERS.append(process)
            self.fail(f'Outer owner uncertain; DO NOT delete fixture or kill unproven PID. '
                      f'Owner PID={process.pid}; fixture={self.base}; receipt={receipt_path}')
        self.assertLessEqual(len(stdout), 1024)
        self.assertLessEqual(len(stderr), 1024)
        self.assertTrue(receipt_path.is_file(), f'Owner receipt absent; retain {self.base}: {stderr!r}')
        receipt = json.loads(receipt_path.read_bytes())
        self.assertEqual(receipt['schema'], 'biolens-generated-supervisor-probe-owner/1')
        self.assertFalse(receipt['actualEntryGO'])
        self.assertFalse(receipt['scientificAcceptance'])
        self.probe_receipts.append(receipt)
        self.preserve_fixture |= process.returncode != 0 or not receipt['fixtureCleanupAllowed'] or receipt['possibleMissedChildren'] or receipt['cleanupUncertain']
        result = SimpleNamespace(returncode=process.returncode, stdout=stdout, stderr=stderr,
                                 probe_receipt=receipt)
        return result

    def prepare(self):
        result = self.invoke('-PrepareOnly', '-NodeExe', self.node,
                             '-PythonExe', str(Path(sys.executable).resolve()),
                             '-PrefixPlanPath', str(self.plan_path),
                             '-ExpectedPrefixPlanSha256', pin(self.plan_path.read_bytes())['sha256'],
                             '-EvidenceMode', 'SIMULATED', '-SyntheticRoot', str(self.base))
        self.assertEqual(result.returncode, 0, result.stderr.decode('utf8', 'replace'))
        self.assertEqual(result.probe_receipt['productSignal'], 'PREPARED_ONLY')
        self.assertFalse(Path(self.plan['outputLeaf']).exists())
        self.assertEqual(sorted(p.name for p in self.capture.iterdir()), ['prepared-plan.json'])
        return pin((self.capture/'prepared-plan.json').read_bytes())['sha256']

    def go(self, sha):
        return self.invoke('-PreparedGO', '-ExpectedPreparedPlanSha256', sha)

    def test_real_generated_pipeline_success_and_no_second_attempt(self):
        sha = self.prepare()
        result = self.go(sha)
        self.assertEqual(result.returncode, 0, result.stderr.decode('utf8', 'replace'))
        self.assertEqual(result.probe_receipt['admissionProtocol'], 'biolens-owned-admission/1')
        self.assertEqual(result.probe_receipt['admittedPhase'], 80)
        self.assertTrue(all(result.probe_receipt['knownHandleTerminal'][name] for name in ('ps','node','python')))
        self.assertEqual(result.probe_receipt['pythonEvidenceClass'], 'outer-retained-handle-observed-terminal')
        receipt = json.loads((self.capture/'terminal.json').read_bytes())
        self.assertEqual(receipt['status'], 'complete')
        self.assertFalse(receipt['knownOwnedRemainingUncertain'])
        self.assertFalse(receipt['bootstrapSourceGatePassed'])
        self.assertFalse(receipt['scientificAcceptance'])
        self.assertTrue(any(x['Found'] for x in receipt['observations']))
        completed = json.loads((Path(self.plan['outputLeaf'])/'completed.json').read_bytes())
        self.assertTrue(completed['directoryInventoryGatePassed'])
        self.assertFalse(completed['bootstrapSourceGatePassed'])
        original_attempt = (self.capture/'attempt-start.json').read_bytes()
        original_terminal = (self.capture/'terminal.json').read_bytes()
        self.assertNotEqual(self.go(sha).returncode, 0)
        self.assertEqual((self.capture/'attempt-start.json').read_bytes(), original_attempt)
        self.assertEqual((self.capture/'terminal.json').read_bytes(), original_terminal)

    def test_owned_synthetic_timeout_is_failure_not_false_clean_science(self):
        # Explicitly fake driver: retains only one Node timer, never Python/data.
        (self.source/'standard-json-v2-supervised-driver.mjs').write_bytes(
            b'// SIMULATED lifecycle probe only\nsetTimeout(()=>{},60000);\n')
        self.timer_fixture = True
        sha = self.prepare()
        result = self.go(sha)
        self.assertNotEqual(result.returncode, 0)
        receipt = json.loads((self.capture/'failed.json').read_bytes())
        self.assertTrue(receipt['launched'])
        self.assertTrue(receipt['knownOwnedRemainingUncertain'])
        self.assertFalse(receipt['scientificAcceptance'])
        self.assertFalse((self.capture/'terminal.json').exists())
        self.assertFalse(Path(self.plan['outputLeaf']).exists())

    def test_real_python_admission_wrong_nonce_after_both_handles_bound(self):
        sha = self.prepare()
        self.admission_fault = 'PWrongNonce'
        result = self.go(sha)
        self.assertNotEqual(result.returncode, 0)
        owner = result.probe_receipt
        self.assertEqual(owner['admissionFault'], 'PWrongNonce')
        self.assertTrue(owner['admissionFaultInjected'])
        self.assertEqual(owner['independentlyBoundPhase'], 80)
        self.assertEqual(owner['admittedPhase'], 78)
        self.assertNotEqual(owner['productExitCode'], 0)
        self.assertIsNone(owner['productSignal'])
        self.assertTrue(all(owner['knownHandleTerminal'][name] for name in ('ps', 'node', 'python')))
        self.assertEqual(owner['pythonEvidenceClass'], 'outer-retained-handle-observed-terminal')
        self.assertFalse(owner['cleanupUncertain'])
        self.assertFalse(owner['scientificAcceptance'])
        self.assertFalse(owner['fixtureCleanupAllowed'])
        receipt = json.loads((self.capture/'failed.json').read_bytes())
        self.assertEqual(receipt['status'], 'failed')
        self.assertEqual(receipt['originalErrorCode'], 'PROTOCOL_NONCE')
        self.assertFalse(receipt['scientificAcceptance'])
        self.assertFalse(receipt['bootstrapSourceGatePassed'])
        self.assertFalse((self.capture/'terminal.json').exists())
        self.assertFalse((Path(self.plan['outputLeaf'])/'completed.json').exists())
        # Missing output is NOT a zero-DATA proof. That invariant is supported
        # separately by standard-json-v2-admission.test.mjs's actual caller
        # rejection oracle (zero frame enqueue); this native case tests real
        # wrong-token/EOF refusal and retained original-handle cleanup only.

    def test_extra_prepared_entry_refuses_before_launch(self):
        sha = self.prepare()
        (self.capture/'unreviewed.txt').write_bytes(b'SIMULATED extra')
        self.assertNotEqual(self.go(sha).returncode, 0)
        self.assertFalse((self.capture/'attempt-start.json').exists())
        receipt = json.loads((self.capture/'failed.json').read_bytes())
        self.assertFalse(receipt['launched'])
        self.assertIn(receipt['originalErrorCode'], ('PREPARED_INVENTORY_ENTRY', 'PREPARED_INVENTORY_EXTRA'))
        self.assertFalse(Path(self.plan['outputLeaf']).exists())

    def test_wrong_prepared_digest_refuses_before_launch(self):
        self.prepare()
        self.assertNotEqual(self.go('0'*64).returncode, 0)
        self.assertEqual(json.loads((self.capture/'failed.json').read_bytes())['originalErrorCode'], 'PREPARED_SHA')
        self.assertFalse((self.capture/'attempt-start.json').exists())
        self.assertFalse(Path(self.plan['outputLeaf']).exists())

    def test_alternate_source_root_is_not_the_verified_execution_closure(self):
        alternate = self.base/'alternate'
        alternate.mkdir()
        self.plan['sourceRoot'] = str(alternate)
        self.save_plan()
        result = self.invoke('-PrepareOnly', '-NodeExe', self.node,
                             '-PythonExe', str(Path(sys.executable).resolve()),
                             '-PrefixPlanPath', str(self.plan_path),
                             '-ExpectedPrefixPlanSha256', pin(self.plan_path.read_bytes())['sha256'],
                             '-EvidenceMode', 'SIMULATED', '-SyntheticRoot', str(self.base))
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.capture/'prepared-plan.json').exists())
        self.assertFalse(Path(self.plan['outputLeaf']).exists())


if __name__ == '__main__':
    unittest.main()
