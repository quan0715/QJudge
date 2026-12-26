"""Scoring rules shared by live coding standings, exports and report charts."""
from datetime import datetime


def counted_score(status: str, score: int | None, previous: int, maximum: int) -> int | None:
    """For a judged attempt before the first AC, return a new counted score.

    A tie keeps the original source. The first AC always replaces it with the
    current allocation, even if the allocation was lowered after a partial.
    """
    if status == "AC":
        return maximum
    points = score or 0
    return points if points > previous else None


def acceptance_timing(start: datetime, submitted: datetime, tries: int) -> tuple[int, int]:
    """Elapsed minutes and contest penalty, including the accepted attempt in tries."""
    minutes = int((submitted - start).total_seconds() / 60)
    return minutes, minutes + 20 * (tries - 1)
