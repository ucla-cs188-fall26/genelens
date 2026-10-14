"""Author-only bounded HTSlib semantic verifier. Importing never loads a DLL.

Opaque record selection is NOT independently verified by this helper. No network,
header rewriting, allele rewriting, calibration, model fit or user-DNA upload.
"""
import ctypes,gzip,hashlib,io,json,math,os,pathlib,re,struct,zlib

MAX_RECORDS=512;MAX_RAW=16*1024*1024;MAX_COMPRESSED=20*1024*1024
NATIVE_ROOT=pathlib.Path('D:/BioLens-Verification-Archive/portable-bcftools-1.24-v4')
SHARD_ROOTS=(pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-fixture-v3'),pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-semantic-pilot20-v1'),pathlib.Path('D:/BioLens-Verification-Archive/ancestry-mixture-independent-semantic-full23770-v1'))
REPORT_SHA='6cdda53963ac5ed88b51cc51239b3b5db0bdb14da7cc2324ad291ce2d61f6b52'
DLL_SHA='172e49a96b76642b398a4b0e012f086adba32c761b7ff9dec9272a88efcd08de'
INT_MISSING=-2147483648;INT_END=-2147483647
FLOAT_MISSING=0x7f800001;FLOAT_END=0x7f800002

def digest(value):return hashlib.sha256(value).hexdigest()

def header_samples(header):
 if not isinstance(header,bytes) or len(header)<10 or len(header)>1_000_000 or header[:5]!=b'BCF\x02\x02':raise ValueError('Unchanged BCF2.2 header required')
 length=struct.unpack_from('<I',header,5)[0]
 if length!=len(header)-9 or header[-1:]!=b'\0' or b'\0' in header[9:-1]:raise ValueError('Exact original BCF header length/NUL required')
 text=header[9:-1].decode('utf8','strict');lines=[line for line in text.splitlines() if line.startswith('#CHROM\t')]
 if len(lines)!=1:raise ValueError('One original sample header required')
 columns=lines[0].split('\t')
 if columns[:9]!=['#CHROM','POS','ID','REF','ALT','QUAL','FILTER','INFO','FORMAT']:raise ValueError('Unsupported original VCF columns')
 samples=columns[9:]
 if not samples or len(samples)>1000 or any(not item or len(item)>200 for item in samples) or len(set(samples))!=len(samples):raise ValueError('Exact unique sample identities required')
 return samples

def validate_opaque_records(header,records):
 samples=header_samples(header);total=len(header);result=[]
 for raw in records:
  if len(result)>=MAX_RECORDS or not isinstance(raw,bytes) or len(raw)<32:raise ValueError('Opaque record count/type bound')
  shared,individual=struct.unpack_from('<II',raw)
  if shared<24 or shared+individual+8!=len(raw) or len(raw)>2_000_000:raise ValueError('Opaque BCF record frame lengths')
  packed=struct.unpack_from('<I',raw,28)[0]
  if packed&0xffffff!=len(samples):raise ValueError('Opaque record sample count differs from original header')
  total+=len(raw)
  if total>MAX_RAW:raise ValueError('Opaque shard raw byte bound')
  result.append(raw)
 if not result:raise ValueError('At least one original opaque record required')
 return samples,result

def bgzf_block(data,level=6):
 if not isinstance(data,bytes) or len(data)>60000 or type(level)is not int or not 0<=level<=9:raise ValueError('BGZF block input cap')
 compressor=zlib.compressobj(level=level,wbits=-15);payload=compressor.compress(data)+compressor.flush()
 size=18+len(payload)+8
 if size>65536:raise ValueError('BGZF compressed block cap')
 header=b'\x1f\x8b\x08\x04'+b'\0'*4+b'\0\xff'+struct.pack('<H',6)+b'BC'+struct.pack('<HH',2,size-1)
 return header+payload+struct.pack('<II',zlib.crc32(data)&0xffffffff,len(data))

def reblock_opaque(header,records):
 samples,records=validate_opaque_records(header,records);raw=header+b''.join(records)
 output=b''.join(bgzf_block(raw[offset:offset+60000]) for offset in range(0,len(raw),60000))+bgzf_block(b'')
 if len(output)>MAX_COMPRESSED:raise ValueError('Opaque shard compressed byte bound')
 return output,{'schema':'biolens-opaque-bcf-shard/1','originalHeaderSha256':digest(header),'recordSha256':[digest(record) for record in records],'rawSha256':digest(raw),'bgzfSha256':digest(output),'samples':samples,'records':len(records),'scope':'Independent decoding of provided opaque records only; source cursor, absent-site census and selected record completeness NOT independently verified.'}

def validate_native_shard(path,receipt):
 if not isinstance(path,pathlib.Path) or not isinstance(receipt,dict) or receipt.get('schema')!='biolens-opaque-bcf-shard/1':raise ValueError('Exact opaque shard receipt required')
 resolved=path.resolve()
 if receipt.get('path')!=str(resolved) or not any(resolved.is_relative_to(root.resolve()) for root in SHARD_ROOTS) or not resolved.is_file() or resolved.stat().st_size>MAX_COMPRESSED:raise ValueError('Native shard exact allowed path/byte bound')
 with open(resolved,'rb') as stream:compressed=stream.read(MAX_COMPRESSED+1)
 if digest(compressed)!=receipt.get('bgzfSha256'):raise ValueError('Native shard compressed bytes changed')
 with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:raw=stream.read(MAX_RAW+1)
 if len(raw)>MAX_RAW or digest(raw)!=receipt.get('rawSha256') or len(raw)<9:raise ValueError('Native shard logical byte bound/hash')
 header_end=9+struct.unpack_from('<I',raw,5)[0];header=raw[:header_end];samples=header_samples(header);records=[];cursor=header_end
 while cursor<len(raw):
  if cursor+8>len(raw) or len(records)>=MAX_RECORDS:raise ValueError('Native shard frame/count bound')
  shared,individual=struct.unpack_from('<II',raw,cursor);end=cursor+8+shared+individual
  if end>len(raw):raise ValueError('Native shard truncated record')
  records.append(raw[cursor:end]);cursor=end
 validate_opaque_records(header,records)
 if receipt.get('samples')!=samples or receipt.get('records')!=len(records) or receipt.get('originalHeaderSha256')!=digest(header) or receipt.get('recordSha256')!=[digest(record) for record in records]:raise ValueError('Native shard header/record receipt mismatch')
 return samples,len(records)

def negative_field_status(count):
 if count==-1:return 'header-undefined'
 if count==-2:return 'type-mismatch'
 if count==-3:return 'record-absent'
 raise ValueError('Native FORMAT allocation/internal failure '+str(count))

def field_words(raw,kind,samples,width):
 """Normalize native int32/float32 buffers; never round GP through VCF text."""
 if kind not in ('GP','PL','AD') or type(samples)is not int or not 1<=samples<=1000 or type(width)is not int or not 1<=width<=100:raise ValueError('Native field dimensions')
 expected={'GP':3,'PL':3,'AD':2}[kind]
 if raw is None:return [{'values':[None]*expected,'bits':[None]*expected,'mask':[3]*expected} for _ in range(samples)]
 if not isinstance(raw,bytes) or len(raw)!=samples*width*4:raise ValueError('Native field returned-count/width mismatch')
 output=[]
 for sample in range(samples):
  words=list(struct.unpack_from('<'+'I'*width,raw,sample*width*4));values=[];bits=[];ended=False
  for word in words:
   end=FLOAT_END if kind=='GP' else INT_END&0xffffffff
   if word==end:ended=True;continue
   if ended:raise ValueError('Nonpadding value after native vector end')
   bits.append(word)
   if word==(FLOAT_MISSING if kind=='GP' else INT_MISSING&0xffffffff):values.append(None)
   else:values.append(struct.unpack('<f' if kind=='GP' else '<i',struct.pack('<I',word))[0])
  normalized=[None]*expected;normalized_bits=[None]*expected;mask=[2]*expected
  if len(values)>expected:mask=[4]*expected
  elif not values or all(value is None for value in values):mask=[1]*expected
  else:
   for index,value in enumerate(values):
    if value is None:mask[index]=1
    elif not math.isfinite(value) or value<0 or kind=='GP' and value>1:mask[index]=4
    else:normalized[index]=value;normalized_bits[index]=bits[index];mask[index]=0
   if kind=='GP' and all(value==0 for value in mask) and abs(sum(normalized)-1)>.001:mask=[4]*expected
  output.append({'values':normalized,'bits':normalized_bits,'mask':mask,'nativeWords':words})
 return output

def gt_words(raw,samples,width):
 if type(samples)is not int or not 1<=samples<=1000 or type(width)is not int or not 1<=width<=100 or not isinstance(raw,bytes) or len(raw)!=samples*width*4:raise ValueError('Native GT returned-count dimensions')
 output=[]
 for sample in range(samples):
  words=list(struct.unpack_from('<'+'i'*width,raw,sample*width*4));values=[];ended=False
  for word in words:
   if word==INT_END:ended=True;continue
   if ended:raise ValueError('Nonpadding GT value after vector end')
   values.append(word)
  alleles=[None if value in (0,1,INT_MISSING) else (value>>1)-1 if value in (2,3,4,5) else 'unsupported' for value in values]
  supported=len(alleles)==2 and 'unsupported' not in alleles
  output.append({'nativeWords':words,'alleles':alleles,'phasedBits':[value&1 for value in values],'dosage':sum(alleles) if supported and None not in alleles else None,'supportedDiploidBiallelic':supported})
 return output

def compare_original_native_gt(original,native,source_vcf_version):
 """Classify documented HTSlib <VCF4.4 first-phase changes, never rewrite data."""
 result={'originalWords':original,'nativeWords':native,'sourceVcfVersion':source_vcf_version,'status':'mismatch','byteIdentity':False,'normalization':None}
 if not isinstance(original,list) or not isinstance(native,list) or not original or len(original)!=len(native) or len(original)>100 or any(type(word)is not int or not -2147483648<=word<=2147483647 for word in original+native):return result
 if original==native:result.update({'status':'exact','byteIdentity':True});return result
 if not isinstance(source_vcf_version,str) or not re.fullmatch(r'VCFv4\.[0-3]',source_vcf_version):return result
 # Known GT allele words only; sentinel/unsupported leading alleles cannot be
 # waved through because normalization could change missing/padding semantics.
 if original[0] not in (0,1,2,3,4,5):return result
 expected=list(original)
 if len(original)==1:
  if original[0]!=0:expected[0]|=1
 else:
  if any(word not in (0,1,2,3,4,5,INT_END) for word in original[1:]):return result
  expected[0]|=int(all(word&1 for word in original[1:]))
 if expected==native:
  result.update({'status':'documented-first-phase-normalization','normalization':'HTSlib1.24 updatephasing for source VCF<4.4; original bytes preserved'})
 return result

class KString(ctypes.Structure):
 # Official htslib/kstring.h1.24: size_t l,m; char *s. Never model bcf1_t layout.
 _fields_=[('l',ctypes.c_size_t),('m',ctypes.c_size_t),('s',ctypes.c_void_p)]

class NativeDecoder:
 """Explicit-use only. ABI/export verification still requires separate native-fixture GO."""
 def __init__(self):self.library=None;self.dll_directory=None
 @staticmethod
 def verify_runtime():
  report_path=NATIVE_ROOT/'acquisition-report.json'
  with open(report_path,'rb') as stream:raw=stream.read(8_000_001)
  if len(raw)>8_000_000 or digest(raw)!=REPORT_SHA:raise ValueError('Pinned native acquisition report mismatch')
  report=json.loads(raw)
  if report.get('status')!='acquired-smoke-passed' or report.get('smoke',{}).get('exitCode')!=0:raise ValueError('Native version smoke unavailable')
  binary=NATIVE_ROOT/'runtime'/'mingw64'/'bin';expected={}
  for package in report['packages']:
   for record in package['files']:
    name=record['path']
    if name.startswith('mingw64/bin/') and name.lower().endswith('.dll'):expected[pathlib.PurePosixPath(name).name.casefold()]=record['sha256']
  actual={path.name.casefold():path for path in binary.glob('*.dll')}
  if set(actual)!=set(expected):raise ValueError('Native DLL directory has missing or unpinned modules')
  for name,path in actual.items():
   with open(path,'rb') as stream:
    checksum=hashlib.file_digest(stream,'sha256').hexdigest()
   if checksum!=expected[name]:raise ValueError('Native DLL changed')
  if expected.get('hts-3.dll')!=DLL_SHA:raise ValueError('Pinned HTSlib module identity mismatch')
  return binary
 def __enter__(self):
  binary=self.verify_runtime()
  self.dll_directory=os.add_dll_directory(str(binary))
  try:
   self.library=ctypes.CDLL(str(binary/'hts-3.dll'),winmode=0x100|0x1000)
   signatures={'hts_version':(ctypes.c_char_p,[]),'hts_open':(ctypes.c_void_p,[ctypes.c_char_p,ctypes.c_char_p]),'hts_close':(ctypes.c_int,[ctypes.c_void_p]),'hts_free':(None,[ctypes.c_void_p]),'bcf_hdr_read':(ctypes.c_void_p,[ctypes.c_void_p]),'bcf_hdr_destroy':(None,[ctypes.c_void_p]),'bcf_hdr_format':(ctypes.c_int,[ctypes.c_void_p,ctypes.c_int,ctypes.POINTER(KString)]),'bcf_init':(ctypes.c_void_p,[]),'bcf_destroy':(None,[ctypes.c_void_p]),'bcf_read':(ctypes.c_int,[ctypes.c_void_p,ctypes.c_void_p,ctypes.c_void_p]),'vcf_format':(ctypes.c_int,[ctypes.c_void_p,ctypes.c_void_p,ctypes.POINTER(KString)]),'bcf_get_format_values':(ctypes.c_int,[ctypes.c_void_p,ctypes.c_void_p,ctypes.c_char_p,ctypes.POINTER(ctypes.c_void_p),ctypes.POINTER(ctypes.c_int),ctypes.c_int])}
   for name,(result,args) in signatures.items():
    function=getattr(self.library,name);function.restype=result;function.argtypes=args
   if self.library.hts_version()!=b'1.24':raise ValueError('Exact HTSlib runtime version required')
   return self
  except Exception:self.dll_directory.close();self.dll_directory=None;self.library=None;raise
 def __exit__(self,*_args):
  if self.dll_directory:self.dll_directory.close();self.dll_directory=None
  self.library=None
 def text(self,function,*args):
  value=KString()
  try:
   if function(*args,ctypes.byref(value))<0 or value.l>1_000_000:raise ValueError('Native rendered identity/header bound')
   return ctypes.string_at(value.s,value.l).decode('utf8','strict')
  finally:
   if value.s:self.library.hts_free(value.s)
 def read_shard(self,path,receipt):
  if self.library is None:raise ValueError('Explicit native decoder context required')
  expected_samples,expected_records=validate_native_shard(path,receipt)
  if not isinstance(expected_samples,list) or not expected_samples or len(expected_samples)>1000 or any(not isinstance(sample,str) or not sample or len(sample)>200 for sample in expected_samples) or len(set(expected_samples))!=len(expected_samples):raise ValueError('Exact ordered sample identities required')
  if not isinstance(path,pathlib.Path) or not path.is_file() or path.stat().st_size>MAX_COMPRESSED or type(expected_records)is not int or not 1<=expected_records<=MAX_RECORDS:raise ValueError('Native shard input bound')
  lib=self.library;handle=lib.hts_open(os.fsencode(path),b'rb');header=None;record=None;output=[]
  if not handle:raise ValueError('Native BCF open failed')
  try:
   header=lib.bcf_hdr_read(handle)
   if not header:raise ValueError('Native BCF2.2 header rejected')
   text=self.text(lib.bcf_hdr_format,header,0);sample_lines=[line for line in text.splitlines() if line.startswith('#CHROM\t')]
   if len(sample_lines)!=1 or sample_lines[0].split('\t')[9:]!=expected_samples:raise ValueError('Native sample identity/order mismatch')
   record=lib.bcf_init()
   if not record:raise ValueError('Native record allocation failed')
   while True:
    code=lib.bcf_read(handle,header,record)
    if code==-1:break
    if code<0 or len(output)>=expected_records:raise ValueError('Native record framing/count failure')
    identity=self.text(lib.vcf_format,header,record).split('\t')[:8];fields={}
    for tag in ('GT','GP','PL','AD'):
     pointer=ctypes.c_void_p();capacity=ctypes.c_int()
     try:
      count=lib.bcf_get_format_values(header,record,tag.encode(),ctypes.byref(pointer),ctypes.byref(capacity),2 if tag=='GP' else 1)
      if count<0:fields[tag]={'status':negative_field_status(count),'nativeReturn':count};continue
      if not pointer.value or not count or count%len(expected_samples) or count>len(expected_samples)*100 or capacity.value<count:raise ValueError('Native FORMAT returned-value dimensions/null pointer')
      raw=ctypes.string_at(pointer,count*4);width=count//len(expected_samples)
      fields[tag]={'status':'returned','count':count,'width':width,'rawSha256':digest(raw),'samples':gt_words(raw,len(expected_samples),width) if tag=='GT' else field_words(raw,tag,len(expected_samples),width)}
     finally:
      if pointer.value:lib.hts_free(pointer)
    output.append({'identityColumns':identity,'fields':fields})
   if len(output)!=expected_records:raise ValueError('Native record count differs from supplied opaque records')
   return output
  finally:
   if record:lib.bcf_destroy(record)
   if header:lib.bcf_hdr_destroy(header)
   lib.hts_close(handle)
