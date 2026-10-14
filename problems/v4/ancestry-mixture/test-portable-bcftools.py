import hashlib,http.client,http.server,importlib.util,io,json,os,pathlib,shutil,sys,tarfile,tempfile,threading,time,unittest,urllib.request
spec=importlib.util.spec_from_file_location('portable',pathlib.Path(__file__).with_name('acquire-portable-bcftools.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class PortableSafety(unittest.TestCase):
 def test_pinned_closure(self):
  p=json.loads(pathlib.Path(__file__).with_name('portable-bcftools-plan.json').read_text());self.assertEqual(len(m.validate_plan(p)),34)
  for change in ('hash','dependency','version','limit'):
   bad=json.loads(json.dumps(p))
   if change=='hash':bad['packages'][0][2]='bad'
   if change=='dependency':bad['packages'][0][5].append('missing')
   if change=='version':bad['packages'][0][1]='1.25-1'
   if change=='limit':bad['limits']['compressedBytes']+=1
   with self.assertRaises(ValueError):m.validate_plan(bad)
 def test_paths_links_types_and_symlink_escape(self):
  with tempfile.TemporaryDirectory() as temp:
   root=pathlib.Path(temp)/'root';root.mkdir()
   self.assertEqual(m.safe_target(root,'mingw64/bin/bcftools.exe'),root/'mingw64/bin/bcftools.exe')
   for name in ('/absolute','../escape','a/../escape','C:/file','\\\\host\\share','a\\b','a//b','a/./b','CON.txt','a:stream','name.','name '):
    with self.subTest(name=name),self.assertRaises(ValueError):m.safe_target(root,name)
   for kind in (tarfile.SYMTYPE,tarfile.LNKTYPE,tarfile.CHRTYPE,tarfile.BLKTYPE,tarfile.FIFOTYPE,b'x'):
    item=tarfile.TarInfo('mingw64/file');item.type=kind
    with self.assertRaises(ValueError):m.validate_member(item,root)
 def test_actual_tar_preflight_extract_and_metadata_namespaces(self):
  tar=shutil.which('tar');self.assertIsNotNone(tar)
  with tempfile.TemporaryDirectory() as temp:
   root=pathlib.Path(temp);path=root/'fixture.tar'
   with tarfile.open(path,'w') as archive:
    for name,data in [('mingw64/bin/example.dll',b'explicit fixture bytes'),('.PKGINFO',b'package metadata')]:
     item=tarfile.TarInfo(name);item.size=len(data);archive.addfile(item,io.BytesIO(data))
   namespace=root/'package-a';members,total=m.inspect_package(path,tar,namespace,time.monotonic()+5);self.assertFalse(namespace.exists());self.assertEqual(total,38)
   files=m.extract_package(path,tar,namespace,time.monotonic()+5,members);runtime=root/'runtime';runtime.mkdir();report={'extractedBytes':total}
   m.merge_runtime(namespace,runtime,files,report);self.assertEqual((runtime/'mingw64/bin/example.dll').read_bytes(),b'explicit fixture bytes');self.assertFalse((runtime/'.PKGINFO').exists())
   self.assertEqual(report['extractedBytes'],60)
   m.merge_runtime(namespace,runtime,files,report);self.assertEqual(report['extractedBytes'],60)
   (runtime/'mingw64/bin/example.dll').write_bytes(b'conflicting fixture')
   with self.assertRaisesRegex(ValueError,'Conflicting'):m.merge_runtime(namespace,runtime,files,report)
 def test_real_tar_link_preflight_writes_nothing(self):
  with tempfile.TemporaryDirectory() as temp:
   root=pathlib.Path(temp);path=root/'bad.tar';namespace=root/'namespace'
   with tarfile.open(path,'w') as archive:
    item=tarfile.TarInfo('mingw64/good');item.size=1;archive.addfile(item,io.BytesIO(b'x'))
    link=tarfile.TarInfo('mingw64/link');link.type=tarfile.SYMTYPE;link.linkname='../escape';archive.addfile(link)
   with self.assertRaisesRegex(ValueError,'links'):m.inspect_package(path,shutil.which('tar'),namespace,time.monotonic()+5)
   self.assertFalse(namespace.exists())
 def test_stream_caps_and_deadline(self):
  class Child:
   stdout=io.BytesIO(b'12345')
  with self.assertRaisesRegex(ValueError,'budget'):m.DeadlinePipe(Child(),time.monotonic()+1,4).read(5)
  with self.assertRaises(TimeoutError):m.DeadlinePipe(Child(),time.monotonic()-1,10).read(1)
 def test_redirect_and_destination_refusal(self):
  with self.assertRaisesRegex(ValueError,'redirects'):m.NoRedirect().redirect_request(None,None,302,'redirect',{},'https://evil.invalid/package')
  with tempfile.TemporaryDirectory() as temp:
   with self.assertRaisesRegex(ValueError,'Exact new'):m.acquire(pathlib.Path(__file__).with_name('portable-bcftools-plan.json'),pathlib.Path(temp))
 def test_actual_child_output_cap_deadline_and_environment(self):
  before=dict(os.environ);env=dict(before);env['BIO_PORTABLE_TEST']='declared child fixture'
  code,result=m.bounded_smoke([sys.executable,'-B','-c','import os; print(os.environ["BIO_PORTABLE_TEST"])'],env,time.monotonic()+2)
  self.assertEqual(code,0);self.assertEqual(result['stdout'].splitlines(),['declared child fixture']);self.assertEqual(dict(os.environ),before)
  with self.assertRaisesRegex(ValueError,'budget'):m.bounded_smoke([sys.executable,'-B','-c','print("x"*200000)'],env,time.monotonic()+2,100000)
  with self.assertRaises(TimeoutError):m.bounded_smoke([sys.executable,'-B','-c','import time; time.sleep(2)'],env,time.monotonic()+.05)
 def test_prior_receipts_carry_budget_and_reject_tampering_or_reset(self):
  values=[{'schema':'biolens-portable-bcftools-acquisition/1','status':'rejected','requests':1,'compressedBytes':0,'extractedBytes':0,'error':'Package redirects forbidden; no automatic fallback','elapsedSeconds':.76},{'cumulativeRequestsIncludingFailedAcquire':2,'compressedBytes':0,'extractedBytes':0,'status':302,'elapsedSeconds':.59},{'schema':'biolens-portable-bcftools-acquisition/2','status':'rejected','requests':3,'currentAttemptRequests':1,'compressedBytes':1698751,'extractedBytes':0,'error':"'NoneType' object has no attribute 'raw'",'elapsedSeconds':1.85,'packages':[{'name':'bcftools','version':'1.24-1','bytes':1698751,'sha256Expected':m.CACHED_PACKAGE['sha256'],'headers':{'Content-Length':'1698751'}}]}]
  rows=json.loads(pathlib.Path(__file__).with_name('portable-bcftools-plan.json').read_text())['packages'];packages=[{'name':row[0],'version':row[1],'sha256Expected':row[2],'sha256Actual':row[2],'bytes':1} for row in rows];packages[0]['bytes']=24423936-33
  values.append({'schema':'biolens-portable-bcftools-acquisition/3','status':'rejected','requests':36,'currentAttemptRequests':33,'compressedBytes':24423936,'extractedBytes':69479121,'error':'Archive links/devices/unknown types are forbidden','elapsedSeconds':56.97,'packages':packages})
  def fixtures(values):
   raw={str(index):json.dumps(value).encode() for index,value in enumerate(values)}
   receipts=[{'kind':kind,'path':str(index),'sha256':hashlib.sha256(raw[str(index)]).hexdigest()} for index,kind in enumerate(('acquisition','metadata-only','acquisition-v2','acquisition-v3'))]
   return receipts,raw
  receipts,raw=fixtures(values);result=m.verify_prior_receipts(receipts,lambda path:raw[path]);self.assertEqual(result['requests'],36);self.assertEqual(result['compressedBytes'],24423936);self.assertEqual(result['extractedBytes'],69479121);self.assertEqual([item['elapsedSeconds'] for item in result['receiptEvidence']],[.76,.59,1.85,56.97])
  with self.assertRaisesRegex(ValueError,'SHA256'):m.verify_prior_receipts(receipts,lambda path:raw[path]+b' ')
  with self.assertRaises(FileNotFoundError):m.verify_prior_receipts(receipts,lambda path:(_ for _ in ()).throw(FileNotFoundError(path)))
  with self.assertRaisesRegex(ValueError,'All four prior'):m.verify_prior_receipts(receipts[:1],lambda path:raw[path])
  for index,field,value in [(0,'requests',0),(0,'compressedBytes',1),(1,'cumulativeRequestsIncludingFailedAcquire',1),(1,'status',200),(0,'elapsedSeconds',float('nan'))]:
   bad=json.loads(json.dumps(values));bad[index][field]=value;proof,data=fixtures(bad)
   with self.subTest(field=field),self.assertRaises(ValueError):m.verify_prior_receipts(proof,lambda path:data[path])
 def test_direct_hardlink_becomes_distinct_regular_copy_with_exact_hash_and_budget(self):
  with tempfile.TemporaryDirectory() as temp:
   root=pathlib.Path(temp);path=root/'valid.tar';namespace=root/'namespace';data=b'declared alias fixture'
   with tarfile.open(path,'w') as archive:
    alias=tarfile.TarInfo('mingw64/bin/alias.exe');alias.type=tarfile.LNKTYPE;alias.linkname='mingw64/bin/original.exe';archive.addfile(alias)
    item=tarfile.TarInfo('mingw64/bin/original.exe');item.size=len(data);archive.addfile(item,io.BytesIO(data))
   members,total=m.inspect_package(path,shutil.which('tar'),namespace,time.monotonic()+5);self.assertEqual(total,len(data)*2);self.assertEqual(m.package_copy_cost(members),len(data)*4);self.assertFalse(namespace.exists())
   report={'extractedBytes':69};files=m.extract_package(path,shutil.which('tar'),namespace,time.monotonic()+5,members,report);self.assertEqual(report['extractedBytes'],69+len(data)*2)
   alias=next(item for item in files if item['originalType']=='hardlink');self.assertEqual(alias['originalTarget'],'mingw64/bin/original.exe');self.assertEqual(alias['sha256'],hashlib.sha256(data).hexdigest());self.assertEqual(alias['bytes'],len(data));self.assertEqual(alias['materialization'],'regular-byte-copy')
   original=namespace/'mingw64/bin/original.exe';copy=namespace/'mingw64/bin/alias.exe';self.assertEqual(copy.read_bytes(),data);self.assertFalse(copy.is_symlink());self.assertNotEqual(original.stat().st_ino,copy.stat().st_ino)
   runtime=root/'runtime';runtime.mkdir();m.merge_runtime(namespace,runtime,files,report);self.assertEqual(report['extractedBytes'],69+len(data)*4)
 def test_bad_hardlink_targets_and_casefold_duplicates_preflight_write_nothing(self):
  for problem in ('missing','chain','cycle','escape','absolute','symlink','directory','case-target','case-duplicate'):
   with self.subTest(problem=problem),tempfile.TemporaryDirectory() as temp:
    root=pathlib.Path(temp);path=root/'bad.tar';namespace=root/'namespace'
    with tarfile.open(path,'w') as archive:
     regular=tarfile.TarInfo('mingw64/original');regular.size=1;archive.addfile(regular,io.BytesIO(b'x'))
     alias=tarfile.TarInfo('mingw64/alias');alias.type=tarfile.LNKTYPE;alias.linkname={'missing':'mingw64/missing','escape':'../outside','absolute':'/outside','case-target':'mingw64/ORIGINAL'}.get(problem,'mingw64/target');archive.addfile(alias)
     if problem in ('chain','cycle','symlink','directory'):
      target=tarfile.TarInfo('mingw64/target');target.type=tarfile.DIRTYPE if problem=='directory' else tarfile.SYMTYPE if problem=='symlink' else tarfile.LNKTYPE;target.linkname='mingw64/alias' if problem=='cycle' else 'mingw64/original';archive.addfile(target)
     if problem=='case-duplicate':
      second=tarfile.TarInfo('mingw64/ORIGINAL');second.size=1;archive.addfile(second,io.BytesIO(b'y'))
    with self.assertRaises(ValueError):m.inspect_package(path,shutil.which('tar'),namespace,time.monotonic()+5)
    self.assertFalse(namespace.exists())
 def test_actual_copy_budget_refuses_before_bytes_are_written(self):
  output=io.BytesIO();report={'extractedBytes':m.LIMITS['extractedBytes']-1}
  with self.assertRaisesRegex(ValueError,'budget'):m.charge_write(output,b'xx',report)
  self.assertEqual(output.getvalue(),b'');self.assertEqual(report['extractedBytes'],m.LIMITS['extractedBytes']-1)
 def test_real_local_http_eof_chunked_incomplete_badlength_deadline_and_hash(self):
  class Handler(http.server.BaseHTTPRequestHandler):
   def log_message(self,*_args):pass
   def do_GET(self):
    self.send_response(200);self.close_connection=True
    if self.path.startswith('/chunked'):self.send_header('Transfer-Encoding','chunked')
    elif self.path=='/badlength':self.send_header('Content-Length','-1')
    elif self.path=='/truncated':self.send_header('Content-Length','4')
    elif self.path=='/extra':self.send_header('Content-Length','2')
    else:self.send_header('Content-Length','3')
    self.end_headers()
    if self.path=='/slow':time.sleep(.2)
    try:self.wfile.write(b'3\r\nabc\r\n0\r\n\r\n' if self.path=='/chunked' else b'3\r\nabc\r\n' if self.path=='/chunked-truncated' else b'abc')
    except (BrokenPipeError,ConnectionResetError):pass
  server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler);server.daemon_threads=True;thread=threading.Thread(target=lambda:server.serve_forever(poll_interval=.01),daemon=True);thread.start()
  try:
   for route in ('complete','chunked','truncated','chunked-truncated','badlength','extra','slow'):
    output=io.BytesIO();report={'compressedBytes':0};entry={'bytes':0}
    with self.subTest(route=route),urllib.request.urlopen(f'http://127.0.0.1:{server.server_port}/{route}',timeout=1) as response:
     deadline=time.monotonic()+(.03 if route=='slow' else 1)
     if route in ('truncated','chunked-truncated','badlength','slow'):
      with self.assertRaises((ValueError,TimeoutError,http.client.IncompleteRead)):m.copy_http_body(response,output,report,entry,deadline)
      if route=='chunked-truncated':self.assertEqual(entry['bytes'],3);self.assertEqual(report['compressedBytes'],3)
     else:
      m.copy_http_body(response,output,report,entry,deadline)
      with tempfile.TemporaryDirectory() as temp:
       path=pathlib.Path(temp)/'declared-http-fixture';path.write_bytes(output.getvalue());expected=hashlib.sha256(b'abc').hexdigest()
       if route=='extra':
        with self.assertRaisesRegex(ValueError,'SHA256'):m.require_package_hash(path,expected)
       else:self.assertEqual(output.getvalue(),b'abc');self.assertEqual(entry['bytes'],3);self.assertEqual(m.require_package_hash(path,expected),expected)
  finally:server.shutdown();server.server_close();thread.join(timeout=1)

if __name__=='__main__':unittest.main()
