"""Pure synthetic graph tests; no retained-input imports or execution by author."""
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
import json
from types import SimpleNamespace

spec=importlib.util.spec_from_file_location('graph_v2',Path(__file__).with_name('identifier-evidence-graph-v2.py'))
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)


def fixture():
    return {'inventory':[{'sourceSampleId':'HGDP1','candidate':True,'metadata':{
        'metadataLine':2,'population':'Maya','project':'HGDP','highQuality':False,'related':True,
        'technicalMetadata':{'source':'sanger','library_type':'PCR'}}}],
        'metadataOnlyRows':[],'allCandidateIds':['HGDP1'],
        'basePanelRows':[{'sourceSampleId':'HGDP1','originalFields':['HGDP1','Mayan']}],
        'opaqueSgdpMetadataRows':[{'SGDP_ID':'S_Mayan-1','Population_ID':'Mayan','Region':'America',
        'Illumina_ID':'HGDP1','Sample_ID':'opaque','Sample_ID(Aliases)':'HGDP1;unknown',
        'Embargo':'SignedLetterNoDelay'}],
        'sgdpRepresentationEdges':[]}


class GraphTests(unittest.TestCase):
    def test_compressed_storage_roundtrip_and_integrity_limits(self):
        result=m.graph(fixture())
        raw,metadata=m.encode_compressed(result)
        self.assertEqual(m.decode_compressed(raw,metadata),result)
        self.assertEqual(m.encode_compressed(result),(raw,metadata))
        for key,value in [('encoding','unknown'),('storedBytes',0),('decodedBytes',m.DECODED_LIMIT+1),
                          ('storedSha256','0'*64),('decodedSha256','0'*64)]:
            with self.subTest(key=key),self.assertRaises(ValueError):
                m.decode_compressed(raw,{**metadata,key:value})
        import hashlib
        for invalid in (raw[:-1],raw+b'junk',raw+raw):
            with self.assertRaises((ValueError,m.zlib.error)):
                m.decode_compressed(invalid,{**metadata,'storedBytes':len(invalid),
                    'storedSha256':hashlib.sha256(invalid).hexdigest()})
        with patch.object(m,'DECODED_LIMIT',10),self.assertRaisesRegex(ValueError,'decoded graph cap'):
            m.encode_compressed(result)
        with patch.object(m,'OUTPUT_LIMIT',m.FAILURE_RESERVE+1),self.assertRaisesRegex(ValueError,'compressed graph cap'):
            m.encode_compressed(result)

    def test_every_record_edge_component_preserved_without_merges(self):
        result=m.graph(fixture())
        self.assertEqual(result['recordNodes'],4)
        self.assertEqual(sorted(n for c in result['components'] for n in c['nodes']),list(range(len(result['nodes']))))
        self.assertEqual(sorted(e for c in result['components'] for e in c['edges']),list(range(len(result['edges']))))
        self.assertFalse(result['canonicalDonorsChosen'])
        self.assertFalse(result['relatednessClosureProved'])

    def test_restricted_alias_diagnostic_not_permission(self):
        result=m.graph(fixture())
        sgdp=[n for n in result['nodes'] if n[0]=='sgdp'][0]
        self.assertIn('restricted-or-unresolved-permission',sgdp[4])
        self.assertTrue(any(e[2]=='explicit-cross-field-candidate' for e in result['edges']))
        self.assertFalse(result['fitApproved'])

    def test_opaque_alias_not_split_categories_not_tokens(self):
        result=m.graph(fixture())
        values=[n[2] for n in result['nodes'] if n[0]=='token']
        self.assertIn('HGDP1;unknown',values)
        self.assertNotIn('unknown',values)
        self.assertNotIn('PCR',values)
        self.assertNotIn('sanger',values)
        self.assertTrue(all('technical-evidence-unavailable' in c['statuses'] for c in result['components']))

    def test_threeway_multiplicity_and_distinct_provenance(self):
        data=fixture()
        data['opaqueSgdpMetadataRows'] += [dict(data['opaqueSgdpMetadataRows'][0],SGDP_ID='S_Mayan-2'),
                                         dict(data['opaqueSgdpMetadataRows'][0],SGDP_ID='S_Mayan-3')]
        result=m.graph(data)
        self.assertTrue(any('ambiguous-token-multiplicity' in c['statuses'] for c in result['components']))
        self.assertEqual(sum(e[2]=='explicit-cross-field-candidate' for e in result['edges']),3)
        self.assertEqual(sum(n[0]=='sgdp' for n in result['nodes']),3)

    def test_namespace_population_difference_unadjudicated_not_normalized(self):
        result=m.graph(fixture())
        connected=next(c for c in result['components'] if 'exact-record-overlap' in c['statuses'])
        self.assertIn('cross-namespace-labels-unadjudicated',connected['statuses'])
        self.assertEqual(set(connected['populationAssertions']['gnomad-v3.1.2']),{'Maya'})
        self.assertEqual(set(connected['populationAssertions']['sgdp-original']),{'Mayan'})

    def test_same_namespace_conflicting_population_flag(self):
        data=fixture()
        data['opaqueSgdpMetadataRows'].append(dict(data['opaqueSgdpMetadataRows'][0],SGDP_ID='S_Other',Population_ID='Pima'))
        self.assertTrue(any('conflicting-labels' in c['statuses'] for c in m.graph(data)['components']))

    def test_singleton_and_candidate_flags_preserved(self):
        data=fixture()
        data['metadataOnlyRows']=[{'sourceSampleId':'unmatched','metadataLine':4,'population':'Pima','project':'HGDP'}]
        result=m.graph(data)
        unmatched=next(i for i,n in enumerate(result['nodes']) if n[0]=='metadata' and n[2]=='unmatched')
        component=next(c for c in result['components'] if unmatched in c['nodes'])
        self.assertEqual([result['nodes'][i][0] for i in component['nodes']],['metadata','token'])
        vcf=next(n for n in result['nodes'] if n[0]=='vcf')
        self.assertIn('candidate',vcf[4])
        self.assertFalse(result['sourceInventories']['inventory'][0]['metadata']['highQuality'])

    def test_metadata_only_literal_collision_retains_separate_source_components(self):
        data=fixture()
        data['metadataOnlyRows']=[{'sourceSampleId':'X','metadataLine':4,'population':'Pima','project':'HGDP'}]
        data['basePanelRows'].append({'sourceSampleId':'X','originalFields':['X','Pima']})
        data['opaqueSgdpMetadataRows'][0]['Sample_ID']='X'
        result=m.graph(data)
        metadata=next(i for i,n in enumerate(result['nodes']) if n[0]=='metadata' and n[2]=='X')
        base=next(i for i,n in enumerate(result['nodes']) if n[0]=='base' and n[2]=='X')
        sgdp=next(i for i,n in enumerate(result['nodes']) if n[0]=='sgdp')
        components=[next(c for c in result['components'] if record in c['nodes'])
                    for record in (metadata,base,sgdp)]
        self.assertEqual(len({id(component) for component in components}),3)
        for component in components:
            self.assertIn('cross-namespace-collision',component['statuses'])
            self.assertTrue(any(namespaces==['base-source-id','metadata-source-id','sgdp:Sample_ID']
                                for _,namespaces in component['crossNamespaceTokenCollisions']))
        self.assertFalse(any(edge[0] in (metadata,base) and edge[1] in (metadata,base,sgdp)
                             for edge in result['edges']))
        linked=next(i for i,n in enumerate(result['nodes']) if n[0]=='metadata' and n[2]=='HGDP1')
        self.assertTrue(any(a==linked and result['nodes'][b][1]=='metadata-source-id'
                            for a,b,kind,_ in result['edges'] if kind=='literal-token-membership'))
        self.assertFalse(result['canonicalDonorsChosen'])

    def test_caps_no_truncation_and_helper_changed_pin(self):
        data=fixture()
        with self.assertRaisesRegex(ValueError,'edge cap'): m.graph(data,edge_limit=1)
        self.assertEqual(len(data['inventory']),1)
        helper=SimpleNamespace(I=SimpleNamespace(P=SimpleNamespace(R=SimpleNamespace(json_bytes=lambda x:json.dumps(x).encode()))))
        with patch.object(m,'OUTPUT_LIMIT',10):
            with self.assertRaisesRegex(ValueError,'4MiB'): m.encode(m.graph(data),helper)
        import io
        with patch.object(m,'verify_helper_ancestors'), patch.object(m.HELPER.__class__,'lstat',return_value=SimpleNamespace(st_size=4,st_mode=0o100644,st_file_attributes=0)), \
             patch.object(m.HELPER.__class__,'open',return_value=io.BytesIO(b'fake')):
            with self.assertRaisesRegex(ValueError,'pin'): m.load_helper()

    def test_anchor_literal_collision_does_not_add_undeclared_cross_namespace_bridge(self):
        data=fixture()
        identifier='S_Mayan-1.DG'
        data['sgdpRepresentationEdges']=[{'anchorId':identifier,'metadataId':'S_Mayan-1'}]
        data['basePanelRows'].append({'sourceSampleId':identifier,'originalFields':[identifier,'Mayan']})
        result=m.graph(data)
        anchor=next(i for i,n in enumerate(result['nodes']) if n[0]=='anchor')
        base=next(i for i,n in enumerate(result['nodes']) if n[0]=='base' and n[2]==identifier)
        sgdp=next(i for i,n in enumerate(result['nodes']) if n[0]=='sgdp')
        anchor_component=next(c for c in result['components'] if anchor in c['nodes'])
        base_component=next(c for c in result['components'] if base in c['nodes'])
        self.assertIsNot(anchor_component,base_component)
        self.assertIn(sgdp,anchor_component['nodes'])
        for component in (anchor_component,base_component):
            self.assertIn('cross-namespace-collision',component['statuses'])
            self.assertTrue(any(namespaces==['anchor-source-id','base-source-id']
                                for _,namespaces in component['crossNamespaceTokenCollisions']))
        self.assertEqual([edge for edge in result['edges'] if edge[0]==anchor and edge[2]!='literal-token-membership'],
                         [[anchor,sgdp,'individually-public-anchored-representation',['sgdpRepresentationEdges',0]]])
        self.assertFalse(result['canonicalDonorsChosen'])

    def test_helper_budget_before_open_and_changed_pin(self):
        import io
        with patch.object(m,'verify_helper_ancestors'), \
             patch.object(m.HELPER.__class__,'lstat',return_value=SimpleNamespace(st_size=4,st_mode=0o100644,st_file_attributes=0)), \
             patch.object(m.HELPER.__class__,'open') as opened, patch.object(m,'RAW_LIMIT',4):
            with self.assertRaisesRegex(ValueError,'before helper open'): m.load_helper()
            opened.assert_not_called()
        with patch.object(m,'verify_helper_ancestors'), \
             patch.object(m.HELPER.__class__,'lstat',return_value=SimpleNamespace(st_size=4,st_mode=0o100644,st_file_attributes=0)), \
             patch.object(m.HELPER.__class__,'open',return_value=io.BytesIO(b'fake')) as opened:
            with self.assertRaisesRegex(ValueError,'pin'): m.load_helper()
            opened.assert_called_once_with('rb')

    def test_exact_hashed_helper_bytes_executed_once_not_fs_reread(self):
        raw=b'VALUE = "retained bytes"\n'
        key=str(m.HELPER.absolute())
        with patch.object(m,'read_closure',return_value=({key:raw},len(raw)+1)), \
             patch.object(m.HELPER.__class__,'open',side_effect=AssertionError('forbidden reread')) as opened:
            helper,reserved=m.load_helper()
        self.assertEqual(helper.VALUE,'retained bytes')
        self.assertEqual(reserved,len(raw)+1)
        self.assertEqual(helper.__file__,key)
        opened.assert_not_called()

    def test_closure_reads_all_verified_before_exec_and_combined_reservation(self):
        import io
        import hashlib
        raw=b'VALUE=1\n'
        pins={'a.py':hashlib.sha256(raw).hexdigest(),'b.py':hashlib.sha256(raw).hexdigest()}
        with patch.object(m,'verify_helper_ancestors'), \
             patch.object(m.HELPER.__class__,'lstat',return_value=SimpleNamespace(st_size=len(raw),st_mode=0o100644,st_file_attributes=0)), \
             patch.object(m.HELPER.__class__,'open',side_effect=[io.BytesIO(raw),io.BytesIO(raw)]) as opened:
            retained,reserved=m.read_closure(pins)
        self.assertEqual(len(retained),2)
        self.assertEqual(reserved,2*(len(raw)+1))
        self.assertEqual(opened.call_count,2)
        with patch.object(m,'verify_helper_ancestors'), \
             patch.object(m.HELPER.__class__,'lstat',return_value=SimpleNamespace(st_size=len(raw),st_mode=0o100644,st_file_attributes=0)), \
             patch.object(m.HELPER.__class__,'open',return_value=io.BytesIO(raw)) as opened, \
             patch.object(m,'RAW_LIMIT',2*len(raw)+1):
            with self.assertRaisesRegex(ValueError,'before helper open'): m.read_closure(pins)
            self.assertEqual(opened.call_count,1)

    def test_nested_retained_loader_unknown_duplicate_cycle_and_no_global_patch(self):
        parent=str((m.HERE/'parent.py').absolute())
        child=str((m.HERE/'child.py').absolute())
        raw=("import importlib.util\nfrom pathlib import Path\n"
             "spec=importlib.util.spec_from_file_location('child',Path(__file__).with_name('child.py'))\n"
             "child=importlib.util.module_from_spec(spec)\nspec.loader.exec_module(child)\nVALUE=child.VALUE\n").encode()
        closure=m.FrozenClosure({parent:raw,child:b'VALUE=42\n'})
        original=m.importlib.util.spec_from_file_location
        with patch.object(m.HELPER.__class__,'open',side_effect=AssertionError('no filesystem reread')):
            module=closure.module(closure.spec('parent',parent)); closure.exec_module(module)
        self.assertEqual(module.VALUE,42)
        self.assertIs(m.importlib.util.spec_from_file_location,original)
        with self.assertRaisesRegex(ValueError,'duplicate'): closure.exec_module(module)
        with self.assertRaisesRegex(ValueError,'Unknown'): closure.spec('unknown',m.HERE/'unknown.py')
        with self.assertRaisesRegex(ValueError,'Duplicate'): closure.module(module.__spec__)

    def test_helper_ancestor_reparse_refused_before_read(self):
        with patch.object(m.HELPER.__class__,'lstat',return_value=SimpleNamespace(st_mode=0o040755,st_file_attributes=1024)), \
             patch.object(m.HELPER.__class__,'open') as opened:
            with self.assertRaisesRegex(ValueError,'ancestor'): m.load_helper()
            opened.assert_not_called()

    def test_no_unreviewed_technicalmapping(self):
        with patch.object(m,'TECHNICAL_FIELD_AUTHORITY',{'library_id':'guessed'}):
            with self.assertRaisesRegex(ValueError,'Technical mapping'): m.graph(fixture())

    def test_fake_supervisor_owned_handle(self):
        events=[]
        class Handle:
            def wait(self,timeout=None):
                events.append(('wait',timeout))
                if timeout is not None: raise m.subprocess.TimeoutExpired('fake',timeout)
                return -9
            def kill(self): events.append(('kill',))
        with patch.object(m.subprocess,'Popen',return_value=Handle()): self.assertEqual(m.supervise(),124)
        self.assertEqual(events,[('wait',30),('kill',),('wait',None)])

    def test_aggregate_output_reserves_all_markers_before_writes(self):
        writes=[]
        budget=m.OutputBudget(lambda path,raw:writes.append((path.name,len(raw))),limit=m.FAILURE_RESERVE+100)
        budget.publish('failure-or-incomplete.json',b'x'*10)
        budget.publish('evidence-graph.json',b'x'*80)
        with self.assertRaisesRegex(ValueError,'before write'):
            budget.publish('completed.json',b'x'*11)
        self.assertEqual(len(writes),2)
        budget.publish('failed.json',b'x'*100,emergency=True)
        self.assertEqual(budget.reserved,190)
        self.assertLessEqual(budget.reserved,budget.limit)

    def test_full_prospective_scale_all_records_edges_flags_under_aggregate_cap(self):
        inventory=[]
        panel=[]
        for i in range(4151):
            identifier=f'HGDP{i:05d}' if i<62 else f'NA{i:05d}'
            inventory.append({'sourceSampleId':identifier,'candidate':i<62,'vcfColumn':i+9,
                'metadata':{'metadataLine':i+2,'sourceSampleId':identifier,'project':'HGDP' if i<62 else '1000Genomes',
                'population':'Pima' if i<62 else 'GBR','geneticRegion':'AMR' if i<62 else 'EUR',
                'highQuality':i%2==0,'related':i%3==0,'relatedSamples':[],
                'technicalMetadata':{'source':'sanger','library_type':'PCR'}},
                'basePanelExactId':i>=62 and i<2566,'status':'exact-source-id'})
        for i in range(2504):
            identifier=inventory[i+62]['sourceSampleId']
            panel.append({'sourceSampleId':identifier,'originalFields':[identifier,'GBR','EUR','male'],'headerExactId':True})
        permission='SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use'
        sgdp=[]
        anchors=[]
        for i in range(344):
            identity=f'S_Population-{i+1}'
            sgdp.append({'SGDP_ID':identity,'Population_ID':'Pima','Region':'America',
                'Illumina_ID':inventory[i]['sourceSampleId'],'Sample_ID':f'original-{i}',
                'Sample_ID(Aliases)':f'opaque-{i};unsplit','Embargo':'FullyPublic' if i<278 else 'SignedLetterNoDelay',
                permission:'X' if i<278 else 'Y'})
            if i<278: anchors.append({'anchorId':identity+'.DG','metadataId':identity,'sgdpLine':i+2,
                'kind':'explicit-anchor-representation-only'})
        data={'inventory':inventory,'metadataOnlyRows':[],'allCandidateIds':[r['sourceSampleId'] for r in inventory[:62]],
              'basePanelRows':panel,'opaqueSgdpMetadataRows':sgdp,'sgdpRepresentationEdges':anchors}
        result=m.graph(data)
        self.assertEqual(result['recordNodes'],4151+4151+2504+344+278)
        self.assertEqual(sum(n[0]=='metadata' for n in result['nodes']),4151)
        self.assertEqual(sum(n[0]=='sgdp' for n in result['nodes']),344)
        self.assertEqual(sum('candidate' in n[4] and n[0]=='vcf' for n in result['nodes']),62)
        self.assertEqual(sum(len(c['nodes']) for c in result['components']),len(result['nodes']))
        self.assertEqual(sum(len(c['edges']) for c in result['components']),len(result['edges']))
        self.assertIs(result['sourceInventories'],data)
        # The original uncompressed publication failed its real4MiB gate. Keep
        # that failure covered; explicit gzip storage must preserve the EXACT
        # same graph/source inventories while fitting the unchanged output cap.
        with self.assertRaisesRegex(ValueError,'4MiB'):
            m.encode(result,None)
        raw,storage=m.encode_compressed(result)
        marker_bytes=lambda value:(json.dumps(value,indent=2)+'\n').encode('utf-8')
        markers=[marker_bytes({'status':'incomplete'}),
                 marker_bytes({'status':'complete','scientificAcceptance':False,
                    'artifact':'evidence-graph.json.gz','storage':storage})]
        self.assertLessEqual(len(marker_bytes({'status':'failed','error':'\0'*1024,
                                               'errorTruncated':True})),m.FAILURE_RESERVE)
        self.assertLessEqual(len(raw)+sum(map(len,markers))+m.FAILURE_RESERVE,m.OUTPUT_LIMIT)
        self.assertEqual(m.decode_compressed(raw,storage)['sourceInventories'],data)
        self.assertEqual(m.decode_compressed(raw,storage),result)


if __name__=='__main__': unittest.main()
