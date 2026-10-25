"""Opt-in Python frames only; no locals, inputs, model data or exit action."""


def start_stack_diagnostic(enabled=False, *, watchdog=None):
    if not enabled:
        return lambda: None
    try:
        if watchdog is None:
            import faulthandler
            watchdog = faulthandler
        # Observation precedes the ORIGINAL parent-owned 30s inference deadline.
        # This never terminates a process, retries inference, or extends its time.
        watchdog.dump_traceback_later(25, repeat=False, exit=False)
    except Exception:
        return lambda: None
    active = True

    def stop():
        nonlocal active
        if not active:
            return
        active = False
        try:
            watchdog.cancel_dump_traceback_later()
        except Exception:
            pass
    return stop
