"""Attendance QR endpoints for contests."""
from __future__ import annotations

from base64 import b64encode
from io import BytesIO

from django.utils import timezone
from PIL import Image
from rest_framework import permissions, serializers, status
from rest_framework.decorators import action
from rest_framework.response import Response

from ..access_policy import ContestAccessPolicy
from ..models import Contest, PatrolRecord
from ..permissions import can_manage_contest
from ..services.attendance import (
    ATTENDANCE_EVENT_TYPES,
    ATTENDANCE_REFRESH_SECONDS,
    AttendanceValidationError,
    validate_self_scan_credential,
    issue_scan_grant,
    build_attendance_error_payload,
    build_attendance_qr_value,
    create_attendance_credential,
    create_attendance_event,
    reset_participant_exam_records,
    revoke_patrol_check_in,
)


class AttendanceEventSerializer(serializers.Serializer):
    patrol_note = serializers.CharField(required=False, allow_blank=True, max_length=200)
    patrol_photo = serializers.FileField(required=False)

    mode = serializers.ChoiceField(choices=("student_self_scan", "teacher_assisted"))
    purpose = serializers.ChoiceField(choices=("check_in", "check_out"))
    manual_code = serializers.CharField(required=False, allow_blank=True, max_length=16)
    token = serializers.CharField(required=False, allow_blank=True)
    user_id = serializers.IntegerField(required=False, min_value=1)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=200)
    client_observed_at_ms = serializers.IntegerField(required=False, min_value=0)
    device_kind = serializers.CharField(required=False, allow_blank=True, max_length=32)

    def validate_patrol_photo(self, upload):
        # Bound the decoded dimensions and strip EXIF and any appended data.
        if upload.size > 1024 * 1024:
            raise serializers.ValidationError("Photo too large.")
        try:
            with Image.open(upload, formats=["JPEG"]) as image:
                if max(image.size) > 1280:
                    raise serializers.ValidationError("Photo too large.")
                buffer = BytesIO()
                image.convert("RGB").save(buffer, format="JPEG", quality=82)
                return buffer.getvalue()
        except (OSError, ValueError, Image.DecompressionBombError) as exc:
            raise serializers.ValidationError("Invalid JPEG photo.") from exc

    def validate(self, attrs):
        mode = attrs.get("mode")
        if mode == "student_self_scan":
            if attrs.get("user_id"):
                raise serializers.ValidationError({"user_id": "Forbidden for student self scan."})
            has_token = bool(attrs.get("token"))
            has_manual_code = bool(str(attrs.get("manual_code") or "").strip())
            if has_token and has_manual_code:
                raise serializers.ValidationError({
                    "manual_code": "Use either QR token or manual code, not both.",
                })
            if not has_token and not has_manual_code:
                raise serializers.ValidationError({"token": "Attendance token or manual code is required."})
        if mode == "teacher_assisted":
            if attrs.get("token") or attrs.get("manual_code"):
                raise serializers.ValidationError({"token": "Forbidden for teacher-assisted attendance."})
            if not attrs.get("user_id"):
                raise serializers.ValidationError({"user_id": "Participant user id is required."})
            if not str(attrs.get("reason") or "").strip():
                raise serializers.ValidationError({"reason": "Reason is required."})
        return attrs


class AttendanceValidateSerializer(serializers.Serializer):
    purpose = serializers.ChoiceField(choices=("check_in", "check_out"))
    token = serializers.CharField(required=False, allow_blank=True)
    manual_code = serializers.CharField(required=False, allow_blank=True, max_length=16)


class PatrolEventSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1)
    event_id = serializers.IntegerField(min_value=1)


class ParticipantExamRecordResetSerializer(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1)


def _seconds_until(iso_value: str) -> int:
    try:
        expires_at = timezone.datetime.fromisoformat(iso_value)
    except ValueError:
        return ATTENDANCE_REFRESH_SECONDS
    if timezone.is_naive(expires_at):
        expires_at = timezone.make_aware(expires_at)
    remaining_seconds = (expires_at - timezone.now()).total_seconds()
    return max(0, int(remaining_seconds + 0.999))


def _attendance_disabled_response(contest: Contest) -> Response | None:
    if contest.attendance_check_enabled:
        return None
    return Response(
        build_attendance_error_payload("attendance_not_enabled"),
        status=status.HTTP_400_BAD_REQUEST,
    )


def _validation_error_response(
    exc: AttendanceValidationError,
    *,
    http_status: int = status.HTTP_400_BAD_REQUEST,
) -> Response:
    return Response(
        build_attendance_error_payload(exc.code),
        status=http_status,
    )


class AttendanceMixin:
    @action(detail=True, methods=["get"], permission_classes=[permissions.IsAuthenticated],
            url_path="attendance/patrol-record")
    def patrol_record(self, request, pk=None):
        contest = self.get_object()
        if not can_manage_contest(request.user, contest):
            return Response(status=status.HTTP_403_FORBIDDEN)
        params = PatrolEventSerializer(data=request.query_params)
        params.is_valid(raise_exception=True)
        record = PatrolRecord.objects.filter(
            event__contest=contest, event_id=params.validated_data["event_id"],
            event__user_id=params.validated_data["user_id"],
        ).first()
        if record is None:
            return Response(status=status.HTTP_404_NOT_FOUND)
        return Response({
            "note": record.note,
            "photo": b64encode(record.photo).decode("ascii") if record.photo else None,
        }, headers={"Cache-Control": "private, no-store"})

    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated],
            url_path="attendance/revoke-patrol")
    def revoke_patrol(self, request, pk=None):
        contest = self.get_object()
        serializer = PatrolEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not revoke_patrol_check_in(contest, request.user, **serializer.validated_data):
            return Response({"detail": "Confirmation changed."}, status=status.HTTP_409_CONFLICT)
        return Response({"revoked": True})

    @action(
        detail=True,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated],
        url_path="attendance/qr-token",
    )
    def attendance_qr_token(self, request, pk=None):
        contest: Contest = self.get_object()
        if not can_manage_contest(request.user, contest):
            return Response(
                {"detail": "You do not have permission to perform this action."},
                status=status.HTTP_403_FORBIDDEN,
            )
        disabled = _attendance_disabled_response(contest)
        if disabled is not None:
            return disabled
        if contest.attendance_patrol or contest.attendance_proctor_only:
            return _validation_error_response(AttendanceValidationError("attendance_not_enabled"))
        purpose = request.query_params.get("purpose", "check_in")
        if purpose not in ATTENDANCE_EVENT_TYPES:
            return Response(
                build_attendance_error_payload("invalid_attendance_purpose"),
                status=status.HTTP_400_BAD_REQUEST,
            )

        credential = create_attendance_credential(contest, purpose)
        expires_at = credential.get("expires_at") or (
            timezone.now() + timezone.timedelta(seconds=ATTENDANCE_REFRESH_SECONDS)
        ).isoformat()
        return Response(
            {
                "purpose": purpose,
                "token": credential["token"],
                "manual_code": credential["manual_code"],
                "qr_value": build_attendance_qr_value(credential["token"]),
                "refresh_after_seconds": ATTENDANCE_REFRESH_SECONDS,
                "expires_in_seconds": _seconds_until(expires_at),
                "expires_at": expires_at,
            }
        )

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[permissions.IsAuthenticated, ContestAccessPolicy],
        url_path="attendance/validate",
    )
    def attendance_validate(self, request, pk=None):
        contest: Contest = self.get_object()
        disabled = _attendance_disabled_response(contest)
        if disabled is not None:
            return disabled

        serializer = AttendanceValidateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purpose = serializer.validated_data["purpose"]
        token = serializer.validated_data.get("token") or ""
        manual_code = str(serializer.validated_data.get("manual_code") or "").strip()

        try:
            credential_source = validate_self_scan_credential(
                contest, purpose, token, manual_code
            )
            purpose, grant = issue_scan_grant(contest, request.user, credential_source)
        except AttendanceValidationError as exc:
            return _validation_error_response(exc)

        return Response({
            "valid": True,
            "scan_token": grant,
            "purpose": purpose,
            "credential_source": credential_source,
        })

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[permissions.IsAuthenticated, ContestAccessPolicy],
        url_path="attendance/events",
    )
    def attendance_events(self, request, pk=None):
        contest: Contest = self.get_object()
        disabled = _attendance_disabled_response(contest)
        if disabled is not None:
            return disabled

        if "patrol_note" in request.data or "patrol_photo" in request.data:
            if not can_manage_contest(request.user, contest):
                return Response(status=status.HTTP_403_FORBIDDEN)
            if not contest.attendance_patrol or request.data.get("mode") != "teacher_assisted":
                return Response(status=status.HTTP_400_BAD_REQUEST)
        serializer = AttendanceEventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = create_attendance_event(
                contest=contest,
                actor=request.user,
                data=serializer.validated_data,
            )
        except AttendanceValidationError as exc:
            http_status = (
                status.HTTP_403_FORBIDDEN
                if exc.code == "attendance_teacher_permission_required"
                else status.HTTP_400_BAD_REQUEST
            )
            return _validation_error_response(exc, http_status=http_status)

        error_response = result.get("error_response")
        if error_response is not None:
            return error_response
        if "error_code" in result:
            return Response(
                build_attendance_error_payload(result["error_code"]),
                status=status.HTTP_409_CONFLICT,
            )
        return Response(result["payload"], status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[permissions.IsAuthenticated],
        url_path="participants/reset_exam_record",
    )
    def reset_exam_record(self, request, pk=None):
        contest: Contest = self.get_object()
        if not can_manage_contest(request.user, contest):
            return Response(
                {"detail": "You do not have permission to perform this action."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = ParticipantExamRecordResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = reset_participant_exam_records(
                contest,
                serializer.validated_data["user_id"],
                activity_user=request.user,
            )
        except AttendanceValidationError as exc:
            return _validation_error_response(exc)
        return Response(result)
