"""Pure parser/mocked guard tests plus bounded temporary Git differential oracle.

No browser, preparation, scientific data, or measurement is launched. Author UNRUN.
"""
import hashlib
import importlib.util
import pathlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch

HERE=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('source_tree_launcher',HERE/'run-native-phase-frozen.py')
launcher=importlib.util.module_from_spec(spec);spec.loader.exec_module(launcher)

def row(name='src/App.jsx',blob='a'*40,mode='100644',kind='blob'):
    return f'{mode} {kind} {blob}\t{name}\0'

class Tests(unittest.TestCase):
    def test_exact_modes_spaces_unicode_and_order(self):
        value=row('src/a space.jsx')+row('shared/é.js',blob='b'*40,mode='100755')
        self.assertEqual(list(launcher.source_tree_inventory(value).items()),[('src/a space.jsx','a'*40),('shared/é.js','b'*40)])

    def test_malformed_unsafe_duplicate_and_bounds_reject(self):
        invalid=['',row()[:-1],row()+row(),row(mode='120000'),row(mode='160000',kind='commit'),row(kind='tree'),row(blob='A'*40),row(blob='a'*39),row('src/../secret'),row('/src/x'),row('src\\x'),row('src/x:y'),row('other/x'),row('package.json/child'),row('src/a\nb'),row('src/a\tb'),row('src/'+'é'*2047),row()*10001,'x'*(8*1024*1024)+'\0']
        for value in invalid:
            with self.subTest(prefix=value[:80]),self.assertRaises(ValueError):launcher.source_tree_inventory(value)

    def test_explicit_quiet_directory_extension_and_literal_gate_paths(self):
        closure=(*launcher.CLOSURE,'public','index.html','problems/v4/check-event-timing-budget.mjs')
        directories=launcher.DIRECTORY_CLOSURE|{'public'}
        with patch.object(launcher,'CLOSURE',closure),patch.object(launcher,'DIRECTORY_CLOSURE',directories):
            names=['public/third-party/license.txt','index.html','problems/v4/check-event-timing-budget.mjs']
            self.assertEqual(set(launcher.source_tree_inventory(''.join(row(name) for name in names))),set(names))
            for name in ['index.html/child','package.json/child','problems/v4/check-event-timing-budget.mjs/child','private/child']:
                with self.subTest(name=name),self.assertRaises(ValueError):launcher.source_tree_inventory(row(name))
        with patch.object(launcher,'DIRECTORY_CLOSURE',directories):
            with self.assertRaisesRegex(ValueError,'declared closure'):launcher.source_tree_inventory(row())

    def test_verify_uses_one_tree_without_per_file_revparse_and_keeps_filters(self):
        calls=[];commit='c'*40;blob='f'*40
        def git(*args):
            calls.append(args)
            if args==('rev-parse',commit):return commit
            if args[0]=='rev-parse':return launcher.policy.LEGACY_NATIVE_FIXTURE_BLOB
            if args[0]=='ls-tree':return row('src/a space.jsx',blob)
            if args[0]=='hash-object':return blob
            return ''
        with patch.object(launcher,'git',side_effect=git),patch.object(launcher,'safe'),patch.object(launcher,'sha',return_value='d'*64):
            self.assertEqual(launcher.verify_source(commit,'b'*40,native_fixture_blob=launcher.policy.LEGACY_NATIVE_FIXTURE_BLOB),{})
            result=launcher.verify_source(commit,'b'*40,pathlib.Path('snapshot'),native_fixture_blob=launcher.policy.LEGACY_NATIVE_FIXTURE_BLOB)
        self.assertEqual(result,{'src/a space.jsx':{'gitBlob':blob,'rawSha256':'d'*64}})
        self.assertEqual(sum(args[0]=='ls-tree' for args in calls),2)
        self.assertFalse(any(args==('rev-parse',commit+':src/a space.jsx') for args in calls))
        self.assertIn(('hash-object','--path=src/a space.jsx',str(pathlib.Path('snapshot')/'src/a space.jsx')),calls)

    def test_real_git_inventory_equals_original_revparse_and_filtered_snapshot_oracle(self):
        with tempfile.TemporaryDirectory(prefix='biolens-source-tree-') as temporary:
            base=pathlib.Path(temporary);repo=base/'repo';repo.mkdir();snapshot=base/'snapshot';snapshot.mkdir()
            def git(*args):
                result=subprocess.run(['git','-C',str(repo),*args],capture_output=True,check=True,timeout=20)
                return result.stdout.decode('utf-8').strip()
            git('init','--quiet');git('config','core.autocrlf','false')
            (repo/'.gitattributes').write_bytes(b'*.js text eol=lf\n*.bin -text\n')
            inputs={'src/a space.js':b'first\r\nsecond\r\n','shared/é.js':b'export default 1;\n','server/raw.bin':b'raw\r\n\x00data'}
            for name,value in inputs.items():
                path=repo/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(value)
            git('add','--all');git('update-index','--chmod=+x','shared/é.js')
            git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','--quiet','-m','fixture')
            commit=git('rev-parse','HEAD')
            tree=launcher.source_tree_inventory(git('ls-tree','-r','-z','--full-tree',commit,'--',*launcher.CLOSURE))
            self.assertEqual(set(tree),set(inputs))
            for name,blob in tree.items():
                self.assertEqual(blob,git('rev-parse',commit+':'+name))
                path=snapshot/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(inputs[name])
                self.assertEqual(git('hash-object','--path='+name,str(path)),blob)
                self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),hashlib.sha256(inputs[name]).hexdigest())
            changed=snapshot/'src/a space.js';changed.write_bytes(b'changed\n')
            self.assertNotEqual(git('hash-object','--path=src/a space.js',str(changed)),tree['src/a space.js'])

if __name__=='__main__':unittest.main()
