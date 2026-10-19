"""Pure byte/resource boundaries. No I/O, authority defaults or entry point."""
import hashlib
import re
import zlib

AGGREGATE_LIMIT = 17*1024*1024
DECODED_LIMIT = 8*1024*1024
STORED_LIMIT = 4*1024*1024
CHUNK = 65536


class RequestedByteBudget:
    """Cumulative requested byte reservations, NOT live RSS accounting.

    No release/refund operation: failed requests and retired buffers remain charged.
    Caller must reserve its other input/projection/serialization bytes separately.
    """
    def __init__(self, limit=AGGREGATE_LIMIT):
        if type(limit) is not int or not 0 <= limit <= AGGREGATE_LIMIT:
            raise ValueError('Lower-only aggregate budget')
        self.limit = limit
        self.used = 0

    def reserve(self, count):
        if type(count) is not int or count < 0 or count > self.limit-self.used:
            raise ValueError('Cumulative requested-byte limit')
        self.used += count


def _pin(pin, maximum):
    if not isinstance(pin, dict) or set(pin) != {'bytes', 'sha256'} or type(pin['bytes']) is not int or not 0 <= pin['bytes'] <= maximum or not isinstance(pin['sha256'], str) or not re.fullmatch('[0-9a-f]{64}', pin['sha256']):
        raise ValueError('Exact bounded byte pin required')


def decode_single_gzip(stored, stored_pin, decoded_pin, budget):
    """Verify one gzip member and return exact pinned decoded bytes.

    Budget charges stored input, one preallocated decoded destination, and EACH
    requested decompressor output allowance before calling zlib, including the
    final one-byte excess probe. Thus no unchecked full-size decoded join/copy.
    Actual Python/zlib allocator/RSS overhead is outside this byte contract.
    """
    _pin(stored_pin, STORED_LIMIT)
    _pin(decoded_pin, DECODED_LIMIT)
    if not isinstance(budget, RequestedByteBudget) or not isinstance(stored, bytes):
        raise ValueError('Bytes and canonical budget required')
    budget.reserve(len(stored))
    if len(stored) != stored_pin['bytes'] or hashlib.sha256(stored).hexdigest() != stored_pin['sha256']:
        raise ValueError('Stored byte identity mismatch')
    # bytes destination is allocated once at exact approved size. A bytearray
    # avoids a final concatenation; return it as the owned decoded byte buffer.
    budget.reserve(decoded_pin['bytes'])
    destination = bytearray(decoded_pin['bytes'])
    digest = hashlib.sha256()
    decoder = zlib.decompressobj(16+zlib.MAX_WBITS)
    offset = 0
    try:
        # memoryview bounds input slicing without copying a second whole archive.
        source = memoryview(stored)
        cursor = 0
        while cursor < len(source):
            pending = source[cursor:cursor+CHUNK]
            cursor += len(pending)
            while pending:
                allowance = min(CHUNK, decoded_pin['bytes']-offset+1)
                budget.reserve(allowance)
                chunk = decoder.decompress(pending, allowance)
                pending = decoder.unconsumed_tail
                if len(chunk) > decoded_pin['bytes']-offset:
                    raise ValueError('Decoded length/bomb limit')
                destination[offset:offset+len(chunk)] = chunk
                offset += len(chunk)
                digest.update(chunk)
                if decoder.eof:
                    if decoder.unused_data or pending or cursor != len(source):
                        raise ValueError('Trailing/concatenated gzip data')
                    break
            if decoder.eof: break
        if not decoder.eof or offset != decoded_pin['bytes'] or digest.hexdigest() != decoded_pin['sha256']:
            raise ValueError('Decoded EOF/length/digest mismatch')
    except zlib.error as error:
        raise ValueError('Invalid gzip/CRC') from error
    return destination
