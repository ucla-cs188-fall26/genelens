"""Independent graph/retention reconstruction. No producer consume calls."""
import collections
import csv
import hashlib
import importlib.util
import io
import json
import math
import pathlib
import re
import struct

HERE=pathlib.Path(__file__).parent


def reconstruct(samples,rows,known_edges,concerns):
    """Pure synthetic-testable reconstruction from canonical ledger records."""
    if type(samples) is not dict or len(samples)>2782 or any(type(name) is not str or not name for name in samples): raise ValueError('Bounded literal source IDs required')
    ids=sorted(samples); n=23770
    for count in samples.values():
        if type(count) is not dict or set(count)!={'called','hets'} or any(type(v) is not int for v in count.values()) or not 0<=count['hets']<=count['called']<=n: raise ValueError('Literal sample counts required')
    parent=list(range(len(ids))); index={name:i for i,name in enumerate(ids)}
    def root(i):
        while parent[i]!=i:
            parent[i]=parent[parent[i]]; i=parent[i]
        return i
    edges=0
    def join(a,b):
        nonlocal edges
        if a not in index or b not in index or a==b: raise ValueError('Foreign known relation')
        edges+=1
        if edges>100000: raise ValueError('All relation edge bound')
        aa,bb=root(index[a]),root(index[b]); parent[max(aa,bb)]=min(aa,bb)
    for a,b in known_edges:
        join(a,b)
    if type(concerns) not in (list,tuple) or any(type(name) is not str or name not in samples for name in concerns) or len(set(concerns))!=len(concerns): raise ValueError('Foreign concern authority')
    eligible={name for name in ids if samples[name]['called']*10>=n*9}
    exclusions=[{'sample':name,'reason':'fixed-panel-sample-coverage'} for name in ids if name not in eligible]
    concerned={root(index[name]) for name in concerns}
    for name in ids:
        if root(index[name]) in concerned:
            eligible.discard(name); exclusions.append({'sample':name,'reason':'documented-pedigree-concern-component'})
    iterator=iter(rows); processed=unknown=0
    for i,a in enumerate(ids):
        for b in ids[i+1:]:
            try: row=next(iterator)
            except StopIteration as error: raise ValueError('Incomplete canonical binary census') from error
            if type(row) is not dict or set(row)!={'a','b','common','hetA','hetB','coefficient'} or (row['a'],row['b'])!=(a,b): raise ValueError('Noncanonical ledger identity')
            common,ha,hb=row['common'],row['hetA'],row['hetB']
            if any(type(v) is not int for v in (common,ha,hb)): raise ValueError('Literal pair counts required')
            if not max(0,samples[a]['called']+samples[b]['called']-n)<=common<=min(samples[a]['called'],samples[b]['called']): raise ValueError('Impossible overlap')
            for h,name in ((ha,a),(hb,b)):
                if not max(0,samples[name]['hets']-(samples[name]['called']-common))<=h<=min(common,samples[name]['hets']): raise ValueError('Impossible pair heterozygosity')
            assessable=common*10>=n*9 and min(ha,hb)>0
            coefficient=row['coefficient']
            if assessable:
                if type(coefficient) not in (int,float) or not math.isfinite(coefficient): raise ValueError('Finite assessable coefficient required')
                if coefficient>2**-4.5: join(a,b)
            else:
                if coefficient is not None: raise ValueError('Unknown is not zero')
                unknown+=1
                if a in eligible and b in eligible:
                    loser=max((a,b),key=lambda name:(-samples[name]['called'],-samples[name]['hets'],name))
                    eligible.remove(loser); exclusions.append({'sample':loser,'reason':'unassessable-retained-pair','pair':[a,b]})
            processed+=1
    sentinel=object()
    if next(iterator,sentinel) is not sentinel: raise ValueError('Extra binary row')
    concerned={root(index[name]) for name in concerns}
    already={row['sample'] for row in exclusions if row['reason']=='documented-pedigree-concern-component'}
    components=collections.defaultdict(list)
    for name in ids:
        component=root(index[name]); components[component].append(name)
        if component in concerned:
            eligible.discard(name)
            if name not in already: exclusions.append({'sample':name,'reason':'documented-pedigree-concern-component'})
    return {'processedPairs':processed,'unknownPairs':unknown,'retained':sorted(eligible),
            'exclusions':exclusions,'allSourceComponents':list(components.values())}


def binary_rows(path,ids):
    """Independent format iteration AFTER structural verifier accepted bytes."""
    with pathlib.Path(path).open('rb') as source:
        prefix=source.read(12)
        if len(prefix)!=12 or prefix[:8]!=b'BLQC0001': raise ValueError('Binary ledger prefix')
        length=struct.unpack('<I',prefix[8:])[0]
        if length>1048576: raise ValueError('Header bound')
        header=source.read(length)
        if len(header)!=length or json.loads(header)['ids']!=ids: raise ValueError('Ledger source identity mismatch')
        for a in range(len(ids)):
            for b in range(a+1,len(ids)):
                raw=source.read(24)
                if len(raw)!=24: raise ValueError('Partial pair ledger')
                aa,bb,common,ha,hb,status,reserved,coefficient=struct.unpack('<IIHHHBBd',raw)
                if (aa,bb)!=(a,b) or reserved or status not in (0,1): raise ValueError('Canonical binary record')
                if status and raw[-8:]!=bytes.fromhex('000000000000f87f'): raise ValueError('Unknown NaN identity')
                yield {'a':ids[a],'b':ids[b],'common':common,'hetA':ha,'hetB':hb,'coefficient':None if status else coefficient}
        if source.read(1): raise ValueError('Extra binary bytes')


def authoritative_relations(metadata,pedigree,panel_ids,sgdp_ids,parser):
    """Reparse literal repository aliases and ALL pedigree nodes independently."""
    rows=list(csv.DictReader(io.StringIO(metadata.decode('latin1')),delimiter='\t'))
    byid={row['SGDP_ID']+'.DG':row for row in rows}
    if len(byid)!=len(rows): raise ValueError('Duplicate metadata identities')
    aliases={name:{'1KG:'+name} for name in panel_ids}
    for name in sgdp_ids:
        row=byid[name]
        if row['Embargo']!='FullyPublic' or row['SGDP-lite category: X=FullyPublic, Y=SignedLetterNoDelay, Z=SignedLetterDelay, DO_NOT_USE=do.not.use']!='X': raise ValueError('Nonpublic source')
        for token in re.split(r'[\s,;/]+',row['Sample_ID']+';'+row['Sample_ID(Aliases)']):
            if re.search(r'(?:HGDP|HG|NA)\d+',token) and not re.fullmatch(r'(?:HGDP|HG|NA)\d+',token): raise ValueError('Ambiguous alias')
            if re.fullmatch(r'(?:HGDP|HG|NA)\d+',token): aliases.setdefault(token,set()).add('SGDP:'+name)
    allids={line.split('\t')[1] for line in pedigree.decode().splitlines()[1:] if line.strip()}
    universe=panel_ids+sorted(allids-set(panel_ids))
    parsed=parser.parse(pedigree,universe)
    concerns={item['sample'] for key in ('comments','relationAnnotations') for item in parsed.get(key,[])}
    edges=set(); excluded=set()
    for group in parsed['relatedComponents']+[[i] for i in range(len(universe))]:
        members=sorted({sample for i in group for sample in aliases.get(universe[i],set())})
        for member in members[1:]: edges.add((members[0],member))
        if concerns.intersection(universe[i] for i in group): excluded.update(members)
    for members in aliases.values():
        ordered=sorted(members)
        for member in ordered[1:]: edges.add((ordered[0],member))
    return sorted(edges),sorted(excluded)
