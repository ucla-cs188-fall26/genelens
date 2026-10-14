import gzip,importlib.util,json,pathlib,struct,tempfile,unittest
spec=importlib.util.spec_from_file_location('independent',pathlib.Path(__file__).with_name('independent-bcf-semantics.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def header(samples=('declared-A','declared-B')):
 text=('##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t'+'\t'.join(samples)+'\n').encode()+b'\0'
 return b'BCF\x02\x02'+struct.pack('<I',len(text))+text
def opaque(samples=2,payload=b'explicit opaque fixture'):
 shared=struct.pack('<iiiIHHI',0,99,1,0,0,2,samples)
 return struct.pack('<II',len(shared),len(payload))+shared+payload
class IndependentPureFixtures(unittest.TestCase):
 def test_opaque_bytes_and_header_survive_bgzf_exactly(self):
  h=header();records=[opaque(payload=b'x'*70000),opaque(payload=b'y'*10)];compressed,report=m.reblock_opaque(h,records)
  self.assertEqual(gzip.decompress(compressed),h+b''.join(records));self.assertEqual(report['recordSha256'],[m.digest(record) for record in records]);self.assertEqual(report['samples'],['declared-A','declared-B']);self.assertIn('NOT independently verified',report['scope'])
 def test_header_version_count_length_identity_and_record_caps(self):
  for h in (header().replace(b'BCF\x02\x02',b'BCF\x02\x01',1),header()[:-1],header(('duplicate','duplicate'))):
   with self.assertRaises(ValueError):m.reblock_opaque(h,[opaque()])
  for records in ([opaque(samples=1)],[opaque()[:-1]],[opaque()]*513,[]):
   with self.assertRaises(ValueError):m.reblock_opaque(header(),records)
 def test_exact_float_bits_missing_padding_invalid_probabilities(self):
  raw=struct.pack('<III',m.FLOAT_MISSING,m.FLOAT_END,m.FLOAT_END);row=m.field_words(raw,'GP',1,3)[0];self.assertEqual(row['mask'],[1,1,1]);self.assertEqual(row['nativeWords'],[m.FLOAT_MISSING,m.FLOAT_END,m.FLOAT_END])
  raw=struct.pack('<fff',.1,.2,.7);row=m.field_words(raw,'GP',1,3)[0];self.assertEqual(row['mask'],[0,0,0]);self.assertEqual(row['bits'],list(struct.unpack('<III',raw)))
  for values in ((.1,.2,.3),(float('nan'),0,1),(-.1,.1,1)):
   self.assertIn(4,m.field_words(struct.pack('<fff',*values),'GP',1,3)[0]['mask'])
  with self.assertRaises(ValueError):m.field_words(struct.pack('<III',m.FLOAT_END,0,0),'GP',1,3)
  self.assertEqual(m.field_words(None,'GP',1,3)[0]['mask'],[3,3,3])
 def test_pl_ad_order_and_gt_phase_missing_shape(self):
  self.assertEqual(m.field_words(struct.pack('<iii',10,0,20),'PL',1,3)[0]['values'],[10,0,20]);self.assertEqual(m.field_words(struct.pack('<ii',7,11),'AD',1,2)[0]['values'],[7,11])
  row=m.gt_words(struct.pack('<ii',2,5),1,2)[0];self.assertEqual(row['dosage'],1);self.assertEqual(row['phasedBits'],[0,1]);self.assertEqual(row['nativeWords'],[2,5])
  row=m.gt_words(struct.pack('<ii',3,5),1,2)[0];self.assertEqual(row['dosage'],1);self.assertEqual(row['phasedBits'],[1,1]);self.assertEqual(row['nativeWords'],[3,5])
  self.assertIsNone(m.gt_words(struct.pack('<ii',0,4),1,2)[0]['dosage']);self.assertFalse(m.gt_words(struct.pack('<ii',2,m.INT_END),1,2)[0]['supportedDiploidBiallelic']);self.assertFalse(m.gt_words(struct.pack('<ii',2,6),1,2)[0]['supportedDiploidBiallelic'])
 def test_import_never_loads_native_library(self):self.assertIsNone(m.NativeDecoder().library)
 def test_native_failure_codes_never_become_absence(self):
  self.assertEqual([m.negative_field_status(code) for code in (-1,-2,-3)],['header-undefined','type-mismatch','record-absent'])
  for code in (-4,-5,-100):
   with self.assertRaisesRegex(ValueError,'failure'):m.negative_field_status(code)
 def test_context_exit_resets_authority_without_loading_dll(self):
  decoder=m.NativeDecoder();decoder.library=object();decoder.__exit__();self.assertIsNone(decoder.library)
  with self.assertRaisesRegex(ValueError,'Explicit native'):decoder.read_shard(pathlib.Path('not-opened'),{})
 def test_receipt_exact_path_literal_record_header_and_limits(self):
  with tempfile.TemporaryDirectory() as temp:
   root=pathlib.Path(temp);path=root/'fixture.bcf';data,receipt=m.reblock_opaque(header(),[opaque()]);receipt['path']=str(path.resolve());path.write_bytes(data);original=m.SHARD_ROOTS;m.SHARD_ROOTS=(root,)
   try:
    self.assertEqual(m.validate_native_shard(path,receipt),(['declared-A','declared-B'],1))
    for field,value in [('path',str(root/'other')),('bgzfSha256','0'*64),('recordSha256',['0'*64]),('samples',['declared-B','declared-A']),('records',2),('originalHeaderSha256','0'*64)]:
     bad={**receipt,field:value}
     with self.subTest(field=field),self.assertRaises(ValueError):m.validate_native_shard(path,bad)
    m.SHARD_ROOTS=()
    with self.assertRaisesRegex(ValueError,'allowed path'):m.validate_native_shard(path,receipt)
   finally:m.SHARD_ROOTS=original
 def test_native_level0_bgzf_and_plain_fixture_inflate_without_rewriting(self):
  spec=importlib.util.spec_from_file_location('fixture_runner',pathlib.Path(__file__).with_name('run-independent-native-fixture.py'));runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
  raw=header()+opaque();bgzf=m.bgzf_block(raw,level=0)+m.bgzf_block(b'',level=0)
  self.assertEqual(runner.inflate_native_output(bgzf),raw);self.assertEqual(runner.inflate_native_output(raw),raw);self.assertEqual(runner.split_uncompressed_bcf(raw),(header(),[opaque()]))
  for bad in (bgzf[:-9],b'BCF\x02\x01'+raw[5:],gzip.compress(b'not BCF')):
   with self.assertRaises((ValueError,EOFError)):runner.inflate_native_output(bad)
  oversized=m.bgzf_block(b'x'*60000,level=0)*(m.MAX_RAW//60000+1)
  with self.assertRaisesRegex(ValueError,'bound'):runner.inflate_native_output(oversized)
 def test_original_words_preserved_and_known_native_phase_normalization_is_not_byte_identity(self):
  for original,native in [([2,5],[3,5]),([0,5],[1,5]),([4],[5]),([4,m.INT_END],[5,m.INT_END])]:
   before=list(original);after=list(native);result=m.compare_original_native_gt(original,native,'VCFv4.2');self.assertEqual(result['status'],'documented-first-phase-normalization');self.assertFalse(result['byteIdentity']);self.assertEqual(original,before);self.assertEqual(native,after)
  self.assertEqual(m.compare_original_native_gt([2,5],[2,5],'VCFv4.2')['status'],'exact')
  for original,native,version in [([2,5],[3,4],'VCFv4.2'),([2,5],[5,5],'VCFv4.2'),([0,5],[3,5],'VCFv4.2'),([2,5],[3,5],'VCFv4.4'),([2,5],[3,5],None),([m.INT_MISSING,5],[m.INT_END,5],'VCFv4.2')]:
   self.assertEqual(m.compare_original_native_gt(original,native,version)['status'],'mismatch')
if __name__=='__main__':unittest.main()
