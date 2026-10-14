"""Exclusive D-only bounded binary QC ledger; staged rows are NOT durable."""
import hashlib
import json
import math
import os
import pathlib
import struct

RECORD = struct.Struct('<IIHHHBBd')
LIMIT = 512*1024*1024
NAN = bytes.fromhex('000000000000f87f')


class Ledger:
    def __init__(self, destination, ids, config, reserved_bytes, byte_limit=LIMIT):
        self.path = pathlib.Path(destination)
        if not self.path.is_absolute() or self.path.drive.upper() != 'D:':
            raise ValueError('Explicit absolute D-only destination required')
        archive=pathlib.Path('D:/BioLens-Verification-Archive').resolve(strict=True)
        resolved=self.path.resolve(strict=False)
        if resolved == archive or not resolved.is_relative_to(archive):
            raise ValueError('Destination escapes owned D archive')
        for ancestor in (self.path,*self.path.parents):
            if ancestor.exists() and (ancestor.is_symlink() or getattr(ancestor.stat(),'st_file_attributes',0)&0x400):
                raise ValueError('Reparse ancestors are not allowed')
        self.path=resolved
        if type(reserved_bytes) is not int or type(byte_limit) is not int or not 0 <= reserved_bytes <= byte_limit <= LIMIT:
            raise ValueError('Invalid combined non-resetting byte reservation')
        if type(ids) is not list or len(ids)>2782 or any(type(v) is not str or not v for v in ids) or ids != sorted(set(ids)):
            raise ValueError('Canonical bounded IDs required')
        self.ids = {name:index for index,name in enumerate(ids)}
        self.expected = len(ids)*(len(ids)-1)//2
        self.header = json.dumps({'schema':'biolens-qc-binary/1','ids':ids,'config':config,
                                 'reservedDerivedBytes':reserved_bytes,'recordBytes':24},
                                sort_keys=True,separators=(',',':'),allow_nan=False).encode()
        if len(self.header)>1024*1024:
            raise ValueError('Header budget exceeded')
        self.reserved,self.limit = reserved_bytes,byte_limit
        self.written=self.staged=self.durable=0
        self.batch=bytearray(); self.digest=hashlib.sha256(); self.closed=False
        self._reserve(12+len(self.header))
        self.path.mkdir()  # Exclusive: existing destination is never resumed/reset.
        self.file=(self.path/'pairs.bin').open('xb')
        self._write(b'BLQC0001'+struct.pack('<I',len(self.header))+self.header)
        self.file.flush(); os.fsync(self.file.fileno())

    def _reserve(self, amount):
        if self.reserved+self.written+len(self.batch)+amount>self.limit:
            raise ValueError('Combined encoded-byte budget exceeded before write')

    def _write(self, data):
        if self.file.write(data)!=len(data): raise OSError('Short ledger write')
        self.digest.update(data); self.written+=len(data)

    def __call__(self,row):
        if self.closed or self.staged>=self.expected: raise ValueError('Closed/extra ledger row')
        a,b=self.ids.get(row['a']),self.ids.get(row['b'])
        if a is None or b is None or a>=b: raise ValueError('Foreign/noncanonical IDs')
        # Require the exact canonical triangular order, without materializing it.
        if not hasattr(self,'cursor'): self.cursor=(0,1)
        if (a,b)!=self.cursor: raise ValueError('Noncanonical ledger order')
        counts=[row[key] for key in ('common','hetA','hetB')]
        if any(type(v) is not int or not 0<=v<=23770 for v in counts): raise ValueError('Invalid literal counts')
        unknown=row['status']=='unknown'
        if row['status'] not in ('unknown','assessable'): raise ValueError('Unknown status')
        if unknown == (counts[0]*10>=23770*9 and min(counts[1:])>0):
            raise ValueError('Status contradicts exact coverage/heterozygosity gate')
        coefficient=row['coefficient']
        if unknown and coefficient is not None: raise ValueError('Unknown is not a numeric estimate')
        if not unknown and (type(coefficient) not in (int,float) or not math.isfinite(coefficient)):
            raise ValueError('Finite assessable coefficient required')
        data=RECORD.pack(a,b,*counts,int(unknown),0,0 if unknown else coefficient)
        if unknown: data=data[:-8]+NAN
        self._reserve(len(data)); self.batch.extend(data); self.staged+=1
        self.cursor=(a,b+1) if b+1<len(self.ids) else (a+1,a+2)
        if self.staged-self.durable==4096: self.flush()
        return True  # STAGED ACK ONLY, NOT a durable receipt.

    def flush(self):
        if self.batch:
            self._write(self.batch); self.batch.clear()
            self.file.flush(); os.fsync(self.file.fileno()); self.durable=self.staged

    def finalize(self, count):
        if self.closed or type(count) is not int or count!=self.expected or self.staged!=count:
            raise ValueError('Incomplete census cannot receive acceptance footer')
        self.flush()
        receipt={'complete':True,'durableCount':self.durable,'sha256':self.digest.hexdigest(),
                 'binaryBytes':self.written,'reservedDerivedBytes':self.reserved}
        # Fixed point because decimal digit length can affect footer length.
        converged=False
        for _ in range(16):
            footer=json.dumps(receipt,sort_keys=True,separators=(',',':')).encode()
            if receipt.get('footerBytes')==len(footer) and receipt.get('combinedBytes')==self.reserved+self.written+len(footer):
                converged=True
                break
            receipt['footerBytes']=len(footer)
            receipt['combinedBytes']=self.reserved+self.written+len(footer)
        footer=json.dumps(receipt,sort_keys=True,separators=(',',':')).encode()
        if not converged or len(footer)!=receipt['footerBytes'] or receipt['combinedBytes']!=self.reserved+self.written+len(footer):
            raise ValueError('Footer encoded-length fixed point did not converge')
        self._reserve(len(footer))
        with (self.path/'complete.json').open('xb') as output:
            if output.write(footer)!=len(footer): raise OSError('Short footer write')
            output.flush(); os.fsync(output.fileno())
        self.file.close(); self.closed=True
        return receipt

    def close(self):
        # Deliberately no flush or completion footer on interruption.
        if not self.closed: self.file.close(); self.closed=True
