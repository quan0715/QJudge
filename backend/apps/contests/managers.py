from __future__ import annotations

from typing import Optional

from django.contrib.auth import get_user_model
from django.db import models
from django.db.models import Count, Q

User = get_user_model()


def classroom_manager_filter(user) -> Q:
    """Contests whose bound classroom *user* teaches or assists."""
    return Q(
        classroom_bindings__classroom__memberships__user=user,
        classroom_bindings__classroom__memberships__role__in=("teacher", "ta"),
    )


class ContestQuerySet(models.QuerySet):
    def optimized_for_list(self) -> "ContestQuerySet":
        return (
            self.select_related("owner")
            .prefetch_related("classroom_bindings__classroom")
            .annotate(participant_count=Count("participants"))
        )

    def visible_to(self, *, user: Optional[User], scope: str = "visible") -> "ContestQuerySet":
        if scope == "manage":
            if not user or not user.is_authenticated:
                return self.none()
            if user.is_staff or user.is_superuser:
                return self
            return self.filter(classroom_manager_filter(user)).distinct()

        if not user or not user.is_authenticated:
            return self.none()
        audience = Q(classroom_bindings__classroom__memberships__user=user)
        if not (user.is_staff or user.is_superuser):
            audience &= Q(restrict_students=False) | Q(assigned_students=user) | classroom_manager_filter(user)
        if scope == "participated":
            queryset = self.filter(registrations__user=user).filter(audience)
            if not (user.is_staff or user.is_superuser):
                queryset = queryset.filter(~Q(status="draft") | classroom_manager_filter(user))
            return queryset.distinct()

        return self.filter(audience, status="published").distinct()
