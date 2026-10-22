"""Pure mock report proof; no browser, capture, archive or filesystem IO."""
import ast
import copy
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock
spec=importlib.util.spec_from_file_location('shared_report_audit',Path(__file__).with_name('audit-focused-ui34.py'))
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)

class Tests(unittest.TestCase):
    def fixture(self):
        root=Path('C:/fixture').absolute();trace=root/'part1'/'case'/'trace.zip'
        item={'id':'case','title':'original title','file':'original.spec.js','line':1,'tests':[{'expectedStatus':'passed','status':'expected','results':[{'retry':0,'status':'passed','attachments':[{'name':'trace','path':str(trace)}]}]}]}
        report={'config':{'projects':[{'retries':0}]},'suites':[{'specs':[item]}],'errors':[],'stats':{}}
        owner=Mock(root=root);owner.load.return_value=report;owner.safe.side_effect=lambda value:value;owner.traces.return_value={trace};owner.digest.return_value='a'*64
        # Path.stat is mocked, not a real artifact read.
        return owner,report,item,trace
    def invoke(self,owner,item):
        from unittest.mock import patch
        with patch.object(Path,'stat',return_value=Mock(st_size=17)):
            return audit.audit_report_attempts(owner,{'case':{key:item[key] for key in ('id','title','file','line')}},1)
    def test_shared_helper_preserves_return_scope_crc_and_functional_failure(self):
        owner,report,item,trace=self.fixture();result=self.invoke(owner,item)
        self.assertIs(result[0],report);self.assertEqual(result[1],[]);owner.crc.assert_called_once_with(trace);self.assertEqual(result[2],[{'path':str(Path('part1')/'case'/'trace.zip'),'bytes':17,'sha256':'a'*64}])
        item['tests'][0]['results'][0]['status']='failed';item['tests'][0]['status']='unexpected'
        self.assertEqual(len(self.invoke(owner,item)[1]),1)
    def test_retry_attempt_identity_trace_and_skip_negatives(self):
        changes=[lambda r,i:i['tests'][0]['results'][0].update(retry=1),lambda r,i:i['tests'][0]['results'].append(copy.deepcopy(i['tests'][0]['results'][0])),lambda r,i:i['tests'][0].update(expectedStatus='skipped'),lambda r,i:r['config']['projects'][0].update(retries=1),lambda r,i:i['tests'][0]['results'][0].update(attachments=[])]
        for change in changes:
            owner,report,item,_=self.fixture();change(report,item)
            with self.subTest(change=change),self.assertRaises(ValueError):self.invoke(owner,item)
    def test_ordinary_caller_keeps_off_and_cleanup_authority_outside_helper(self):
        source=Path(__file__).with_name('audit-focused-ui34.py').read_text(encoding='utf-8')
        tree=ast.parse(source);functions={node.name:node for node in tree.body if isinstance(node,ast.FunctionDef)}
        body=ast.get_source_segment(source,functions['audit_capture'])
        self.assertIn("plan.get('serverSocketDiagnostic','OFF') == 'OFF'",body)
        self.assertIn('audit_report_attempts(audit, selected, selected_count)',body)
        self.assertIn("audit.load('owned-process-observations.json')",body)
        self.assertNotIn('cleanup',ast.get_source_segment(source,functions['audit_report_attempts']).split('report =',1)[1])

if __name__=='__main__':unittest.main()
