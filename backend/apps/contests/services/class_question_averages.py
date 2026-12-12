"""Per-question class averages, the one slice of question statistics a student may see.

A student sees how the class did on each question as a whole, never who scored what:
each row is an aggregate over every participant, with no counts, bands or names.
"""


def _rate(average: float, max_score: float) -> int:
    return round((average / max_score) * 100) if max_score else 0


def build_class_question_rows(items: list[dict]) -> list[dict]:
    """Rows of ``{id, label, order, max_score, average_score}`` as the student-facing payload."""
    return [
        {
            'question_id': item['id'],
            'question_label': item['label'],
            'order': item['order'],
            'max_score': item['max_score'],
            'average_score': item['average_score'],
            'score_rate': _rate(item['average_score'], item['max_score']),
        }
        for item in items
    ]


def coding_question_averages(problems: list[dict], standings: list[dict]) -> list[dict]:
    """Each coding problem's average over every participant; one with no entry counts as zero."""
    count = len(standings)
    items = []
    for problem in problems:
        total = sum(
            (standing.get('problems', {}).get(problem['id']) or {}).get('score', 0) or 0
            for standing in standings
        )
        items.append({
            'id': problem['id'],
            'label': problem.get('label'),
            'order': problem['order'],
            'max_score': problem['score'],
            'average_score': round(total / count, 2) if count else 0,
        })
    return build_class_question_rows(items)
