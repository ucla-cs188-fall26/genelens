"""Synthetic metadata tests only; no real archive, QC, NumPy or proof run."""
import importlib.util
import io
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('proof_plan',pathlib.Path(__file__).with_name('generate-q1-qc-proof-plan.py'))
plan=importlib.util.module_from_spec(spec); spec.loader.exec_module(plan)

class Tests(unittest.TestCase):
    def test_exact_proof_contract_scope_and_no_anchor_mutation(self):
        runner=plan.load_runner()
        original_anchor=runner.AUTHORITY.QC_PROOF_PLAN_SHA256
        self.assertEqual(set(plan.FILE_SHA256),set(runner.FILES))
        self.assertEqual(set(plan.PRODUCER_SHA256),set(runner.PRODUCERS))
        value=plan.plan_document(dict(plan.FILE_SHA256),dict(plan.PRODUCER_SHA256))
        self.assertEqual(value['approvedFor'],'independent-qc-closure-only-not-fit')
        self.assertNotIn('q1-qc-proof-root-authority.py',value['producerSha256'])
        for files,producers in (({**plan.FILE_SHA256,'report':'0'*64},plan.PRODUCER_SHA256),
                                (plan.FILE_SHA256,{**plan.PRODUCER_SHA256,'extra.py':'a'*64})):
            with self.assertRaises(ValueError): plan.plan_document(files,producers)
        self.assertEqual(runner.AUTHORITY.QC_PROOF_PLAN_SHA256,original_anchor)

    def test_budget_reserved_before_open_and_growth_truncation_hash_rejected(self):
        with tempfile.TemporaryDirectory() as location:
            path=pathlib.Path(location)/'fixture'; path.write_bytes(b'abc')
            digest=plan.hashlib.sha256(b'abc').hexdigest()
            with patch.object(pathlib.Path,'open',side_effect=AssertionError('Unreserved IO')):
                with self.assertRaisesRegex(ValueError,'read budget'): plan.ReadBudget(3).snapshot(path,digest)
            for raw in (b'ab',b'abcd'):
                with patch.object(pathlib.Path,'open',return_value=io.BytesIO(raw)):
                    with self.assertRaises(ValueError): plan.ReadBudget().snapshot(path,digest,hash_only=True)
            budget=plan.ReadBudget(4)
            self.assertEqual(budget.snapshot(path,digest),b'abc'); self.assertEqual(budget.charged,4)
            self.assertEqual(plan.ReadBudget().snapshot(path,digest,hash_only=True,exact_size=3),3)
            with self.assertRaises(ValueError): plan.ReadBudget().snapshot(path,'0'*64)
            with self.assertRaises(ValueError): plan.ReadBudget().snapshot(path,digest,exact_size=2)

    def test_publish_exclusive_fsynced_metadata(self):
        with tempfile.TemporaryDirectory() as location:
            path=pathlib.Path(location)/'plan.json'
            digest=plan.publish(path,{'proofStarted':False,'fitApproved':False})
            self.assertEqual(digest,plan.hashlib.sha256(path.read_bytes()).hexdigest())
            with self.assertRaises(FileExistsError): plan.publish(path,{'fitApproved':True})

    def test_guarded_worker_rejects_threads_before_loader(self):
        with patch.dict(plan.os.environ,{},clear=True),patch.object(plan,'load_runner',side_effect=AssertionError('Loader reached')):
            with self.assertRaisesRegex(ValueError,'thread'): plan.worker()
        self.assertNotIn('numpy',plan.__dict__)
        self.assertEqual(plan.SECONDS,300)

    def test_parent_scopes_environment_and_hard_watchdog(self):
        with tempfile.TemporaryDirectory() as location:
            root=pathlib.Path(location)
            before=dict(plan.os.environ)
            def fake_run(command,env,timeout):
                self.assertEqual(timeout,300)
                self.assertTrue(all(env[name]=='1' for name in plan.THREADS))
                self.assertEqual(command[-2:],['--child','--author-metadata-only'])
                return type('Result',(),{'returncode':0})()
            with patch.object(plan,'OUTPUT',root/'plan.json'),patch.object(plan,'FAILURE',root/'failure.json'),patch.object(plan.subprocess,'run',side_effect=fake_run):
                self.assertEqual(plan.main(['--author-metadata-only']),0)
            self.assertEqual(dict(plan.os.environ),before)
            with self.assertRaises(ValueError): plan.main(['--arbitrary-input','other.json'])

if __name__=='__main__': unittest.main()
