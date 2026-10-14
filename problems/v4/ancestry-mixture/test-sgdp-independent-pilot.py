import hashlib,importlib.util,json,pathlib,struct,tempfile,unittest,zlib
spec=importlib.util.spec_from_file_location('pilot',pathlib.Path(__file__).with_name('sgdp-independent-pilot.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def typed_text(text):
 raw=text.encode();return bytes([(len(raw)<<4)|7])+raw
def opaque(position,ref='A',alt='C',sample_count=2):
 shared=struct.pack('<iiiIHHI',0,position-1,1,0,0,2,sample_count)+typed_text('test')+typed_text(ref)+typed_text(alt)+bytes([0])
 return struct.pack('<II',len(shared),0)+shared
class PilotPureFixtures(unittest.TestCase):
 def test_exact20_no_replacement_reorder_or_missing(self):
  sites=[f'1:{i+1}:A:C' for i in range(23456)]+[f'21:{i+1}:A:C' for i in range(314)];rows=[23456+(i*313+9)//19 for i in range(20)]
  plan={'schema':'biolens-sgdp-predeclared-overlap-plan/1','targets':[{'originalRow':row,'marker':sites[row]} for row in rows]};self.assertEqual([item['row'] for item in m.exact_pilot_targets(plan,sites)],rows)
  for change in ('replacement','order','missing'):
   bad=json.loads(json.dumps(plan))
   if change=='replacement':bad['targets'][1]={'originalRow':23457,'marker':sites[23457]}
   if change=='order':bad['targets'].reverse()
   if change=='missing':bad['targets'].pop()
   with self.assertRaises(ValueError):m.exact_pilot_targets(bad,sites)
 def test_real_source_receipt_hash_overlap_gap_and_owner(self):
  with tempfile.TemporaryDirectory() as temp:
   root=pathlib.Path(temp)
   def receipt(start,raw):
    name=f'chunk-{start}.bin';(root/name).write_bytes(raw);return {'key':f'21:{start}:{start+len(raw)-1}','file':name,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'url':'https://sharehost.hms.harvard.edu/genetics/reich_lab/sgdp/phased_data2021/chr.sgdp.pub.21.bcf','etag':'"declared-fixture"'}
   a,b=receipt(0,b'abcdef'),receipt(4,b'efgh');source=m.RangeSource([a,b],roots=(root,));self.assertEqual(source.read('21',0,7),b'abcdefgh');self.assertEqual(source.covered_end('21',0,20),7)
   gap=receipt(9,b'ij')
   with self.assertRaisesRegex(ValueError,'gap'):m.RangeSource([a,gap],roots=(root,)).read('21',0,10)
   bad=receipt(4,b'ZZgh')
   with self.assertRaisesRegex(ValueError,'overlapping'):m.RangeSource([a,bad],roots=(root,)).read('21',0,7)
   with self.assertRaisesRegex(ValueError,'escaped'):m.RangeSource([{**a,'file':'../outside'}],roots=(root,))
   (root/a['file']).write_bytes(b'changed')
   with self.assertRaisesRegex(ValueError,'hash'):m.RangeSource([a],roots=(root,)).read('21',0,5)
 def test_actual_bgzf_opaque_selection_wrongallele_absent_duplicates_crc(self):
  targets=[{'row':0,'marker':'21:10:A:C'},{'row':1,'marker':'21:20:A:C'},{'row':2,'marker':'21:25:A:C'}]
  raw=opaque(10)+opaque(20,'G','T')+opaque(30);bgzf=m.native.bgzf_block(raw)+m.native.bgzf_block(b'')
  records,outcomes=m.select_opaque([bgzf[:11],bgzf[11:]],0,'21',targets,sample_count=2);self.assertEqual([item['row'] for item in records],[0]);self.assertEqual(records[0]['raw'],opaque(10));self.assertEqual([item['status'] for item in outcomes],['selected','allele-mismatch','absent-by-dependent-cursor'])
  with self.assertRaisesRegex(ValueError,'Duplicate'):m.select_opaque([m.native.bgzf_block(opaque(10)*2)],0,'21',targets,sample_count=2)
  corrupt=bytearray(bgzf);corrupt[-36]^=1
  with self.assertRaises((ValueError,zlib.error)):m.select_opaque([bytes(corrupt)],0,'21',targets,sample_count=2)
  for bad in ([{'row':True,'marker':'21:10:A:C'}],[{'row':1,'marker':'1:10:A:C'}],[{'row':1,'marker':'21:10:A:C'},{'row':2,'marker':'21:10:A:G'}]):
   with self.assertRaises(ValueError):m.select_opaque([],0,'21',bad,sample_count=2)
 def test_non_gt_vectors_are_skipped_as_bytes_not_flattened_across_samples(self):
  text=b'##fileformat=VCFv4.2\n##FORMAT=<ID=GT,Number=1,Type=String,IDX=1>\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ta\tb\n\0';header=b'BCF\x02\x02'+struct.pack('<I',len(text))+text
  shared=struct.pack('<iiiIHHI',0,99,1,0,0,2,(2<<24)|2)
  # GPsample0 ENDs before later legitimate GPsample1 values. Flattened values()
  # would wrongly reject this; opaque byte skip must preserve the GT offset.
  gp=bytes([0x11,2,0x35])+struct.pack('<IIIIII',struct.unpack('<I',struct.pack('<f',.1))[0],m.native.FLOAT_END,m.native.FLOAT_END,*struct.unpack('<III',struct.pack('<fff',.2,.3,.5)))
  gt=bytes([0x11,1,0x21])+struct.pack('<bbbb',2,5,0,0)
  words,version=m.original_gt_words(header,shared,gp+gt,2);self.assertEqual(words,[[2,5],[0,0]]);self.assertEqual(version,'VCFv4.2')
 def test_exact_interval_receipts_retain_virtual_skip_and_physical_used_proof(self):
  begin=(100<<16)|42;end=(200<<16)|7;receipt=m.interval_receipt(0,'21',begin,end,100,230,[22844,22860],{'21:100:230'})
  self.assertEqual(receipt['firstFrameSkip'],42);self.assertEqual(receipt['virtualEnd'],end);self.assertEqual(receipt['physicalEndInclusive'],230);self.assertEqual(receipt['affectedTargetRows'],[22844,22860]);self.assertEqual(receipt['usedReceiptKeys'],['21:100:230']);self.assertIn('NOT independent',receipt['framingScope'])
  for args in [(0,'21',begin,end,99,230,[22844],{'21:100:230'}),(0,'21',begin,end,100,199,[22844],{'21:100:230'}),(0,'21',begin,end,100,230,[True],{'21:100:230'}),(0,'21',begin,end,100,230,[22844],{'1:100:230'})]:
   with self.assertRaises(ValueError):m.interval_receipt(*args)
 def test_field_comparison_exactbits_integer_and_masks_never_coerce(self):
  decoded={'status':'returned','samples':m.native.field_words(struct.pack('<fff',.1,.8,.1),'GP',1,3)};values=[decoded['samples'][0]['values']];masks=[[0,0,0]]
  counts,_=m.field_discrepancies('GP',decoded,values,masks,1);self.assertEqual(counts,{'comparedCells':3})
  counts,_=m.field_discrepancies('GP',decoded,[[.1,.7,.2]],masks,1);self.assertEqual(counts['float32-bits'],2)
  counts,_=m.field_discrepancies('GP',decoded,values,[[1,0,0]],1);self.assertEqual(counts['mask'],1)
  with self.assertRaisesRegex(ValueError,'unsupported'):m.field_discrepancies('GP',{'status':'type-mismatch'},values,masks,1)
  with self.assertRaisesRegex(ValueError,'integer mask'):m.field_discrepancies('GP',decoded,values,[[False,0,0]],1)
  pl={'status':'returned','samples':m.native.field_words(struct.pack('<iii',1,2,3),'PL',1,3)}
  with self.assertRaisesRegex(ValueError,'PL/AD integer'):m.field_discrepancies('PL',pl,[[1.1,2,3]],[[0,0,0]],1)
 def test_pilot_cannot_claim_full_and_full_requires_exact_all278_cells(self):
  targets=[{'row':i,'marker':f'21:{i+1}:A:C'} for i in range(20)];outcomes=[{**item,'status':'selected'} for item in targets]
  comparisons=[{'row':item['row'],'marker':item['marker'],'GTcomparison':{'exactCount':278,'documentedFirstPhaseNormalizationCount':0,'mismatchCount':0,'dosageMismatchCount':0},'fields':{field:{'counts':{'comparedCells':278*width}} for field,width in (('GP',3),('PL',3),('AD',2))}} for item in targets]
  samples=[f'explicit-fixture-{i}' for i in range(278)];pins={'derivedArraySha256':{},'markerOrderSha256':'declared-fixture','publicAuthoritySha256':'declared-fixture'}
  report=m.semantic_report('pilot20',targets,outcomes,comparisons,samples,pins);self.assertEqual(report['status'],'passed');self.assertFalse(report['completeIndependentSemanticComparison']);self.assertFalse(report['independentRecordSelection']);self.assertFalse(report['independentAbsenceCensus'])
  with self.assertRaisesRegex(ValueError,'Every selected'):m.semantic_report('pilot20',targets,outcomes,comparisons[:-1],samples,pins)
  bad=json.loads(json.dumps(comparisons));bad[0]['fields']['PL']['counts']['comparedCells']=3
  with self.assertRaisesRegex(ValueError,'accounting'):m.semantic_report('pilot20',targets,outcomes,bad,samples,pins)
  bad=json.loads(json.dumps(comparisons));bad[0]['fields']['AD']['counts']['integer-value']=1
  self.assertEqual(m.semantic_report('pilot20',targets,outcomes,bad,samples,pins)['status'],'rejected')
  wrong=json.loads(json.dumps(outcomes));wrong[0]['status']='allele-mismatch';self.assertEqual(m.semantic_report('pilot20',targets,wrong,comparisons[1:],samples,pins)['status'],'rejected')
  for field,value in [('marker','21:999:A:C'),('row',True)]:
   wrong=json.loads(json.dumps(outcomes));wrong[0][field]=value
   with self.assertRaises(ValueError):m.semantic_report('pilot20',targets,wrong,comparisons,samples,pins)
  for kind in ('negative','boolean','float','unknown-key','cancel-negative'):
   bad=json.loads(json.dumps(comparisons))
   if kind=='unknown-key':bad[0]['GTcomparison']['extra']=0
   elif kind=='cancel-negative':bad[0]['fields']['PL']['counts'].update({'mask':1,'integer-value':-1})
   else:bad[0]['GTcomparison']['dosageMismatchCount']={'negative':-1,'boolean':False,'float':0.0}[kind]
   with self.subTest(kind=kind),self.assertRaises(ValueError):m.semantic_report('pilot20',targets,outcomes,bad,samples,pins)
 def test_prelaunch_metadata_failure_is_retained_without_decode_or_overwrite(self):
  with tempfile.TemporaryDirectory() as temp:
   root=pathlib.Path(temp);old_dest,old_pre=m.DESTINATION,m.PRELAUNCH_ROOT;m.DESTINATION=root/'uncreated-science';m.PRELAUNCH_ROOT=root/'rejection'
   try:
    self.assertEqual(m.run_pilot(root/'wrong-unreviewed-pins.json'),1);path=m.PRELAUNCH_ROOT/'prelaunch-rejection.json';original=path.read_bytes();report=json.loads(original);self.assertEqual(report['status'],'rejected');self.assertFalse(report['scientificDecodeStarted']);self.assertFalse(m.DESTINATION.exists());self.assertEqual(report['newHttpRequests'],0)
    with self.assertRaisesRegex(ValueError,'never overwrite'):m.run_pilot(root/'wrong-unreviewed-pins.json')
    self.assertEqual(path.read_bytes(),original)
   finally:m.DESTINATION,m.PRELAUNCH_ROOT=old_dest,old_pre
if __name__=='__main__':unittest.main()
