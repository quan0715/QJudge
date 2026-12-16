from django.db import transaction
from rest_framework import permissions, serializers
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from ..models import ExamDomainPlan
from ..permissions import IsContestOwnerOrAdmin
from ..services.assessment_domains import can_view_domain_report, current_domains, domain_report, question_keys
from ..services.question_edit_lock import lock_contest_for_question_edit


class DomainInput(serializers.Serializer):
    name = serializers.CharField(max_length=32)
    questions = serializers.ListField(child=serializers.UUIDField(), allow_empty=True)


class PlanInput(serializers.Serializer):
    revision = serializers.IntegerField(min_value=0)
    domains = DomainInput(many=True, max_length=8)

    def validate_domains(self, rows):
        if len({row["name"].casefold() for row in rows}) != len(rows):
            raise serializers.ValidationError("Duplicate domain name.")
        for row in rows:
            ids = list(map(str, row["questions"]))
            if len(set(ids)) != len(ids) or not set(ids) <= self.context["keys"]:
                raise serializers.ValidationError("Invalid or repeated question.")
            row["questions"] = ids
        return rows


class AssessmentDomainsMixin:
    @action(detail=True, methods=["get", "put"], url_path="assessment-domains",
            permission_classes=[IsContestOwnerOrAdmin])
    def assessment_domains(self, request, pk=None):
        contest = self.get_object()
        if request.method == "GET":
            plan = ExamDomainPlan.objects.filter(contest=contest).first()
            return Response({
                "revision": plan.revision if plan else 0,
                "domains": current_domains(plan, question_keys(contest), editor=True) if plan else [],
            })

        with transaction.atomic():
            contest = lock_contest_for_question_edit(contest=contest)
            payload = PlanInput(data=request.data, context={"keys": question_keys(contest).keys()})
            payload.is_valid(raise_exception=True)
            plan, _ = ExamDomainPlan.objects.get_or_create(contest=contest)
            if payload.validated_data["revision"] != plan.revision:
                return Response({"detail": "Domain plan changed."}, status=409)
            plan.domains = payload.validated_data["domains"]
            plan.revision += 1
            plan.save()
            return Response({"revision": plan.revision, "domains": plan.domains})

    @action(detail=True, methods=["get"], url_path="domain-results",
            permission_classes=[IsContestOwnerOrAdmin])
    def domain_results(self, request, pk=None):
        return Response(domain_report(self.get_object()))

    @action(detail=True, methods=["get"], url_path="my-domain-results",
            permission_classes=[permissions.IsAuthenticated])
    def my_domain_results(self, request, pk=None):
        contest = self.get_object()
        if not can_view_domain_report(contest, request.user):
            raise PermissionDenied()
        return Response(domain_report(contest, student_id=request.user.pk))
