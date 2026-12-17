"""
Data service for contest exporters.
Provides a clean interface for querying contest data and calculating statistics.
"""
from typing import List, Optional, Dict

from django.db.models import Prefetch

from ..models import Contest
from apps.problems.models import CodingProblem, TestCase
from apps.question_bank.models import ContestQuestionBinding, QuestionAsset
from apps.question_bank.problem_labels import label_for_contest_problem_order
from apps.submissions.models import Submission

from .dto import (
    ContestDTO,
    ContestProblemDTO,
    ProblemDTO,
    SampleCaseDTO,
    ParticipantDTO,
    SubmissionDTO,
    StandingsDTO,
    UserStandingDTO,
    ProblemStatsDTO,
    DifficultyStatsDTO,
)


def best_submission(submissions: List[SubmissionDTO]) -> Optional[SubmissionDTO]:
    """Prefer the last accepted submission, then the highest score and latest time."""
    for submission in reversed(submissions):
        if submission.status == 'AC':
            return submission
    return max(submissions, key=lambda sub: (sub.score, sub.created_at), default=None)


class ContestDataService:
    """
    Data service for fetching and processing contest data.
    Provides DTOs for use by renderers.
    """

    def __init__(self, contest: Contest, language: str = 'zh-TW'):
        self.contest = contest
        self.language = language
        self._problems_cache: Optional[List[ContestProblemDTO]] = None
        self._participants_cache: Optional[List[ParticipantDTO]] = None

    def get_contest_dto(self, *, question_language=None) -> ContestDTO:
        """Get contest data as DTO."""
        translated = {}
        if question_language:
            from apps.contests.services.question_translations import instruction_data
            translated = instruction_data(self.contest).get("translations", {}).get(question_language, {})
        return ContestDTO(
            id=str(self.contest.id),
            name=self.contest.name,
            description=translated.get("description") or self.contest.description or '',
            rules=translated.get("rules") or self.contest.rules or '',
            start_time=self.contest.start_time,
            end_time=self.contest.end_time,
            cheat_detection_enabled=getattr(self.contest, 'cheat_detection_enabled', False),
            status=self.contest.status,
            scoreboard_visible_during_contest=getattr(
                self.contest, 'scoreboard_visible_during_contest', True
            ),
        )

    def get_contest_problems(self, *, question_language=None) -> List[ContestProblemDTO]:
        """
        Get all problems in the contest, ordered, with score annotation.
        Results are cached for performance.
        """
        if not question_language and self._problems_cache is not None:
            return self._problems_cache

        bindings = (
            ContestQuestionBinding.objects.filter(
                contest=self.contest,
                binding_type=QuestionAsset.AssetType.CODING,
            )
            .select_related('coding_problem', 'coding_problem__question_asset')
            .prefetch_related(
                Prefetch(
                    'coding_problem__test_cases',
                    queryset=TestCase.objects.filter(is_sample=True, is_hidden=False).order_by('id'),
                    to_attr='export_sample_cases',
                ),
                'coding_problem__tags',
            )
            .order_by('order')
        )

        if question_language:
            bindings = bindings.prefetch_related('translations')
        result = []
        for b in bindings:
            if not b.coding_problem:
                continue
            label = self._get_label(b)
            problem_dto = self._format_problem(b.coding_problem, label)
            if question_language:
                self._translate_problem(b, problem_dto, question_language)
            problem_dto.max_score = b.score or 0

            result.append(ContestProblemDTO(
                id=b.id,
                problem_id=str(b.coding_problem_id),
                order=b.order,
                label=label,
                problem=problem_dto,
                max_score=b.score or 0,
            ))

        if not question_language:
            self._problems_cache = result
        return result

    @staticmethod
    def _translate_problem(binding, problem, language):
        # Only the student-visible snapshot is printable. Never use suggestions or
        # silently mix in outdated fields if the question changed after selection.
        from ..services.export_service import ExportValidationError
        from ..services.question_translations import coding_fields, translation_data

        data = translation_data(binding, coding_fields(binding))
        if data['source_language'] == language:
            return
        fields = data['translations'].get(language)
        if not fields:
            raise ExportValidationError(f"Translation unavailable for {problem.label}")
        for key in ('title', 'description', 'input_description', 'output_description', 'hint'):
            setattr(problem, key, fields.get(key, ''))

    def get_participants(self) -> List[ParticipantDTO]:
        """Get everyone who sat the contest."""
        if self._participants_cache is not None:
            return self._participants_cache

        # The contest services package imports exporters, so import lazily to avoid a cycle.
        from ..services.participation import attempted_participants

        rows = attempted_participants(self.contest).values_list(
            'user_id', 'user__username', 'user__email', 'user__profile__display_name',
            'exam_status', 'started_at', 'left_at', named=True,
        )
        self._participants_cache = [
            ParticipantDTO(
                user_id=row.user_id, username=row.user__username, email=row.user__email,
                display_name=row.user__profile__display_name or '', exam_status=row.exam_status,
                started_at=row.started_at, left_at=row.left_at,
            )
            for row in rows
        ]
        return self._participants_cache

    def _ordered_submissions(self):
        return Submission.objects.filter(contest=self.contest).order_by('created_at', 'pk')

    def get_submissions(self, user_id: Optional[int] = None, *, include_code: bool = True) -> List[SubmissionDTO]:
        """
        Get submissions for the contest.

        Args:
            user_id: If provided, filter to this user's submissions only
            include_code: Fetch source text for reports that display it.
        """
        queryset = self._ordered_submissions()
        if user_id is not None:
            queryset = queryset.filter(user_id=user_id)
        fields = ['id', 'user_id', 'problem_id', 'status', 'score', 'language', 'created_at']
        if include_code:
            fields.append('code')
        rows = queryset.values_list(*fields, named=True)
        return [
            SubmissionDTO(
                id=row.id,
                user_id=row.user_id,
                problem_id=str(row.problem_id),
                status=row.status,
                score=row.score or 0,
                language=row.language or '',
                code=(row.code or '') if include_code else '',
                created_at=row.created_at,
            )
            for row in rows
        ]

    def submission_codes(self, user_id, ids):
        """Fetch only the scored sources, scoped to the same exam and student."""
        return dict(Submission.objects.filter(
            contest=self.contest, user_id=user_id, pk__in=ids,
        ).values_list('pk', 'code'))

    def calculate_standings(self, user_id: Optional[int] = None) -> StandingsDTO:
        """
        Calculate standings for all participants.

        Args:
            user_id: If provided, includes user-specific rank info

        Returns:
            StandingsDTO with full standings and optional user-specific stats
        """
        participants = self.get_participants()
        score_rows = self._ordered_submissions().values_list(
            'id', 'user_id', 'problem_id', 'status', 'score', 'created_at', named=True,
        )

        return self._score_rows(user_id, participants, score_rows, ranked=not self.contest.individual_duration_minutes)

    def personal_standings(self, user_id: int, submissions: List[SubmissionDTO]) -> StandingsDTO:
        """Reuse the ordered timeline without loading the class roster or ranking the student."""
        participant = ParticipantDTO(user_id=user_id, username="")
        return self._score_rows(user_id, [participant], submissions, ranked=False)

    def _score_rows(self, user_id, participants, score_rows, *, ranked) -> StandingsDTO:
        contest_problems = self.get_contest_problems()
        # Build stats for each participant
        stats: Dict[int, UserStandingDTO] = {}

        for p in participants:
            problem_stats = {}
            for cp in contest_problems:
                problem_stats[cp.problem_id] = ProblemStatsDTO(
                    problem_id=cp.problem_id,
                    max_score=cp.max_score,
                )

            stats[p.user_id] = UserStandingDTO(
                user_id=p.user_id,
                username=p.username,
                display_name=p.display_name or p.username,
                problems=problem_stats,
            )

        # Process submissions
        start_time = self.contest.start_time or self.contest.created_at

        for sub in score_rows:
            uid = sub.user_id
            pid = str(sub.problem_id)

            if uid not in stats or pid not in stats[uid].problems:
                continue

            p_stat = stats[uid].problems[pid]

            # Skip if already AC
            if p_stat.status == 'AC':
                continue

            if sub.status in ['SE', 'pending', 'judging']:
                continue

            p_stat.tries += 1
            max_score = p_stat.max_score

            if sub.status == 'AC':
                p_stat.counted_submission_id = sub.id
                p_stat.status = 'AC'
                time_diff = sub.created_at - start_time
                minutes = int(time_diff.total_seconds() / 60)
                p_stat.time = minutes

                stats[uid].solved += 1
                penalty = minutes + 20 * (p_stat.tries - 1)
                stats[uid].penalty += penalty

                score_diff = max_score - p_stat.score
                p_stat.score = max_score
                stats[uid].total_score += score_diff
            else:
                p_stat.status = sub.status
                submission_score = sub.score or 0
                if submission_score > p_stat.score:
                    p_stat.counted_submission_id = sub.id
                    score_diff = submission_score - p_stat.score
                    p_stat.score = submission_score
                    stats[uid].total_score += score_diff

        standings_list = list(stats.values())
        if ranked:
            standings_list.sort(key=lambda x: (-x.total_score, -x.solved, x.penalty))
            for i, item in enumerate(standings_list):
                item.rank = i + 1

        user_stats = stats.get(user_id)

        return StandingsDTO(
            rank=user_stats.rank if user_stats else None,
            total_participants=len(standings_list),
            user_stats=user_stats,
            standings=standings_list,
        )

    def get_difficulty_stats(self, user_id: int, *, standings: Optional[StandingsDTO] = None) -> DifficultyStatsDTO:
        """
        Calculate difficulty statistics for a user.

        Args:
            user_id: User ID to calculate stats for
            standings: Existing standings for this user in this contest, if available

        Returns:
            DifficultyStatsDTO with breakdown by difficulty level
        """
        contest_problems = self.get_contest_problems()
        if standings is None:
            standings = self.calculate_standings(user_id)
        user_stats = standings.user_stats
        user_problems = user_stats.problems if user_stats else {}

        stats = DifficultyStatsDTO()

        for cp in contest_problems:
            difficulty = cp.problem.difficulty or 'medium'
            difficulty_data = getattr(stats, difficulty, None)

            if difficulty_data is None:
                continue

            difficulty_data['total'] += 1
            difficulty_data['max_score'] += cp.max_score

            # Check user's performance on this problem
            problem_stat = user_problems.get(cp.problem_id)
            if problem_stat:
                difficulty_data['score'] += problem_stat.score
                if problem_stat.status == 'AC':
                    difficulty_data['solved'] += 1

        return stats

    def get_user_best_submission(
        self,
        user_id: int,
        problem_id: str
    ) -> Optional[SubmissionDTO]:
        """
        Get the best submission for a user on a problem.
        Priority: AC submission > highest score > last submission

        Args:
            user_id: User ID
            problem_id: CodingProblem ID

        Returns:
            Best SubmissionDTO or None if no submissions
        """
        submissions = self.get_submissions(user_id)
        return best_submission([sub for sub in submissions if sub.problem_id == problem_id])

    def _get_label(self, binding) -> str:
        """Return the display label for a contest problem binding (A, B, ...)."""
        return binding.label or label_for_contest_problem_order(binding.order)

    def _format_problem(self, problem: CodingProblem, label: str) -> ProblemDTO:
        """Format a problem's content for export."""
        # Read translations from QuestionAsset (source of truth)
        title = ""
        description = ""
        input_description = ""
        output_description = ""
        hint = ""
        difficulty = "medium"
        difficulty_display = "中等"

        difficulty_display_map = {"easy": "簡單", "medium": "中等", "hard": "困難"}

        if problem.question_asset_id:
            try:
                from apps.question_bank.question_assets import extract_content_from_payload
                asset = problem.question_asset
                title = asset.title or ""
                payload = asset.payload or {}
                difficulty = payload.get("difficulty", "medium")
                difficulty_display = difficulty_display_map.get(difficulty, difficulty)
                content = extract_content_from_payload(payload)
                description = content.get("description", "")
                input_description = content.get("input_description", "")
                output_description = content.get("output_description", "")
                hint = content.get("hint", "")
            except Exception:
                pass

        return ProblemDTO(
            id=str(problem.id),
            label=label,
            title=title,
            description=description,
            input_description=input_description,
            output_description=output_description,
            hint=hint,
            time_limit=problem.time_limit,
            memory_limit=problem.memory_limit,
            difficulty=difficulty,
            difficulty_display=difficulty_display,
            sample_cases=[
                SampleCaseDTO(input=tc.input_data, output=tc.output_data)
                for tc in problem.export_sample_cases
            ],
            tags=[tag.name for tag in problem.tags.all()],
            required_keywords=getattr(problem, 'required_keywords', []) or [],
            forbidden_keywords=getattr(problem, 'forbidden_keywords', []) or [],
        )
