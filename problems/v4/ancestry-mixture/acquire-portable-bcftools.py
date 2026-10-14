"""Pinned portable acquisition. Never install packages or open genotype data."""
import argparse,hashlib,http.client,io,json,os,pathlib,queue,re,shutil,subprocess,tarfile,threading,time,urllib.parse,urllib.request

DESTINATION=pathlib.Path('D:/BioLens-Verification-Archive/portable-bcftools-1.24-v3')
PREFIX='https://repo.msys2.org/mingw/mingw64/mingw-w64-x86_64-'
LIMITS={'compressedBytes':100_000_000,'extractedBytes':400_000_000,'httpRequests':50,'seconds':900}
PRIOR_RECEIPTS=[{'kind':'acquisition','path':'D:/BioLens-Verification-Archive/portable-bcftools-1.24-v1/acquisition-report.json','sha256':'44d3b1d5905d6e293b155da7b5eb32c7996e7e4e1ba9a666cb4d814947635acf'},{'kind':'metadata-only','path':'D:/BioLens-Verification-Archive/portable-bcftools-1.24-v1/redirect-metadata-only.json','sha256':'8d437aae17dc99a591408325299cf9d04740c51acbbc3d1ea6be1875a8418065'}]
PRIOR_RECEIPTS.append({'kind':'acquisition-v2','path':'D:/BioLens-Verification-Archive/portable-bcftools-1.24-v2/acquisition-report.json','sha256':'0317cf95c3a1b47de3cc46805c9060a6f7c118cb3464bdeba867731612a445d3'})
CACHED_PACKAGE={'name':'bcftools','version':'1.24-1','path':'D:/BioLens-Verification-Archive/portable-bcftools-1.24-v2/packages/bcftools-1.24-1.pkg.tar.zst','bytes':1698751,'sha256':'030eada2a6e7fd519d224649331ce9090ee6ea596c52c8111747122f719b4166'}

def sha(path):
 digest=hashlib.sha256()
 with open(path,'rb') as stream:
  for chunk in iter(lambda:stream.read(65536),b''):digest.update(chunk)
 return digest.hexdigest()

def safe_target(root,name):
 if not isinstance(name,str) or not name or '\\' in name or ':' in name or name.startswith('/') or '\x00' in name:raise ValueError('Unsafe archive path')
 parts=name.rstrip('/').split('/')
 if any(part in ('','..','.') or part.rstrip(' .')!=part or part.split('.')[0].upper() in {'CON','PRN','AUX','NUL',*(f'COM{i}' for i in range(1,10)),*(f'LPT{i}' for i in range(1,10))} for part in parts):raise ValueError('Unsafe archive component')
 target=root.joinpath(*parts)
 if not target.resolve().is_relative_to(root.resolve()):raise ValueError('Archive target escaped isolated root')
 return target

def validate_member(member,root):
 target=safe_target(root,member.name)
 if not(member.isfile() or member.isdir()) or member.size<0:raise ValueError('Archive links/devices/unknown types are forbidden')
 return target

def validate_plan(plan):
 if plan.get('schema')!='biolens-portable-bcftools-acquisition-plan/3' or plan.get('limits')!=LIMITS or plan.get('urlPrefix')!=PREFIX or plan.get('urlSuffix')!='-any.pkg.tar.zst' or plan.get('priorReceipts')!=PRIOR_RECEIPTS or plan.get('cachedPackage')!=CACHED_PACKAGE or plan.get('originAuthority')!='https://www.msys2.org/docs/mirrors/':raise ValueError('Unsupported acquisition plan')
 rows=plan.get('packages');names=set()
 if not isinstance(rows,list) or len(rows)!=34:raise ValueError('Expected pinned complete 34-package closure')
 for row in rows:
  if not isinstance(row,list) or len(row)!=6:raise ValueError('Malformed package row')
  name,version,digest,compressed,extracted,deps=row
  if not isinstance(name,str) or not re.fullmatch(r'[a-z0-9+_-]+',name) or name in names or not isinstance(version,str) or not re.fullmatch(r'[A-Za-z0-9.+_-]+',version) or not isinstance(digest,str) or not re.fullmatch('[a-f0-9]{64}',digest):raise ValueError('Invalid pinned package identity')
  if not isinstance(deps,list) or not all(isinstance(d,str) for d in deps) or len(set(deps))!=len(deps):raise ValueError('Invalid package dependencies')
  names.add(name)
 if any(dep not in names for row in rows for dep in row[5]):raise ValueError('Incomplete dependency closure')
 for name in ('bcftools','htslib'):
  if next(row for row in rows if row[0]==name)[1]!='1.24-1':raise ValueError('Unexpected decoder version')
 return rows

def verify_prior_receipts(receipts,read=None):
 result={'requests':0,'compressedBytes':0,'extractedBytes':0,'receiptEvidence':[]}
 if len(receipts)!=3 or [item['kind'] for item in receipts]!=['acquisition','metadata-only','acquisition-v2']:raise ValueError('All three prior receipts required')
 for item in receipts:
  if read is None:
   with open(item['path'],'rb') as stream:raw=stream.read(1_000_001)
  else:raw=read(item['path'])
  if len(raw)>1_000_000 or hashlib.sha256(raw).hexdigest()!=item['sha256']:raise ValueError('Prior receipt SHA256 mismatch')
  value=json.loads(raw)
  if item['kind']=='acquisition':
   if value.get('schema')!='biolens-portable-bcftools-acquisition/1' or value.get('status')!='rejected' or value.get('requests')!=1 or value.get('compressedBytes')!=0 or value.get('extractedBytes')!=0 or value.get('error')!='Package redirects forbidden; no automatic fallback':raise ValueError('Unexpected prior acquisition receipt')
  elif item['kind']=='metadata-only':
   if value.get('cumulativeRequestsIncludingFailedAcquire')!=2 or value.get('compressedBytes')!=0 or value.get('extractedBytes')!=0 or value.get('status')!=302:raise ValueError('Unexpected prior metadata receipt')
  else:
   if value.get('schema')!='biolens-portable-bcftools-acquisition/2' or value.get('status')!='rejected' or value.get('requests')!=3 or value.get('currentAttemptRequests')!=1 or value.get('compressedBytes')!=CACHED_PACKAGE['bytes'] or value.get('extractedBytes')!=0 or value.get('error')!="'NoneType' object has no attribute 'raw'":raise ValueError('Unexpected prior v2 receipt')
   packages=value.get('packages',[])
   if len(packages)!=1 or packages[0].get('name')!='bcftools' or packages[0].get('version')!='1.24-1' or packages[0].get('bytes')!=CACHED_PACKAGE['bytes'] or packages[0].get('sha256Expected')!=CACHED_PACKAGE['sha256'] or packages[0].get('headers',{}).get('Content-Length')!=str(CACHED_PACKAGE['bytes']):raise ValueError('Prior cached package receipt disagrees')
   result['compressedBytes']=CACHED_PACKAGE['bytes'];result['cachedPackageHeaders']=packages[0]['headers']
  elapsed=value.get('elapsedSeconds')
  if not isinstance(elapsed,(int,float)) or not 0<=elapsed<900:raise ValueError('Invalid prior elapsed evidence')
  result['requests']+=1;result['receiptEvidence'].append({**item,'elapsedSeconds':elapsed})
 return result

def copy_http_body(response,output,report,entry,deadline):
 length=response.headers.get('Content-Length');encoding=response.headers.get('Transfer-Encoding')
 if length is not None and not re.fullmatch(r'[0-9]+',length):raise ValueError('Invalid HTTP Content-Length')
 if length is not None and encoding is not None:raise ValueError('Ambiguous HTTP length/transfer encoding')
 expected=int(length) if length is not None else None
 if expected is not None and expected>LIMITS['compressedBytes']-report['compressedBytes']:raise ValueError('HTTP length exceeds remaining byte budget')
 while True:
  remaining=deadline-time.monotonic()
  if remaining<=0:raise TimeoutError('Acquisition time budget exceeded')
  # HTTPResponse closes fp immediately after the final Content-Length/chunk.
  # Do not touch its private socket after EOF; length and final SHA still gate acceptance.
  if response.fp is None:break
  response.fp.raw._sock.settimeout(min(30,remaining))
  try:chunk=response.read(min(65536,LIMITS['compressedBytes']-report['compressedBytes']+1))
  except http.client.IncompleteRead as error:
   report['compressedBytes']+=len(error.partial);entry['bytes']+=len(error.partial)
   if report['compressedBytes']>LIMITS['compressedBytes']:raise ValueError('Compressed byte budget exceeded')
   output.write(error.partial);raise
  if not chunk:break
  report['compressedBytes']+=len(chunk);entry['bytes']+=len(chunk)
  if report['compressedBytes']>LIMITS['compressedBytes']:raise ValueError('Compressed byte budget exceeded')
  output.write(chunk)
 if expected is not None and entry['bytes']!=expected:raise ValueError('Incomplete HTTP Content-Length body')

def require_package_hash(path,expected):
 actual=sha(path)
 if actual!=expected:raise ValueError('Pinned official package SHA256 mismatch')
 return actual

class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,newurl):raise ValueError('Package redirects forbidden; no automatic fallback')

class DeadlinePipe(io.RawIOBase):
 """Bounded pipe buffering with an actual deadline even if child output stalls."""
 def __init__(self,process,deadline,cap):
  self.process=process;self.deadline=deadline;self.cap=cap;self.count=0;self.buffer=b'';self.items=queue.Queue(maxsize=4)
  def read():
   try:
    while True:
     chunk=process.stdout.read(65536);self.items.put(chunk)
     if not chunk:break
   except Exception as error:self.items.put(error)
  threading.Thread(target=read,daemon=True).start()
 def readable(self):return True
 def read(self,size=-1):
  if size<0:raise ValueError('Unbounded stream read prohibited')
  while len(self.buffer)<size:
   left=self.deadline-time.monotonic()
   if left<=0:raise TimeoutError('Archive child deadline exceeded')
   try:item=self.items.get(timeout=left)
   except queue.Empty:raise TimeoutError('Archive child output stalled')
   if isinstance(item,Exception):raise item
   if not item:break
   self.count+=len(item)
   if self.count>self.cap:raise ValueError('Decompressed tar stream budget exceeded')
   self.buffer+=item
  result,self.buffer=self.buffer[:size],self.buffer[size:];return result

def package_members(package,tar_executable,deadline):
 # bsdtar's @archive input converts zstd to a plain tar stream, not filesystem extraction.
 process=subprocess.Popen([tar_executable,'-cf','-','@'+str(package)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
 reader=DeadlinePipe(process,min(deadline,time.monotonic()+60),LIMITS['extractedBytes']+20_000_000)
 try:
  with tarfile.open(fileobj=reader,mode='r|') as archive:
   yield archive
  code=process.wait(timeout=max(.01,min(60,deadline-time.monotonic())))
  if code:raise ValueError('bsdtar failed with exit '+str(code))
 finally:
  if process.poll() is None:process.kill()
  process.wait(timeout=5);process.stdout.close()

def inspect_package(package,tar_executable,namespace,deadline):
 records=[];seen=set();total=0
 for archive in package_members(package,tar_executable,deadline):
  for member in archive:
   validate_member(member,namespace)
   identity=member.name.rstrip('/').casefold()
   if identity in seen or len(seen)>=100_000:raise ValueError('Duplicate or excessive tar members')
   seen.add(identity);total+=member.size
   if total>LIMITS['extractedBytes']:raise ValueError('Extracted package budget exceeded')
   records.append((member.name,member.size,member.type))
 return records,total

def extract_package(package,tar_executable,namespace,deadline,expected):
 namespace.mkdir();records=[];files=[]
 for archive in package_members(package,tar_executable,deadline):
  for member in archive:
   target=validate_member(member,namespace);records.append((member.name,member.size,member.type))
   if records[-1]!=expected[len(records)-1]:raise ValueError('Archive changed after path preflight')
   if member.isdir():target.mkdir(parents=True,exist_ok=True);continue
   target.parent.mkdir(parents=True,exist_ok=True)
   with archive.extractfile(member) as source,open(target,'xb') as output:
    remaining=member.size
    while remaining:
     if time.monotonic()>deadline:raise TimeoutError('Acquisition elapsed budget exceeded')
     chunk=source.read(min(65536,remaining))
     if not chunk:raise ValueError('Truncated archive member')
     output.write(chunk);remaining-=len(chunk)
   files.append({'path':member.name,'bytes':member.size,'sha256':sha(target)})
 if records!=expected:raise ValueError('Archive member list changed after preflight')
 return files

def merge_runtime(namespace,runtime,files,report=None):
 for record in files:
  if not record['path'].startswith('mingw64/'):continue
  source=safe_target(namespace,record['path']);target=safe_target(runtime,record['path'])
  if target.exists():
   if not target.is_file() or sha(target)!=record['sha256']:raise ValueError('Conflicting runtime package file')
   continue
  if report is not None:
   if report['extractedBytes']+record['bytes']>LIMITS['extractedBytes']:raise ValueError('Namespace plus runtime extracted byte budget exceeded')
   report['extractedBytes']+=record['bytes']
  target.parent.mkdir(parents=True,exist_ok=True)
  with open(source,'rb') as incoming,open(target,'xb') as outgoing:shutil.copyfileobj(incoming,outgoing,65536)

def bounded_smoke(command,env,deadline,cap=1_000_000):
 process=subprocess.Popen(command,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE);items=queue.Queue(maxsize=4);output={'stdout':bytearray(),'stderr':bytearray()};finished=set();total=0
 def read(label,pipe):
  try:
   while True:
    data=pipe.read(65536);items.put((label,data))
    if not data:break
  except Exception as error:items.put((label,error))
 for label in output:threading.Thread(target=read,args=(label,getattr(process,label)),daemon=True).start()
 try:
  while len(finished)!=2:
   left=deadline-time.monotonic()
   if left<=0:raise TimeoutError('Smoke child deadline exceeded')
   try:label,data=items.get(timeout=left)
   except queue.Empty:raise TimeoutError('Smoke child output stalled')
   if isinstance(data,Exception):raise data
   if not data:finished.add(label);continue
   total+=len(data)
   if total>cap:raise ValueError('Smoke output budget exceeded')
   output[label].extend(data)
  return process.wait(timeout=max(.01,deadline-time.monotonic())),{key:bytes(value).decode('utf8','strict') for key,value in output.items()}
 finally:
  if process.poll() is None:process.kill()
  process.wait(timeout=5);process.stdout.close();process.stderr.close()

def acquire(plan_path,destination=DESTINATION):
 rows=validate_plan(json.loads(plan_path.read_text('utf8')))
 if destination!=DESTINATION or not destination.parent.is_dir() or destination.exists():raise ValueError('Exact new isolated destination required; never overwrite')
 prior=verify_prior_receipts(PRIOR_RECEIPTS)
 cached=pathlib.Path(CACHED_PACKAGE['path'])
 if not cached.is_file() or cached.stat().st_size!=CACHED_PACKAGE['bytes']:raise ValueError('Verified cached package is unavailable')
 require_package_hash(cached,CACHED_PACKAGE['sha256'])
 destination.mkdir();packages=destination/'packages';namespaces=destination/'namespaces';runtime=destination/'runtime'
 for path in (packages,namespaces,runtime):path.mkdir()
 start=time.monotonic();deadline=start+LIMITS['seconds'];report={'schema':'biolens-portable-bcftools-acquisition/3','status':'rejected','planSha256':sha(plan_path),'limits':LIMITS,**prior,'currentAttemptRequests':0,'packages':[],'scope':'Acquisition and decoder --version only; no genotype dataset or calibration. Prior receipts preserve measured request/elapsed evidence; this attempt has a separate 900s deadline, not a claim of total network wall time.'}
 opener=urllib.request.build_opener(NoRedirect());tar=shutil.which('tar')
 try:
  if not tar:raise ValueError('No existing bsdtar available; no automatic install')
  tool=subprocess.run([tar,'--version'],capture_output=True,timeout=10,check=True).stdout.decode('utf8','strict');report['extractor']=tool.strip()
  if 'bsdtar' not in tool or 'libzstd' not in tool:raise ValueError('Existing extractor lacks declared bsdtar/zstd support')
  for name,version,digest,*_rest in rows:
   if time.monotonic()>deadline or report['requests']>=LIMITS['httpRequests']:raise ValueError('Acquisition time/request budget exceeded')
   url=PREFIX+urllib.parse.quote(name,safe='-')+'-'+version+'-any.pkg.tar.zst';path=packages/(name+'-'+version+'.pkg.tar.zst')
   entry={'name':name,'version':version,'url':url,'sha256Expected':digest,'bytes':0};report['packages'].append(entry)
   if name==CACHED_PACKAGE['name']:
    with open(cached,'rb') as source,open(path,'xb') as output:shutil.copyfileobj(source,output,65536)
    entry.update({'bytes':CACHED_PACKAGE['bytes'],'reusedVerifiedCache':CACHED_PACKAGE,'headers':report['cachedPackageHeaders'],'sha256Actual':require_package_hash(path,digest)});continue
   report['requests']+=1;report['currentAttemptRequests']+=1
   with opener.open(url,timeout=min(30,max(.01,deadline-time.monotonic()))) as response,open(path,'xb') as output:
    if response.geturl()!=url or response.status!=200:raise ValueError('Unexpected package response identity/status')
    entry['headers']={key:response.headers.get(key) for key in ('Content-Length','ETag','Last-Modified')}
    copy_http_body(response,output,report,entry,deadline)
   entry['sha256Actual']=require_package_hash(path,digest)
  # ALL package bytes verified before any decompression or extraction.
  for entry in report['packages']:
   path=packages/(entry['name']+'-'+entry['version']+'.pkg.tar.zst');namespace=namespaces/entry['name']
   if sha(path)!=entry['sha256Expected']:raise ValueError('Package changed before inspection')
   members,total=inspect_package(path,tar,namespace,deadline);report['extractedBytes']+=total
   if report['extractedBytes']>LIMITS['extractedBytes']:raise ValueError('Total extracted byte budget exceeded')
   if sha(path)!=entry['sha256Expected']:raise ValueError('Package changed before extraction')
   entry['files']=extract_package(path,tar,namespace,deadline,members);merge_runtime(namespace,runtime,entry['files'],report)
  exe=runtime/'mingw64'/'bin'/'bcftools.exe';env=dict(os.environ);env['PATH']=str(exe.parent)+os.pathsep+env.get('PATH','')
  exit_code,output=bounded_smoke([str(exe),'--version'],env,min(deadline,time.monotonic()+60))
  report['smoke']={'exitCode':exit_code,**output,'executableSha256':sha(exe),'parentEnvironmentChanged':False}
  if exit_code or not re.search(r'^bcftools 1\.24\s*$',report['smoke']['stdout'],re.M) or not re.search(r'^Using htslib 1\.24\s*$',report['smoke']['stdout'],re.M):raise ValueError('Exact decoder version smoke failed')
  report['status']='acquired-smoke-passed'
 except Exception as error:report['error']=str(error)
 finally:
  report['elapsedSeconds']=time.monotonic()-start
  with open(destination/'acquisition-report.json','x',encoding='utf8') as output:json.dump(report,output,indent=2)
 return report

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--acquire',action='store_true',required=True);args=parser.parse_args()
 result=acquire(pathlib.Path(__file__).with_name('portable-bcftools-plan.json'));print(json.dumps({key:value for key,value in result.items() if key!='packages'},indent=2));raise SystemExit(0 if result['status']=='acquired-smoke-passed' else 1)
