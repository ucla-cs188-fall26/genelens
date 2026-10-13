"""Bounded primary-source parsers. Not a completed network identity checker.

No automatic acquisition or verified-identity claim is made by this module.
HTTP offsets must come from a validated TBI chunk; never fetch whole VCFs.
"""
import gzip
import io
import re
import struct
import urllib.request
import urllib.parse
import zlib

MAX_REQUEST_BYTES = 262144
MAX_TOTAL_BYTES = 8388608
MAX_REQUESTS = 128
MAX_INFLATED_BYTES = 1048576
MAX_TBI_BYTES = 2097152


class RangeReader:
    def __init__(self):
        self.requests = 0
        self.bytes = 0
        self.validators = {}

    def read(self, url, start, end):
        if not url.startswith("https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/release/20130502/"):
            raise ValueError("Only declared official Phase 3 sources are allowed")
        size = end - start + 1
        if not isinstance(start, int) or not isinstance(end, int) or start < 0 or size < 1 or size > MAX_REQUEST_BYTES:
            raise ValueError("Invalid bounded HTTP range")
        if self.requests >= MAX_REQUESTS or self.bytes + size > MAX_TOTAL_BYTES:
            raise ValueError("Primary-source acquisition budget exceeded")
        self.requests += 1
        request = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}", "Accept-Encoding": "identity"})
        with urllib.request.urlopen(request, timeout=15) as response:
            if response.geturl() != url:
                raise ValueError("Redirected resource is not the declared source")
            if response.status != 206:
                raise ValueError("Source must honor HTTP206; whole-file fallback forbidden")
            match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", response.headers.get("Content-Range", ""))
            if not match or int(match[1]) != start or int(match[2]) != end or int(match[3]) <= end:
                raise ValueError("Unexpected Content-Range")
            if response.headers.get("Content-Encoding", "identity") != "identity":
                raise ValueError("Unexpected transport encoding")
            validator = (response.headers.get("ETag"), response.headers.get("Last-Modified"), int(match[3]))
            if not validator[0] and not validator[1]:
                raise ValueError("Resource requires an ETag or Last-Modified validator")
            if url in self.validators and self.validators[url] != validator:
                raise ValueError("Primary resource changed between chunks")
            self.validators[url] = validator
            data = response.read(size + 1)
            self.bytes += len(data)
            if len(data) != size:
                raise ValueError("Truncated or oversized range")
            return data


def inflate_bounded(data, limit):
    inflater = zlib.decompressobj(31)
    result = inflater.decompress(data, limit + 1)
    if len(result) > limit or inflater.unconsumed_tail or not inflater.eof:
        raise ValueError("Invalid or oversized compressed block")
    return result, inflater.unused_data


def decode_bgzf(data):
    """Decode complete BGZF blocks only, with CRC checked by zlib."""
    output = bytearray()
    while data:
        if len(data) < 18 or data[:4] != b"\x1f\x8b\x08\x04":
            raise ValueError("Incomplete or unsupported BGZF header")
        xlen = struct.unpack_from("<H", data, 10)[0]
        if len(data) < 12 + xlen:
            raise ValueError("Incomplete BGZF extra fields")
        offset, block_size = 12, None
        while offset < 12 + xlen:
            if offset + 4 > 12 + xlen:
                raise ValueError("Malformed gzip extra subfield")
            name, size = data[offset:offset + 2], struct.unpack_from("<H", data, offset + 2)[0]
            offset += 4
            if offset + size > 12 + xlen:
                raise ValueError("Truncated gzip extra subfield")
            if name == b"BC":
                if size != 2 or block_size is not None:
                    raise ValueError("Invalid BGZF BC field")
                block_size = struct.unpack_from("<H", data, offset)[0] + 1
            offset += size
        if block_size is None or block_size > 65536 or block_size > len(data) or block_size < 12 + xlen + 8:
            raise ValueError("Missing/truncated BGZF block")
        block, unused = inflate_bounded(data[:block_size], 65536)
        if unused:
            raise ValueError("Unexpected data inside BGZF block")
        output.extend(block)
        if len(output) > MAX_INFLATED_BYTES:
            raise ValueError("Inflated chunk budget exceeded")
        data = data[block_size:]
    return bytes(output)


def parse_tbi(compressed):
    """Parse TBI virtual chunks; chromosome names/order remain explicit."""
    raw = decode_bgzf(compressed)
    if len(raw) > MAX_TBI_BYTES:
        raise ValueError("TBI bound exceeded")
    stream = io.BytesIO(raw)
    def unpack(fmt):
        size = struct.calcsize(fmt)
        data = stream.read(size)
        if len(data) != size:
            raise ValueError("Truncated TBI")
        return struct.unpack(fmt, data)
    if stream.read(4) != b"TBI\x01":
        raise ValueError("Not TBI v1")
    nref, fmt, colseq, colbeg, colend, meta, skip, names_size = unpack("<8i")
    if not 1 <= nref <= 25 or fmt != 2 or (colseq, colbeg, colend, meta, skip) != (1, 2, 0, 35, 0) or not 1 <= names_size <= 4096:
        raise ValueError("Unexpected VCF TBI schema")
    names_raw = stream.read(names_size)
    if len(names_raw) != names_size or not names_raw.endswith(b"\0"):
        raise ValueError("Invalid TBI names")
    names = names_raw[:-1].decode("ascii").split("\0")
    if len(names) != nref or len(set(names)) != nref:
        raise ValueError("TBI reference names mismatch")
    references = {}
    for name in names:
        nbins, = unpack("<i")
        if not 0 <= nbins <= 40000:
            raise ValueError("TBI bin bound exceeded")
        bins = {}
        for _ in range(nbins):
            number, chunks = unpack("<Ii")
            if number in bins or not 0 <= chunks <= 100000:
                raise ValueError("Malformed TBI bins")
            bins[number] = [unpack("<QQ") for _ in range(chunks)]
            if number != 37450 and any(start > end for start, end in bins[number]):
                raise ValueError("Reversed TBI chunk")
        count, = unpack("<i")
        if not 0 <= count <= 100000:
            raise ValueError("TBI linear index bound exceeded")
        references[name] = {"bins": bins, "linear": [unpack("<Q")[0] for _ in range(count)]}
    if len(stream.read()) not in (0, 8):
        raise ValueError("Unexpected TBI trailing data")
    return references


def marker_bins(position1):
    if not isinstance(position1, int) or not 1 <= position1 <= 2 ** 29:
        raise ValueError("Invalid one-based TBI position")
    offset = position1 - 1
    return [0, 1 + (offset >> 26), 9 + (offset >> 23), 73 + (offset >> 20), 585 + (offset >> 17), 4681 + (offset >> 14)]


def parse_vcf_record(line, marker, sample_count=2504):
    fields = line.rstrip("\r\n").split("\t")
    if len(fields) != 9 + sample_count or (fields[0], fields[1], fields[3], fields[4]) != tuple(marker.split(":")):
        raise ValueError("Exact marker/sample shape mismatch")
    formats = fields[8].split(":")
    if "GT" not in formats:
        raise ValueError("Missing GT")
    index = formats.index("GT")
    result = []
    for sample in fields[9:]:
        values = sample.split(":")
        if index >= len(values):
            raise ValueError("Missing genotype field")
        gt = values[index]
        if gt in ("./.", ".|."):
            result.append(3)
        elif re.fullmatch(r"[01][/|][01]", gt):
            result.append(int(gt[0]) + int(gt[2]))
        else:
            raise ValueError("Unsupported partial-missing/non-diploid genotype")
    return bytes(result)


def compare_fingerprints(matrix_columns, official_columns, sample_ids):
    """No silent remapping; callers must supply dispersed exact marker records."""
    if not 32 <= len(matrix_columns) <= 256 or len(matrix_columns) != len(official_columns) or len(sample_ids) != 2504 or len(set(sample_ids)) != 2504:
        raise ValueError("Need >=32 exact markers and all 2504 unique sample identities")
    if any(len(column) != 2504 for column in matrix_columns + official_columns):
        raise ValueError("Every marker must check every reference row")
    if any(value not in (0, 1, 2, 3) for column in matrix_columns + official_columns for value in column):
        raise ValueError("Invalid fingerprint dosage")
    fingerprints = [tuple(column[row] for column in official_columns) for row in range(2504)]
    lookup = {}
    for row, fingerprint in enumerate(fingerprints):
        lookup.setdefault(fingerprint, []).append(row)
    mappings = []
    for row in range(2504):
        fingerprint = tuple(column[row] for column in matrix_columns)
        matches = lookup.get(fingerprint, [])
        mappings.append({"matrixRow": row, "declaredSample": sample_ids[row], "matchedSamples": [sample_ids[index] for index in matches], "status": "exact-ordered-match" if matches == [row] else "collision" if len(matches) > 1 else "different-row" if matches else "missing-match"})
    # This parser module cannot certify dispersion, header/source hashes or
    # independent acquisition. Never convert its comparison into verification.
    return {"identityUnverified": True, "fingerprintRows": mappings, "allRowsExactUniqueOrdered": all(row["status"] == "exact-ordered-match" for row in mappings), "reason": "Parser-only comparison lacks independent acquisition/header/dispersion/provenance proof; caller must establish these."}
