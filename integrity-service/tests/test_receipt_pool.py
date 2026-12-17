import asyncio
import threading

import pytest

from integrity_service.resident.maintenance import Busy, ReceiptPool
from integrity_service.resident.settings import ResidentSettings


def test_wait_is_opt_in_and_bounded(monkeypatch):
    monkeypatch.setenv("BACKEND_INTERNAL_URL", "http://backend")
    monkeypatch.delenv("INTEGRITY_RESIDENT_RECEIPT_WAIT_MS", raising=False)
    assert ResidentSettings.from_environment().receipt_wait_ms == 0
    monkeypatch.setenv("INTEGRITY_RESIDENT_RECEIPT_WAIT_MS", "350")
    assert ResidentSettings.from_environment().receipt_wait_ms == 350
    for bad in ("-1", "501", "1.2"):
        monkeypatch.setenv("INTEGRITY_RESIDENT_RECEIPT_WAIT_MS", bad)
        with pytest.raises(ValueError):
            ResidentSettings.from_environment()


@pytest.mark.asyncio
async def test_receipts_wait_in_order_and_other_runs_can_progress():
    pool = ReceiptPool(2, wait_ms=500)
    entered, release = threading.Event(), threading.Event()
    order = []

    def write():
        entered.set()
        assert release.wait(3)
        order.append(1)
        return "durable"

    try:
        first = asyncio.create_task(pool.run("exam", write))
        assert await asyncio.to_thread(entered.wait, 1)
        pending = [asyncio.create_task(pool.run("exam", order.append, i)) for i in range(2, 7)]
        assert await pool.run("other", lambda: 42) == 42
        assert not first.done() and not order
        release.set()
        assert await first == "durable"
        await asyncio.gather(*pending)
        assert order == list(range(1, 7))
        assert pool._admitted == 0 and not pool._gates
    finally:
        release.set()
        pool.close()


@pytest.mark.asyncio
async def test_waiter_limit_cancellation_and_expiry_never_enqueue_disk_work():
    pool = ReceiptPool(1, wait_ms=100)
    entered, release = threading.Event(), threading.Event()
    unexpected = []

    def blocked():
        entered.set()
        assert release.wait(3)

    try:
        first = asyncio.create_task(pool.run("exam", blocked))
        assert await asyncio.to_thread(entered.wait, 1)
        waiting = [asyncio.create_task(pool.run("exam", unexpected.append, i)) for i in range(7)]
        await asyncio.sleep(0)
        with pytest.raises(Busy, match="limit"):
            await pool.run("exam", unexpected.append, 8)
        waiting[0].cancel()
        with pytest.raises(asyncio.CancelledError):
            await waiting[0]
        for task in waiting[1:]:
            with pytest.raises(Busy, match="expired"):
                await task
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first
        # Cancellation releases the ASGI gate, not the underlying writer.
        with pytest.raises(Busy):
            await pool.run("exam", unexpected.append, 9)
        assert not unexpected
        assert pool._admitted == 0 and not pool._gates
    finally:
        release.set()
        pool.close()
