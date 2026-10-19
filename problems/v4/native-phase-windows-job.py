"""Windows-only owned-job supervisor. Pure fixtures do NOT exercise native APIs.

Requires separately evidenced benign success/timeout-descendant preflight before
capture approval. The360s supervised phase excludes bounded5s owned cleanup.
"""
import os
import subprocess
import time

def run_owned(arguments,cwd,environment,stdout,seconds):
    if os.name!='nt': raise RuntimeError('Required Windows suspended Job Object supervisor unavailable; no fallback launch')
    import ctypes as c
    from ctypes import wintypes as w
    import msvcrt
    kernel=c.WinDLL('kernel32',use_last_error=True)
    class STARTUPINFO(c.Structure):
        _fields_=[('cb',w.DWORD),('lpReserved',w.LPWSTR),('lpDesktop',w.LPWSTR),('lpTitle',w.LPWSTR),
                  ('dwX',w.DWORD),('dwY',w.DWORD),('dwXSize',w.DWORD),('dwYSize',w.DWORD),
                  ('dwXCountChars',w.DWORD),('dwYCountChars',w.DWORD),('dwFillAttribute',w.DWORD),('dwFlags',w.DWORD),
                  ('wShowWindow',w.WORD),('cbReserved2',w.WORD),('lpReserved2',c.POINTER(c.c_byte)),
                  ('hStdInput',w.HANDLE),('hStdOutput',w.HANDLE),('hStdError',w.HANDLE)]
    class PROCESSINFO(c.Structure): _fields_=[('hProcess',w.HANDLE),('hThread',w.HANDLE),('dwProcessId',w.DWORD),('dwThreadId',w.DWORD)]
    class BASICLIMIT(c.Structure):
        _fields_=[('PerProcessUserTimeLimit',c.c_int64),('PerJobUserTimeLimit',c.c_int64),('LimitFlags',w.DWORD),
                  ('MinimumWorkingSetSize',c.c_size_t),('MaximumWorkingSetSize',c.c_size_t),('ActiveProcessLimit',w.DWORD),
                  ('Affinity',c.c_size_t),('PriorityClass',w.DWORD),('SchedulingClass',w.DWORD)]
    class IOCOUNTERS(c.Structure): _fields_=[(n,c.c_uint64) for n in ('ReadOperationCount','WriteOperationCount','OtherOperationCount','ReadTransferCount','WriteTransferCount','OtherTransferCount')]
    class EXTENDED(c.Structure): _fields_=[('BasicLimitInformation',BASICLIMIT),('IoInfo',IOCOUNTERS),('ProcessMemoryLimit',c.c_size_t),('JobMemoryLimit',c.c_size_t),('PeakProcessMemoryUsed',c.c_size_t),('PeakJobMemoryUsed',c.c_size_t)]
    class ACCOUNTING(c.Structure):
        _fields_=[(n,c.c_int64) for n in ('TotalUserTime','TotalKernelTime','ThisPeriodTotalUserTime','ThisPeriodTotalKernelTime')]+[(n,w.DWORD) for n in ('TotalPageFaultCount','TotalProcesses','ActiveProcesses','TotalTerminatedProcesses')]
    kernel.CreateJobObjectW.argtypes=[c.c_void_p,w.LPCWSTR];kernel.CreateJobObjectW.restype=w.HANDLE
    kernel.SetInformationJobObject.argtypes=[w.HANDLE,c.c_int,c.c_void_p,w.DWORD];kernel.SetInformationJobObject.restype=w.BOOL
    kernel.AssignProcessToJobObject.argtypes=[w.HANDLE,w.HANDLE];kernel.AssignProcessToJobObject.restype=w.BOOL
    kernel.QueryInformationJobObject.argtypes=[w.HANDLE,c.c_int,c.c_void_p,w.DWORD,c.c_void_p];kernel.QueryInformationJobObject.restype=w.BOOL
    kernel.CreateProcessW.argtypes=[w.LPCWSTR,w.LPWSTR,c.c_void_p,c.c_void_p,w.BOOL,w.DWORD,c.c_void_p,w.LPCWSTR,c.POINTER(STARTUPINFO),c.POINTER(PROCESSINFO)];kernel.CreateProcessW.restype=w.BOOL
    for name,argtypes,restype in [('ResumeThread',[w.HANDLE],w.DWORD),('WaitForSingleObject',[w.HANDLE,w.DWORD],w.DWORD),
                                 ('GetExitCodeProcess',[w.HANDLE,c.POINTER(w.DWORD)],w.BOOL),('TerminateProcess',[w.HANDLE,w.UINT],w.BOOL),
                                 ('TerminateJobObject',[w.HANDLE,w.UINT],w.BOOL),('CloseHandle',[w.HANDLE],w.BOOL)]:
        function=getattr(kernel,name);function.argtypes=argtypes;function.restype=restype
    def checked(value,label):
        if not value: raise OSError(c.get_last_error(),label)
        return value
    job=None;process=PROCESSINFO();assigned=False;started=time.monotonic();result=None;cleanup_error=None
    with open(os.devnull,'rb') as stdin,stdout.open('xb') as output:
        handles=[msvcrt.get_osfhandle(f.fileno()) for f in (stdin,output)]
        for handle in handles: os.set_handle_inheritable(handle,True)
        try:
            job=checked(kernel.CreateJobObjectW(None,None),'Create owned job')
            limits=EXTENDED();limits.BasicLimitInformation.LimitFlags=0x2000 # KILL_ON_JOB_CLOSE; no breakaway.
            checked(kernel.SetInformationJobObject(job,9,c.byref(limits),c.sizeof(limits)),'Set kill-on-close job')
            info=STARTUPINFO();info.cb=c.sizeof(info);info.dwFlags=0x101;info.wShowWindow=0
            info.hStdInput=handles[0];info.hStdOutput=handles[1];info.hStdError=handles[1]
            command=c.create_unicode_buffer(subprocess.list2cmdline([str(v) for v in arguments]))
            block=c.create_unicode_buffer('\0'.join(k+'='+v for k,v in sorted(environment.items(),key=lambda item:item[0].upper()))+'\0\0')
            checked(kernel.CreateProcessW(str(arguments[0]),command,None,None,True,0x08000404,block,str(cwd),c.byref(info),c.byref(process)),'Create suspended hidden diagnostic')
            checked(kernel.AssignProcessToJobObject(job,process.hProcess),'Assign suspended process to owned job');assigned=True
            if kernel.ResumeThread(process.hThread)==0xffffffff: raise OSError(c.get_last_error(),'Resume owned diagnostic')
            print('OWNED LIVE pid='+str(process.dwProcessId)+' seconds='+str(seconds),flush=True)
            remaining=seconds-(time.monotonic()-started)
            wait=kernel.WaitForSingleObject(process.hProcess,max(0,int(remaining*1000)))
            timed_out=wait==258 or time.monotonic()-started>seconds
            if wait not in (0,258): raise OSError(c.get_last_error(),'Owned process wait failed')
            code=w.DWORD();checked(kernel.GetExitCodeProcess(process.hProcess,c.byref(code)),'Read owned terminal status')
            result={'pid':process.dwProcessId,'exitCode':int(code.value),'timedOut':timed_out,'elapsedSeconds':time.monotonic()-started,'supervisor':'Windows suspended child assigned to private kill-on-close job before resume'}
        finally:
            cleanup_started=time.monotonic()
            if process.hProcess and not assigned: kernel.TerminateProcess(process.hProcess,124)
            if job:
                if not kernel.TerminateJobObject(job,124): cleanup_error='Owned job termination failed: '+str(c.get_last_error())
                accounting=ACCOUNTING();until=time.monotonic()+5
                while not cleanup_error:
                    if not kernel.QueryInformationJobObject(job,1,c.byref(accounting),c.sizeof(accounting),None): cleanup_error='Owned job accounting unavailable';break
                    if accounting.ActiveProcesses==0: break
                    if time.monotonic()>=until: cleanup_error='Owned descendants remain after bounded cleanup';break
                    time.sleep(.05)
                kernel.CloseHandle(job)
            for handle in (process.hThread,process.hProcess):
                if handle: kernel.CloseHandle(handle)
            for handle in handles: os.set_handle_inheritable(handle,False)
            output.flush();os.fsync(output.fileno())
    if cleanup_error: raise RuntimeError(cleanup_error)
    if result is None: raise RuntimeError('No owned process result')
    result['ownedJobActiveProcessesAfterCleanup']=0
    result['supervisedDeadlineSeconds']=seconds
    result['ownedCleanupDeadlineSeconds']=5
    result['cleanupElapsedSeconds']=time.monotonic()-cleanup_started
    result['elapsedSecondsThroughCleanup']=time.monotonic()-started
    return result
