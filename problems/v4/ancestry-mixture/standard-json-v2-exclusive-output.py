"""Explicit exclusive output seam; no CLI, default authority or actual entry.

One approved caller owns one catalog/leaf. Observational path/descriptor checks
are not a hostile-filesystem sandbox or a physical cancellation guarantee.
"""
import hashlib
import os
from pathlib import Path
import stat
import sys

FAILURE_READBACK_LIMIT = 16384
SUCCESS_NAMES = frozenset(('sidecar.json', 'incomplete.json', 'completed.json'))


def _ordinary(info, directory):
    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & 1024 or not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)):
        raise ValueError('Ordinary nonreparse output object required')


def _identity(info):
    return tuple((key, getattr(info, key)) for key in ('st_dev', 'st_ino', 'st_mode', 'st_birthtime_ns', 'st_birthtime') if hasattr(info, key))


def _own(info):
    return _identity(info) + tuple((key, getattr(info, key)) for key in ('st_size', 'st_mtime_ns', 'st_ctime_ns'))


def _cross(path_info, descriptor_info):
    # Do not cross-compare Windows path/fd ctime: retain each own-method check.
    fields = ['st_dev', 'st_ino', 'st_size', 'st_mtime_ns']
    fields += [key for key in ('st_birthtime_ns', 'st_birthtime') if hasattr(path_info, key) and hasattr(descriptor_info, key)]
    if any(getattr(path_info, key) != getattr(descriptor_info, key) for key in fields):
        raise ValueError('Output path/descriptor identity disagreement')


class ExclusiveOutput:
    """Each file is attempted once, with no removal, overwrite or partial retry.

    The fixed canonical accounting module must already be installed by the
    separately reviewed source bootstrap. All output buffers remain caller-owned.
    A successful return verifies exact readback, fsync and stable observations;
    it does not certify storage hardware durability or directory fsync on Windows.
    """
    def __init__(self, directory, publication):
        module = sys.modules.get('_biolens_standard_json_v2_entry_accounting')
        expected = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standard-json-v2-entry-accounting.py')
        if module is None or os.path.normcase(os.path.abspath(getattr(module, '__file__', ''))) != os.path.normcase(expected) or type(publication) is not module.PrechargedFailureOutput:
            raise ValueError('Preinstalled canonical publication catalog required')
        self.publication = publication
        self.codec = publication.codec
        self._attempted = set()
        self._ancestors = []
        self._ready = False

        def prepare():
            if type(directory) is not str or not Path(directory).is_absolute() or '..' in Path(directory).parts or '\x00' in directory:
                raise ValueError('Fixed absolute fresh output leaf required')
            self.directory = Path(directory)
            for ancestor in reversed(self.directory.parents):
                info = ancestor.lstat(); _ordinary(info, True)
                self._ancestors.append((ancestor, _identity(info)))
            # Failure readback + both digest texts reserved BEFORE poison/work.
            # The catalog separately reserves its one16KiB failure write, inside
            # its4MiB aggregate publication ceiling. No recycled ledger credits.
            self.codec.budget.reserve(FAILURE_READBACK_LIMIT+1)
            self.codec.budget.reserve(128, secondary=True)
            os.mkdir(self.directory)  # exclusive: a retained existing leaf fails
            info = self.directory.lstat(); _ordinary(info, True)
            self._directory_identity = _identity(info)
            self._check_directory()
            self._ready = True
        self.codec._guard(prepare)

    def _check_directory(self):
        for ancestor, identity in self._ancestors:
            info = ancestor.lstat(); _ordinary(info, True)
            if _identity(info) != identity:
                raise ValueError('Output ancestor identity changed')
        info = self.directory.lstat(); _ordinary(info, True)
        if _identity(info) != self._directory_identity:
            raise ValueError('Exclusive output leaf identity changed')

    def _write_once(self, name, payload):
        if not self._ready or name in self._attempted:
            raise ValueError('Output file was already attempted or leaf unavailable')
        self._attempted.add(name)  # irrevocable even before a failed open
        self._check_directory()
        path = self.directory / name
        fd = None
        primary = None
        try:
            fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_EXCL | getattr(os, 'O_BINARY', 0), 0o600)
            initial = os.fstat(fd); _ordinary(initial, False)
            if initial.st_size != 0:
                raise ValueError('New exclusive output file is not empty')
            written = os.write(fd, memoryview(payload))
            if type(written) is not int or written != len(payload):
                return written  # caller marks failed; retain partial file
            os.fsync(fd)
            descriptor_before = os.fstat(fd); _ordinary(descriptor_before, False)
            path_before = path.lstat(); _ordinary(path_before, False)
            if _identity(initial) != _identity(descriptor_before):
                raise ValueError('Output descriptor identity changed')
            _cross(path_before, descriptor_before)
            os.lseek(fd, 0, os.SEEK_SET)
            readback = os.read(fd, len(payload)+1)
            if type(readback) is not bytes or len(readback) != len(payload) or hashlib.sha256(readback).hexdigest() != hashlib.sha256(payload).hexdigest():
                raise ValueError('Output readback length/hash mismatch')
            descriptor_after = os.fstat(fd); _ordinary(descriptor_after, False)
            path_after = path.lstat(); _ordinary(path_after, False)
            if _own(descriptor_before) != _own(descriptor_after) or _own(path_before) != _own(path_after):
                raise ValueError('Output changed during verification')
            _cross(path_after, descriptor_after)
            self._check_directory()
            return written
        except BaseException as error:
            primary = error
            self.codec.fail()
            raise
        finally:
            if fd is not None:
                try:
                    os.close(fd)
                except Exception:
                    self.codec.fail()
                    if primary is None:
                        raise
                    primary.add_note('Output descriptor cleanup also failed; cleanup is not certified.')

    def publish(self, name, payload):
        def publish():
            if type(name) is not str or name not in SUCCESS_NAMES or type(payload) is not bytes:
                raise ValueError('Fixed success filename and immutable bytes required')
            # Additional readback request + two hex digests; the catalog charges
            # requested write bytes separately before invoking the writer.
            self.codec.budget.reserve(len(payload)+1)
            self.codec.budget.reserve(128, secondary=True)
            return self.publication.publish_success(payload, lambda value: self._write_once(name, value))
        return self.codec._guard(publish)

    def publish_failure(self, stage):
        # Only preencoded catalog bytes, one precharged write/readback permit.
        # This path never invokes a guard/reservation/serializer after poison.
        payload = self.publication.template(stage)
        return self.publication.publish_failure(payload, lambda value: self._write_once('failed.json', value))
