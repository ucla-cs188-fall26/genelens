"""Exact bounded local reader seam. No CLI, source loader or default authority."""
import hashlib
import os
from pathlib import Path
import re
import stat
import sys

INPUT_LIMIT = 8*1024*1024


def _codec(value):
    module = sys.modules.get('_biolens_standard_json_resource_v2')
    expected = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standard-json-resource-v2.py')
    if module is None or os.path.normcase(os.path.abspath(getattr(module, '__file__', ''))) != os.path.normcase(expected) or type(value) is not module.ResourceCodec or type(value.budget) is not module.LogicalBufferBudget:
        raise ValueError('Preinstalled canonical resource codec required')
    module._budget(value.budget)
    return value


def _ordinary(info, directory):
    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 1024 or not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)):
        raise ValueError('Ordinary nonreparse directory/file required')


def _own(info):
    fields = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_birthtime_ns', 'st_birthtime')
    return tuple((field, getattr(info, field)) for field in fields if hasattr(info, field))


def _same_file(path_info, fd_info):
    # Windows path.stat ctime may represent birthtime while fd fstat ctime
    # represents modification: compare each own-method ctime only over time.
    fields = ['st_dev', 'st_ino', 'st_size', 'st_mtime_ns']
    for field in ('st_birthtime_ns', 'st_birthtime'):
        if hasattr(path_info, field) and hasattr(fd_info, field): fields.append(field)
    if any(getattr(path_info, field) != getattr(fd_info, field) for field in fields):
        raise ValueError('Path/descriptor identity disagreement')


def read_pinned_bytes(path, pin, resource_codec, *, observe=None):
    """One N+1 bounded os.read; short regular-file reads fail, never retry.

    observe is a trusted source-fixture stage hook, never an authority-selected
    callback. Filesystem observations are not a hostile-FS sandbox/cancellation
    certificate. Returned immutable bytes are the original os.read result.
    """
    codec = _codec(resource_codec)
    def read():
        if type(path) is not str or not Path(path).is_absolute() or '..' in Path(path).parts or '\x00' in path:
            raise ValueError('Fixed absolute pinned input path required')
        if type(pin) is not dict or set(pin) != {'bytes', 'sha256'} or type(pin['bytes']) is not int or not 0 <= pin['bytes'] <= INPUT_LIMIT or type(pin['sha256']) is not str or not re.fullmatch('[a-f0-9]{64}', pin['sha256']):
            raise ValueError('Exact bounded input pin required')
        if observe is not None and not callable(observe): raise ValueError('Trusted observer type')
        target = Path(path)
        ancestors = list(reversed(target.parents))
        before = []
        for ancestor in ancestors:
            info = ancestor.lstat();_ordinary(info, True);before.append(_own(info))
        path_before = target.lstat();_ordinary(path_before, False)
        if path_before.st_size != pin['bytes']: raise ValueError('Pinned file length before open')
        codec.budget.reserve(pin['bytes']+1)
        fd = None
        primary = None
        try:
            if observe: observe('before-open')
            fd = os.open(path, os.O_RDONLY | getattr(os, 'O_BINARY', 0))
            fd_before = os.fstat(fd);_ordinary(fd_before, False);_same_file(path_before, fd_before)
            if observe: observe('before-read')
            raw = os.read(fd, pin['bytes']+1)
            if type(raw) is not bytes or len(raw) != pin['bytes']: raise ValueError('Short or extra pinned read')
            codec.budget.reserve(64, secondary=True)
            if hashlib.sha256(raw).hexdigest() != pin['sha256']: raise ValueError('Pinned input SHA256 mismatch')
            if observe: observe('after-read')
            fd_after = os.fstat(fd);_ordinary(fd_after, False)
            path_after = target.lstat();_ordinary(path_after, False)
            if _own(fd_before) != _own(fd_after) or _own(path_before) != _own(path_after):
                raise ValueError('File changed during pinned read')
            _same_file(path_after, fd_after)
            for ancestor, identity in zip(ancestors, before):
                info = ancestor.lstat();_ordinary(info, True)
                if _own(info) != identity: raise ValueError('Input ancestor changed during read')
            return raw
        except BaseException as error:
            primary = error
            codec.fail()
            raise
        finally:
            if fd is not None:
                try: os.close(fd)
                except Exception:
                    codec.fail()
                    if primary is None: raise
                    primary.add_note('Pinned descriptor cleanup also failed; cleanup is not certified.')
    return codec._guard(read)
