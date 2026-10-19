"""Prospective benign native supervisor check. Default denies all execution."""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import secrets
import subprocess
import sys
import threading
import time

HERE=pathlib.Path(__file__).resolve().parent
DEST=pathlib.Path('D:/BioLens-Verification-Archive/captures/native-phase-supervisor-preflight-v2')
PREFLIGHT_APPROVAL='one-benign-supervisor-preflight-not-browser'
SUPERVISOR_SHA256='f5927447aebac53734dfd229f08ee5f28fbbc3f16a457e99e5041be94ebc70b0'
MAX_BYTES=1_000_000
ROLES=('clean','timeout-parent','descendant','sentinel')

def approved():
    if PREFLIGHT_APPROVAL!='one-benign-supervisor-preflight-not-browser': raise ValueError('Benign supervisor preflight has no explicit root approval')

def direct_benign_python():
    # The Windows venv redirector has a different PID from its interpreter.
    # These children use stdlib only; launch the verified base executable directly.
    value=getattr(sys,'_base_executable',None)
    if not isinstance(value,str) or not value or not pathlib.Path(value).is_absolute(): raise ValueError('Explicit absolute base Python executable required')
    return value

def safe(path):
    for ancestor in (path,*path.parents):
        if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400): raise ValueError('Reparse preflight path forbidden')

def publish(name,value):
    if not re.fullmatch(r'[a-z-]+\.json',name): raise ValueError('Fixed preflight receipt basename required')
    safe(DEST);raw=json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>65536 or sum(p.stat().st_size for p in DEST.iterdir() if p.is_file())+len(raw)>MAX_BYTES: raise ValueError('Preflight evidence byte budget')
    with (DEST/name).open('xb') as target:
        if target.write(raw)!=len(raw): raise OSError('Short exclusive preflight receipt')
        target.flush();os.fsync(target.fileno())

def read(name):
    path=DEST/name;safe(path)
    with path.open('rb') as source:raw=source.read(65537)
    if len(raw)>65536: raise ValueError('Preflight receipt bound')
    return json.loads(raw)

def load_supervisor():
    path=HERE/'native-phase-windows-job.py'
    if hashlib.sha256(path.read_bytes()).hexdigest()!=SUPERVISOR_SHA256: raise ValueError('Exact root-reviewed supervisor bytes required')
    spec=importlib.util.spec_from_file_location('benign_exact_supervisor',path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module

def validate_identity(value,role,nonce):
    if type(value) is not dict or set(value)!={'pid','creationTimeHex','role','nonce'} or type(value['pid']) is not int or value['pid']<1 or value['role']!=role or value['nonce']!=nonce or type(value['creationTimeHex']) is not str or not re.fullmatch('[0-9a-f]{16}',value['creationTimeHex']): raise ValueError('Exact benign process stable identity required')
    return value

def verify_sources(start):
    expected={'native-phase-supervisor-preflight.py','native-phase-benign-child.py','native-phase-windows-job.py'}
    if type(start.get('sources')) is not dict or set(start['sources'])!=expected or start['sources']['native-phase-windows-job.py']!=SUPERVISOR_SHA256: raise ValueError('Exact fixed benign source closure required')
    for name,pin in start['sources'].items():
        if hashlib.sha256((HERE/name).read_bytes()).hexdigest()!=pin: raise ValueError('Benign source changed during preflight')

class StableProcess:
    """Hold the exact kernel process object, not a later reused PID."""
    def __init__(self,pid):
        if os.name!='nt': raise RuntimeError('Windows stable process handles required')
        import ctypes as c
        from ctypes import wintypes as w
        self.c,self.w=c,w;self.kernel=c.WinDLL('kernel32',use_last_error=True)
        self.kernel.OpenProcess.argtypes=[w.DWORD,w.BOOL,w.DWORD];self.kernel.OpenProcess.restype=w.HANDLE
        self.kernel.CloseHandle.argtypes=[w.HANDLE];self.kernel.CloseHandle.restype=w.BOOL
        self.kernel.GetProcessTimes.argtypes=[w.HANDLE,c.POINTER(w.FILETIME),c.POINTER(w.FILETIME),c.POINTER(w.FILETIME),c.POINTER(w.FILETIME)];self.kernel.GetProcessTimes.restype=w.BOOL
        self.kernel.GetExitCodeProcess.argtypes=[w.HANDLE,c.POINTER(w.DWORD)];self.kernel.GetExitCodeProcess.restype=w.BOOL
        self.kernel.WaitForSingleObject.argtypes=[w.HANDLE,w.DWORD];self.kernel.WaitForSingleObject.restype=w.DWORD
        self.handle=self.kernel.OpenProcess(0x101000,False,pid)
        if not self.handle: raise OSError(c.get_last_error(),'Open benign stable process')
        values=[w.FILETIME() for _ in range(4)]
        if not self.kernel.GetProcessTimes(self.handle,*(c.byref(v) for v in values)): self.close();raise OSError(c.get_last_error(),'Read stable creation identity')
        self.creation=f'{(values[0].dwHighDateTime<<32)|values[0].dwLowDateTime:016x}'
    def alive(self):
        code=self.w.DWORD()
        if not self.kernel.GetExitCodeProcess(self.handle,self.c.byref(code)): raise OSError(self.c.get_last_error(),'Read stable process exit')
        return code.value==259 and self.kernel.WaitForSingleObject(self.handle,0)==258
    def terminated(self):return self.kernel.WaitForSingleObject(self.handle,0)==0
    def close(self):
        if getattr(self,'handle',None): self.kernel.CloseHandle(self.handle);self.handle=None

def wait_identity(role,nonce,seconds=3):
    until=time.monotonic()+seconds;last=None
    while time.monotonic()<until:
        try:
            value=validate_identity(read(role+'.json'),role,nonce)
            handle=StableProcess(value['pid'])
            if handle.creation!=value['creationTimeHex'] or not handle.alive():handle.close();raise ValueError('Stable object was not observed live')
            return value,handle
        except (OSError,ValueError) as error:last=str(error)
        time.sleep(.025)
    raise TimeoutError('No stable live benign identity: '+role+' '+str(last))

def worker():
    approved()
    if os.name!='nt': raise RuntimeError('Native Windows preflight only; no fallback')
    start=read('preflight-start.json');verify_sources(start);nonce=start['nonce'];supervisor=load_supervisor()
    sentinel=None;sentinel_handle=None;handles=[];thread=None;probe={};started=time.monotonic()
    try:
        with (DEST/'sentinel-stdout.txt').open('xb') as output:
            sentinel=subprocess.Popen([sys.executable,'-B',str(HERE/'native-phase-benign-child.py'),'sentinel',nonce],stdout=output,stderr=subprocess.STDOUT,shell=False,creationflags=subprocess.CREATE_NO_WINDOW)
        identity,sentinel_handle=wait_identity('sentinel',nonce)
        if identity['pid']!=sentinel.pid: raise ValueError('Sentinel PID mismatch')
        clean=supervisor.run_owned([sys.executable,'-B',str(HERE/'native-phase-benign-child.py'),'clean',nonce],HERE,dict(os.environ),DEST/'clean-stdout.txt',5)
        clean_identity=validate_identity(read('clean.json'),'clean',nonce)
        if clean['timedOut'] or clean['exitCode']!=0 or clean['pid']!=clean_identity['pid'] or clean['ownedJobActiveProcessesAfterCleanup']!=0 or not sentinel_handle.alive(): raise ValueError('Clean child/sentinel result invalid')
        publish('clean-result.json',{'supervisor':clean,'identity':clean_identity,'unrelatedSentinelStillAlive':True})
        def observe():
            try:
                for role in ('timeout-parent','descendant'):
                    value,handle=wait_identity(role,nonce,4)
                    handles.append(handle);probe[role]=value
            except Exception as error:probe['error']=repr(error)
        thread=threading.Thread(target=observe,daemon=True);thread.start()
        timeout=supervisor.run_owned([sys.executable,'-B',str(HERE/'native-phase-benign-child.py'),'timeout-parent',nonce],HERE,dict(os.environ),DEST/'timeout-stdout.txt',6)
        thread.join(timeout=1)
        if thread.is_alive() or 'error' in probe or set(probe)!= {'timeout-parent','descendant'}: raise ValueError('Both owned stable identities were not captured alive: '+repr(probe))
        if not timeout['timedOut'] or timeout['pid']!=probe['timeout-parent']['pid'] or timeout['ownedJobActiveProcessesAfterCleanup']!=0 or any(not h.terminated() for h in handles): raise ValueError('Timed-out child/descendant termination not established')
        if not sentinel_handle.alive() or sentinel.poll() is not None: raise ValueError('Unrelated sentinel did not survive private job cleanup')
        publish('timeout-result.json',{'supervisor':timeout,'identities':probe,'stableHeldObjectsTerminated':True,'unrelatedSentinelStillAlive':True})
        publish('sentinel-stop.json',{'nonce':nonce})
        sentinel.wait(timeout=3)
        if sentinel.returncode!=0 or not sentinel_handle.terminated(): raise ValueError('Owned benign sentinel did not shut down normally')
        verify_sources(start)
        publish('worker-result.json',{'schema':'biolens-benign-supervisor-preflight/1','complete':True,'cleanChildPassed':True,
                                     'timeoutChildAndDescendantPassed':True,'unrelatedSentinelSurvivedBothJobs':True,'sentinelNormalShutdown':True,
                                     'supervisorSha256':SUPERVISOR_SHA256,'elapsedSeconds':time.monotonic()-started,
                                     'scope':'Benign process ownership/deadline checks only, not browser/latency acceptance'})
    finally:
        if sentinel is not None and sentinel.poll() is None:
            # Popen owns a stable native handle; never terminate by process name/PID.
            sentinel.terminate()
            try:sentinel.wait(timeout=2)
            except subprocess.TimeoutExpired:pass # Outer owned Job Object still bounds this process.
        if thread is not None:thread.join(timeout=1)
        for handle in handles:handle.close()
        if sentinel_handle is not None:sentinel_handle.close()

def main(argv):
    approved() # No IO/process/receipt before separate explicit approval.
    if argv==['--worker']:return worker()
    if argv!=['--preflight-once']: raise ValueError('Explicit benign preflight only')
    if os.name!='nt': raise RuntimeError('Windows-only preflight; no fallback')
    safe(DEST);safe(DEST.parent)
    if DEST.exists() or not DEST.parent.is_dir(): raise ValueError('Fixed fresh existing-parent D destination required; no retries')
    supervisor=load_supervisor();DEST.mkdir()
    source={n:hashlib.sha256((HERE/n).read_bytes()).hexdigest() for n in ('native-phase-supervisor-preflight.py','native-phase-benign-child.py','native-phase-windows-job.py')}
    base_python=direct_benign_python()
    publish('preflight-start.json',{'nonce':secrets.token_hex(16),'sources':source,'approval':PREFLIGHT_APPROVAL,'supervisorSha256':SUPERVISOR_SHA256,'basePython':base_python})
    try:
        result=supervisor.run_owned([base_python,'-B',str(pathlib.Path(__file__).resolve()),'--worker'],HERE,dict(os.environ),DEST/'outer-stdout.txt',45)
        publish('outer-result.json',result)
        if result['timedOut'] or result['exitCode']!=0 or result['ownedJobActiveProcessesAfterCleanup']!=0: raise ValueError('Whole preflight failed/late; partials retained')
        if read('worker-result.json').get('complete') is not True: raise ValueError('No complete benign worker result')
        verify_sources(read('preflight-start.json'))
        if sum(p.stat().st_size for p in DEST.iterdir() if p.is_file())>MAX_BYTES: raise ValueError('Actual preflight evidence budget exceeded')
        artifacts={}
        for path in sorted(DEST.iterdir()):
            safe(path)
            if not path.is_file(): raise ValueError('Unexpected non-file preflight artifact')
            value=path.read_bytes()
            artifacts[path.name]={'bytes':len(value),'sha256':hashlib.sha256(value).hexdigest()}
        publish('complete.json',{'complete':True,'supervisorSha256':SUPERVISOR_SHA256,'browserLaunched':False,'buildRun':False,'scientificWork':False,
                                 'workerResultSha256':hashlib.sha256((DEST/'worker-result.json').read_bytes()).hexdigest(),'artifacts':artifacts})
    except Exception as error:
        publish('rejected.json',{'complete':False,'error':repr(error)[:20000],'partialsRetained':True});raise

if __name__=='__main__': main(sys.argv[1:])
