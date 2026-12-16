"""
URL configuration for submissions app.
"""
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .rehearsal import RehearsalHandInView
from .views import RehearsalSubmissionViewSet, SubmissionViewSet

app_name = 'submissions'

router = DefaultRouter()
router.register(r'rehearsal', RehearsalSubmissionViewSet, basename='rehearsal-submission')
router.register(r'', SubmissionViewSet, basename='submission')

urlpatterns = [
    path("rehearsal/<uuid:contest_id>/hand-in/", RehearsalHandInView.as_view(), name="rehearsal-hand-in"),
    path('', include(router.urls)),
]
