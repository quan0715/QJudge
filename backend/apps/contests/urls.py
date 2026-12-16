from django.urls import path, include
from rest_framework.routers import DefaultRouter
from rest_framework_nested import routers
from .views import (
    ContestViewSet,
    ContestAnnouncementViewSet,
    GradeAppealViewSet,
    ExamViewSet,
    ContestProblemViewSet,
    ContestExamQuestionViewSet,
    ContestExamPaperViewSet,
    ContestActivityViewSet,
    ExamAnswerViewSet,
)
from .views.exam_question_group import ContestExamQuestionGroupViewSet
from .views.integrity_runs import IntegrityRunViewSet
from .views.exam_feedback import ExamFeedbackView
from .views.exam_runtime_state import ExamRuntimeStateView
from .views.question_translations import QuestionTranslationsView
from apps.submissions.views import SubmissionViewSet

app_name = 'contests'

router = DefaultRouter()
router.register(r'', ContestViewSet, basename='contest')

# Nested router for contest sub-resources
contest_router = routers.NestedSimpleRouter(router, r'', lookup='contest')
contest_router.register(r'announcements', ContestAnnouncementViewSet, basename='contest-announcements')
contest_router.register(r'grade-appeals', GradeAppealViewSet, basename='contest-grade-appeals')
contest_router.register(r'exam', ExamViewSet, basename='contest-exam')
contest_router.register(r'problems', ContestProblemViewSet, basename='contest-problems')
contest_router.register(r'exam-questions', ContestExamQuestionViewSet, basename='contest-exam-questions')
contest_router.register(r'submissions', SubmissionViewSet, basename='contest-submissions')
contest_router.register(r'activities', ContestActivityViewSet, basename='contest-activities')
contest_router.register(r'exam-answers', ExamAnswerViewSet, basename='contest-exam-answers')
contest_router.register(r'exam-question-groups', ContestExamQuestionGroupViewSet, basename='contest-exam-question-groups')
contest_router.register(r'integrity-runs', IntegrityRunViewSet, basename='contest-integrity-runs')

urlpatterns = [
    path("<uuid:contest_pk>/translations/", QuestionTranslationsView.as_view(), name="question-translations"),
    path('<uuid:contest_pk>/exam/feedback/', ExamFeedbackView.as_view(), name='exam-feedback'),
    path('<uuid:contest_pk>/exam/runtime-state/', ExamRuntimeStateView.as_view(), name='exam-runtime-state'),
    path('', include(router.urls)),
    path(
        '<uuid:contest_pk>/exam-paper/',
        ContestExamPaperViewSet.as_view({
            'get': 'list',
            'post': 'create',
            'patch': 'partial_update_collection',
        }),
        name='contest-exam-paper-list',
    ),
    path(
        '<uuid:contest_pk>/exam-paper/<uuid:pk>/',
        ContestExamPaperViewSet.as_view({
            'get': 'retrieve',
            'patch': 'partial_update',
            'delete': 'destroy',
        }),
        name='contest-exam-paper-detail',
    ),
    path('', include(contest_router.urls)),
]
