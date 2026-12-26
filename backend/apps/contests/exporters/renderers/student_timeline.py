"""Geometry for the coding report's shared clock and elapsed-time axis."""
from datetime import timedelta

from django.utils import timezone

from apps.contests.services.coding_score import counted_score
from apps.submissions.models import Submission


LEFT, RIGHT, TOP = 86, 682, 100


def _time_ticks(start, duration):
    # Prefer half-hour ticks for a three-hour exam and quarters for one hour.
    minutes = int(duration // 60)
    parts = 6 if minutes >= 90 and minutes % 6 == 0 else 4
    for i in range(parts + 1):
        seconds = int(duration * i / parts)
        clock = timezone.localtime(start + timedelta(seconds=seconds))
        elapsed = f"{seconds // 3600}:{seconds // 60 % 60:02d}"
        precise = duration % (60 * parts) != 0
        yield {
            "x": LEFT + (RIGHT - LEFT) * i / parts,
            "clock": clock.strftime("%H:%M:%S" if precise else "%H:%M"),
            "elapsed": elapsed + (f":{seconds % 60:02d}" if precise else ""),
        }


def timeline_context(problems, submissions, start, end):
    """Plot every attempt, but change the staircase only when the scored value changes."""
    duration = max(1, (end - start).total_seconds())
    bottom = TOP + min(430, max(285, 34 * len(problems)))
    by_id = {p.problem_id: p for p in problems}
    rows = {
        p.problem_id: {
            "label": getattr(p, "label", p.problem_id),
            "y": TOP + (bottom - TOP) * (i + 0.5) / len(problems),
        }
        for i, p in enumerate(problems)
    }
    points = [(LEFT, 0)]
    attempts = []
    best, accepted = {}, set()
    total = 0
    for sub in sorted(submissions, key=lambda s: s.created_at):
        pid = sub.problem_id
        if pid not in by_id:
            continue
        fraction = (sub.created_at - start).total_seconds() / duration
        x = LEFT + (RIGHT - LEFT) * max(0, min(1, fraction))
        kind = "retry"
        if pid not in accepted and sub.status not in Submission.NON_SCORING_STATUSES:
            passed = sub.status == "AC"
            previous = best.get(pid, 0)
            value = counted_score(sub.status, sub.score, previous, by_id[pid].max_score)
            if passed:
                accepted.add(pid)
            if value is not None:
                kind = "full" if passed else "partial"
                points.append((x, total))
                total += value - previous
                best[pid] = value
                points.append((x, total))
        attempts.append({"x": x, "y": rows[pid]["y"], "kind": kind})

    points.append((RIGHT, total))
    maximum = max(sum(p.max_score for p in problems), max(v for _, v in points), 1)
    steps = 3 if maximum % 3 == 0 else min(4, int(maximum))
    path = "M" + " L".join(
        f"{x:.2f},{bottom - v / maximum * (bottom - TOP):.2f}" for x, v in points
    )
    return {
        "height": bottom + 46, "left": LEFT, "right": RIGHT, "top": TOP, "bottom": bottom,
        "path": path, "final_score": total, "solved": len(accepted),
        "ticks": list(_time_ticks(start, duration)),
        "rows": rows.values(),
        # A quick retry should never cover the preceding score increase.
        "attempts": sorted(attempts, key=lambda a: a["kind"] != "retry"),
        "grid": [
            {"y": bottom - (bottom - TOP) * i / steps, "value": round(maximum * i / steps)}
            for i in range(steps + 1)
        ],
    }
