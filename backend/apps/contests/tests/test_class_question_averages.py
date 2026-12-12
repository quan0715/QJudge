from django.test import SimpleTestCase

from apps.contests.services.class_question_averages import (
    build_class_question_rows,
    coding_question_averages,
)


class ClassQuestionRowsTests(SimpleTestCase):
    def test_rows_carry_only_the_aggregate_figures(self):
        rows = build_class_question_rows(
            [{'id': 'q1', 'label': '1', 'order': 1, 'max_score': 40, 'average_score': 30.0}]
        )
        self.assertEqual(
            rows,
            [{
                'question_id': 'q1',
                'question_label': '1',
                'order': 1,
                'max_score': 40,
                'average_score': 30.0,
                'score_rate': 75,
            }],
        )

    def test_rate_rounds_to_a_whole_percent(self):
        rows = build_class_question_rows(
            [{'id': 'q1', 'label': '1', 'order': 1, 'max_score': 3, 'average_score': 1.0}]
        )
        self.assertEqual(rows[0]['score_rate'], 33)

    def test_unscored_question_has_a_zero_rate(self):
        rows = build_class_question_rows(
            [{'id': 'q1', 'label': '1', 'order': 1, 'max_score': 0, 'average_score': 0}]
        )
        self.assertEqual(rows[0]['score_rate'], 0)


class CodingQuestionAveragesTests(SimpleTestCase):
    problems = [
        {'id': 'p1', 'label': 'A', 'order': 1, 'score': 100},
        {'id': 'p2', 'label': 'B', 'order': 2, 'score': 200},
    ]

    def test_averages_each_problem_over_every_participant(self):
        standings = [
            {'problems': {'p1': {'score': 100}, 'p2': {'score': 200}}},
            {'problems': {'p1': {'score': 50}, 'p2': {'score': 0}}},
            {'problems': {'p1': {'score': 0}, 'p2': {'score': 0}}},
        ]
        rows = coding_question_averages(self.problems, standings)
        self.assertEqual([row['question_id'] for row in rows], ['p1', 'p2'])
        self.assertEqual(rows[0]['average_score'], 50.0)
        self.assertEqual(rows[0]['score_rate'], 50)
        self.assertEqual(rows[1]['average_score'], 66.67)
        self.assertEqual(rows[1]['score_rate'], 33)
        self.assertEqual(rows[0]['question_label'], 'A')

    def test_a_participant_without_a_problem_entry_counts_as_zero(self):
        standings = [{'problems': {'p1': {'score': 100}}}, {'problems': {}}]
        rows = coding_question_averages(self.problems, standings)
        self.assertEqual(rows[0]['average_score'], 50.0)

    def test_no_participants_gives_zero_averages(self):
        rows = coding_question_averages(self.problems, [])
        self.assertEqual([row['average_score'] for row in rows], [0, 0])
