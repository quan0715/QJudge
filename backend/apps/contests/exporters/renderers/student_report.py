"""Student coding report. Only the submission that set the official score has source code."""
from base64 import b64encode
from collections import defaultdict
from functools import cached_property
from math import cos, isfinite, pi, sin
from pathlib import Path
from typing import List

from django.contrib.staticfiles import finders
from django.template.loader import render_to_string
from django.utils import timezone

from .base import BaseReportRenderer
from ..dto import SubmissionDTO
from ..utils import highlight_code


# Mirror resultsModel.gradeBand and _grades.scss mark() on the Edu light surface.
# WeasyPrint needs resolved sRGB values (62% hue, 40.3% for the lighter green).
GRADE_MARKS = (
    (0.4, "#d8857a", "未滿 40%", "Below 40%"),
    (0.6, "#c7a169", "40–59%", "40–59%"),
    (0.8, "#aac9bb", "60–79%", "60–79%"),
    (float("inf"), "#7cad97", "80% 以上", "80% and up"),
)


def grade_mark(rate):
    if rate is None or not isfinite(rate):
        return None
    return next(color for upper, color, _, _ in GRADE_MARKS if rate < upper)


def domain_chart(rows):
    """Return normalized radar geometry. Never turn missing scores into zeroes."""
    valid = [row for row in rows if row["rate_fraction"] is not None]
    if len(valid) < 3:
        return None

    def point(i, radius):
        angle = 2 * pi * i / len(valid)
        return f"{150 + radius * sin(angle):.2f}", f"{118 - radius * cos(angle):.2f}"

    def polygon(radii):
        return " ".join(",".join(point(i, r)) for i, r in enumerate(radii))

    # Long domain names stay in the keyed table, away from the graph edges.
    axes = []
    for i, row in enumerate(valid):
        x, y = point(i, 93)
        tx, ty = point(i, 108)
        px, py = point(i, 93 * row["rate_fraction"])
        axes.append(dict(key=row["key"], x=x, y=y, tx=tx, ty=ty, px=px, py=py,
                         mark=grade_mark(row["rate_fraction"])))
    compare = all(row["average_fraction"] is not None for row in valid)
    return {
        "axes": axes,
        "rings": [polygon([93 * n / 4] * len(valid)) for n in range(1, 5)],
        "student": polygon(93 * row["rate_fraction"] for row in valid),
        "average": polygon(93 * row["average_fraction"] for row in valid) if compare else None,
    }


class StudentReportRenderer(BaseReportRenderer):
    report_css = "exports/student-report.css"

    def render_html(self) -> str:
        context = self._report_context()
        context["exam_title"] = self.contest.name
        context["logo"] = b64encode(Path(finders.find("exports/qjudge-edu-logo-light.svg")).read_bytes()).decode()
        context["submitted_at"] = self.contest.registrations.filter(user=self.user).values_list("left_at", flat=True).first()
        context["submitted_label"] = "交卷時間" if self.is_chinese else "Submitted"
        if not self.include_grading:
            context["report_title"] = "交卷證明" if self.is_chinese else "Submission receipt"
            context["receipt_only"] = True
        else:
            domains = context["domain_rows"]
            for i, row in enumerate(domains, 1):
                row["key"] = f"{i:02d}"
                row["mark"] = grade_mark(row["rate_fraction"])
            context.update(
                report_title="個人作答報告" if self.is_chinese else "Individual submission report",
                score_cards=self._render_score_cards(),
                difficulty_stats=self._render_difficulty_stats(),
                problem_grid=self._render_problem_grid(),
                radar=domain_chart(domains),
                compare=any(row["average_fraction"] is not None for row in domains),
                cumulative_title=self.get_label("cumulative_score"),
                cumulative_svg=self._generate_cumulative_chart_svg(self._user_submissions),
                details=self._counted_details(),
                details_title="採計程式碼" if self.is_chinese else "Scored submissions",
            )
        return render_to_string("exports/student_report.html", context)

    @cached_property
    def _user_submissions(self):
        return self.data_service.get_submissions(self.user.id, include_code=False)

    @cached_property
    def _submissions_by_problem(self):
        groups = defaultdict(list)
        for row in self._user_submissions:
            groups[row.problem_id].append(row)
        return groups

    @cached_property
    def _standings(self):
        return self.data_service.calculate_standings(self.user.id)

    def _render_score_cards(self):
        standings = self._standings
        stats = standings.user_stats
        problems = self.data_service.get_contest_problems()
        maximum = sum(p.max_score for p in problems)
        cards = [
            dict(label=self.get_label("score_label"), value=stats.total_score if stats else 0,
                 max_value=maximum, mark=grade_mark(stats.total_score / maximum) if stats and maximum else None),
            dict(label="通過題數" if self.is_chinese else self.get_label("solved"), value=stats.solved if stats else 0, max_value=len(problems)),
            dict(label=self.get_label("submissions"), value=len(self._user_submissions)),
        ]
        if not self.contest.individual_duration_minutes:
            ended = self.contest.end_time and timezone.now() >= self.contest.end_time
            cards.append(dict(label=self.get_label("final_rank" if ended else "current_rank"),
                              value=f"#{standings.rank or '-'}", max_value=standings.total_participants))
        return render_to_string("exports/partials/student_report/score_cards.html", {"cards": cards})

    def _render_difficulty_stats(self):
        stats = self.data_service.get_difficulty_stats(self.user.id, standings=self._standings)
        items = []
        for level in ("easy", "medium", "hard"):
            row = getattr(stats, level)
            if row["total"]:
                items.append({
                    **row, "label": self.get_label(level),
                    "mark": grade_mark(row["score"] / row["max_score"]) if row["max_score"] else None,
                    "percentage": f'{100 * row["score"] / row["max_score"]:.1f}' if row["max_score"] else "0",
                })
        return render_to_string("exports/partials/student_report/difficulty_stats.html", {
            "items": items, "title": self.get_label("difficulty_stats"), "solved": self.get_label("solved"),
        })

    def _render_problem_grid(self):
        stats = self._standings.user_stats
        items = []
        for cp in self.data_service.get_contest_problems():
            stat = stats.problems.get(cp.problem_id) if stats else None
            count = len(self._submissions_by_problem[cp.problem_id])
            score = stat.score if stat else 0
            if stat and stat.status == "AC":
                icon, tone = "✓", "success"
            elif score:
                icon, tone = "◐", "warning"
            elif stat and stat.status:
                icon, tone = "✗", "danger"
            else:
                icon, tone = "—", "neutral"
            items.append({
                "label": cp.problem.label, "title": cp.problem.title, "score": score, "max_score": cp.max_score,
                "count": count, "status_icon": icon, "status_tone": tone,
                "mark": grade_mark(score / cp.max_score) if cp.max_score and stat and stat.status else None,
                "width": f"{100 * score / cp.max_score:.1f}" if cp.max_score else "0",
            })
        return render_to_string("exports/partials/student_report/problem_grid.html", {
            "legend": [(color, zh if self.is_chinese else en) for _, color, zh, en in GRADE_MARKS],
            "rate_label": "得分率" if self.is_chinese else "Score rate",
            "title": "各題得分" if self.is_chinese else "Scores by problem", "items": items,
            "headers": {
                "problem": "題號" if self.is_chinese else "Problem", "name": "題目" if self.is_chinese else "Title",
                "score": "得分 / 配分" if self.is_chinese else "Score / max", "count": self.get_label("submissions"),
                "result": "結果" if self.is_chinese else "Result",
            },
        })

    def _counted_details(self):
        stats = self._standings.user_stats
        if not stats:
            return []
        by_id = {s.id: s for s in self._user_submissions}
        selected = []
        for cp in self.data_service.get_contest_problems():
            stat = stats.problems.get(cp.problem_id)
            row = by_id.get(stat.counted_submission_id) if stat else None
            if row and row.problem_id == cp.problem_id:
                selected.append((cp, stat, row))
        if not selected:
            return []
        codes = self.data_service.submission_codes(self.user.id, [s.id for _, _, s in selected])
        return [
            dict(label=cp.problem.label, title=cp.problem.title, score=stat.score, maximum=cp.max_score,
                 language={"cpp": "C++", "c": "C", "python": "Python", "java": "Java"}.get(s.language, s.language),
                 continuation=f"{cp.problem.label} 題（續）" if self.is_chinese else f"{cp.problem.label} (continued)",
                 status=s.status, submitted=s.created_at,
                 code_html=highlight_code(codes[s.id], s.language))
            for cp, stat, s in selected if codes.get(s.id)
        ]

    def _generate_cumulative_chart_svg(self, submissions: List[SubmissionDTO]) -> str:
        """Single-axis best-score staircase, using the standings scoring rules."""
        if not submissions:
            return self._empty_chart_svg(self.get_label('no_submissions'))
        scale = self.scale
        width, height = 700 * scale, 240 * scale
        left, right, top, bottom = 50 * scale, 670 * scale, 20 * scale, 190 * scale
        problem_scores = {cp.problem_id: cp.max_score for cp in self.data_service.get_contest_problems()}
        start = self.contest.start_time or self.contest.created_at
        end = self.contest.end_time or timezone.now()
        duration = max((end - start).total_seconds(), 1)
        best, accepted = {}, set()
        points = [(0, 0)]
        total = 0
        for sub in sorted(submissions, key=lambda s: s.created_at):
            pid = sub.problem_id
            if pid not in problem_scores or pid in accepted or sub.status in ('SE', 'pending', 'judging'):
                continue
            value = problem_scores[pid] if sub.status == 'AC' else (sub.score or 0)
            if sub.status == 'AC':
                accepted.add(pid)
            previous = best.get(pid, 0)
            if value > previous or sub.status == 'AC':
                ratio = max(0, min((sub.created_at - start).total_seconds() / duration, 1))
                points.append((ratio, total))
                total += value - previous
                best[pid] = value
                points.append((ratio, total))
        points.append((1, total))
        maximum = max(sum(problem_scores.values()), max(value for _, value in points), 1)
        path = 'M' + ' L'.join(f'{left + x * (right-left)},{bottom - value / maximum * (bottom-top)}' for x, value in points)
        return render_to_string('exports/components/cumulative_chart.svg', {
            'width': width, 'height': height, 'left': left, 'right': right, 'top': top, 'bottom': bottom,
            'path': path, 'final_score': total, 'solved': len(accepted), 'font_size': 11 * scale,
            'grid': [{'y': top + (bottom-top)*i/4, 'value': round(maximum*(4-i)/4), 'label_x': left-8*scale} for i in range(5)],
            'ticks': [{'x': left+(right-left)*i/4, 'y': bottom+18*scale, 'value': f'{int(duration*i/240)//60}:{int(duration*i/240)%60:02d}'} for i in range(5)],
            'axis_y': height-5*scale, 'axis_x': (left+right)/2,
            'score_label': self.get_label('cumulative_score'), 'time_label': self.get_label('time_axis_label'),
        })

    def _empty_chart_svg(self, message: str) -> str:
        """Generate placeholder SVG when no data available."""
        scale = self.scale
        width = 700 * scale
        height = 150 * scale
        context = {
            'width': width,
            'height': height,
            'text_x': width / 2,
            'text_y': height / 2,
            'font_size': 14 * scale,
            'message': message,
        }
        return render_to_string('exports/components/empty_chart.svg', context)
