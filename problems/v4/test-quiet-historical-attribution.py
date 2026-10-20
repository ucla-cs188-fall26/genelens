"""Synthetic retrospective evidence only; no historical archive reads or launches."""
import base64
import copy
import hashlib
import importlib.util
import io
import json
import pathlib
import tarfile
import tempfile
import types
import unittest
from unittest.mock import patch

HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('retrospective_runner',HERE/'run-quiet-native-frozen.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)


class HistoricalAttributionTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.root=pathlib.Path(self.temp.name);self.captures=self.root/'captures';self.captures.mkdir()
        self.enter(patch.object(m.base,'CAPTURES',self.captures))
        self.enter(patch.object(m.base,'git',return_value='b'*40))
        self.identities=self.enter(patch.object(m,'measured_source_identity',side_effect=lambda commit:{'sha256':commit,'files':10}))
        self.enter(patch.object(m,'COMMIT','f'*40))
        self.enter(patch.object(m,'HISTORICAL_ATTRIBUTION',None))
        self.document={'schema':'biolens-quiet-retrospective-attribution/1',
            'reviewKind':'root-reviewed-retrospective-not-launch-metadata','records':[]}
        for index,name in enumerate(sorted(m.LEGACY_QUIET_NAMES)):
            directory=self.captures/name;directory.mkdir()
            commit=str(index+1)*40;bundle=self.root/('bundle%d'%index)/'index-SYNTHETIC.js';bundle.parent.mkdir()
            bundle.write_bytes(self.bundle_bytes(commit))
            asset='http://127.0.0.1:3111/assets/'+bundle.name
            observation={'assets':[asset]}
            report={'suites':[{'specs':[{'tests':[{'results':[{'attachments':[{
                'name':'event-timing-observations','body':base64.b64encode(json.dumps(observation).encode()).decode()}]}]}]}]}]}
            native=directory/'native-report.json';native.write_text(json.dumps(report),encoding='utf-8')
            schema=directory/'schema-report.json';schema.write_text('{"synthetic":true}',encoding='utf-8')
            archive=self.root/('source%d.tar'%index)
            with tarfile.open(archive,'w',format=tarfile.PAX_FORMAT,pax_headers={'comment':commit})as target:
                body=b'generated source';member=tarfile.TarInfo('src/generated.js');member.size=len(body)
                target.addfile(member,io.BytesIO(body))
            self.document['records'].append({'directory':name,'commit':commit,
                'reports':{'native-report.json':self.descriptor(native),'schema-report.json':self.descriptor(schema)},
                'sourceArchive':self.descriptor(archive),'mainBundle':self.descriptor(bundle),'nativeAssetURL':asset,
                'sourceNotes':[{'commit':'a'*40,'path':'problems/v4/generated-note.txt','blob':'b'*40}]})
        self.path=self.root/'reviewed.json'

    def enter(self,context):
        result=context.start();self.addCleanup(context.stop);return result

    def descriptor(self,path):
        return {'path':str(path),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

    def bundle_bytes(self,commit,full=False):
        suffix=',sourceFiles:261,identityScope:"application source and dependency lock; excludes datasets, weights, environment and external providers"'if full else ''
        return ('var fb={name:"BioLens",version:"1.0.0",revision:"'+commit+'",sourceDirty:!1,sourceTreeSha256:"'+'9'*64+'"'+suffix+'};').encode()

    def write(self):
        self.path.write_text(json.dumps(self.document),encoding='utf-8')
        return hashlib.sha256(self.path.read_bytes()).hexdigest()

    def validate(self):
        return m.historical_attributions(self.path,self.write())

    def test_exact_three_evidence_chains_resolve_full_objects(self):
        for full in (False,True):
            with self.subTest(actual_lineage_suffix=full):
                for record in self.document['records']:
                    bundle=pathlib.Path(record['mainBundle']['path']);bundle.write_bytes(self.bundle_bytes(record['commit'],full))
                    record['mainBundle']=self.descriptor(bundle)
                found=self.validate()
                self.assertEqual(set(found),m.LEGACY_QUIET_NAMES)
                for record in self.document['records']:
                    self.assertEqual(found[record['directory']]['commit'],record['commit'])
        self.assertEqual(self.identities.call_count,6)

    def test_default_still_rejects_missing_runtime_metadata(self):
        with self.assertRaisesRegex(ValueError,'lacks resolvable'):m.reject_prior_quiet_attempt()

    def test_explicit_attribution_allows_different_source_not_docs_reroll(self):
        pin=self.write();m.HISTORICAL_ATTRIBUTION={'path':str(self.path),'sha256':pin}
        self.assertEqual(m.reject_prior_quiet_attempt(),{'sha256':'f'*40,'files':10})
        m.COMMIT=self.document['records'][0]['commit']
        with self.assertRaisesRegex(ValueError,'no docs-only reroll'):m.reject_prior_quiet_attempt()

    def test_missing_extra_duplicate_and_unknown_records_rejected(self):
        original=copy.deepcopy(self.document)
        for records in (original['records'][:-1],original['records']+[original['records'][0]],
                        [original['records'][0]]*3):
            self.document={**original,'records':records}
            with self.assertRaises(ValueError):self.validate()
        self.document=copy.deepcopy(original);self.document['records'][0]['directory']='arbitrary-quiet-prefix'
        with self.assertRaises(ValueError):self.validate()

    def test_raw_pins_and_both_reports_are_required(self):
        pin=self.write()
        with self.assertRaises(ValueError):m.historical_attributions(self.path,'0'*64)
        record=self.document['records'][0]
        for key in ('sourceArchive','mainBundle'):
            original=record[key]['sha256'];record[key]['sha256']='0'*64
            with self.assertRaises(ValueError):self.validate()
            record[key]['sha256']=original
        record['reports'].pop('schema-report.json')
        with self.assertRaises(ValueError):self.validate()

    def test_pax_bundle_and_observed_url_contradictions_fail(self):
        original=copy.deepcopy(self.document)
        self.document['records'][0]['commit']='e'*40
        with self.assertRaisesRegex(ValueError,'PAX'):self.validate()
        self.document=copy.deepcopy(original)
        record=self.document['records'][0];path=pathlib.Path(record['mainBundle']['path'])
        path.write_bytes(b'const noCommit=true;');record['mainBundle']=self.descriptor(path)
        with self.assertRaisesRegex(ValueError,'embed'):self.validate()
        path.write_bytes(('const incidental="'+record['commit']+'";').encode());record['mainBundle']=self.descriptor(path)
        with self.assertRaisesRegex(ValueError,'build-lineage'):self.validate()
        for invalid in (self.bundle_bytes(record['commit'],True).replace(b'sourceFiles:261',b'sourceFiles:"261"'),
                        self.bundle_bytes(record['commit'],True).replace(b'application source and dependency lock',b'unreviewed scope')):
            path.write_bytes(invalid);record['mainBundle']=self.descriptor(path)
            with self.assertRaisesRegex(ValueError,'build-lineage'):self.validate()
        path.write_bytes(self.bundle_bytes(record['commit']));record['mainBundle']=self.descriptor(path)
        record['nativeAssetURL']='http://127.0.0.1:3111/assets/index-OTHER.js'
        with self.assertRaises(ValueError):self.validate()
        record['nativeAssetURL']=original['records'][0]['nativeAssetURL']
        native=pathlib.Path(record['reports']['native-report.json']['path']);native.write_text('{"suites":[]}',encoding='utf-8')
        record['reports']['native-report.json']=self.descriptor(native)
        with self.assertRaisesRegex(ValueError,'does not observe'):self.validate()

    def test_original_report_path_note_blob_and_modern_conflict(self):
        record=self.document['records'][0]
        record['reports']['native-report.json']=self.document['records'][1]['reports']['native-report.json']
        with self.assertRaisesRegex(ValueError,'original exact'):self.validate()
        # Restore using the generated original file; no real artifacts accessed.
        record['reports']['native-report.json']=self.descriptor(self.captures/record['directory']/'native-report.json')
        m.base.git.return_value='c'*40
        with self.assertRaisesRegex(ValueError,'note'):self.validate()
        m.base.git.return_value='b'*40
        pin=self.write();m.HISTORICAL_ATTRIBUTION={'path':str(self.path),'sha256':pin}
        (self.captures/record['directory']/'preflight.json').write_text(json.dumps({'commit':'d'*40}),encoding='utf-8')
        with self.assertRaisesRegex(ValueError,'contradicts'):m.reject_prior_quiet_attempt()

    def test_reparse_and_duplicate_json_keys_rejected(self):
        pin=self.write();real=m.base.safe
        def reject(path):
            if pathlib.Path(path)==self.path:raise ValueError('synthetic reparse')
            real(path)
        with patch.object(m.base,'safe',side_effect=reject):
            with self.assertRaisesRegex(ValueError,'reparse'):m.historical_attributions(self.path,pin)
        raw=b'{"schema":1,"schema":2}';self.path.write_bytes(raw)
        with self.assertRaisesRegex(ValueError,'Duplicate'):m.historical_attributions(self.path,hashlib.sha256(raw).hexdigest())

    def test_cli_pair_and_invalid_pin_fail_before_runtime_or_metadata(self):
        with patch.object(m.base,'configure_runtime')as runtime,patch.object(m.base,'configure_metadata')as metadata:
            for path,pin in ((str(self.path),None),(None,'a'*64),(str(self.path),'invalid'),(str(self.path),'A'*64)):
                args=types.SimpleNamespace(historical_attribution=path,historical_attribution_sha256=pin)
                with self.assertRaises(ValueError):m.configure(args)
            runtime.assert_not_called();metadata.assert_not_called()

    def test_prepared_go_binds_both_attribution_path_and_raw_pin(self):
        selected={'path':str(self.path),'sha256':'a'*64};m.HISTORICAL_ATTRIBUTION=selected
        m.validate_prepared_attribution({'historicalAttribution':dict(selected)})
        for value in (None,{'path':str(self.root/'other.json'),'sha256':'a'*64},
                      {'path':str(self.path),'sha256':'b'*64}):
            with self.assertRaisesRegex(ValueError,'path/raw pin'):m.validate_prepared_attribution({'historicalAttribution':value})
        m.HISTORICAL_ATTRIBUTION=None
        m.validate_prepared_attribution({})
        with self.assertRaises(ValueError):m.validate_prepared_attribution({'historicalAttribution':selected})


if __name__=='__main__':unittest.main()
