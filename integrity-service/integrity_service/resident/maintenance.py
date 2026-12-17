"""No-queue pools: global admission and single in-flight job per Run per lane."""
import asyncio
from concurrent.futures import ThreadPoolExecutor
import threading
import time


class Busy(RuntimeError):
    pass


class BoundedPool:
    def __init__(self, workers, name):
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix=name)
        self._slots = threading.BoundedSemaphore(workers)
        self._lock = threading.Lock()
        self._runs = set()
        self._closed = False

    def submit(self, run_id, function, *args):
        with self._lock:
            if self._closed or run_id in self._runs or not self._slots.acquire(blocking=False):
                raise Busy("resident lane capacity reached")
            self._runs.add(run_id)
        try:
            future = self._pool.submit(function, *args)
        except BaseException:
            self._release(run_id)
            raise
        future.add_done_callback(lambda _: self._release(run_id))
        return future

    def _release(self, run_id):
        with self._lock:
            self._runs.discard(run_id)
            self._slots.release()

    async def run(self, run_id, function, *args):
        # A disconnected caller must not release admission while disk work runs.
        return await asyncio.shield(asyncio.wrap_future(self.submit(run_id, function, *args)))

    def close(self):
        with self._lock:
            self._closed = True
        self._pool.shutdown(wait=True, cancel_futures=False)


class ReceiptPool(BoundedPool):
    """Bounded same-run waiting on the ASGI loop, never in the executor.

    Only receipt and progress requests use this lane. One disk operation per
    run remains the hard limit, even if a caller disconnects mid-write.
    """

    def __init__(self, workers, *, wait_ms=0):
        super().__init__(workers, "resident-receipt")
        self._wait_seconds = wait_ms / 1000
        self._gates = {}
        self._admitted = 0
        self._limit = workers * 8

    async def run(self, run_id, function, *args):
        if not self._wait_seconds:
            return await super().run(run_id, function, *args)
        # All bookkeeping is on one event loop. Bound memory across all runs
        # as well as per run, including the currently admitted operation.
        gate, count = self._gates.get(run_id, (None, 0))
        if count >= 16 or self._admitted >= self._limit:
            raise Busy("resident receipt wait limit reached")
        if gate is None:
            gate = asyncio.Lock()
        self._gates[run_id] = gate, count + 1
        self._admitted += 1
        try:
            try:
                async with asyncio.timeout(self._wait_seconds):
                    await gate.acquire()
            except TimeoutError as error:
                raise Busy("resident receipt wait expired") from error
            try:
                # Never time out the durable operation or return an early ACK.
                return await super().run(run_id, function, *args)
            finally:
                gate.release()
        finally:
            self._admitted -= 1
            remaining = self._gates[run_id][1] - 1
            if remaining:
                self._gates[run_id] = gate, remaining
            else:
                del self._gates[run_id]


class Maintenance:
    def __init__(self, registry, settings):
        self.registry, self.settings = registry, settings
        self.decisions = BoundedPool(settings.decision_workers, "resident-decision")
        self.deliveries = BoundedPool(settings.delivery_workers, "resident-delivery")
        self.archives = BoundedPool(settings.archive_workers, "resident-archive")
        self._archive_retry_at = {}
        self.errors = {}
        self._offset = 0

    def _job(self, run_id, kind):
        try:
            runtime = self.registry.get(run_id)
            if kind == "decision":
                runtime.process_pending(self.settings.process_batch_size)
            elif kind == "archive":
                revision = self.registry.finalize_requests.get(run_id)
                if revision is not None:
                    self.registry.finalize(run_id, revision)
            else:
                with runtime.outbox._delivery_lock:
                    if not runtime._closed:
                        runtime.outbox.deliver_pending(runtime.backend, max_batches=1)
            self.errors.pop((run_id, kind), None)
        except Exception as error:
            self.errors[(run_id, kind)] = type(error).__name__

    def tick(self):
        ids = self.registry.run_ids()
        for key in list(self.errors):
            if key[0] not in ids or (key[1] == "archive" and key[0] not in self.registry.finalize_requests):
                self.errors.pop(key, None)
        for run_id in list(self._archive_retry_at):
            if run_id not in ids:
                self._archive_retry_at.pop(run_id, None)
        if not ids:
            return
        offset = self._offset % len(ids)
        self._offset += 1
        for run_id in ids[offset:] + ids[:offset]:
            for kind, pool in (("decision", self.decisions), ("delivery", self.deliveries)):
                try:
                    pool.submit(run_id, self._job, run_id, kind)
                except Busy:
                    pass
            if run_id in self.registry.finalize_requests and time.monotonic() >= self._archive_retry_at.get(run_id, 0):
                try:
                    self.archives.submit(run_id, self._job, run_id, "archive")
                    self._archive_retry_at[run_id] = time.monotonic() + 10
                except Busy:
                    pass

    async def loop(self):
        while True:
            self.tick()
            await asyncio.sleep(self.settings.maintenance_interval)

    def close(self):
        self.archives.close()
        self.decisions.close()
        self.deliveries.close()
