"""Bounded observational inventory capability; no CLI/default authority or reads."""
import hashlib
import os
from pathlib import Path
import stat
import sys
from dataclasses import dataclass
from weakref import WeakValueDictionary

DIRECTORY = 'D:/BioLens-Verification-Archive/gnomad-source-id-evidence-graph-v2'
NAMES = ('completed.json', 'evidence-graph.json.gz', 'failure-or-incomplete.json')
ACTUAL_AUTHORITY = None
_snapshots=WeakValueDictionary()

def _codec(codec):
    module = sys.modules.get('_biolens_standard_json_resource_v2')
    expected = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standard-json-resource-v2.py')
    if module is None or os.path.normcase(os.path.abspath(getattr(module, '__file__', ''))) != os.path.normcase(expected) or type(codec) is not module.ResourceCodec or type(codec.budget) is not module.LogicalBufferBudget:
        raise ValueError('Exact preinstalled canonical codec required')
    module._budget(codec.budget)
    return codec

def _ordinary(info, directory):
    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0)&1024 or not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)):
        raise ValueError('Ordinary nonreparse inventory directory/file required')

def _identity(info):
    return tuple((key, getattr(info, key)) for key in ('st_dev','st_ino','st_mode','st_size','st_mtime_ns','st_ctime_ns','st_birthtime_ns','st_birthtime') if hasattr(info,key))

@dataclass(frozen=True)
class InventorySnapshot:
    directory: str
    ancestors: tuple
    files: tuple
    names_sha256: str
    _codec: object

def _scan(directory, codec, observe):
    # Logical requested path/name/snapshot buffers, not Python object heap/RSS.
    # Reserve a fixed upper allowance before constructing bounded lexical paths.
    # Each materialized ancestor can retain nearly the complete directory path.
    # Charge all128 upper-bound paths plus target/working copies before Path().
    codec.budget.reserve(4*(len(directory)+1)*(128+3)+128*2048, secondary=True)
    target=Path(directory)
    ancestors=tuple(reversed(target.parents))+(target,)
    if len(ancestors)>128: raise ValueError('Bounded ancestor depth')
    before=[]
    for ancestor in ancestors:
        info=ancestor.lstat();_ordinary(info,True);before.append(_identity(info))
    files={}
    with os.scandir(directory) as entries:
        for index in range(4):
            # next() may allocate a name and its full path, even on rejection.
            codec.budget.reserve(4*(4096+1024)+2048, secondary=True)
            try: entry=next(entries)
            except StopIteration: break
            if index==3 or entry.name not in NAMES or entry.name in files:
                raise ValueError('Exact three inventory filenames only; excess refused')
            info=entry.stat(follow_symlinks=False);_ordinary(info,False)
            # Windows DirEntry.stat and Path.lstat expose different timestamp
            # semantics. Retain entry type checks, but compare one own method
            # across time rather than dropping fields or guessing equivalence.
            baseline=(target/entry.name).lstat();_ordinary(baseline,False)
            files[entry.name]=_identity(baseline)
    if set(files)!=set(NAMES): raise ValueError('Missing exact graph inventory file')
    if observe: observe('after-enumeration')
    for ancestor,identity in zip(ancestors,before):
        info=ancestor.lstat();_ordinary(info,True)
        if _identity(info)!=identity: raise ValueError('Inventory ancestor changed')
    for name,identity in files.items():
        info=(target/name).lstat();_ordinary(info,False)
        if _identity(info)!=identity: raise ValueError('Inventory file changed')
    for ancestor,identity in zip(ancestors,before):
        info=ancestor.lstat();_ordinary(info,True)
        if _identity(info)!=identity: raise ValueError('Inventory ancestor changed after file observations')
    # This digest identifies the exact name set, NOT file bytes/content pins.
    codec.budget.reserve(1024, secondary=True)
    codec.budget.reserve(64, secondary=True)
    digest=hashlib.sha256(b'\0'.join(name.encode('ascii') for name in NAMES)).hexdigest()
    snapshot=InventorySnapshot(directory,tuple(before),tuple((name,files[name]) for name in NAMES),digest,codec)
    _snapshots[id(snapshot)]=snapshot
    return snapshot

def inspect_graph_inventory(authority, resource_codec, *, observe=None):
    codec=_codec(resource_codec)
    def inspect():
        if type(authority) is not dict or set(authority)!={'evidenceMode','directory'} or authority['evidenceMode'] not in ('SIMULATED','ROOT_REVIEWED_METADATA'):
            raise ValueError('Explicit inventory authority required')
        directory=authority['directory']
        if type(directory) is not str or not 0<len(directory)<=4096 or '\0' in directory or directory.count('/')+directory.count('\\')>127:
            raise ValueError('Bounded fixed absolute directory')
        # Bound lexical parsing allocation before constructing Path.
        codec.budget.reserve(4*4096, secondary=True)
        target=Path(directory)
        if not target.is_absolute() or '..' in target.parts: raise ValueError('Absolute nontraversing directory')
        if authority['evidenceMode']=='ROOT_REVIEWED_METADATA' and directory!=DIRECTORY:
            raise ValueError('Only fixed approved actual graph directory')
        if observe is not None and not callable(observe): raise ValueError('Trusted observer type')
        return _scan(directory,codec,observe)
    return codec._guard(inspect)

def recheck_graph_inventory(snapshot, resource_codec, *, observe=None):
    codec=_codec(resource_codec)
    def recheck():
        if type(snapshot) is not InventorySnapshot or _snapshots.get(id(snapshot)) is not snapshot or snapshot._codec is not codec:
            raise ValueError('Original same-codec inventory capability required')
        current=_scan(snapshot.directory,codec,observe)
        if current!=snapshot: raise ValueError('Retained graph inventory changed during input work')
        return snapshot
    return codec._guard(recheck)
