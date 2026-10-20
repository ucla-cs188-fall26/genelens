"""Fixed ASCII trusted prefix. DATA pipe is externally root-authenticated, not self proof."""
import hashlib
import json
import os
import re
import stat
import sys
from types import ModuleType

UPFRONT_TOTAL=5831651
UPFRONT_SECONDARY=3603417
SUPERVISED_TOTAL=17209238
SUPERVISED_SECONDARY=13125481
BOOTSTRAP='_biolens_standard_json_v2_bootstrap'

def _keys(value,names):
    if type(value) is not dict or set(value)!=set(names):raise ValueError('Exact plan keys')

def _pairs(pairs):
    result={}
    for key,value in pairs:
        if key in result:raise ValueError('Duplicate plan key')
        result[key]=value
    return result

def _int(text):
    if len(text)>20:raise ValueError('Bounded integer')
    return int(text)

def _reject(value):raise ValueError('No floating/nonfinite plan numbers')

def _read_exact(read,size):
    destination=bytearray(size)
    for index in range(size):
        part=read(1)
        if type(part) is not bytes or len(part)!=1:raise ValueError('Partial frame EOF or oversized read')
        destination[index]=part[0]
    return destination

def read_frame(read):
    # Fixed maximum classes prepaid BEFORE the very first read; unused retained.
    header=_read_exact(read,4)
    size=int.from_bytes(header,'big')
    if not 0<size<=16384:raise ValueError('Bounded frame')
    raw=bytes(_read_exact(read,size))
    claimed=_read_exact(read,32)
    if read(1)!=b'':raise ValueError('Exact frame digest and EOF')
    digest=hashlib.sha256(raw).digest()
    if claimed!=digest:raise ValueError('Frame corruption (not caller authentication)')
    text=raw.decode('ascii','strict')
    plan=json.loads(text,object_pairs_hook=_pairs,parse_int=_int,parse_float=_reject,parse_constant=_reject)
    _keys(plan,('schema','sourceRoot','sourcePins','contract','prepayment','authority','projectionAuthority','outputLeaf','lowerLimits'))
    if plan['schema']!='biolens-trusted-prefix-plan/1':raise ValueError('Plan schema')
    return plan,digest.hex()

def _path(value,maximum):
    if type(value) is not str or not 0<len(value)<=maximum or '\0' in value or not os.path.isabs(value) or '..' in value.replace('\\','/').split('/'):
        raise ValueError('Bounded fixed path')
    return value

def _ordinary(info,directory):
    if stat.S_ISLNK(info.st_mode) or getattr(info,'st_file_attributes',0)&1024 or not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)):
        raise ValueError('Ordinary source object')

def _own(info):
    return tuple((key,getattr(info,key)) for key in ('st_dev','st_ino','st_mode','st_size','st_mtime_ns','st_ctime_ns','st_birthtime_ns','st_birthtime') if hasattr(info,key))

def _read_bootstrap(root,pin):
    _keys(pin,('bytes','sha256'))
    if type(pin['bytes']) is not int or not 0<pin['bytes']<=65536 or type(pin['sha256']) is not str or not re.fullmatch('[a-f0-9]{64}',pin['sha256']):raise ValueError('Bootstrap pin')
    path=os.path.join(root,'standard-json-v2-bootstrap.py');ancestors=[];cursor=root
    while True:
        info=os.lstat(cursor);_ordinary(info,True);ancestors.append((cursor,_own(info)))
        parent=os.path.dirname(cursor)
        if parent==cursor:break
        cursor=parent
    before=os.lstat(path);_ordinary(before,False)
    if before.st_size!=pin['bytes']:raise ValueError('Bootstrap size')
    fd=None
    try:
        fd=os.open(path,os.O_RDONLY|getattr(os,'O_BINARY',0));opened=os.fstat(fd);_ordinary(opened,False)
        common=('st_dev','st_ino','st_size','st_mtime_ns')
        if any(getattr(before,key)!=getattr(opened,key) for key in common):raise ValueError('Bootstrap path/FD')
        raw=os.read(fd,pin['bytes']+1)
        if len(raw)!=pin['bytes']:raise ValueError('Short/extra source')
        retained=memoryview(raw).tobytes()
        if hashlib.sha256(retained).hexdigest()!=pin['sha256']:raise ValueError('Bootstrap SHA')
        after=os.lstat(path);closed=os.fstat(fd)
        if _own(before)!=_own(after) or _own(opened)!=_own(closed):raise ValueError('Source changed')
        for ancestor,identity in ancestors:
            info=os.lstat(ancestor);_ordinary(info,True)
            if _own(info)!=identity:raise ValueError('Ancestor changed')
        return path,retained
    finally:
        if fd is not None:os.close(fd)

def execute(plan,plan_sha):
    root=_path(plan['sourceRoot'],448)
    if root.count('/')+root.count('\\')>31 or os.path.normcase(os.getcwd())!=os.path.normcase(root):raise ValueError('Fixed source root/depth')
    _keys(plan['lowerLimits'],('limit','secondaryLimit'))
    for key,minimum,maximum in (('limit',UPFRONT_TOTAL,128*1024*1024),('secondaryLimit',UPFRONT_SECONDARY,36*1024*1024)):
        value=plan['lowerLimits'][key]
        if type(value) is not int or not minimum<=value<=maximum:raise ValueError('Upfront pool lower ceiling')
    _path(plan['outputLeaf'],512)
    for role in ('authority','projectionAuthority'):
        _keys(plan[role],('path','pin'));_path(plan[role]['path'],512)
        pin=plan[role]['pin'];_keys(pin,('bytes','sha256'))
        if type(pin['bytes']) is not int or not 0<pin['bytes']<=16384 or type(pin['sha256']) is not str or not re.fullmatch('[a-f0-9]{64}',pin['sha256']):raise ValueError('Authority pin')
    _keys(plan['sourcePins'],('bootstrap','accounting','resource','reader','output','inventory','projector','join','inner'))
    path,raw=_read_bootstrap(root,plan['sourcePins']['bootstrap'])
    if BOOTSTRAP in sys.modules:raise ValueError('No bootstrap cache reuse')
    module=ModuleType(BOOTSTRAP);module.__file__=path;module.__package__='';sys.modules[BOOTSTRAP]=module
    exec(compile(raw,path,'exec'),module.__dict__)
    expected=module.source_prepayment(plan['sourcePins'],limit=plan['lowerLimits']['limit'],secondary_limit=plan['lowerLimits']['secondaryLimit'],trusted_prefix_contract=plan['contract'])
    totals=(SUPERVISED_TOTAL,SUPERVISED_SECONDARY) if plan['contract']['schema'].endswith('/2') else (UPFRONT_TOTAL,UPFRONT_SECONDARY)
    if expected!=plan['prepayment'] or (expected['used'],expected['secondaryUsed'])!=totals:raise ValueError('Exact upfront formula')
    result=module.FixedSourceBootstrap(source_pins=plan['sourcePins'],bootstrap_raw=raw,prepayment=expected,trusted_prefix_contract=plan['contract']).start()
    codec=result['codec'];mods=result['modules'];catalog=mods['accounting'].PrechargedFailureOutput(codec,output_limit=4*1024*1024-65536)
    output=mods['output'].ExclusiveOutput(plan['outputLeaf'],catalog)
    try:
        authority=mods['reader'].read_pinned_bytes(plan['authority']['path'],plan['authority']['pin'],codec)
        projection=mods['reader'].read_pinned_bytes(plan['projectionAuthority']['path'],plan['projectionAuthority']['pin'],codec)
        receipt=result['inner'].run_inner(authority_raw=authority,projection_authority_raw=projection,retained_sources=result['retained_sources'],modules=mods,codec=codec,output=output,inventory_module=result['inventory'])
        return {'status':'complete','scope':receipt['scope'],'bootstrapSourceGatePassed':False,'externalTrust':'EXTERNAL_TRUSTED_CALLER','planSha256':plan_sha}
    except Exception as error:
        codec.fail()
        if not output.publication.failure_spent:
            try:output.publish_failure('input')
            except Exception:error.add_note('Fixed failure publication incomplete; external owner retains uncertainty.')
        raise

if __name__=='__main__':
    try:
        plan,sha=read_frame(lambda size:os.read(0,size))
        message=json.dumps(execute(plan,sha),ensure_ascii=True,separators=(',',':')).encode('ascii')
        if len(message)>1024:raise ValueError('Bounded terminal')
        if os.write(1,message)!=len(message) or os.write(1,b'\n')!=1:raise ValueError('Short terminal write')
    except BaseException:
        os.write(2,b'PREFIX_FAILED\n');sys.exit(1)
