"""Bounded BCF2.2/CSI primitives for a single public-marker transport probe.

Primary contracts: samtools hts-specs VCFv4.5 section 6; CSIv1.
Not a general variant importer and never converts absent records into REF calls.
"""
import math
import struct
import zlib

END = 'END_OF_VECTOR'


def bgzf_prefix(raw, maximum=8388608):
    """Complete CRC-checked frames only; retain incomplete trailing frame for carry."""
    cursor, output = 0, bytearray()
    while cursor+18 <= len(raw):
        if raw[cursor:cursor+4] != b'\x1f\x8b\x08\x04':
            raise ValueError('BGZF header mismatch')
        extra_length = struct.unpack_from('<H', raw, cursor+10)[0]
        if cursor+12+extra_length > len(raw):
            break
        extra = Reader(raw[cursor+12:cursor+12+extra_length])
        block_size = None
        while extra.pos < len(extra.raw):
            name, length = extra.take(2), extra.unpack('<H')[0]
            value = extra.take(length)
            if name == b'BC' and length == 2:
                block_size = struct.unpack('<H', value)[0]+1
        if block_size is None or not 18 <= block_size <= 65536:
            raise ValueError('Invalid BGZF block size')
        if cursor+block_size > len(raw):
            break
        inflater = zlib.decompressobj(31)
        decoded = inflater.decompress(raw[cursor:cursor+block_size], 65537)
        if len(decoded) > 65536 or not inflater.eof or inflater.unconsumed_tail or inflater.unused_data:
            raise ValueError('BGZF frame/CRC bounds')
        output.extend(decoded)
        if len(output) > maximum:
            raise ValueError('Variant inflation budget exceeded')
        cursor += block_size
    return bytes(output)


class Reader:
    def __init__(self, raw):
        self.raw, self.pos = raw, 0

    def take(self, count):
        if count < 0 or self.pos+count > len(self.raw):
            raise ValueError('Truncated BCF/CSI payload')
        result = self.raw[self.pos:self.pos+count]
        self.pos += count
        return result

    def unpack(self, fmt):
        return struct.unpack(fmt, self.take(struct.calcsize(fmt)))

    def descriptor(self):
        byte = self.take(1)[0]
        count, kind = byte >> 4, byte & 15
        if count == 15:
            extension = self.typed()
            if len(extension) != 1 or type(extension[0]) is not int or not 15 <= extension[0] <= 1048576:
                raise ValueError('Invalid extended vector length')
            count = extension[0]
        if kind not in (0, 1, 2, 3, 5, 7) or (kind == 0 and count):
            raise ValueError('Unsupported BCF type')
        return count, kind

    def values(self, count, kind):
        if kind == 7:
            return self.take(count).decode('ascii')
        result = []
        for _ in range(count):
            if kind in (1, 2, 3):
                value = self.unpack({1:'<b', 2:'<h', 3:'<i'}[kind])[0]
                minimum = -(1 << ({1:8, 2:16, 3:32}[kind]-1))
                if value == minimum:
                    value = None
                elif value == minimum+1:
                    value = END
                elif value < minimum+8:
                    raise ValueError('Reserved integer value')
            elif kind == 5:
                bits = self.unpack('<I')[0]
                if bits == 0x7f800001:
                    value = None
                elif bits == 0x7f800002:
                    value = END
                elif 0x7f800003 <= bits <= 0x7f800007:
                    raise ValueError('Reserved float value')
                else:
                    value = struct.unpack('<f', struct.pack('<I', bits))[0]
                    if not math.isfinite(value):
                        raise ValueError('Nonfinite scientific value')
            else:
                raise ValueError('Invalid value type')
            result.append(value)
        if END in result:
            first = result.index(END)
            if any(value != END for value in result[first:]):
                raise ValueError('Value after vector end')
            result = result[:first]
        return result

    def typed(self):
        count, kind = self.descriptor()
        return self.values(count, kind)


def scalar(value):
    if not isinstance(value, list) or len(value) != 1 or type(value[0]) is not int:
        raise ValueError('Expected integer dictionary key')
    return value[0]


def record(shared, individual, sample_count):
    reader = Reader(shared)
    chromosome, position, rlen = reader.unpack('<3i')
    reader.take(4)  # QUAL is not used for genotype inference.
    infos, alleles, packed = reader.unpack('<HHI')
    samples, formats = packed & 0xffffff, packed >> 24
    if samples != sample_count or chromosome != 0 or position < 0 or rlen <= 0 or not 1 <= alleles <= 100:
        raise ValueError('Unexpected record identity/dimensions')
    reader.typed()
    bases = [reader.typed() for _ in range(alleles)]
    if any(type(base) is not str or not base for base in bases):
        raise ValueError('Invalid REF/ALT')
    reader.typed()
    for _ in range(infos):
        scalar(reader.typed())
        reader.typed()
    if reader.pos != len(shared):
        raise ValueError('Shared record trailing bytes')
    result = {'position': position+1, 'alleles': bases, 'sampleCount': samples}
    reader = Reader(individual)
    fields = {}
    for _ in range(formats):
        key = scalar(reader.typed())
        if key in fields:
            raise ValueError('Duplicate FORMAT key')
        count, kind = reader.descriptor()
        fields[key] = {'kind': kind, 'values': [reader.values(count, kind) for _ in range(samples)]}
    if reader.pos != len(individual):
        raise ValueError('Individual record trailing bytes')
    result['fields'] = fields
    return result


def dosage(gt, kind):
    if kind not in (1, 2, 3) or len(gt) != 2:
        raise ValueError('Diploid integer GT required')
    decoded = []
    for value in gt:
        if value is not None and type(value) is not int:
            raise ValueError('GT must be literal integer or missing')
        if value is None or value in (0, 1):
            decoded.append(None)
        elif type(value) is int and value >= 2 and value >> 1 in (1, 2):
            decoded.append((value >> 1)-1)
        else:
            raise ValueError('Unsupported GT allele encoding')
    return None if None in decoded else sum(decoded)


def point_chunks(raw, position):
    reader = Reader(raw)
    if reader.take(4) != b'CSI\x01':
        raise ValueError('CSI magic mismatch')
    shift, depth, aux = reader.unpack('<3i')
    if not 0 <= shift <= 20 or not 0 <= depth <= 8 or not 0 <= aux <= 1048576:
        raise ValueError('CSI bounds')
    reader.take(aux)
    if reader.unpack('<i')[0] != 1:
        raise ValueError('Expected one chr21 reference')
    count = reader.unpack('<i')[0]
    if not 0 <= count <= 100000:
        raise ValueError('CSI bin bound')
    wanted = {(8**level-1)//7 + ((position-1) >> (shift+3*(depth-level))) for level in range(depth+1)}
    chunks, matched = [], []
    for _ in range(count):
        bin_id, lower, n = reader.unpack('<IQi')
        if not 0 <= n <= 100000:
            raise ValueError('CSI chunk bound')
        pairs = [reader.unpack('<QQ') for _ in range(n)]
        if bin_id in wanted:  # Pseudobins are deliberately not in the query set.
            matched.append({'bin': bin_id, 'loffset': lower, 'chunks': pairs})
            chunks.extend((max(begin, lower), end) for begin, end in pairs if end > lower and end > begin)
    if len(raw)-reader.pos not in (0, 8):
        raise ValueError('CSI trailing bytes')
    return sorted(set(chunks)), matched
