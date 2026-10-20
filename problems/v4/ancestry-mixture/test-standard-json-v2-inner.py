"""Generated synthetic bytes/tempfiles only. No retained corpus or entry GO."""
import copy
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock


def load(name, alias):
    spec = importlib.util.spec_from_file_location(alias, Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    sys.modules[alias] = module
    spec.loader.exec_module(module)
    return module


inner = load('standard-json-v2-inner.py', 'inner_orchestration_fixture')
resource = load('standard-json-resource-v2.py', 'inner_resource_loader').canonical_resource_module()
modules = {'resource': resource,
           'accounting': load('standard-json-v2-entry-accounting.py', '_biolens_standard_json_v2_entry_accounting'),
           'reader': load('standard-json-v2-pinned-reader.py', 'inner_reader_fixture'),
           'output': load('standard-json-v2-exclusive-output.py', 'inner_output_fixture'),
           'projector': load('project-technical-targets.py', 'inner_projector_fixture'),
           'join': load('join-technical-source-lines.py', 'inner_join_fixture')}
sources = {role: Path(__file__).with_name(name).read_bytes() for role, name in inner.SOURCE_FILES.items()}


def encoded(value):
    return json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('ascii')


def pin(raw): return {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}


class Fixture:
    def __init__(self, directory, output_limit=inner.LIMIT, full=False):
        parent = Path(directory)
        graph = {'schema': 'biolens-identifier-evidence-graph/2', 'technicalFieldAuthority': {}, 'canonicalDonorsChosen': False, 'relatednessClosureProved': False, 'sealApproved': False, 'fitApproved': False,
                 'sourceInventories': {'inventory': [{'vcfColumn': i+9, 'sourceSampleId': name, 'metadata': {'sourceSampleId': name, 'metadataLine': i+2}} for i, name in enumerate(('NAME1', 'OTHER'))],
                                      'metadataOnlyRows': [], 'basePanelRows': [{'sourceSampleId': 'NAME1', 'originalFields': ['NAME1', 'opaque']}],
                                      'opaqueSgdpMetadataRows': [{'SGDP_ID': 'NAME1', 'Sample_ID': 'NOT_AN_APPROVED_PAIR', 'Opaque': 'a;b'}],
                                      'sgdpRepresentationEdges': [{'anchorId': 'NAME1', 'metadataId': 'NAME1', 'sgdpLine': 2, 'kind': 'explicit-anchor-representation-only'}]}}
        if full:
            inventory = graph['sourceInventories']
            inventory['inventory'] = [{'vcfColumn': i+9, 'sourceSampleId': 'N'+str(i), 'metadata': {'sourceSampleId': 'N'+str(i), 'metadataLine': i+2}} for i in range(4151)]
            inventory['basePanelRows'] = [{'sourceSampleId': 'N'+str(i), 'originalFields': ['N'+str(i), 'opaque']} for i in range(2504)]
            inventory['opaqueSgdpMetadataRows'] = [{'SGDP_ID': 'N'+str(i)} for i in range(344)]
            inventory['sgdpRepresentationEdges'] = [{'anchorId': 'N'+str(i), 'metadataId': 'N'+str(i), 'sgdpLine': i+2, 'kind': 'explicit-anchor-representation-only'} for i in range(278)]
        decoded = encoded(graph)
        stored = gzip.compress(decoded, mtime=0)
        header = ['SAMPLE_ID', 'SAMPLE_NAME', 'EXPERIMENT_ID', 'LIBRARY_NAME', 'RUN_ID']
        values = [['SAMEA1', 'NAME1', 'e1', 'l1', 'r1'], ['SAMEA2', 'UNMATCHED', 'e2', 'l2', 'r2']]
        if full:
            # Repeated identical raw values remain separate physical rows.
            values = [['SAMEA'+str(i%279), 'N'+str(i%279), 'e'+str(i%279), 'l'+str(i%279), 'r'+str(i%279)] for i in range(780)]
        inspection = {'kind': 'technical-metadata-only', 'header': header,
                      'rows': [{'sourceLine': i+2, 'values': row, 'fields': dict(zip(header, row))} for i, row in enumerate(values)],
                      'technicalGroups': [{'sampleId': row[0], 'sampleName': row[1], 'experimentId': row[2], 'libraryName': row[3], 'sourceLines': [i+2], 'runs': [row[4]]} for i, row in enumerate(values)]}
        if full:
            inspection['technicalGroups'] = [{'sampleId': values[i][0], 'sampleName': values[i][1], 'experimentId': values[i][2], 'libraryName': values[i][3], 'sourceLines': [j+2 for j in range(i, 780, 279)], 'runs': [values[i][4]]} for i in range(279)]
        completed = {'status': 'complete', 'scientificAcceptance': False, 'artifact': 'evidence-graph.json.gz', 'encoding': 'gzip', 'decodedEncoding': 'ascii-json', 'storedBytes': len(stored), 'storedSha256': pin(stored)['sha256'], 'decodedBytes': len(decoded), 'decodedSha256': pin(decoded)['sha256']}
        payloads = {'storedGraph': stored, 'completed': encoded(completed), 'sentinel': encoded({'status': 'incomplete'}), 'inspection': encoded(inspection)}
        inputs = {}
        for role, raw in payloads.items():
            path = parent/(role+'.input');path.write_bytes(raw)
            inputs[role] = {'path': str(path), 'pin': pin(raw)}
        inputs['decodedGraph'] = pin(decoded)
        counts = dict(inner.COUNTS) if full else dict(zip(inner.COUNTS, (2, 2, 1, 1, 1)))
        projection_authority = encoded({'evidenceMode': 'SIMULATED', 'graph': pin(decoded), 'counts': counts})
        self.authority = {'schema': inner.SCHEMA, 'evidenceMode': 'SIMULATED', 'inputs': inputs, 'sourcePins': {role: pin(raw) for role, raw in sources.items()}, 'projectionAuthority': pin(projection_authority), 'derivationPolicy': inner.DERIVATION,
                          'joinAuthority': {'evidenceMode': 'SIMULATED', 'fieldPairs': copy.deepcopy(inner.PAIRS), 'inspection': inputs['inspection']['pin']},
                          'expected': {'counts': counts, 'rows': len(values), 'groups': len(inspection['technicalGroups'])}, 'projectionLimit': inner.LIMIT, 'publicationLimit': output_limit}
        self.codec = resource.create_resource_codec()
        # Synthetic fixture source precharge is NOT an executing-bootstrap proof.
        self.codec.budget.reserve(sum(4*len(raw)+1 for raw in sources.values()))
        self.catalog = modules['accounting'].PrechargedFailureOutput(self.codec, output_limit=output_limit)
        self.output = modules['output'].ExclusiveOutput(str(parent/'fresh'), self.catalog)
        self.kwargs = dict(projection_authority_raw=projection_authority, retained_sources=sources, modules=modules, codec=self.codec, output=self.output)
        self.directory = parent/'fresh'

    def run(self): return inner.run_inner(authority_raw=encoded(self.authority), **self.kwargs)


class InnerTests(unittest.TestCase):
    def test_generated_full_census_retains_all780_rows_times5_pairs_and_duplicate_lines(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory, full=True);receipt = f.run()
            result = json.loads((f.directory/'sidecar.json').read_bytes())
            self.assertEqual(result['targetRecordCount'], 11428);self.assertEqual(receipt['counts']['counts'], inner.COUNTS)
            self.assertEqual(result['inspectedRowCount'], 780);self.assertEqual(len(result['rows']), 3900)
            self.assertEqual(receipt['counts']['groups'], 279)
            for line in range(2, 782): self.assertEqual(sum(row['sourceLine'] == line for row in result['rows']), 5)
            self.assertTrue(any(row['status'] == 'unmatched' for row in result['rows']))
            self.assertTrue(all(value is False for value in result['claims'].values()))
            self.assertEqual(result['rows'][0]['literal'], result['rows'][279]['literal'])
            self.assertNotEqual(result['rows'][0]['sourceLine'], result['rows'][279]['sourceLine'])

    def test_real_adapters_reader_output_one_codec_all_five_literal_pairs_completed_last(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            calls = []
            publish = f.output.publish
            with mock.patch.object(f.output, 'publish', side_effect=lambda name, raw: (calls.append(name), publish(name, raw))[1]):
                receipt = f.run()
            self.assertEqual(calls, ['incomplete.json', 'sidecar.json', 'completed.json'])
            result = json.loads((f.directory/'sidecar.json').read_bytes())
            self.assertEqual(len(result['rows']), 10)
            self.assertEqual(result['targetRecordCount'], 7)
            self.assertEqual(result['pairCount'], 5)
            self.assertEqual([row['status'] for row in result['rows']], ['unique-literal-candidate', 'unmatched']*5)
            self.assertTrue(all(row['literal'] in ('NAME1', 'UNMATCHED') for row in result['rows']))
            self.assertTrue(all(row['fieldPair']['inspectionField'] == 'SAMPLE_NAME' for row in result['rows']))
            self.assertEqual(receipt['projection'], result['sourcePins']['targets'])
            self.assertIsNone(result['rows'][0]['targets'][0]['sourceLine']);self.assertEqual(result['rows'][0]['targets'][0]['sourceColumn'], 9)
            self.assertEqual(result['rows'][6]['targets'][0]['sourceLine'], 2)
            self.assertFalse(receipt['scientificAcceptance']);self.assertFalse(receipt['bootstrapSourceGatePassed']);self.assertFalse(receipt['directoryInventoryGatePassed'])
            self.assertFalse(receipt['derivation']['generatedPinIndependentlyReviewed'])
            self.assertEqual(json.loads((f.directory/'completed.json').read_bytes()), receipt)
            self.assertIs(f.output.codec, f.codec)
            self.assertLessEqual(sum(path.stat().st_size for path in f.directory.iterdir()), inner.LIMIT-16384)
            for role, spec in f.authority['inputs'].items():
                if role != 'decodedGraph': self.assertEqual(pin(Path(spec['path']).read_bytes()), spec['pin'])

    def test_unknown_old_pin_authority_and_accession_substitution_fail_before_data_read(self):
        for mutate in [lambda a: a.update(schema='old'), lambda a: a['joinAuthority'].update(targets={'bytes': 0, 'sha256': '0'*64}), lambda a: a['joinAuthority']['fieldPairs'][0].update(inspectionField='SAMPLE_ID')]:
            with tempfile.TemporaryDirectory() as directory:
                f = Fixture(directory);mutate(f.authority)
                with mock.patch.object(modules['reader'], 'read_pinned_bytes', side_effect=AssertionError('No input read permitted')):
                    with self.assertRaises(ValueError): f.run()
                self.assertTrue(f.codec.budget.failed);self.assertFalse((f.directory/'completed.json').exists())
                self.assertFalse(json.loads((f.directory/'failed.json').read_bytes())['scientificAcceptance'])

    def test_source_and_projection_authority_raw_pins_are_exact(self):
        for kind in ('source', 'projection'):
            with tempfile.TemporaryDirectory() as directory:
                f = Fixture(directory)
                if kind == 'source': f.kwargs['retained_sources'] = {**sources, 'projector': sources['projector']+b'\n'}
                else: f.kwargs['projection_authority_raw'] += b' '
                with self.assertRaises(ValueError): f.run()
                self.assertTrue(f.codec.budget.failed);self.assertFalse((f.directory/'completed.json').exists())

    def test_wrong_actual_census_cannot_promote_small_simulated_fixture(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory);f.authority['evidenceMode'] = 'ROOT_REVIEWED_METADATA'
            with self.assertRaisesRegex(ValueError, 'complete11428'): f.run()
            self.assertFalse((f.directory/'completed.json').exists())

    def test_corrupt_input_and_marker_never_publish_completion(self):
        for role in ('storedGraph', 'completed', 'inspection'):
            with tempfile.TemporaryDirectory() as directory:
                f = Fixture(directory);path = Path(f.authority['inputs'][role]['path']);raw = path.read_bytes();path.write_bytes(b'X'+raw[1:])
                with self.assertRaises(ValueError): f.run()
                self.assertTrue(f.codec.budget.failed);self.assertFalse((f.directory/'completed.json').exists())

    def test_no_fallback_cache_load_and_no_new_ledger_on_poison(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory);f.codec.budget.reserve(f.codec.budget.limit-f.codec.budget.used)
            with self.assertRaises(ValueError): f.run()
            self.assertEqual(f.codec.budget.used, f.codec.budget.limit)
            self.assertTrue((f.directory/'failed.json').exists());self.assertFalse((f.directory/'completed.json').exists())
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            with mock.patch.dict(sys.modules, {'_biolens_standard_json_resource_v2': object()}):
                with self.assertRaisesRegex(ValueError, 'cache identity'): f.run()
            self.assertFalse((f.directory/'completed.json').exists())

    def test_partial_publication_retains_artifacts_and_aggregate_cap_does_not_truncate(self):
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory)
            with mock.patch.object(modules['output'].os, 'write', return_value=0):
                with self.assertRaises(ValueError): f.run()
            self.assertTrue((f.directory/'incomplete.json').exists());self.assertFalse((f.directory/'completed.json').exists())
            self.assertTrue(f.codec.budget.failed)
        with tempfile.TemporaryDirectory() as directory:
            f = Fixture(directory, output_limit=17000)
            with self.assertRaisesRegex(ValueError, 'Aggregate publication'): f.run()
            self.assertFalse((f.directory/'sidecar.json').exists());self.assertFalse((f.directory/'completed.json').exists())


class InventoriedInnerTests(unittest.TestCase):
    def fixture(self,directory):
        f=Fixture(directory);root=Path(directory)/'graph';root.mkdir()
        for role,name in (('storedGraph','evidence-graph.json.gz'),('completed','completed.json'),('sentinel','failure-or-incomplete.json')):
            original=Path(f.authority['inputs'][role]['path']);target=root/name;original.rename(target);f.authority['inputs'][role]['path']=str(target)
        inventory=load('standard-json-v2-graph-inventory.py','_biolens_standard_json_v2_graph_inventory')
        retained={**sources,**{role:Path(__file__).with_name(inner.INVENTORY_SOURCE_FILES[role]).read_bytes() for role in ('bootstrap','inventory')}}
        f.codec.budget.reserve(sum(4*len(retained[role])+1 for role in ('bootstrap','inventory')))
        f.authority.update(schema=inner.INVENTORY_SCHEMA,inventoryAuthority={'evidenceMode':'SIMULATED','directory':str(root)},sourcePins={role:pin(raw) for role,raw in retained.items()})
        f.kwargs.update(retained_sources=retained,inventory_module=inventory)
        return f,root,inventory

    def test_schema3_success_retains_nine_pins_and_truthful_gates(self):
        with tempfile.TemporaryDirectory() as directory:
            f,root,inventory=self.fixture(directory)
            with mock.patch.object(inventory,'recheck_graph_inventory',wraps=inventory.recheck_graph_inventory) as recheck:
                receipt=f.run()
            self.assertEqual(recheck.call_count,2);self.assertEqual(receipt['scope'],'INNER_WITH_INVENTORY')
            self.assertTrue(receipt['directoryInventoryGatePassed']);self.assertFalse(receipt['bootstrapSourceGatePassed']);self.assertFalse(receipt['externalExecutionAndPrepaymentProved']);self.assertFalse(receipt['scientificAcceptance'])
            self.assertEqual(set(receipt['sourcePins']),set(inner.INVENTORY_SOURCE_FILES));self.assertEqual(receipt['inventory']['names'],list(inventory.NAMES))
            self.assertEqual(json.loads((f.directory/'completed.json').read_bytes()),receipt)

    def test_inventory_inspection_precedes_any_payload_read(self):
        with tempfile.TemporaryDirectory() as directory:
            f,root,_=self.fixture(directory);(root/'failed.json').write_bytes(b'unknown')
            with mock.patch.object(modules['reader'],'read_pinned_bytes',side_effect=AssertionError('No payload before inventory')):
                with self.assertRaises(ValueError):f.run()
            self.assertFalse((f.directory/'completed.json').exists())

    def test_changed_inventory_during_inputs_and_before_completion_fails_closed(self):
        for late in (False,True):
            with tempfile.TemporaryDirectory() as directory:
                f,root,_=self.fixture(directory)
                if late:
                    original=f.output.publish
                    def publish(name,payload):
                        result=original(name,payload)
                        if name=='sidecar.json':(root/'unexpected').write_bytes(b'x')
                        return result
                    context=mock.patch.object(f.output,'publish',side_effect=publish)
                else:
                    original=modules['reader'].read_pinned_bytes
                    def read(path,*args,**kwargs):
                        value=original(path,*args,**kwargs)
                        if Path(path).name=='evidence-graph.json.gz':(root/'completed.json').unlink()
                        return value
                    context=mock.patch.object(modules['reader'],'read_pinned_bytes',side_effect=read)
                with context:
                    with self.assertRaises(ValueError):f.run()
                self.assertFalse((f.directory/'completed.json').exists());self.assertTrue(f.codec.budget.failed)
                if late:self.assertTrue((f.directory/'sidecar.json').exists())

    def test_inventory_capability_cache_and_child_paths_are_strict(self):
        for fault in ('cache','path','foreign-codec'):
            with tempfile.TemporaryDirectory() as directory:
                f,root,inventory=self.fixture(directory)
                if fault=='cache':context=mock.patch.dict(sys.modules,{'_biolens_standard_json_v2_graph_inventory':object()})
                elif fault=='path':
                    f.authority['inputs']['storedGraph']['path']=str(root/'wrong.gz');context=mock.patch.object(modules['reader'],'read_pinned_bytes',side_effect=AssertionError('No invalid path read'))
                else:
                    foreign=resource.create_resource_codec();snapshot=inventory.inspect_graph_inventory(f.authority['inventoryAuthority'],foreign)
                    context=mock.patch.object(inventory,'inspect_graph_inventory',return_value=snapshot)
                with context:
                    with self.assertRaises(ValueError):f.run()
                self.assertFalse((f.directory/'completed.json').exists())

    def test_final_recheck_budget_is_not_free(self):
        with tempfile.TemporaryDirectory() as directory:
            f,root,_=self.fixture(directory);original=f.output.publish
            def publish(name,payload):
                result=original(name,payload)
                if name=='sidecar.json':f.codec.budget.reserve(f.codec.budget.limit-f.codec.budget.used)
                return result
            with mock.patch.object(f.output,'publish',side_effect=publish):
                with self.assertRaises(ValueError):f.run()
            self.assertEqual(f.codec.budget.used,f.codec.budget.limit);self.assertTrue(f.codec.budget.failed)
            self.assertTrue((f.directory/'sidecar.json').exists());self.assertFalse((f.directory/'completed.json').exists());self.assertTrue((f.directory/'failed.json').exists())

    def test_reparse_at_final_guard_cannot_publish_completion(self):
        from types import SimpleNamespace
        with tempfile.TemporaryDirectory() as directory:
            f,root,_=self.fixture(directory);original=f.output.publish;lstat=Path.lstat;late=False
            def publish(name,payload):
                nonlocal late
                result=original(name,payload)
                if name=='sidecar.json':late=True
                return result
            def info(path):
                value=lstat(path)
                if late and path==root/'completed.json':
                    fields={key:getattr(value,key) for key in dir(value) if key.startswith('st_')};fields['st_file_attributes']=1024;return SimpleNamespace(**fields)
                return value
            with mock.patch.object(f.output,'publish',side_effect=publish),mock.patch.object(Path,'lstat',info):
                with self.assertRaises(ValueError):f.run()
            self.assertFalse((f.directory/'completed.json').exists());self.assertTrue((f.directory/'sidecar.json').exists())

    def test_schema2_rejects_inventory_capability_without_upgrading_contract(self):
        with tempfile.TemporaryDirectory() as directory:
            f=Fixture(directory);f.kwargs['inventory_module']=load('standard-json-v2-graph-inventory.py','_biolens_standard_json_v2_graph_inventory')
            with self.assertRaisesRegex(ValueError,'Schema2'):f.run()
            self.assertFalse((f.directory/'completed.json').exists())

if __name__ == '__main__': unittest.main()
