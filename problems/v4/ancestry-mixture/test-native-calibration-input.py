"""SYNTHETIC metadata boundaries only; not donor/scientific acceptance.

No archive/genotype files, network, fitting or stage execution. Source imports
below load the actual committed pure protocol/seal oracle, never user additions.
"""
import copy
import importlib.util
import pathlib
import unittest
from unittest.mock import Mock

HERE=pathlib.Path(__file__).parent


def load(name):
 spec=importlib.util.spec_from_file_location(name.replace('-','_'),HERE/(name+'.py'))
 module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
 return module


contract=load('native-calibration-input')
cohort=load('cohort-seal-only')
protocol=load('protocol-qc')


def fixture():
 samples={}
 for group in cohort.GROUPS:
  source='SGDP' if group==cohort.GROUPS[-1] else '1KG'
  for i in range(100):
   samples[f'{source}:{group}:{i:03}']={'source':source,'population':group,'group':group if source=='1KG' else 'geography-not-pure-ancestry','region':'America' if source=='SGDP' else 'not-applicable'}
 # A retained-ineligible background donor is part of a full source component.
 background='1KG:background';samples[background]={'source':'1KG','population':'ASW','group':'AFR','region':'not-applicable'}
 for i in range(2103):samples[f'1KG:excluded:{i:04}']={'source':'1KG','population':'ASW','group':'AFR','region':'not-applicable'}
 for i in range(178):samples[f'SGDP:excluded:{i:04}']={'source':'SGDP','population':'Other','group':'geography-not-pure-ancestry','region':'Other'}
 ids=sorted(samples);components=[[n] for n in ids if n!=background]
 components[0].append(background);components[0].sort()
 qc={'schema':'biolens-q1-combined-source-qc/1','complete':True,'retained':ids,'allSourceComponents':components,
     'fitApproved':False,'partitioned':False,'frequenciesFitted':False,'calibrationEvaluated':False,'finalTestEvaluated':False}
 seal=cohort.seal(samples,components,ids,protocol.PROPOSED)
 seal.update(schema='biolens-cohort-seal-only/1',complete=True)
 train_ids=seal['representatives']['train']
 retained=[0,1,2,3]
 train={'schema':'biolens-train-panel-only/1','complete':True,'basisGroups':list(cohort.GROUPS),'markerCount':23770,
        'trainIds':train_ids,'trainRowSha256':{n:'a'*64 for n in train_ids},
        'fitApproved':False,'ancestryFitApproved':False,'calibrationEvaluated':False,'finalTestEvaluated':False,'freshFullMatrixRehash':False,
        'panel':{'retained':retained,'rejected':[{'marker':i,'reason':'synthetic'} for i in range(4,23770)],'trainIds':train_ids,'fitApproved':False},
        'frequencies':{'models':{model:{g:[.1,.2,.3,.4] for g in cohort.GROUPS} for model in contract.MODELS},'trainIds':train_ids,'fitApproved':False},
        'trainContrastDiagnostics':{model:{'rank':4,'requiredRank':4} for model in contract.MODELS},
        'primaryModel':'jeffreys','sensitivityModel':'train-pooled-prior-lambda1'}
 reference='sample pop super_pop gender\n'+''.join(f"{name[4:]} {row['population']} {row['group']} 0\n" for name,row in sorted(samples.items()) if row['source']=='1KG')
 authority={'samples':[{'headerSample':name[5:],'permission':'FullyPublic/X','population':row['population'],'region':row['region']} for name,row in sorted(samples.items()) if row['source']=='SGDP']}
 values={'trainPanel':train,'cohortSeal':seal,'approvedProtocol':{'schema':'biolens-approved-native-source-protocol/1','approval':'source-qc-only-not-fit','config':copy.deepcopy(protocol.PROPOSED)},'qcReport':qc,'referenceSamples':reference.encode(),'publicAuthority':authority}
 marker=''.join(f'1:{i+1}:A:G\n' for i in range(23770)).encode()
 return values,marker


def documents(values,marker):
 docs={k:v if type(v) is bytes else contract.canonical(v) for k,v in values.items() if k!='trainPanel'};docs['markerOrder']=marker
 values['trainPanel']['metadataSha256']={k:contract.sha(docs[k]) for k in ('cohortSeal','qcReport','approvedProtocol','markerOrder','referenceSamples','publicAuthority')}
 docs['trainPanel']=contract.canonical(values['trainPanel'])
 return docs,{k:contract.sha(v) for k,v in docs.items()}


class Tests(unittest.TestCase):
 def test_actual_committed_protocol_and_seal_shape_admitted_without_io(self):
  self.assertTrue(contract.exact(contract.CONFIG,protocol.PROPOSED))
  values,marker=fixture();docs,pins=documents(values,marker)
  original=copy.deepcopy(docs)
  result=contract.prepare_native_calibration(docs,pins)
  self.assertEqual(result['basisGroups'],list(cohort.GROUPS))
  self.assertEqual(result['calIds'],values['cohortSeal']['representatives']['cal'])
  self.assertEqual(result['calComponents'],values['cohortSeal']['fullComponents']['cal'])
  self.assertEqual(result['frequencySha256'],contract.sha(contract.canonical(values['trainPanel']['frequencies'])))
  self.assertIn('VCF POS1',result['retainedMarkerCoordinateConvention'])
  self.assertEqual(docs,original)
  for key in ('fitApproved','calibrationEvaluated','finalTestEvaluated','genotypesRead'):self.assertIs(result[key],False)
  self.assertEqual(result['status'],'metadata-prepared-not-authorized')
  self.assertNotIn('testIds',result);self.assertNotIn('coefficients',result)

 def test_injected_reader_and_all_execution_or_test_arguments_rejected_first(self):
  reader=Mock(side_effect=AssertionError('Reader must never run'))
  with self.assertRaises(ValueError):contract.prepare_native_calibration(None,None,reader=reader)
  reader.assert_not_called()
  for request in ({'testData':[]},{'refit':False},{'fitApproved':True},{'readCal':True}):
   with self.assertRaises(ValueError):contract.prepare_native_calibration(None,None,**request)

 def test_mutated_original_bytes_or_injected_document_rejected(self):
  values,marker=fixture();docs,pins=documents(values,marker)
  docs['trainPanel']+=b' '
  with self.assertRaisesRegex(ValueError,'digest'):contract.prepare_native_calibration(docs,pins)
  docs,pins=documents(values,marker);docs['TEST']=b'[]';pins['TEST']=contract.sha(b'[]')
  with self.assertRaises(ValueError):contract.prepare_native_calibration(docs,pins)

 def test_reordered_labels_old_amr_refit_approval_and_frequency_dimensions_rejected(self):
  def reorder(v):v['trainPanel']['basisGroups'].reverse()
  def amr(v):v['trainPanel']['basisGroups'][-1]='AMR'
  def approval(v):v['trainPanel']['fitApproved']=True
  def refit(v):v['trainPanel']['primaryModel']='train-pooled-prior-lambda1'
  def dimensions(v):v['trainPanel']['frequencies']['models']['jeffreys']['AFR'].pop()
  def nonfinite(v):v['trainPanel']['frequencies']['models']['jeffreys']['AFR'][0]=False
  for mutate in (reorder,amr,approval,refit,dimensions,nonfinite):
   with self.subTest(mutate=mutate.__name__):
    values,marker=fixture();mutate(values);docs,pins=documents(values,marker)
    with self.assertRaises(ValueError):contract.prepare_native_calibration(docs,pins)

 def test_borrowed_test_donor_and_hidden_background_bridge_rejected(self):
  values,marker=fixture();seal=values['cohortSeal']
  seal['representatives']['cal'][0]=seal['representatives']['test'][0]
  with self.assertRaises(ValueError):contract.prepare_native_calibration(*documents(values,marker))
  values,marker=fixture();seal=values['cohortSeal'];background='1KG:background'
  # Forged seal removes an ineligible bridge while QC still binds full graph.
  for group in seal['allSourceComponents']:
   if background in group:group.remove(background)
  with self.assertRaises(ValueError):contract.prepare_native_calibration(*documents(values,marker))
  values,marker=fixture();seal=values['cohortSeal']
  seal['fullComponents']['cal'].append(seal['fullComponents']['train'][0])
  with self.assertRaises(ValueError):contract.prepare_native_calibration(*documents(values,marker))

 def test_original_minimums_never_relaxed_or_represented_by_counts_alone(self):
  values,marker=fixture();values['approvedProtocol']['config']['minimumGroups']['test']=1
  with self.assertRaises(ValueError):contract.prepare_native_calibration(*documents(values,marker))
  values,marker=fixture();seal=values['cohortSeal']
  group=contract.GROUPS[-1]
  # Complete memberships still present but fabricated claim cannot change count.
  seal['counts']['test'][group]=1
  with self.assertRaises(ValueError):contract.prepare_native_calibration(*documents(values,marker))
  # Actual TEST shortage cannot be fixed by forged counts: retain only one
  # eligible test representative of the last basis, keeping all source bridges.
  values,marker=fixture();seal=values['cohortSeal']
  names=[n for n in seal['representatives']['test'] if n.startswith('SGDP:'+group+':')]
  values['qcReport']['retained']=[n for n in values['qcReport']['retained'] if n not in names[1:]]
  seal['representatives']['test']=[n for n in seal['representatives']['test'] if n not in names[1:]]
  seal['fullComponents']['test']=[g for g in seal['fullComponents']['test'] if not set(g)&set(names[1:])]
  with self.assertRaisesRegex(ValueError,'10/3/3'):contract.prepare_native_calibration(*documents(values,marker))

 def test_frozen_markers_rank_and_source_namespace_rejected(self):
  for target in ('marker','rank','source'):
   values,marker=fixture()
   if target=='marker':values['trainPanel']['panel']['retained']=[3,2,1,0]
   if target=='rank':values['trainPanel']['trainContrastDiagnostics']['jeffreys']['rank']=3
   if target=='source':values['publicAuthority']['samples'][0]['permission']='not-public'
   with self.assertRaises(ValueError):contract.prepare_native_calibration(*documents(values,marker))

 def test_frozen_train_lineage_rejects_refitted_rehashed_artifact_without_replacing_authority_pin(self):
  values,marker=fixture();docs,pins=documents(values,marker)
  values['trainPanel']['frequencies']['models']['jeffreys']['AFR'][0]=.123
  changed,_=documents(values,marker)
  with self.assertRaisesRegex(ValueError,'digest'):contract.prepare_native_calibration(changed,pins)
  docs,pins=documents(values,marker);values['trainPanel']['metadataSha256']['qcReport']='0'*64
  docs['trainPanel']=contract.canonical(values['trainPanel']);pins['trainPanel']=contract.sha(docs['trainPanel'])
  with self.assertRaisesRegex(ValueError,'lineage'):contract.prepare_native_calibration(docs,pins)

 def test_source_label_mutation_cannot_be_repinned_without_original_train_lineage(self):
  values,marker=fixture();docs,pins=documents(values,marker)
  original_train=docs['trainPanel']
  # Swap population labels within a basis: unchanged component membership and
  # basis counts cannot authenticate changed original sample source metadata.
  changed=values['referenceSamples'].replace(b' AFR AFR 0',b' relabelled AFR 0',1)
  docs['referenceSamples']=changed;pins['referenceSamples']=contract.sha(changed)
  self.assertEqual(docs['trainPanel'],original_train)
  with self.assertRaisesRegex(ValueError,'lineage'):contract.prepare_native_calibration(docs,pins)
  values,marker=fixture();docs,pins=documents(values,marker)
  authority=copy.deepcopy(values['publicAuthority']);authority['samples'][0]['population']='relabelled'
  docs['publicAuthority']=contract.canonical(authority);pins['publicAuthority']=contract.sha(docs['publicAuthority'])
  with self.assertRaisesRegex(ValueError,'lineage'):contract.prepare_native_calibration(docs,pins)


if __name__=='__main__':unittest.main()
