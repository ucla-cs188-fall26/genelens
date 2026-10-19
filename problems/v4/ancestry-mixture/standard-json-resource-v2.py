"""Pure candidate-standard-json-v2 logical buffer accounting; no I/O or GO.

Explicit caller buffers and UTF8/ASCII logical text lengths are cumulative, not
RSS: Python object/Unicode backing storage, encoder/zlib internal allocations,
allocator overhead and physical cancellation are not certified. Inputs/objects
must remain caller-owned and unmodified throughout these synchronous calls.
"""
import json
import math

PROFILE = 'candidate-standard-json-v2'
TOTAL_LIMIT = 128 * 1024 * 1024
SECONDARY_LIMIT = 36 * 1024 * 1024
INPUT_LIMIT = 8 * 1024 * 1024
OUTPUT_LIMIT = 4 * 1024 * 1024
DEPTH_LIMIT = 64
NUMERIC_LIMIT = 4096
_INTEGER_LIMIT = 10 ** NUMERIC_LIMIT


class LogicalBufferBudget:
    """Explicit NEW profile; reservations never refunded, failure poisons budget."""
    def __init__(self, profile, limit=TOTAL_LIMIT, secondary_limit=SECONDARY_LIMIT):
        if profile != PROFILE or type(limit) is not int or not 0 <= limit <= TOTAL_LIMIT or type(secondary_limit) is not int or not 0 <= secondary_limit <= SECONDARY_LIMIT:
            raise ValueError('Explicit lower-only candidate-standard-json-v2 profile')
        self.limit = limit
        self.secondary_limit = secondary_limit
        self.used = 0
        self.secondary_used = 0
        self.failed = False

    def reserve(self, count, *, secondary=False):
        if self.failed:
            raise ValueError('Resource profile already failed')
        if type(count) is not int or count < 0 or type(secondary) is not bool or count > self.limit-self.used or secondary and count > self.secondary_limit-self.secondary_used:
            self.failed = True
            raise ValueError('Cumulative logical buffer limit')
        self.used += count
        if secondary:
            self.secondary_used += count


def _budget(value):
    if type(value) is not LogicalBufferBudget or value.failed:
        raise ValueError('Current canonical NEW-profile budget required')


def _lower_limit(value, maximum):
    if type(value) is not int or not 0 <= value <= maximum:
        raise ValueError('Lower-only size ceiling')


def _parse_int(token, budget):
    # json supplies grammar-validated tokens; small chunks avoid dependence on
    # ambient Python's global integer-string digit conversion setting.
    if len(token) > NUMERIC_LIMIT:
        raise ValueError('Numeric token limit')
    budget.reserve(2*len(token), secondary=True)  # sign slice +small chunk texts
    negative = token.startswith('-')
    digits = token[1:] if negative else token
    result = 0
    for offset in range(0, len(digits), 9):
        chunk = digits[offset:offset+9]
        result = result * (10 ** len(chunk)) + int(chunk)
    return -result if negative else result


def _parse_float(token):
    if len(token) > NUMERIC_LIMIT:
        raise ValueError('Numeric token limit')
    value = float(token)
    if not math.isfinite(value):
        raise ValueError('Nonfinite JSON number')
    return value


def _preflight(raw, node_limit):
    """Structural/CPU guard only. json.loads remains the grammar authority.

    Count container openings, strings (including keys), numeric and word tokens.
    Default nodes<=raw bytes is a derived ceiling, not a new250k corpus policy.
    Numeric length is checked before any potentially giant numeric conversion.
    """
    depth = nodes = index = 0
    while index < len(raw):
        byte = raw[index]
        if byte == 34:
            nodes += 1
            index += 1
            while index < len(raw):
                if raw[index] == 92:
                    index += 2
                elif raw[index] == 34:
                    index += 1
                    break
                else:
                    index += 1
        elif byte in (91, 123):
            depth += 1
            nodes += 1
            if depth > DEPTH_LIMIT:
                raise ValueError('JSON depth limit')
            index += 1
        elif byte in (93, 125):
            depth -= 1
            if depth < 0:
                raise ValueError('JSON nesting')
            index += 1
        elif byte in b'-+0123456789.':
            start = index
            while index < len(raw) and raw[index] in b'-+0123456789.eE':
                index += 1
                if index-start > NUMERIC_LIMIT:
                    raise ValueError('Numeric token limit')
            nodes += 1
        elif 65 <= byte <= 90 or 97 <= byte <= 122:
            nodes += 1
            while index < len(raw) and (65 <= raw[index] <= 90 or 97 <= raw[index] <= 122):
                index += 1
        else:
            index += 1
        if nodes > node_limit:
            raise ValueError('JSON structural token limit')


def decode_json(raw, budget, *, input_limit=INPUT_LIMIT, node_limit=None):
    """Charge passed input and decoded logical UTF8 text before stdlib parse.

    Input byte reservations belong here OR in a separately reviewed caller seam,
    never silently refunded. This helper has no preverified-input bypass.
    """
    _budget(budget)
    try:
        _lower_limit(input_limit, INPUT_LIMIT)
        if type(raw) is not bytes or len(raw) > input_limit:
            raise ValueError('Bounded immutable JSON bytes required')
        if node_limit is None:
            node_limit = len(raw)
        _lower_limit(node_limit, len(raw))
        budget.reserve(len(raw))
        _preflight(raw, node_limit)
        budget.reserve(len(raw))  # logical UTF8 text, not PyUnicode physical RSS
        text = raw.decode('utf-8', errors='strict')
        def pairs(items):
            result = {}
            for key, value in items:
                if key in result:
                    raise ValueError('Duplicate JSON key')
                result[key] = value
            return result
        return json.loads(text, object_pairs_hook=pairs, parse_int=lambda token: _parse_int(token, budget),
                          parse_float=_parse_float,
                          parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite JSON')))
    except Exception:
        budget.failed = True
        raise


def _string_size(value, limit):
    if len(value)+2 > limit:
        raise ValueError('JSON output limit')
    size = 2
    for character in value:
        code = ord(character)
        size += 2 if character in '\\"\b\f\n\r\t' else 1 if 32 <= code <= 126 else 6 if code <= 65535 else 12
        if size > limit:
            raise ValueError('JSON output limit')
    return size


def _integer_text(value):
    if value == 0:
        return '0'
    negative = value < 0
    magnitude = -value if negative else value
    chunks = []
    while magnitude:
        magnitude, part = divmod(magnitude, 1000000000)
        chunks.append(part)
    return ('-' if negative else '') + str(chunks[-1]) + ''.join(str(part).zfill(9) for part in reversed(chunks[:-1]))


def encode_json(value, budget, *, output_limit=OUTPUT_LIMIT, node_limit=INPUT_LIMIT):
    """Size-walk plain JSON before full dumps/ASCII buffers; no object copy.

    String escaping size is exact. Integer digit estimation is an upper bound,
    charged before bounded scalar formatting (including chunk/join temporaries).
    stdlib still serializes the final JSON; no replacement JSON grammar/parser.
    """
    _budget(budget)
    try:
        _lower_limit(output_limit, OUTPUT_LIMIT)
        _lower_limit(node_limit, INPUT_LIMIT)
        active = set()
        nodes = 0
        def walk(item, depth):
            nonlocal nodes
            nodes += 1
            if nodes > node_limit:
                raise ValueError('JSON structural token limit')
            if type(item) is str:
                return _string_size(item, output_limit)
            if item is None:
                return 4
            if type(item) is bool:
                return 4 if item else 5
            if type(item) is int:
                if item >= _INTEGER_LIMIT or item <= -_INTEGER_LIMIT:
                    raise ValueError('Numeric token limit')
                #30103/100000 >log10(2), hence conservative even at digit edges.
                allowance = max(1, item.bit_length()*30103//100000+1)+(1 if item < 0 else 0)
                budget.reserve(4*allowance, secondary=True)  # chunks/join/sign/scalar text
                text = _integer_text(item)
                if len(text) > NUMERIC_LIMIT:
                    raise ValueError('Numeric token limit')
                return len(text)
            if type(item) is float:
                if not math.isfinite(item):
                    raise ValueError('Nonfinite JSON number')
                budget.reserve(64, secondary=True)
                return len(json.dumps(item, allow_nan=False))
            if type(item) not in (dict, list):
                raise ValueError('Plain JSON values required')
            if depth >= DEPTH_LIMIT:
                raise ValueError('JSON depth limit')
            if id(item) in active:
                raise ValueError('JSON cycle')
            active.add(id(item))
            try:
                size = 2 + max(0, len(item)-1)
                if type(item) is dict:
                    for key, child in item.items():
                        if type(key) is not str:
                            raise ValueError('JSON string keys required')
                        size += walk(key, depth+1)+1+walk(child, depth+1)
                        if size > output_limit:
                            raise ValueError('JSON output limit')
                else:
                    for child in item:
                        size += walk(child, depth+1)
                        if size > output_limit:
                            raise ValueError('JSON output limit')
                return size
            finally:
                active.remove(id(item))
        size = walk(value, 0)
        if size > output_limit:
            raise ValueError('JSON output limit')
        budget.reserve(size)  # complete ensure_ascii JSON text
        budget.reserve(size)  # final ASCII bytes; both charged BEFORE dumps
        text = json.dumps(value, ensure_ascii=True, allow_nan=False, sort_keys=True, separators=(',', ':'))
        if len(text) != size:
            raise ValueError('JSON size walk mismatch')
        return text.encode('ascii')
    except Exception:
        budget.failed = True
        raise
