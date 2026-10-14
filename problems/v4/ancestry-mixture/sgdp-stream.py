"""Bounded CRCchecked record streaming; no variant semantic interpretation."""
import importlib.util
import pathlib
import struct

HERE=pathlib.Path(__file__).parent


def load(name,file):
    spec=importlib.util.spec_from_file_location(name,HERE/file)
    result=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


bcf=load('bcf','bcf-marker.py')
transport=load('frame-boundary','probe-sgdp-coverage20.py')


def records(payloads,skip=0,record_limit=2000000):
    compressed,carry=b'',b''
    count=0
    for raw in payloads:
        if len(raw)>1048576:
            raise ValueError('Physicalpayload1MiB bound')
        compressed+=raw
        whole=transport.complete_frames(compressed)
        offset=0
        while offset<whole:
            extra_length=struct.unpack_from('<H',compressed,offset+10)[0]
            extra=bcf.Reader(compressed[offset+12:offset+12+extra_length])
            size=None
            while extra.pos<len(extra.raw):
                name=extra.take(2)
                length=extra.unpack('<H')[0]
                value=extra.take(length)
                if name==b'BC' and length==2:
                    size=struct.unpack('<H',value)[0]+1
            if size is None:
                raise ValueError('MissingBGZFframe size')
            decoded=bcf.bgzf_prefix(compressed[offset:offset+size],maximum=65536)
            offset+=size
            if skip:
                if len(decoded)<skip:
                    raise ValueError('Virtualoffsetoutsidefirstframe')
                decoded,skip=decoded[skip:],0
            carry+=decoded
            if len(carry)>2097160+65536:
                raise ValueError('Recordcarry bound')
            cursor=0
            while cursor+8<=len(carry):
                shared_size,individual_size=struct.unpack_from('<II',carry,cursor)
                if not 24<=shared_size<=1048576 or individual_size>1048576:
                    raise ValueError('Recordshared/individual1MiB bound')
                end=cursor+8+shared_size+individual_size
                if end>len(carry):
                    break
                count+=1
                if count>record_limit:
                    raise ValueError('Recordcount bound')
                yield carry[cursor+8:cursor+8+shared_size],carry[cursor+8+shared_size:end]
                cursor=end
            carry=carry[cursor:]
        compressed=compressed[whole:]
        if len(compressed)>65535:
            raise ValueError('Compressedframecarry bound')
    # Incomplete finalframe/record is carry, NOT a completed record or REF call.
