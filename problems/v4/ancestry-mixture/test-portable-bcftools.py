import importlib.util,io,json,os,pathlib,shutil,sys,tarfile,tempfile,time,unittest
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

if __name__=='__main__':unittest.main()
