"""Pure audit-helper tests; no capture/data reads or result writes."""
import importlib.util
import copy
from pathlib import Path
import sys
import re
import unittest
from unittest.mock import patch

# Importing a sibling source module must not create a .pyc artifact.
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('ui34_audit', Path(__file__).with_name('audit-focused-ui34.py'))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class AuditHelpers(unittest.TestCase):
    def test_server_socket_diagnostic_manifest_cannot_enter_focused_scope(self):
        profile='af3-atlas-detail6-v1'
        for value in ('ON','1',None,True):
            documents=self.completion_fixture(profile);documents['plan.json']['serverSocketDiagnostic']=value
            with self.subTest(value=value),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        documents=self.completion_fixture(profile);documents['plan.json']['serverSocketDiagnostic']='OFF'
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def completion_fixture(self, profile):
        full_cases, full_files, counts = audit.PROFILES[profile]
        selected = [{'id': f'{name}-{index}', 'title': f'Original {name} {index}', 'file': name, 'line': index + 1}
                    for name, count in counts.items() for index in range(count)]
        full = copy.deepcopy(selected)
        for index in range(full_files - len(counts)):
            full.append({'id': f'other-{index}', 'title': f'Other {index}', 'file': f'other-{index}.spec.js', 'line': 1})
        while len(full) < full_cases:
            index = len(full)
            full.append({'id': f'additional-{index}', 'title': f'Additional {index}', 'file': 'other-0.spec.js', 'line': index + 1})
        plan = {'runtimeCommit': '0' * 40, 'selectionProfile': profile, 'fullCases': full_cases, 'fullFiles': full_files,
                'expectedDiscovery': {'fullCases': full_cases, 'fullFiles': full_files, 'selectedCases': len(selected), 'caseCounts': copy.deepcopy(counts)},
                'caseFiles': ['e2e/' + name for name in counts], 'selected': selected,
                'settings': {'ack': 'original default', 'renderer': 'SwiftShader', 'diagnostics': 'all8OFF', 'retries': 0,
                             'trace': 'on', 'port': 3114, 'viewport': [1440, 1000], 'deadlines': 'original unchanged'},
                'sources': {'src/example.js': {'sha256': 'a' * 64, 'bytes': 1}},
                'dist': {'assets/example.js': {'sha256': 'a' * 64, 'bytes': 1}},
                'manifests': {'full': 'a' * 64, 'selected': 'a' * 64}}
        documents = {'plan.json': plan, 'full-discovery.json': {'specs': full}, 'selected-discovery.json': {'specs': selected}}
        return documents

    def test_completion_profiles_are_exact_and_do_not_mutate_historical_scopes(self):
        self.assertEqual(audit.PROFILES['stationary-tooltip2-v1'], (701, 176, {'v4-stationary-tooltip-layout.spec.js': 2}))
        self.assertEqual(audit.PROFILES['dense-annotations2-v1'], (703, 177, {'v4-dense-scene-annotations.spec.js': 2}))
        self.assertEqual(audit.PROFILES['exon-overflow2-v1'], (705, 178, {'v4-exon-overflow.spec.js': 2}))
        self.assertEqual(audit.PROFILES['annotation-exon4-v1'], (705, 178, {'v4-dense-scene-annotations.spec.js': 2, 'v4-exon-overflow.spec.js': 2}))
        expected = {
            'v4-annotation-tombstone-restore.spec.js': 2, 'v4-generation-lost-ack.spec.js': 2,
            'v4-orf-candidate-disclosure.spec.js': 2, 'v4-mixed-resource-recovery.spec.js': 1,
            'v4-resolved-annotation-undo.spec.js': 2, 'v4-project-annotation-manager-browse.spec.js': 2,
            'v4-training-history.spec.js': 2, 'v4-evidence-retrieval-controls.spec.js': 2}
        self.assertEqual(audit.PROFILES['completion15-v1'], (689, 171, expected))
        self.assertEqual(sum(expected.values()), 15)
        self.assertEqual(audit.PROFILES['generation-recovery17-v1'], (691, 172, {
            **expected, 'v4-generation-recovery-archive.spec.js': 2}))
        self.assertEqual(sum(audit.PROFILES['generation-recovery17-v1'][2].values()), 17)
        self.assertEqual(audit.PROFILES['computation-intent21-v1'], (695, 173, {
            **expected, 'v4-generation-recovery-archive.spec.js': 2, 'v4-computation-completion-intent.spec.js': 4}))
        self.assertEqual(sum(audit.PROFILES['computation-intent21-v1'][2].values()), 21)
        self.assertEqual(len(audit.PROFILES['computation-intent21-v1'][2]), 10)
        self.assertEqual(audit.PROFILES['exact-gesture23-v1'], (695, 173, {
            **audit.PROFILES['computation-intent21-v1'][2], 'v4-cross-geometry-selection.spec.js': 2}))
        self.assertEqual((sum(audit.PROFILES['exact-gesture23-v1'][2].values()), len(audit.PROFILES['exact-gesture23-v1'][2])), (23, 11))
        self.assertEqual(audit.PROFILES['visible-contact34-v1'], (695, 173, {
            **audit.PROFILES['exact-gesture23-v1'][2], 'helix-highlights.spec.js': 3, 'spec2-immersive.spec.js': 8}))
        self.assertEqual((sum(audit.PROFILES['visible-contact34-v1'][2].values()), len(audit.PROFILES['visible-contact34-v1'][2])), (34, 13))
        self.assertEqual(audit.PROFILES['visible-contact64-v1'], (695, 173, {
            **audit.PROFILES['visible-contact34-v1'][2], 'v4-gesture-matrix.spec.js': 30}))
        self.assertEqual((sum(audit.PROFILES['visible-contact64-v1'][2].values()), len(audit.PROFILES['visible-contact64-v1'][2])), (64, 14))
        self.assertEqual(audit.PROFILES['visible-contact66-v1'], (695, 173, {
            **audit.PROFILES['visible-contact64-v1'][2], 'v4-optimization-invocation-race.spec.js': 2}))
        self.assertEqual((sum(audit.PROFILES['visible-contact66-v1'][2].values()), len(audit.PROFILES['visible-contact66-v1'][2])), (66, 15))
        self.assertEqual(audit.PROFILES['visible-contact69-v1'], (695, 173, {
            **audit.PROFILES['visible-contact66-v1'][2], 'v4-touch-pinch-continuity.spec.js': 3}))
        self.assertEqual((sum(audit.PROFILES['visible-contact69-v1'][2].values()), len(audit.PROFILES['visible-contact69-v1'][2])), (69, 16))
        self.assertEqual(audit.PROFILES['compact-recovery71-v1'], (697, 174, {
            **audit.PROFILES['visible-contact69-v1'][2], 'v4-compact-source-recovery.spec.js': 2}))
        self.assertEqual((sum(audit.PROFILES['compact-recovery71-v1'][2].values()), len(audit.PROFILES['compact-recovery71-v1'][2])), (71, 17))
        self.assertEqual(audit.PROFILES['af-intent73-v1'], (699, 175, {
            **audit.PROFILES['compact-recovery71-v1'][2], 'v4-alphafold-manual-intent.spec.js': 2}))
        self.assertEqual((sum(audit.PROFILES['af-intent73-v1'][2].values()), len(audit.PROFILES['af-intent73-v1'][2])), (73, 18))
        self.assertEqual(audit.PROFILES['viewport-note82-v1'], (699, 175, {
            **audit.PROFILES['af-intent73-v1'][2], 'v4-viewport-note-edge-preparation.spec.js': 4,
            'freeform-annotations.spec.js': 1, 'v4-gesture-cancellation.spec.js': 4}))
        self.assertEqual((sum(audit.PROFILES['viewport-note82-v1'][2].values()), len(audit.PROFILES['viewport-note82-v1'][2])), (82, 21))
        self.assertNotIn('viewport-note81-v1', audit.PROFILES)
        self.assertEqual(audit.PROFILES['completion-performance1-v1'], (689, 171, {'v4-browser-benchmark.spec.js': 1}))
        self.assertEqual(audit.PROFILES['ui34-v1'], (550, 133, audit.CASE_COUNTS))
        self.assertEqual((audit.BYTE_CAP, audit.JSON_CAP, audit.ENTRY_CAP), (2 * 1024**3, 64 * 1024**2, 100000))

    def test_preflight_validates_all_prepared_pins_and_discovery_without_reading_runtime_results(self):
        for profile in ['completion15-v1', 'completion-performance1-v1', 'generation-recovery17-v1', 'computation-intent21-v1', 'exact-gesture23-v1', 'visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1']:
            documents, loads, digests = self.completion_fixture(profile), [], []
            def load(reader, name):
                loads.append(name)
                if name not in documents:
                    self.fail('Preflight attempted runtime/report/cleanup read: ' + name)
                return copy.deepcopy(documents[name])
            def digest(reader, path, expected_bytes=None):
                digests.append((str(path), expected_bytes))
                return 'a' * 64
            with self.subTest(profile=profile), patch.object(audit.Audit, 'load', load), patch.object(audit.Audit, 'digest', digest):
                output, code = audit.audit_capture('unused', '0' * 40, 'a' * 64, profile, preflight_only=True)
            self.assertEqual(code, 0)
            self.assertEqual(loads, ['plan.json', 'full-discovery.json', 'selected-discovery.json'])
            self.assertEqual(len(digests), 5, 'Plan, every source/dist pin and both manifests remain required')
            self.assertTrue(output['preflightOnly'])
            self.assertEqual(output['sourceAndAssetPins'], {'sources': 1, 'dist': 1})
            for field in ['functionalPassed', 'cleanupRecorded', 'launcherPassed']:
                self.assertIs(output[field], False)
            for field in ['identityAndAttempts', 'allTraceCRCs', 'browserAcceptance']:
                self.assertEqual(output[field], 'NOT_EVALUATED')

    def test_preflight_rejects_changed_exact_scope_settings_or_identity(self):
        for mutation in ['full_count', 'extra_file', 'per_file_count', 'title', 'manifest_pin', 'retry']:
            documents = self.completion_fixture('completion15-v1')
            if mutation == 'full_count': documents['plan.json']['fullCases'] -= 1
            elif mutation == 'extra_file': documents['plan.json']['caseFiles'].append('e2e/unselected.spec.js')
            elif mutation == 'per_file_count': documents['plan.json']['expectedDiscovery']['caseCounts']['v4-generation-lost-ack.spec.js'] = 1
            elif mutation == 'title': documents['selected-discovery.json']['specs'][0]['title'] = 'Changed'
            elif mutation == 'manifest_pin': documents['plan.json']['manifests']['selected'] = 'b' * 64
            elif mutation == 'retry': documents['plan.json']['settings']['retries'] = 1
            with self.subTest(mutation=mutation), patch.object(audit.Audit, 'load', side_effect=lambda name: copy.deepcopy(documents[name])), patch.object(audit.Audit, 'digest', return_value='a' * 64), self.assertRaises(ValueError):
                audit.audit_capture('unused', '0' * 40, 'a' * 64, 'completion15-v1', preflight_only=True)
        for mode in [1, 'true', None]:
            with self.subTest(mode=mode), self.assertRaisesRegex(ValueError, 'explicit boolean'):
                audit.audit_capture('unused', '0' * 40, 'a' * 64, 'completion15-v1', preflight_only=mode)

    def test_computation_intent_profile_checks_all18_prepared_asset_pins(self):
        documents=self.completion_fixture('computation-intent21-v1')
        documents['plan.json']['dist']={f'assets/entry-{index}.js':{'sha256':'a'*64,'bytes':index+1}for index in range(18)}
        digests=[]
        def digest(reader,path,expected_bytes=None):
            digests.append((str(path),expected_bytes));return 'a'*64
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',digest):
            output,code=audit.audit_capture('unused','0'*40,'a'*64,'computation-intent21-v1',preflight_only=True)
        self.assertEqual(code,0);self.assertEqual(output['sourceAndAssetPins'],{'sources':1,'dist':18})
        self.assertEqual(sorted(size for path,size in digests if 'snapshot/dist/'in path.replace('\\','/')),list(range(1,19)))
        for mutation in ('old_census','partial_file','asset_hash'):
            changed=copy.deepcopy(documents)
            if mutation=='old_census':changed['plan.json']['fullCases']=691
            elif mutation=='partial_file':changed['plan.json']['expectedDiscovery']['caseCounts']['v4-computation-completion-intent.spec.js']=3
            else:changed['plan.json']['dist']['assets/entry-17.js']['sha256']='b'*64
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(changed[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,'computation-intent21-v1',preflight_only=True)

    def test_exact_gesture_profile_rejects_bad_plan_source_scope_and_identity(self):
        profile='exact-gesture23-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('runtime','profile','count','whole_file','selected_title','source_pin','settings'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='profile':plan['selectionProfile']='computation-intent21-v1'
            elif mutation=='count':plan['expectedDiscovery']['caseCounts']['v4-cross-geometry-selection.spec.js']=1
            elif mutation=='whole_file':plan['caseFiles'].remove('e2e/v4-cross-geometry-selection.spec.js')
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][-1]['title']='Changed native case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_visible_contact_rejects_bad_plan_source_scope_and_identity(self):
        profile='visible-contact34-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('runtime','profile','helix_count','immersive_count','whole_file','selected_title','source_pin','settings'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='profile':plan['selectionProfile']='exact-gesture23-v1'
            elif mutation=='helix_count':plan['expectedDiscovery']['caseCounts']['helix-highlights.spec.js']=2
            elif mutation=='immersive_count':plan['expectedDiscovery']['caseCounts']['spec2-immersive.spec.js']=7
            elif mutation=='whole_file':plan['caseFiles'].remove('e2e/spec2-immersive.spec.js')
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][-1]['title']='Changed native case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_visible_matrix_rejects_bad_plan_source_scope_and_identity(self):
        profile='visible-contact64-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('runtime','profile','count','whole_file','selected_title','source_pin','settings'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='profile':plan['selectionProfile']='visible-contact34-v1'
            elif mutation=='count':plan['expectedDiscovery']['caseCounts']['v4-gesture-matrix.spec.js']=29
            elif mutation=='whole_file':plan['caseFiles'].remove('e2e/v4-gesture-matrix.spec.js')
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][-1]['title']='Changed native case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_visible_invocation_rejects_bad_plan_source_scope_and_identity(self):
        profile='visible-contact66-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('runtime','profile','historical_profile','count','whole_file','selected_title','source_pin','settings'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='profile':plan['selectionProfile']='visible-contact64-v1'
            elif mutation=='historical_profile':plan['selectionProfile']='repairs66-v1'
            elif mutation=='count':plan['expectedDiscovery']['caseCounts']['v4-optimization-invocation-race.spec.js']=1
            elif mutation=='whole_file':plan['caseFiles'].remove('e2e/v4-optimization-invocation-race.spec.js')
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][-1]['title']='Changed native case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_visible_touch_rejects_bad_plan_source_scope_and_identity(self):
        profile='visible-contact69-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('runtime','profile','count','whole_file','selected_title','source_pin','settings'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='profile':plan['selectionProfile']='visible-contact66-v1'
            elif mutation=='count':plan['expectedDiscovery']['caseCounts']['v4-touch-pinch-continuity.spec.js']=2
            elif mutation=='whole_file':plan['caseFiles'].remove('e2e/v4-touch-pinch-continuity.spec.js')
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][-1]['title']='Changed native case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_af_intent_rejects_bad_plan_source_scope_and_identity(self):
        profile='af-intent73-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('runtime','profile','count','whole_file','full_cases','full_files','selected_title','source_pin','settings'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='profile':plan['selectionProfile']='compact-recovery71-v1'
            elif mutation=='count':plan['expectedDiscovery']['caseCounts']['v4-alphafold-manual-intent.spec.js']=1
            elif mutation=='whole_file':plan['caseFiles'].remove('e2e/v4-alphafold-manual-intent.spec.js')
            elif mutation=='full_cases':plan['fullCases']=697
            elif mutation=='full_files':plan['fullFiles']=174
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][-1]['title']='Changed AF case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_viewport_note_rejects_old_reduced_extra_cross_profile_plans_and_pins(self):
        profile='viewport-note82-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for invalid_profile in ('viewport-note81-v1','VIEWPORT-NOTE82-V1'):
            with self.subTest(profile=invalid_profile),self.assertRaisesRegex(ValueError,'Unknown exact focused profile'):
                audit.audit_capture('unused','0'*40,'a'*64,invalid_profile,preflight_only=True)
        for mutation in ('runtime','old_profile','invalid81','count_edge','count_freeform','count_gesture','whole_file','extra_file','full_cases','full_files','selected_title','source_pin','settings','retry','diagnostics'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='old_profile':plan['selectionProfile']='af-intent73-v1'
            elif mutation=='invalid81':plan['selectionProfile']='viewport-note81-v1'
            elif mutation.startswith('count_'):
                filename={'count_edge':'v4-viewport-note-edge-preparation.spec.js','count_freeform':'freeform-annotations.spec.js','count_gesture':'v4-gesture-cancellation.spec.js'}[mutation]
                plan['expectedDiscovery']['caseCounts'][filename]-=1
            elif mutation=='whole_file':plan['caseFiles'].remove('e2e/v4-viewport-note-edge-preparation.spec.js')
            elif mutation=='extra_file':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='full_cases':plan['fullCases']=698
            elif mutation=='full_files':plan['fullFiles']=174
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][-1]['title']='Changed viewport case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        old=self.completion_fixture('af-intent73-v1')
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(old[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_stationary_tooltip_exact_new_whole_file_census_and_guards(self):
        profile='stationary-tooltip2-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('old_profile','runtime','reduced','extra','whole_file','full_cases','full_files','selected_title','source_pin','settings','retry','diagnostics'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='old_profile':plan['selectionProfile']='viewport-note82-v1'
            elif mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-stationary-tooltip-layout.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='whole_file':plan['caseFiles']=[]
            elif mutation=='full_cases':plan['fullCases']=699
            elif mutation=='full_files':plan['fullFiles']=175
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][0]['title']='Changed tooltip case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        old=self.completion_fixture('viewport-note82-v1')
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(old[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        with self.assertRaisesRegex(ValueError,'Unknown exact focused profile'):
            audit.audit_capture('unused','0'*40,'a'*64,'STATIONARY-TOOLTIP2-V1',preflight_only=True)

    def test_annotation_exon_combined_exact_scope_and_preflight_guards(self):
        profile='annotation-exon4-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('old_profile','runtime','reduced','reduced_dense','redistributed','extra','whole_file','full_cases','full_files','selected_title','source_pin','settings','retry','diagnostics'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='old_profile':plan['selectionProfile']='exon-overflow2-v1'
            elif mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-exon-overflow.spec.js']=1
            elif mutation=='reduced_dense':plan['expectedDiscovery']['caseCounts']['v4-dense-scene-annotations.spec.js']=1
            elif mutation=='redistributed':plan['expectedDiscovery']['caseCounts'].update({'v4-dense-scene-annotations.spec.js':1,'v4-exon-overflow.spec.js':3})
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='whole_file':plan['caseFiles']=[]
            elif mutation=='full_cases':plan['fullCases']=703
            elif mutation=='full_files':plan['fullFiles']=177
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][0]['title']='Changed combined annotation exon case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        old=self.completion_fixture('exon-overflow2-v1')
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(old[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        with self.assertRaisesRegex(ValueError,'Unknown exact focused profile'):
            audit.audit_capture('unused','0'*40,'a'*64,'ANNOTATION-EXON4-V1',preflight_only=True)

    def test_structure_residue_exact_scope(self):
        profile='structure-residue2-v1'
        self.assertEqual(audit.PROFILES[profile],(711,181,{'v4-structure-residue-inventory.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v1'],(709,180,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-structure-residue-inventory.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=709
            elif mutation=='full_files':plan['fullFiles']=180
            elif mutation=='old_profile':plan['selectionProfile']='transcript-context2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'STRUCTURE-RESIDUE2-V1',preflight_only=True)

    def test_feature_inventory_exact_scope(self):
        profile='feature-inventory6-v1'
        self.assertEqual(audit.PROFILES[profile],(713,181,{'v4-native-selection-sync.spec.js':6}))
        self.assertEqual(audit.PROFILES['transcript-context2-v1'],(709,180,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-native-selection-sync.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=711
            elif mutation=='full_files':plan['fullFiles']=180
            elif mutation=='old_profile':plan['selectionProfile']='transcript-context2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'FEATURE-INVENTORY6-V1',preflight_only=True)

    def test_transcript_context_current_scope(self):
        profile='transcript-context2-v2'
        self.assertEqual(audit.PROFILES[profile],(713,181,{'v4-exon-overflow.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v1'],(709,180,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-exon-overflow.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=711
            elif mutation=='full_files':plan['fullFiles']=180
            elif mutation=='old_profile':plan['selectionProfile']='transcript-context2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'TRANSCRIPT-CONTEXT2-V2',preflight_only=True)

    def test_transcript_variant_recovery_combined_scope(self):
        profile='transcript-variant-recovery10-v1'
        self.assertEqual(audit.PROFILES[profile],(715,182,{'v4-exon-overflow.spec.js':2,'v4-variant-change-disclosure.spec.js':2,'v4-graphics-draft-recovery.spec.js':2,'v4-graphics-recovery-reachability.spec.js':4}))
        self.assertEqual(audit.PROFILES['transcript-context2-v3'],(715,182,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-graphics-recovery-reachability.spec.js']=3
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=713
            elif mutation=='full_files':plan['fullFiles']=181
            elif mutation=='old_profile':plan['selectionProfile']='variant-changes2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'TRANSCRIPT-VARIANT-RECOVERY10-V1',preflight_only=True)

    def test_variant_working_pending_scope(self):
        profile='variant-working-pending6-v1'
        self.assertEqual(audit.PROFILES[profile],(719,184,{'v4-variant-change-disclosure.spec.js':2,'v4-working-transcript-disclosure.spec.js':2,'v4-graphics-pending-retry.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v3'],(715,182,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-graphics-pending-retry.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=713
            elif mutation=='full_files':plan['fullFiles']=181
            elif mutation=='old_profile':plan['selectionProfile']='variant-changes2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'VARIANT-WORKING-PENDING6-V1',preflight_only=True)

    def test_working_af3_recovery_scope(self):
        profile='working-af3-recovery4-v1'
        self.assertEqual(audit.PROFILES[profile],(721,185,{'v4-working-transcript-disclosure.spec.js':2,'v4-af3-declaration-recovery.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v3'],(715,182,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-af3-declaration-recovery.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=713
            elif mutation=='full_files':plan['fullFiles']=181
            elif mutation=='old_profile':plan['selectionProfile']='variant-changes2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'WORKING-AF3-RECOVERY4-V1',preflight_only=True)

    def test_af3_atlas_recovery_scope(self):
        profile='af3-atlas-recovery4-v1'
        self.assertEqual(audit.PROFILES[profile],(723,186,{'v4-atlas-gene-recovery.spec.js':2,'v4-af3-declaration-recovery.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v3'],(715,182,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-af3-declaration-recovery.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=713
            elif mutation=='full_files':plan['fullFiles']=181
            elif mutation=='old_profile':plan['selectionProfile']='variant-changes2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'AF3-ATLAS-RECOVERY4-V1',preflight_only=True)

    def test_af3_atlas_detail_scope(self):
        profile='af3-atlas-detail6-v1'
        self.assertEqual(audit.PROFILES[profile],(725,187,{'v4-atlas-gene-recovery.spec.js':2,'v4-af3-declaration-recovery.spec.js':2,'v4-chromosome-gene-recovery.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v3'],(715,182,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-af3-declaration-recovery.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=713
            elif mutation=='full_files':plan['fullFiles']=181
            elif mutation=='old_profile':plan['selectionProfile']='variant-changes2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'AF3-ATLAS-DETAIL6-V1',preflight_only=True)

    def test_workflow_core_exact_scope(self):
        profile='workflow-core102-v1'
        self.assertEqual(audit.PROFILES[profile],(725,187,{'v4-browsing-working-ownership.spec.js':2,'v4-import-staging.spec.js':4,'v4-native-selection-sync.spec.js':6,'v4-annotation-endpoint-drafts.spec.js':2,'v4-draft-difference.spec.js':2,'v4-automatic.spec.js':10,'v4-gc-summary.spec.js':2,'v4-transcripts-scales.spec.js':8,'v4-variants.spec.js':2,'v4-pending-guide-freshness.spec.js':2,'v4-primer-pair-selection.spec.js':4,'v4-context-input-ownership.spec.js':2,'v4-proposals.spec.js':4,'v4-compound-recovery.spec.js':4,'v4-sync-pause.spec.js':2,'v4-tool-parity.spec.js':46}))
        self.assertEqual(sum(audit.PROFILES[profile][2].values()),102)
        self.assertEqual(len(audit.PROFILES[profile][2]),16)
        self.assertEqual(audit.PROFILES['af3-atlas-detail6-v1'],(725,187,{'v4-af3-declaration-recovery.spec.js':2,'v4-atlas-gene-recovery.spec.js':2,'v4-chromosome-gene-recovery.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-tool-parity.spec.js']=45
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=723
            elif mutation=='full_files':plan['fullFiles']=186
            elif mutation=='old_profile':plan['selectionProfile']='af3-atlas-detail6-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'WORKFLOW-CORE102-V1',preflight_only=True)

    def test_variant_changes_scope(self):
        profile='variant-changes2-v1'
        self.assertEqual(audit.PROFILES[profile],(715,182,{'v4-variant-change-disclosure.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v1'],(709,180,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-variant-change-disclosure.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=711
            elif mutation=='full_files':plan['fullFiles']=180
            elif mutation=='old_profile':plan['selectionProfile']='transcript-context2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'VARIANT-CHANGES2-V1',preflight_only=True)

    def test_transcript_latest_scope(self):
        profile='transcript-context2-v3'
        self.assertEqual(audit.PROFILES[profile],(715,182,{'v4-exon-overflow.spec.js':2}))
        self.assertEqual(audit.PROFILES['transcript-context2-v1'],(709,180,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-exon-overflow.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=711
            elif mutation=='full_files':plan['fullFiles']=180
            elif mutation=='old_profile':plan['selectionProfile']='transcript-context2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'TRANSCRIPT-CONTEXT2-V3',preflight_only=True)

    def test_variant_transcript_latest_cross_profile_rejection(self):
        self.assertEqual(audit.PROFILES['transcript-context2-v2'],(713,181,{'v4-exon-overflow.spec.js':2}))
        for profile,other in [('variant-changes2-v1','transcript-context2-v3'),('transcript-context2-v3','variant-changes2-v1'),('transcript-variant-recovery10-v1','variant-changes2-v1'),('variant-changes2-v1','transcript-variant-recovery10-v1')]:
            documents=self.completion_fixture(profile)
            documents['plan.json']['selectionProfile']=other
            with self.subTest(profile=profile),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)

    def test_transcript_context_exact_scope(self):
        profile='transcript-context2-v1'
        self.assertEqual(audit.PROFILES[profile],(709,180,{'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('missing','reduced','extra','wrong_file','full_cases','full_files','old_profile','retry','diagnostics','source_pin','title'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='missing':plan['expectedDiscovery']['caseCounts']={}
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-exon-overflow.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_file':plan['caseFiles']=['e2e/wrong.spec.js']
            elif mutation=='full_cases':plan['fullCases']=705
            elif mutation=='full_files':plan['fullFiles']=178
            elif mutation=='old_profile':plan['selectionProfile']='exon-overflow2-v1'
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            else:documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'TRANSCRIPT-CONTEXT2-V1',preflight_only=True)

    def test_readable_annotation_exon_exact_prospective_scope(self):
        profile='readable-annotation-exon8-v1'
        counts={'v4-dense-scene-annotations.spec.js':2,'v4-exon-overflow.spec.js':2,'v4-annotation-caption-density.spec.js':2,'v4-exon-overflow-scroll.spec.js':2}
        self.assertEqual(audit.PROFILES[profile],(709,180,counts))
        self.assertEqual(audit.PROFILES['annotation-exon4-v1'],(705,178,{'v4-dense-scene-annotations.spec.js':2,'v4-exon-overflow.spec.js':2}))
        documents=self.completion_fixture(profile)
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for pin in ('','a'*63,'invalid'):
            with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        for mutation in ('old_profile','missing','redistributed','extra','wrong_name','full_cases','full_files','selected_title','source_pin','retry','diagnostics'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='old_profile':plan['selectionProfile']='annotation-exon4-v1'
            elif mutation=='missing':plan['expectedDiscovery']['caseCounts'].pop('v4-annotation-caption-density.spec.js')
            elif mutation=='redistributed':plan['expectedDiscovery']['caseCounts'].update({'v4-dense-scene-annotations.spec.js':1,'v4-exon-overflow.spec.js':3})
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='wrong_name':plan['caseFiles'][2]='e2e/wrong.spec.js'
            elif mutation=='full_cases':plan['fullCases']=705
            elif mutation=='full_files':plan['fullFiles']=178
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][0]['title']='wrong title'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            elif mutation=='retry':plan['settings']['retries']=1
            else:plan['settings']['diagnostics']='phase'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        with self.assertRaises(ValueError):audit.audit_capture('unused','0'*40,'a'*64,'READABLE-ANNOTATION-EXON8-V1',preflight_only=True)

    def test_exon_overflow_exact_scope_and_preflight_guards(self):
        profile='exon-overflow2-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('old_profile','runtime','reduced','extra','whole_file','full_cases','full_files','selected_title','source_pin','settings','retry','diagnostics'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='old_profile':plan['selectionProfile']='dense-annotations2-v1'
            elif mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-exon-overflow.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='whole_file':plan['caseFiles']=[]
            elif mutation=='full_cases':plan['fullCases']=703
            elif mutation=='full_files':plan['fullFiles']=177
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][0]['title']='Changed exon overflow case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        old=self.completion_fixture('dense-annotations2-v1')
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(old[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        with self.assertRaisesRegex(ValueError,'Unknown exact focused profile'):
            audit.audit_capture('unused','0'*40,'a'*64,'EXON-OVERFLOW2-V1',preflight_only=True)

    def test_dense_annotations_exact_scope_and_preflight_guards(self):
        profile='dense-annotations2-v1'
        for pin in ('','a'*63,'not-a-pin'):
            with self.subTest(pin=pin),self.assertRaisesRegex(ValueError,'Invalid plan hash'):
                audit.audit_capture('unused','0'*40,pin,profile,preflight_only=True)
        with patch.object(audit.Audit,'digest',return_value='b'*64),self.assertRaisesRegex(ValueError,'Plan hash mismatch'):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        for mutation in ('old_profile','runtime','reduced','extra','whole_file','full_cases','full_files','selected_title','source_pin','settings','retry','diagnostics'):
            documents=self.completion_fixture(profile);plan=documents['plan.json']
            if mutation=='old_profile':plan['selectionProfile']='stationary-tooltip2-v1'
            elif mutation=='runtime':plan['runtimeCommit']='1'*40
            elif mutation=='reduced':plan['expectedDiscovery']['caseCounts']['v4-dense-scene-annotations.spec.js']=1
            elif mutation=='extra':plan['caseFiles'].append('e2e/extra.spec.js')
            elif mutation=='whole_file':plan['caseFiles']=[]
            elif mutation=='full_cases':plan['fullCases']=701
            elif mutation=='full_files':plan['fullFiles']=176
            elif mutation=='selected_title':documents['selected-discovery.json']['specs'][0]['title']='Changed dense annotation case'
            elif mutation=='source_pin':plan['sources']['src/example.js']['sha256']='b'*64
            elif mutation=='retry':plan['settings']['retries']=1
            elif mutation=='diagnostics':plan['settings']['diagnostics']='phase'
            else:plan['settings']['trace']='off'
            with self.subTest(mutation=mutation),patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(documents[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
                audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        old=self.completion_fixture('stationary-tooltip2-v1')
        with patch.object(audit.Audit,'load',side_effect=lambda name:copy.deepcopy(old[name])),patch.object(audit.Audit,'digest',return_value='a'*64),self.assertRaises(ValueError):
            audit.audit_capture('unused','0'*40,'a'*64,profile,preflight_only=True)
        with self.assertRaisesRegex(ValueError,'Unknown exact focused profile'):
            audit.audit_capture('unused','0'*40,'a'*64,'DENSE-ANNOTATIONS2-V1',preflight_only=True)

    def test_legacy_default_still_requires_runtime_report(self):
        documents = self.completion_fixture('completion-performance1-v1')
        def load(name):
            if name == 'report.json':
                raise RuntimeError('Actual report is still required')
            return copy.deepcopy(documents[name])
        with patch.object(audit.Audit, 'load', side_effect=load), patch.object(audit.Audit, 'digest', return_value='a' * 64), self.assertRaisesRegex(RuntimeError, 'Actual report is still required'):
            audit.audit_capture('unused', '0' * 40, 'a' * 64, 'completion-performance1-v1')

    def test_regression_profile_exact_scope_and_required_identity_pins(self):
        counts = {
            'v4-construct-browse-return.spec.js': 2,
            'v4-continuity.spec.js': 6,
            'v4-cross-level-highlight.spec.js': 4,
            'v4-indel-domain-pan.spec.js': 2,
            'v4-lowercase-result-handoff.spec.js': 2,
            'v4-reference-ownership.spec.js': 2,
        }
        self.assertEqual(audit.PROFILES['regression18-v1'], (672, 165, counts))
        self.assertEqual((len(counts), sum(counts.values())), (6, 18))
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'regression18-v1'\s*\{\s*return @\{name=\$name;fullCases=672;fullFiles=165;selectedCases=18;caseCounts=\[ordered\]@\{(.*?)\}\}\s*\}", launcher, re.S)
        self.assertIsNotNone(block)
        self.assertEqual({name: int(count) for name, count in re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1))}, counts)
        for plan_hash in ['', 'a'*63, 'not-a-hash']:
            with self.subTest(plan_hash=plan_hash), self.assertRaisesRegex(ValueError, 'Invalid plan hash'):
                audit.audit_capture('unused', '0'*40, plan_hash, 'regression18-v1')
        with self.assertRaisesRegex(ValueError, 'Invalid runtime commit'):
            audit.audit_capture('unused', '0'*39, '0'*64, 'regression18-v1')
        with patch.object(audit.Audit, 'digest', return_value='b'*64), self.assertRaisesRegex(ValueError, 'Plan hash mismatch'):
            audit.audit_capture('unused', '0'*40, 'a'*64, 'regression18-v1')
        for changed in [{'runtimeCommit': '1'*40, 'selectionProfile': 'regression18-v1'},
                        {'runtimeCommit': '0'*40, 'selectionProfile': 'editor-manager6-v1'}]:
            with self.subTest(source_identity=changed), patch.object(audit.Audit, 'digest', return_value='a'*64), patch.object(audit.Audit, 'load', return_value=changed), self.assertRaisesRegex(ValueError, 'Runtime/profile mismatch'):
                audit.audit_capture('unused', '0'*40, 'a'*64, 'regression18-v1')
        with self.assertRaisesRegex(ValueError, 'Unknown exact focused profile'):
            audit.audit_capture('unused', '0'*40, '0'*64, 'REGRESSION18-V1')
        item = {'id': 'regression-case', 'title': 'Original case', 'file': next(iter(counts)), 'line': 10}
        original = audit.identities([item], 1)
        for key, changed in [('title', 'Changed'), ('file', 'other.spec.js'), ('line', 11)]:
            with self.subTest(identity=key), self.assertRaises(ValueError):
                audit.same_identities(original, audit.identities([dict(item, **{key: changed})], 1))

    def test_editor_manager_successor_scope_preserves_historical_editor(self):
        self.assertEqual(audit.PROFILES['editor-manager6-v1'], (672, 165, {
            'v4-broad-lod-working-editor.spec.js': 4,
            'v4-project-annotation-manager-browse.spec.js': 2,
        }))
        self.assertEqual(audit.PROFILES['editor4-v1'], (670, 164, {'v4-broad-lod-working-editor.spec.js': 4}))
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'editor-manager6-v1'\s*\{\s*return @\{name=\$name;fullCases=672;fullFiles=165;selectedCases=6;caseCounts=\[ordered\]@\{(.*?)\}\}\s*\}", launcher, re.S)
        self.assertIsNotNone(block)
        self.assertEqual(re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1)), [
            ('v4-broad-lod-working-editor.spec.js', '4'),
            ('v4-project-annotation-manager-browse.spec.js', '2'),
        ])
        with self.assertRaises(ValueError):
            audit.audit_capture('unused', '0'*40, '0'*64, 'EDITOR-MANAGER6-V1')

    def test_editor_profile_is_exact_whole_file_and_requires_prepared_plan_pin(self):
        self.assertEqual(audit.PROFILES['editor4-v1'], (670, 164, {'v4-broad-lod-working-editor.spec.js': 4}))
        self.assertEqual(audit.BYTE_CAP, 2*1024**3)
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'editor4-v1'\s*\{\s*return @\{name=\$name;fullCases=670;fullFiles=164;selectedCases=4;caseCounts=\[ordered\]@\{(.*?)\}\}\s*\}", launcher, re.S)
        self.assertIsNotNone(block)
        self.assertEqual(re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1)), [('v4-broad-lod-working-editor.spec.js', '4')])
        self.assertIn("[ValidateSet('original16-v1','endpoint28-v1','ui34-v1','ownership26-v1','interaction30-v1','repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1','completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1')]", launcher)
        self.assertIn("if($Prepared -and $SelectionProfile -cin @('repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1','completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1') -and $ExpectedPlanSha256 -notmatch '^[a-fA-F0-9]{64}$')", launcher)
        self.assertIn("if($profileName -cin @('repairs60-v1','repairs66-v1','editor4-v1','editor-manager6-v1','regression18-v1','completion15-v1','completion-performance1-v1','generation-recovery17-v1','computation-intent21-v1','exact-gesture23-v1','visible-contact34-v1','visible-contact64-v1','visible-contact66-v1','visible-contact69-v1','compact-recovery71-v1','af-intent73-v1','viewport-note82-v1','stationary-tooltip2-v1','dense-annotations2-v1','exon-overflow2-v1','annotation-exon4-v1','readable-annotation-exon8-v1','transcript-context2-v1','structure-residue2-v1','feature-inventory6-v1','transcript-context2-v2','variant-changes2-v1','transcript-context2-v3','transcript-variant-recovery10-v1','variant-working-pending6-v1','working-af3-recovery4-v1','af3-atlas-recovery4-v1','af3-atlas-detail6-v1','workflow-core102-v1') -or $expected)", launcher)
        self.assertEqual(audit.PROFILES['repairs66-v1'][:2], (666, 163))
        self.assertEqual(sum(audit.PROFILES['repairs66-v1'][2].values()), 66)
        with self.assertRaises(ValueError):
            audit.audit_capture('unused', '0'*40, '0'*64, 'EDITOR4-V1')

    def test_repairs_successor_scope_and_historical_isolation(self):
        cases, files, counts = audit.PROFILES['repairs66-v1']
        self.assertEqual((cases, files, len(counts), sum(counts.values())), (666, 163, 16, 66))
        expected = {**audit.PROFILES['repairs60-v1'][2], 'chromosome-popup.spec.js': 15,
                    'v4-saved-annotation-card-presentation.spec.js': 2}
        self.assertEqual(counts, expected)
        self.assertEqual(audit.PROFILES['repairs60-v1'][2]['chromosome-popup.spec.js'], 11)
        self.assertNotIn('v4-saved-annotation-card-presentation.spec.js', audit.PROFILES['repairs60-v1'][2])
        self.assertEqual(audit.BYTE_CAP, 2*1024**3)
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        self.assertRegex(launcher, r"'repairs66-v1'\s*\{\s*\$successor=Get-FocusedSelectionProfile 'repairs60-v1'")
        for filename, count in [('chromosome-popup.spec.js', 15), ('v4-saved-annotation-card-presentation.spec.js', 2)]:
            self.assertIn(f"$successor.caseCounts['{filename}']={count}", launcher)
        self.assertIn('fullCases=666;fullFiles=163;selectedCases=66;', launcher)

    def test_repairs_profile_exact_whole_file_scope_and_historical_caps(self):
        cases, files, counts = audit.PROFILES['repairs60-v1']
        self.assertEqual((cases, files, len(counts), sum(counts.values())), (660, 162, 15, 60))
        self.assertEqual(counts['chromosome-popup.spec.js'], 11)
        self.assertEqual(counts['v4-numeric-preparation-recovery.spec.js'], 10)
        self.assertEqual(counts['v4-exact-tools-dock-coexistence.spec.js'], 8)
        self.assertEqual(audit.BYTE_CAP, 2*1024**3)
        self.assertEqual(audit.PROFILES['interaction30-v1'][:2], (590, 146))
        self.assertEqual(len(audit.PROFILES['interaction30-v1'][2]), 9)
        launcher = Path(__file__).with_name('run-focused-regressions-frozen.ps1').read_text(encoding='utf-8-sig')
        block = re.search(r"'repairs60-v1'\s*\{\s*\$repairCounts=\[ordered\]@\{(.*?)\}\s*return @\{name=\$name;fullCases=660;fullFiles=162;selectedCases=60;", launcher, re.S)
        self.assertIsNotNone(block)
        entries = re.findall(r"'([^']+\.spec\.js)'\s*=\s*(\d+)", block.group(1))
        self.assertEqual(len(entries), 15)
        self.assertEqual({name:int(count) for name,count in entries}, counts)

    def test_interaction_profile_preserves_ownership_scope(self):
        full_cases, full_files, counts = audit.PROFILES['interaction30-v1']
        self.assertEqual((full_cases, full_files, len(counts), sum(counts.values())), (590, 146, 9, 30))
        self.assertEqual(counts['v4-cross-level-highlight.spec.js'], 4)
        self.assertEqual({key:counts[key] for key in audit.OWNERSHIP_COUNTS}, audit.OWNERSHIP_COUNTS)
        self.assertNotIn('v4-cross-level-highlight.spec.js', audit.OWNERSHIP_COUNTS)

    def test_ownership_profile_is_separate(self):
        full_cases, full_files, counts = audit.PROFILES['ownership26-v1']
        self.assertEqual((full_cases, full_files, len(counts), sum(counts.values())), (586, 145, 8, 26))
        self.assertEqual(counts['v4-auth-session-ownership.spec.js'], 4)
        self.assertEqual(counts['workspace.spec.js'], 2)
        self.assertEqual(audit.PROFILES['ui34-v1'], (550, 133, audit.CASE_COUNTS))
        with self.assertRaises(ValueError):
            audit.audit_capture('unused', '0' * 40, '0' * 64, 'OWNERSHIP26-V1')

    def test_exact_profile(self):
        self.assertEqual(len(audit.CASE_COUNTS), 11)
        self.assertEqual(sum(audit.CASE_COUNTS.values()), 34)
        self.assertEqual(audit.CASE_COUNTS['v4-annotation-interval-edit.spec.js'], 6)
        for name in ['v4-annotation-inspection.spec.js', 'v4-annotation-filter-focus.spec.js', 'v4-modal-focus.spec.js']:
            self.assertEqual(audit.CASE_COUNTS[name], 2)

    def test_capture_leaf_validation(self):
        self.assertEqual(audit.capture_name('focused-ui34-v1'), 'focused-ui34-v1')
        for value in ['', '..', '../capture', 'capture..v2', 'D:/capture', 'a/b', 'a\\b', 'a' * 122]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                audit.capture_name(value)

    def test_inventory_paths(self):
        self.assertEqual(audit.relative_name('src/App.jsx'), 'src/App.jsx')
        for value in ['', '/root', '../secret', 'src/../secret', 'src//file', 'src/./file', 'C:file', 'src\\file']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                audit.relative_name(value)

    def test_duplicate_json_keys_rejected(self):
        with self.assertRaises(ValueError):
            audit.unique_object([('id', 1), ('id', 2)])

    def test_identity_requires_all_metadata(self):
        item = {'id': 'a', 'title': 'Studio case', 'file': 'test.spec.js', 'line': 2}
        expected = audit.identities([item], 1)
        audit.same_identities(expected, audit.identities([dict(item)], 1))
        for key in ['title', 'file', 'line']:
            changed = dict(item, **{key: 3 if key == 'line' else 'changed'})
            with self.subTest(key=key), self.assertRaises(ValueError):
                audit.same_identities(expected, audit.identities([changed], 1))
        with self.assertRaises(ValueError):
            audit.identities([item, item], 2)
        with self.assertRaises(ValueError):
            audit.identities([dict(item, line=True)], 1)

    def test_bounded_suite_walk(self):
        leaf = {'id': 'a'}
        self.assertEqual(audit.specs({'suites': [{'specs': [leaf]}]}), [leaf])
        suite = {}
        for _ in range(66):
            suite = {'suites': [suite]}
        with self.assertRaises(ValueError):
            audit.specs(suite)

    def test_read_budget_without_opening_files(self):
        reader = audit.Audit(Path('not-a-real-capture'))
        reader.consume(audit.BYTE_CAP)
        with self.assertRaises(ValueError):
            reader.consume(1)


if __name__ == '__main__':
    unittest.main()
