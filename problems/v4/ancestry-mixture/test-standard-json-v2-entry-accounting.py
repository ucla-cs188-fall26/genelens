"""Pure synthetic callbacks only; no dataset/filesystem writer or entry."""
import importlib.util
import json
from pathlib import Path
import sys
import unittest
from unittest import mock

def source(name, alias):
    spec=importlib.util.spec_from_file_location(alias,Path(__file__).with_name(name))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

resource=source('standard-json-resource-v2.py','entry_resource_loader').canonical_resource_module()
m=source('standard-json-v2-entry-accounting.py','entry_accounting')


class EntryAccountingTests(unittest.TestCase):
    def codec(self): return resource.create_resource_codec()

    def test_one_exact_counter_handoff_lower_limits_and_readonly_receipt(self):
        pre=m.BootstrapPreledger(limit=1000,secondary_limit=100)
        pre.reserve(50);pre.reserve(25,secondary=True)
        codec=pre.handoff();self.assertIs(type(codec),resource.ResourceCodec)
        self.assertEqual((codec.budget.used,codec.budget.secondary_used,codec.budget.limit,codec.budget.secondary_limit),(75,25,1000,100))
        self.assertEqual(pre.state,'retired')
        with self.assertRaises(ValueError):pre.handoff()
        with self.assertRaises(ValueError):pre.reserve(0)
        with self.assertRaises(AttributeError):pre.used=0
        codec.budget.reserve(1);self.assertEqual(codec.budget.used,76)

    def test_failed_preledger_cannot_handoff_or_fallback(self):
        for options in [{'limit':True},{'limit':m.TOTAL_LIMIT+1},{'secondary_limit':m.SECONDARY_LIMIT+1}]:
            with self.assertRaises(ValueError):m.BootstrapPreledger(**options)
        pre=m.BootstrapPreledger(limit=10,secondary_limit=5);pre.reserve(5)
        with self.assertRaises(ValueError):pre.reserve(6)
        self.assertEqual(pre.used,5);self.assertEqual(pre.state,'failed')
        with self.assertRaises(ValueError):pre.handoff()
        pre=m.BootstrapPreledger();pre.fail()
        with self.assertRaises(ValueError):pre.handoff()
        pre=m.BootstrapPreledger()
        with mock.patch.dict(sys.modules,{'_biolens_standard_json_resource_v2':None}):
            with self.assertRaises(ValueError):pre.handoff()
        self.assertEqual(pre.state,'failed')
        with self.assertRaises(ValueError):pre.handoff()

    def test_failed_transfer_exposes_no_budget_and_never_retries(self):
        pre=m.BootstrapPreledger();pre.reserve(8,secondary=True)
        with mock.patch.object(resource,'ResourceCodec',side_effect=ValueError('injected transfer failure')):
            with self.assertRaises(ValueError):pre.handoff()
        self.assertEqual(pre.state,'failed')
        with self.assertRaises(ValueError):pre.handoff()

    def test_finite_catalog_healthy_precharges_and_immutable_exact_templates(self):
        codec=self.codec();output=m.PrechargedFailureOutput(codec)
        self.assertGreater(codec.budget.used,m.FAILURE_RESERVE)
        self.assertEqual(set(output._templates),set(m.STAGES))
        for stage in m.STAGES:
            payload=output.template(stage);self.assertIs(type(payload),bytes)
            self.assertEqual(json.loads(payload),{'profile':m.PROFILE,'status':'failed','stage':stage,'scientificAcceptance':False,'incomplete':True})
        with self.assertRaises(TypeError):output._templates['source']=b'forged'
        with self.assertRaises(ValueError):output.template('unreviewed')
        codec=self.codec();codec.fail()
        with self.assertRaises(ValueError):m.PrechargedFailureOutput(codec)

    def test_poisoned_selection_uses_no_ledger_serialization_or_copy(self):
        codec=self.codec();output=m.PrechargedFailureOutput(codec);payload=output.template('graph');before=codec.budget.used;codec.fail();received=[]
        with mock.patch.object(codec.budget,'reserve',side_effect=AssertionError('no reservation after poison')),mock.patch.object(m.json,'dumps',side_effect=AssertionError('no formatting')):
            self.assertTrue(output.publish_failure(payload,lambda value:received.append(value) or len(value)))
        self.assertIs(received[0],payload);self.assertEqual(codec.budget.used,before)
        with self.assertRaises(ValueError):output.publish_failure(payload,lambda value:len(value))

    def test_equal_bytes_wrong_identity_refused_and_single_use_spent(self):
        output=m.PrechargedFailureOutput(self.codec());original=output.template('source');copy=bytes(bytearray(original));self.assertEqual(copy,original);self.assertIsNot(copy,original);calls=[]
        with self.assertRaises(ValueError):output.publish_failure(copy,lambda value:calls.append(value))
        self.assertEqual(calls,[])
        with self.assertRaises(ValueError):output.publish_failure(original,lambda value:len(value))

    def test_partial_or_failed_failure_write_consumes_allowance_without_retry(self):
        for fail in [False,True]:
            codec=self.codec();output=m.PrechargedFailureOutput(codec);payload=output.template('output');before=codec.budget.used;calls=[];codec.fail()
            def writer(value):
                calls.append(value)
                if fail:raise OSError('injected writer failure')
                return len(value)-1
            if fail:
                with self.assertRaises(OSError):output.publish_failure(payload,writer)
            else:self.assertFalse(output.publish_failure(payload,writer))
            self.assertEqual(len(calls),1);self.assertEqual(codec.budget.used,before)
            with self.assertRaises(ValueError):output.publish_failure(payload,writer)

    def test_output_headroom_and_partial_success_are_irrevocable(self):
        codec=self.codec();output=m.PrechargedFailureOutput(codec,output_limit=m.FAILURE_RESERVE+3)
        self.assertTrue(output.publish_success(b'abc',lambda value:len(value)))
        with self.assertRaises(ValueError):output.publish_success(b'x',lambda value:len(value))
        self.assertTrue(codec.budget.failed);self.assertEqual(output.success_used,3)
        self.assertTrue(output.publish_failure(output.template('output'),lambda value:len(value)))
        codec=self.codec();output=m.PrechargedFailureOutput(codec);before=codec.budget.used
        self.assertFalse(output.publish_success(b'abc',lambda value:1));self.assertEqual(output.success_used,3);self.assertEqual(codec.budget.used,before+3);self.assertTrue(codec.budget.failed)
        codec=self.codec();output=m.PrechargedFailureOutput(codec);before=codec.budget.used
        def failed_write(value):raise OSError('injected success writer failure')
        with self.assertRaises(OSError):output.publish_success(b'abcd',failed_write)
        self.assertEqual(output.success_used,4);self.assertEqual(codec.budget.used,before+4);self.assertTrue(codec.budget.failed)
        for limit in [True,m.FAILURE_RESERVE-1,m.OUTPUT_LIMIT+1]:
            codec=self.codec()
            with self.assertRaises(ValueError):m.PrechargedFailureOutput(codec,output_limit=limit)
            self.assertTrue(codec.budget.failed)


if __name__=='__main__':unittest.main()
