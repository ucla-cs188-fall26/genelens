"""Independent streaming byte-format verifier (not KING scientific validation)."""
import hashlib
import json
import math
import pathlib
import struct


def verify(path, expected_ids, expected_config, expected_identity_hash):
    path=pathlib.Path(path)
    identity=hashlib.sha256(json.dumps(expected_ids,separators=(',',':')).encode()).hexdigest()
    if identity!=expected_identity_hash: raise ValueError('Expected identity hash mismatch')
    if type(expected_ids) is not list or len(expected_ids)>2782 or any(type(v) is not str or not v for v in expected_ids) or expected_ids!=sorted(set(expected_ids)):
        raise ValueError('Invalid expected IDs')
    if (path/'complete.json').stat().st_size>65536: raise ValueError('Footer exceeds bound')
    with (path/'complete.json').open('rb') as footer_file: footer_raw=footer_file.read(65537)
    if len(footer_raw)>65536: raise ValueError('Footer exceeds bound')
    footer=json.loads(footer_raw)
    digest=hashlib.sha256(); total=0; count=0
    with (path/'pairs.bin').open('rb') as source:
        def read(n):
            nonlocal total
            data=source.read(n)
            if len(data)!=n: raise ValueError('Truncated binary ledger')
            digest.update(data); total+=n
            return data
        prefix=read(12)
        if prefix[:8]!=b'BLQC0001': raise ValueError('Foreign binary format')
        length=struct.unpack('<I',prefix[8:])[0]
        if length>1024*1024: raise ValueError('Header exceeds bound')
        header=json.loads(read(length))
        if set(header)!={'schema','ids','config','reservedDerivedBytes','recordBytes'} or header['schema']!='biolens-qc-binary/1' or type(header['recordBytes']) is not int or header['recordBytes']!=24:
            raise ValueError('Invalid header schema')
        if header['ids']!=expected_ids or json.dumps(header['config'],sort_keys=True,allow_nan=False)!=json.dumps(expected_config,sort_keys=True,allow_nan=False):
            raise ValueError('Foreign identity/configuration')
        if type(header['reservedDerivedBytes']) is not int or not 0<=header['reservedDerivedBytes']<=512*1024*1024:
            raise ValueError('Invalid reservation')
        for a in range(len(expected_ids)):
            for b in range(a+1,len(expected_ids)):
                raw=read(24)
                aa,bb,common,ha,hb,status,reserved,coefficient=struct.unpack('<IIHHHBBd',raw)
                if (aa,bb)!=(a,b) or reserved!=0 or status not in (0,1) or max(common,ha,hb)>23770 or max(ha,hb)>common:
                    raise ValueError('Invalid canonical record')
                if (status==0)!=(common*10>=23770*9 and min(ha,hb)>0):
                    raise ValueError('Status contradicts count gate')
                if status==1:
                    if raw[-8:]!=bytes.fromhex('000000000000f87f'): raise ValueError('Unknown coefficient is not canonical NaN')
                elif not math.isfinite(coefficient): raise ValueError('Assessable coefficient is not finite')
                count+=1
        if source.read(1): raise ValueError('Extra record bytes')
    expected={'complete':True,'durableCount':count,'sha256':digest.hexdigest(),
              'binaryBytes':total,'reservedDerivedBytes':header['reservedDerivedBytes'],
              'footerBytes':len(footer_raw),'combinedBytes':total+len(footer_raw)+header['reservedDerivedBytes']}
    if footer!=expected or any(type(footer.get(key)) is not type(value) for key,value in expected.items()) or footer['complete'] is not True:
        raise ValueError('Incomplete/altered footer or hash/count')
    if expected['combinedBytes']>512*1024*1024: raise ValueError('Combined byte budget exceeded')
    return expected
