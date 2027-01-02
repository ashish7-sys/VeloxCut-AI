"""BudgetedRateLimiter implementing File 2 Section 3.2 time-budgeted API spacing and backoff."""

from __future__ import annotations

import random
import time
from typing import Callable, TypeVar

T = TypeVar("T")

BUDGET_TIERS: dict[int, dict[str, int | float | str]] = {
    600: {"label": "10m", "spacing": 2.0, "max_qa_passes": 1, "reserve": 120},
    1200: {"label": "20m", "spacing": 4.0, "max_qa_passes": 2, "reserve": 180},
    3600: {"label": "1h", "spacing": 8.0, "max_qa_passes": 3, "reserve": 300},
    10800: {"label": "3h", "spacing": 15.0, "max_qa_passes": 5, "reserve": 600},
    21600: {"label": "6h", "spacing": 25.0, "max_qa_passes": 8, "reserve": 900},
}


class BudgetedRateLimiter:
    def __init__(
        self,
        job_start_ts: float,
        max_budget_sec: int,
        reserve_sec: int,
        base_spacing_sec: float,
    ) -> None:
        self.deadline = job_start_ts + max_budget_sec - reserve_sec
        self.base_spacing = base_spacing_sec
        self.last_call_ts = 0.0

    @classmethod
    def from_budget(cls, max_budget_sec: int, job_start_ts: float | None = None) -> "BudgetedRateLimiter":
        start = job_start_ts if job_start_ts is not None else time.time()
        tier = BUDGET_TIERS.get(max_budget_sec)
        if tier is None:
            tier = min(BUDGET_TIERS.values(), key=lambda t: abs(int(t["reserve"]) * 10 - max_budget_sec))
        return cls(
            job_start_ts=start,
            max_budget_sec=max_budget_sec,
            reserve_sec=int(tier["reserve"]),
            base_spacing_sec=float(tier["spacing"]),
        )

    def remaining_sec(self) -> float:
        return max(0.0, self.deadline - time.time())

    def call_with_backoff(self, fn: Callable[[], T], max_retries: int = 5) -> T:
        elapsed = time.time() - self.last_call_ts
        if elapsed < self.base_spacing:
            time.sleep(min(self.base_spacing - elapsed, self.remaining_sec()))

        for attempt in range(max_retries):
            if self.remaining_sec() <= 0:
                raise TimeoutError("Time budget reserve reached; advancing to final encode.")
            try:
                self.last_call_ts = time.time()
                return fn()
            except Exception as exc:  # noqa: BLE001
                status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
                if status in (429, 500, 502, 503, 504) and attempt < max_retries - 1:
                    wait = min(
                        (2**attempt) * self.base_spacing + random.uniform(0.5, 2.0),
                        self.remaining_sec(),
                    )
                    if wait <= 0:
                        raise TimeoutError("Budget exhausted during backoff.") from exc
                    time.sleep(wait)
                else:
                    raise

        raise RuntimeError("Exhausted retry attempts without returning a value.")
