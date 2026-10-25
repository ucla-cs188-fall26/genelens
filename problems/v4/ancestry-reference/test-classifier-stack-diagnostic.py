import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('classifier_stack_diagnostic', pathlib.Path(__file__).with_name('classifier_stack_diagnostic.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Watchdog:
    def __init__(self):
        self.calls = []
    def dump_traceback_later(self, *args, **kwargs):
        self.calls.append(('observe', args, kwargs))
    def cancel_dump_traceback_later(self):
        self.calls.append(('cancel',))


class DiagnosticTests(unittest.TestCase):
    def test_disabled_performs_no_watchdog_work(self):
        probe = Watchdog()
        stop = module.start_stack_diagnostic(False, watchdog=probe)
        stop()
        self.assertEqual(probe.calls, [])

    def test_opt_in_observes_without_exit_and_cancels_exactly_once(self):
        probe = Watchdog()
        stop = module.start_stack_diagnostic(True, watchdog=probe)
        self.assertEqual(probe.calls, [('observe', (25,), {'repeat': False, 'exit': False})])
        stop()
        stop()
        self.assertEqual(probe.calls[-1], ('cancel',))
        self.assertEqual(len(probe.calls), 2)

    def test_unavailable_observation_and_cleanup_do_not_escape(self):
        class Broken:
            def dump_traceback_later(self, *args, **kwargs):
                raise OSError('unavailable')
        module.start_stack_diagnostic(True, watchdog=Broken())()
        probe = Watchdog()
        stop = module.start_stack_diagnostic(True, watchdog=probe)
        def fail():
            raise OSError('closed')
        probe.cancel_dump_traceback_later = fail
        stop()
        stop()


if __name__ == '__main__':
    unittest.main()
