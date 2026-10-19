"""Pure local cost planner; no network/VCF reads or actual dataset authority."""
import struct
from bisect import bisect_right
AUTHORITY=None
FILE_SIZE=59465212964
LINK_CAP=100000


def require_authority():
    raise ValueError('Pinned accepted mapping ledger/index authority missing; no actual cost run.')


class Cursor:
    def __init__(self,raw): self.raw,self.pos=raw,0
    def take(self,n):
        if n<0 or n>len(self.raw)-self.pos: raise ValueError('Truncated TBI.')
        out=self.raw[self.pos:self.pos+n]; self.pos+=n; return out
    def unpack(self,fmt): return struct.unpack(fmt,self.take(struct.calcsize(fmt)))
    def count(self,cap):
        n,=self.unpack('<i')
        if not 0<=n<=cap: raise ValueError('TBI count cap.')
        return n


def virtual(value):
    block,within=value>>16,value&65535
    if block>FILE_SIZE or (block==FILE_SIZE and within): raise ValueError('TBI offset outside VCF.')


def parse_tbi(raw):
    # Input must ALREADY be CRC/ISIZE/EOF-validated under pinned BGZF stage.
    if len(raw)>2*1024*1024: raise ValueError('Inflated index cap.')
    c=Cursor(raw)
    if c.take(4)!=b'TBI\x01': raise ValueError('TBI magic.')
    refs=c.count(100)
    if c.unpack('<6i')!=(2,1,2,0,35,0): raise ValueError('Exact VCF TBI config required.')
    namesraw=c.take(c.count(65536))
    if not namesraw.endswith(b'\0'): raise ValueError('TBI names terminator.')
    names=namesraw[:-1].decode('utf-8',errors='strict').split('\0')
    if len(names)!=refs or len(set(names))!=refs or any(not n for n in names) or 'chr22' not in names:
        raise ValueError('TBI names/chr22.')
    output={}; nb=nc=nl=0
    for name in names:
        bins={}; count=c.count(40000); nb+=count
        if nb>80000: raise ValueError('Combined bin cap.')
        for _ in range(count):
            number,=c.unpack('<I'); chunks=c.count(100000); nc+=chunks
            if number in bins or number>37450 or number==37449 or nc>100000: raise ValueError('TBI bin/chunk bounds.')
            if chunks*16>len(raw)-c.pos: raise ValueError('TBI chunk truncation.')
            pairs=[c.unpack('<2Q') for _ in range(chunks)]
            if number==37450:
                if chunks!=2: raise ValueError('Pseudo-bin shape.')
                virtual(pairs[0][0]); virtual(pairs[0][1])
                if pairs[0][0]>pairs[0][1]: raise ValueError('Pseudo-bin reversed offset pair.')
            else:
                previous=0
                for start,end in pairs:
                    virtual(start); virtual(end)
                    if start>end or start<previous: raise ValueError('Invalid ordinary chunks.')
                    previous=start
            bins[number]=pairs
        intervals=c.count(100000); nl+=intervals
        if nl>100000 or intervals*8>len(raw)-c.pos: raise ValueError('Linear bounds.')
        linear=[c.unpack('<Q')[0] for _ in range(intervals)]
        for value in linear: virtual(value)
        output[name]={'bins':bins,'linear':linear}
    tail=len(raw)-c.pos
    if tail==8: c.take(8)
    if c.pos!=len(raw): raise ValueError('TBI trailing bytes.')
    return output


def reg2bins(position0):
    if type(position0) is not int or not 0<=position0<2**29: raise ValueError('TBI target bounds.')
    return [0,1+(position0>>26),9+(position0>>23),73+(position0>>20),585+(position0>>17),4681+(position0>>14)]


def cost(ledger,index,physical_cap=1024*1024,link_cap=LINK_CAP):
    if 'chr22' not in index: raise ValueError('Missing chr22 index.')
    if type(physical_cap) is not int or physical_cap<65536: raise ValueError('Physical range cap.')
    links=[]; statuses=[]; spans=[]
    bins,linear=index['chr22']['bins'],index['chr22']['linear']
    for row in ledger['rows']:
        slot=row['slot']
        if row['status']!='mapped':
            statuses.append([slot,'mapping-missing']); continue
        if row['forward']['contig']!='chr22':
            statuses.append([slot,'not-chr22']); continue
        position=row['forward']['position0']
        lower=linear[position>>14] if (position>>14)<len(linear) else 0
        retained=0
        for number in reg2bins(position):
            for ordinal,(begin,end) in enumerate(bins.get(number,[])):
                if end<=lower: continue
                virtual(begin); virtual(end)
                if begin>end: raise ValueError('Reversed query chunk.')
                if len(links)>=link_cap: raise ValueError('Target-chunk link cap; no truncation.')
                start=begin>>16; stop=min(FILE_SIZE,(end>>16)+65536)
                if start>=stop: raise ValueError('Empty/invalid physical chunk.')
                links.append([slot,number,ordinal,begin,end,start,stop])
                spans.append((start,stop)); retained+=1
        statuses.append([slot,'index-candidates' if retained else 'no-index-candidate-unknown-call'])
    unions=[]
    for start,stop in sorted(set(spans)):
        if unions and start<=unions[-1][1]: unions[-1][1]=max(unions[-1][1],stop)
        else: unions.append([start,stop])
    union_starts=[span[0] for span in unions]
    for link in links:
        i=bisect_right(union_starts,link[5])-1
        if i<0 or link[6]>unions[i][1]: raise ValueError('Chunk lost from union.')
        link.append(i)
    return {'schema':'biolens-chr22-index-cost/1','markerStatuses':statuses,'markerChunkLinks':links,
            'compressedUnions':unions,'uniqueCompressedUpperBoundBytes':sum(b-a for a,b in unions),
            'logicalUnionCount':len(unions),'physicalRequestUpperBoundCount':sum((b-a+physical_cap-1)//physical_cap for a,b in unions),
            'physicalRequestCap':physical_cap,'genotypesRead':False,'missingIsReference':False,
            'scientificAcceptance':False}


if __name__=='__main__': require_authority()
