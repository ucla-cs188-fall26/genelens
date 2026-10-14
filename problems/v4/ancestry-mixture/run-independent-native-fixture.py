"""Source-only until separate LIVE GO: tiny declared two-sample BCF ABI fixture."""
import gzip,hashlib,importlib.util,io,json,os,pathlib,struct,subprocess,sys,time
HERE=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('independent',HERE/'independent-bcf-semantics.py');decoder=importlib.util.module_from_spec(spec);spec.loader.exec_module(decoder)
spec=importlib.util.spec_from_file_location('portable',HERE/'acquire-portable-bcftools.py');portable=importlib.util.module_from_spec(spec);spec.loader.exec_module(portable)
DESTINATION=pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-fixture-v2')
PRIOR_FIXTURE={'path':'D:/BioLens-Verification-Archive/ancestry-mixture-independent-fixture-v1/native-fixture-report.json','sha256':'e38e79a2e569a60d69d43da5282e4adf360781c24e24f8768086b7566c7a2807','nativeOutputPath':'D:/BioLens-Verification-Archive/ancestry-mixture-independent-fixture-v1/native-generated.bcf','nativeOutputSha256':'e4c6dcd8b28f2ef336c1c6c177175e5ca70e1d0eda31be576a6a2b4b7c66d823'}
VCF='''##fileformat=VCFv4.2
##source=EXPLICIT_SIMULATED_INDEPENDENT_DECODER_FIXTURE_NOT_PERSON_DNA
##contig=<ID=1,length=1000>
##FORMAT=<ID=GT,Number=1,Type=String,Description="Declared synthetic genotype">
##FORMAT=<ID=GP,Number=G,Type=Float,Description="Declared synthetic probabilities">
##FORMAT=<ID=PL,Number=G,Type=Integer,Description="Declared synthetic PL00/01/11">
##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Declared synthetic REF/ALT counts">
#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tdeclared-A\tdeclared-B
1\t101\tdeclared-1\tA\tC\t.\t.\t.\tGT:GP:PL:AD\t0|1:0.1,0.8,0.1:20,0,30:9,11\t./.:.,.,.:.,.,.:.,.
1\t102\tdeclared-2\tG\tT\t.\t.\t.\tGT:GP:PL:AD\t1/1:0,0,1:40,20,0:0,20\t0/0:1,0,0:0,20,40:20,0
1\t103\tdeclared-3\tC\tG\t.\t.\t.\tGT:PL:AD\t0/.:0,.,30:10,.\t1:0,5,10:10,20
1\t104\tdeclared-4\tT\tA\t.\t.\t.\tGT:GP:PL:AD\t0/1:0.2,0.2,0.2:-1,0,10:5,-1\t0/0:.,0.5,0.5:0,10,20:5,5
'''

def inflate_native_output(raw):
 if not isinstance(raw,bytes) or len(raw)>decoder.MAX_COMPRESSED:raise ValueError('Native fixture compressed byte cap')
 if raw[:2]==b'\x1f\x8b':
  if raw[:4]!=b'\x1f\x8b\x08\x04':raise ValueError('Expected BGZF native BCF output')
  with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:decoded=stream.read(decoder.MAX_RAW+1)
 else:decoded=raw # Support literal BCF2.2 framing fixtures; never alter magic/version.
 if len(decoded)>decoder.MAX_RAW or decoded[:5]!=b'BCF\x02\x02':raise ValueError('Native fixture unchanged BCF2.2 raw bound')
 return decoded

def split_uncompressed_bcf(raw):
 if len(raw)>decoder.MAX_RAW or len(raw)<9 or raw[:5]!=b'BCF\x02\x02':raise ValueError('Native fixture must remain BCF2.2')
 end=9+struct.unpack_from('<I',raw,5)[0];header=raw[:end];records=[];cursor=end
 while cursor<len(raw):
  if cursor+8>len(raw):raise ValueError('Truncated native fixture record')
  shared,individual=struct.unpack_from('<II',raw,cursor);finish=cursor+8+shared+individual
  if finish>len(raw):raise ValueError('Truncated native fixture frame')
  records.append(raw[cursor:finish]);cursor=finish
 decoder.validate_opaque_records(header,records)
 return header,records

def run():
 if DESTINATION.exists() or not DESTINATION.parent.is_dir():raise ValueError('Exact NEW fixture destination required; no overwrite/retry')
 with open(PRIOR_FIXTURE['path'],'rb') as stream:previous=stream.read(1_000_001)
 if len(previous)>1_000_000 or decoder.digest(previous)!=PRIOR_FIXTURE['sha256'] or portable.sha(pathlib.Path(PRIOR_FIXTURE['nativeOutputPath']))!=PRIOR_FIXTURE['nativeOutputSha256']:raise ValueError('Prior fixture failure evidence changed')
 previous=json.loads(previous)
 if previous.get('status')!='rejected' or previous.get('error')!="ValueError('Native fixture must remain BCF2.2')" or previous.get('conversion',{}).get('exitCode')!=0:raise ValueError('Unexpected prior fixture failure receipt')
 DESTINATION.mkdir();start=time.monotonic();deadline=start+60
 report={'schema':'biolens-independent-native-fixture/2','status':'rejected','priorFailureReceipt':PRIOR_FIXTURE,'scope':'Four explicitly simulated two-sample records; ABI/allocator/sentinel proof only, not SGDP/clinical/scientific calibration.','newHttpRequests':0,'deadlineSeconds':60,'outputByteCap':decoder.MAX_COMPRESSED,'sourceSha256':portable.sha(pathlib.Path(__file__)),'decoderSourceSha256':portable.sha(HERE/'independent-bcf-semantics.py')}
 try:
  input_path=DESTINATION/'declared-simulated.vcf'
  with open(input_path,'x',encoding='utf8',newline='\n') as stream:stream.write(VCF)
  report['vcfSha256']=portable.sha(input_path)
  binary=decoder.NativeDecoder.verify_runtime() # Verify ALL DLL dependencies BEFORE any executable or DLL load.
  exe=binary/'bcftools.exe';env=dict(os.environ);env['PATH']=str(exe.parent)+os.pathsep+env.get('PATH','')
  if portable.sha(exe)!='c5161e0d76db17a57ddbc6e06a2ddaa57eaf69c24c62e4fde6d1b6b0da228c95':raise ValueError('Native executable changed')
  output_path=DESTINATION/'native-generated.bcf'
  # -Ou uses BGZF with level0, not a bare file. Bound inflation, then retain exact bytes.
  code,output=portable.bounded_smoke([str(exe),'view','--no-version','-Ou','-o',str(output_path),str(input_path)],env,deadline)
  report['conversion']={'exitCode':code,**output}
  if code or not output_path.is_file() or output_path.stat().st_size>decoder.MAX_COMPRESSED:raise ValueError('Bounded native fixture conversion failed')
  native_bytes=output_path.read_bytes();raw=inflate_native_output(native_bytes);report['nativeOutput']={'bytes':len(native_bytes),'sha256':decoder.digest(native_bytes),'inflatedBytes':len(raw),'inflatedSha256':decoder.digest(raw),'headerRewritten':False};header,records=split_uncompressed_bcf(raw)
  if len(records)!=4:raise ValueError('Expected exactly four declared fixture records')
  compressed,receipt=decoder.reblock_opaque(header,records);path=DESTINATION/'unchanged-opaque.bcf'
  with open(path,'xb') as stream:stream.write(compressed)
  receipt['path']=str(path.resolve())
  with open(DESTINATION/'opaque-receipt.json','x') as stream:json.dump(receipt,stream,indent=2)
  with decoder.NativeDecoder() as native:
   report['requiredSymbolsBound']=True;rows=native.read_shard(path,receipt)
  if native.library is not None:raise AssertionError('Native context authority not reset')
  assert [row['identityColumns'][1:5] for row in rows]==[['101','declared-1','A','C'],['102','declared-2','G','T'],['103','declared-3','C','G'],['104','declared-4','T','A']]
  first=rows[0]['fields'];assert first['GT']['samples'][0]['nativeWords']==[2,5];assert first['GT']['samples'][0]['dosage']==1;assert first['GT']['samples'][1]['dosage'] is None
  assert first['GP']['samples'][0]['bits']==list(struct.unpack('<III',struct.pack('<fff',.1,.8,.1)));assert first['GP']['samples'][1]['mask']==[1,1,1]
  assert first['PL']['samples'][0]['values']==[20,0,30];assert first['AD']['samples'][0]['values']==[9,11]
  assert rows[1]['fields']['GT']['samples'][0]['dosage']==2;assert rows[1]['fields']['GT']['samples'][1]['dosage']==0
  third=rows[2]['fields'];assert third['GP']['status']=='record-absent';assert third['PL']['samples'][0]['mask']==[0,1,0];assert third['AD']['samples'][0]['mask']==[0,1];assert not third['GT']['samples'][1]['supportedDiploidBiallelic'];assert decoder.INT_END in third['GT']['samples'][1]['nativeWords']
  fourth=rows[3]['fields'];assert fourth['GP']['samples'][0]['mask']==[4,4,4];assert fourth['PL']['samples'][0]['mask'][0]==4;assert fourth['AD']['samples'][0]['mask'][1]==4;assert fourth['GP']['samples'][1]['mask']==[1,0,0]
  report.update({'status':'passed','samples':receipt['samples'],'records':4,'receipt':receipt,'nativeRows':rows,'parentEnvironmentChanged':False})
 except Exception as error:report['error']=repr(error)
 finally:
  report['elapsedSeconds']=time.monotonic()-start
  with open(DESTINATION/'native-fixture-report.json','x') as stream:json.dump(report,stream,indent=2,allow_nan=False)
 print(json.dumps({key:value for key,value in report.items() if key not in ('nativeRows','receipt')},indent=2))
 return 0 if report['status']=='passed' else 1
if __name__=='__main__':
 if sys.argv[1:]==['--child']:raise SystemExit(run())
 if sys.argv[1:]:raise ValueError('No arbitrary fixture options allowed')
 if DESTINATION.exists():raise ValueError('Exact NEW fixture destination required; no overwrite/retry')
 env=dict(os.environ)
 for name in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','NUMEXPR_NUM_THREADS','VECLIB_MAXIMUM_THREADS','BLIS_NUM_THREADS'):env[name]='1'
 try:result=subprocess.run([sys.executable,'-B',str(pathlib.Path(__file__).resolve()),'--child'],env=env,timeout=60)
 except subprocess.TimeoutExpired:
  report={'schema':'biolens-independent-native-fixture-timeout/1','status':'rejected-hard-60s-deadline','scope':'Synthetic native ABI fixture only; partial files preserved, no automatic retry.'}
  if DESTINATION.is_dir():
   with open(DESTINATION/'external-deadline-report.json','x') as stream:json.dump(report,stream,indent=2)
  print(json.dumps(report));raise
 raise SystemExit(result.returncode)
