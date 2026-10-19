"""Pure source algorithms. Missing chain/reference authority forbids actual IO."""
from bisect import bisect_right
from collections import Counter
AUTHORITY=None
MARKER_SHA256='d2abfc35d67d4955159d0c4ed067b54861651ababb0f4efa43977594f9ba297d'
MAX_CHAIN_BYTES=16*1024*1024
MAX_BLOCKS=100000
COMPLEMENT=str.maketrans('ACGT','TGCA')


def require_authority():
    # No callable dataset CLI until actual chain/reference resource plan exists.
    raise ValueError('Chain/reference authority missing; actual mapping forbidden.')


def parse_chain(text):
    try:
        raw = text.encode('ascii')
    except UnicodeEncodeError as error:
        raise ValueError('Chain ID/header/block must contain ASCII only.') from error
    if len(raw)>MAX_CHAIN_BYTES: raise ValueError('Chain byte cap.')
    lines=iter(text.splitlines())
    blocks=[]; ids=set()
    for line in lines:
        if not line.strip(): continue
        h=line.split()
        if len(h)!=13 or h[0]!='chain': raise ValueError('Chain header shape.')
        _,score,tc,ts,tstrand,tstart,tend,qc,qs,qstrand,qstart,qend,identity=h
        # Explicit strict ASCII unsigned64 identifier subset, never inferred IDs.
        if not identity.isascii() or not identity.isdecimal() or int(identity)>2**64-1:
            raise ValueError('Chain ID must be ASCII unsigned64 decimal.')
        score,ts,tstart,tend,qs,qstart,qend=map(int,(score,ts,tstart,tend,qs,qstart,qend))
        if int(identity) in ids or score<0 or tstrand!='+' or qstrand not in ('+','-'):
            raise ValueError('Duplicate ID/unsupported chain strand.')
        ids.add(int(identity))
        if not (0<=tstart<tend<=ts and 0<=qstart<qend<=qs): raise ValueError('Chain bounds.')
        t,q=tstart,qstart
        for block_line in lines:
            b=block_line.split()
            if len(b) not in (1,3): raise ValueError('Chain block/terminal shape.')
            numbers=list(map(int,b)); size=numbers[0]
            if size<=0 or t+size>tend or q+size>qend: raise ValueError('Chain block bounds.')
            if len(blocks)>=MAX_BLOCKS: raise ValueError('Chain block cap.')
            blocks.append({'chainId':identity,'sourceContig':tc,'sourceStart':t,'sourceEnd':t+size,
                           'destinationContig':qc,'destinationSize':qs,'queryStart':q,'strand':qstrand})
            t+=size; q+=size
            if len(b)==1:
                if (t,q)!=(tend,qend): raise ValueError('Chain terminal endpoint mismatch.')
                break
            dt,dq=numbers[1:]
            if dt<0 or dq<0: raise ValueError('Negative chain gap.')
            t+=dt; q+=dq
        else: raise ValueError('Unterminated chain.')
    return blocks


def map_position(blocks,contig,position):
    matches=[]
    for b in blocks:
        if b['sourceContig']==contig and b['sourceStart']<=position<b['sourceEnd']:
            query=b['queryStart']+position-b['sourceStart']
            destination=query if b['strand']=='+' else b['destinationSize']-query-1
            matches.append({'contig':b['destinationContig'],'position0':destination,
                            'strand':b['strand'],'chainId':b['chainId']})
    return matches


class ChainIndex:
    def __init__(self,blocks):
        self.groups={}
        for block in blocks: self.groups.setdefault(block['sourceContig'],[]).append(block)
        for contig,group in self.groups.items():
            group.sort(key=lambda b:(b['sourceStart'],b['sourceEnd'],b['chainId']))
            ends=[]; maximum=0
            for b in group:
                maximum=max(maximum,b['sourceEnd']); ends.append(maximum)
            self.groups[contig]=(group,[b['sourceStart'] for b in group],ends)
    def query(self,contig,position):
        group,starts,ends=self.groups.get(contig,([],[],[]))
        i=bisect_right(starts,position)-1; relevant=[]
        while i>=0 and ends[i]>position:
            if group[i]['sourceEnd']>position: relevant.append(group[i])
            i-=1
        return map_position(relevant,contig,position)


def harmonize(markers,forward,reverse,source_bases,destination_bases,aliases,expected=23770):
    if len(markers)!=expected: raise ValueError('Original marker denominator changed.')
    forward_index,reverse_index=ChainIndex(forward),ChainIndex(reverse)
    original_counts=Counter(markers)
    rows=[]
    for slot,original in enumerate(markers):
        row={'slot':slot,'originalMarker':original,'status':'missing','reason':None}
        rows.append(row)
        if original_counts[original]>1:
            row['reason']='duplicate-original-marker'; continue
        fields=original.split(':')
        if len(fields)!=4:
            row['reason']='malformed-original-marker'; continue
        chrom,pos,ref,alt=fields
        try: pos=int(pos)
        except ValueError: row['reason']='invalid-original-position'; continue
        if pos<=0 or ref not in 'ACGT' or alt not in 'ACGT' or len(ref)!=1 or len(alt)!=1 or ref==alt:
            row['reason']='unsupported-original-alleles-or-position'; continue
        if chrom not in aliases:
            row['reason']='unreviewed-contig-alias'; continue
        contig=aliases[chrom]
        mappings=forward_index.query(contig,pos-1)
        if len(mappings)!=1:
            row['reason']='nonunique-or-absent-forward'; continue
        mapped=mappings[0]
        row['forward']=mapped
        back=reverse_index.query(mapped['contig'],mapped['position0'])
        if len(back)!=1 or back[0]['contig']!=contig or back[0]['position0']!=pos-1 or back[0]['strand']!=mapped['strand']:
            row['reason']='nonunique-or-inexact-reciprocal'; continue
        row['reverse']=back[0]
        if source_bases.get((contig,pos-1))!=ref:
            row['reason']='source-reference-unverified-or-mismatch'; continue
        transformed_ref=ref.translate(COMPLEMENT) if mapped['strand']=='-' else ref
        transformed_alt=alt.translate(COMPLEMENT) if mapped['strand']=='-' else alt
        base=destination_bases.get((mapped['contig'],mapped['position0']))
        if base not in (transformed_ref,transformed_alt):
            row['reason']='destination-reference-unverified-or-incompatible'; continue
        row.update(status='mapped',reason=None,ref38=base,
                   alt38=transformed_alt if base==transformed_ref else transformed_ref,
                   dosageSwap=base==transformed_alt,complement=mapped['strand']=='-',
                   destinationPosition1=mapped['position0']+1)
    return {'schema':'biolens-reciprocal-marker-ledger/1','rows':rows,'denominator':expected,
            'markerSubstitutions':False,'genotypesRead':False,'scientificAcceptance':False}


def transform_dosage(dosage,swap):
    if dosage is None: return None
    if type(dosage) is not int or dosage not in (0,1,2): raise ValueError('Valid diploid dosage or missing required.')
    return 2-dosage if swap else dosage


if __name__=='__main__': require_authority()
