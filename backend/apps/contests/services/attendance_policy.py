"""Attendance requirements and validation errors."""
from __future__ import annotations

from typing import Any, Literal, get_args


ATTENDANCE_REFRESH_SECONDS = 300
ATTENDANCE_TOKEN_MAX_AGE_SECONDS = ATTENDANCE_REFRESH_SECONDS
ATTENDANCE_SCAN_SECONDS = 600
ATTENDANCE_QR_PREFIX = "qj-att:v2"
ATTENDANCE_CACHE_PREFIX = "contest-attendance-token"
ATTENDANCE_MANUAL_CODE_CACHE_PREFIX = "contest-attendance-manual-code"
ATTENDANCE_ACTIVE_CREDENTIAL_CACHE_PREFIX = "contest-attendance-active-credential"
ATTENDANCE_MANUAL_CODE_ALPHABET = "0123456789"
ATTENDANCE_MANUAL_CODE_LENGTH = 6
ATTENDANCE_EVENT_TYPES = {
    "check_in": "attendance_check_in",
    "check_out": "attendance_check_out",
}
ATTENDANCE_EVENT_PURPOSES = {value: key for key, value in ATTENDANCE_EVENT_TYPES.items()}
ATTENDANCE_READY_STATUSES = {"photo_confirmed", "teacher_assisted"}
ATTENDANCE_PHOTO_KIND_BY_POLICY = {
    "room": ["room"],
    "room_and_selfie": ["room", "selfie"],
}


# Keep the TypeScript mirror in features/contest/attendance/attendanceErrorCodes.ts in sync.
AttendanceErrorCode = Literal[
    "attendance_check_in_already_completed",
    "attendance_check_in_required",
    "attendance_check_out_already_completed",
    "attendance_credential_conflict",
    "attendance_manual_code_generation_failed",
    "attendance_not_enabled",
    "attendance_teacher_permission_required",
    "attendance_token_required",
    "check_in_only_before_personal_start",
    "checkout_not_available_until_submitted",
    "invalid_attendance_manual_code",
    "invalid_attendance_mode",
    "invalid_attendance_purpose",
    "invalid_attendance_request",
    "invalid_attendance_token",
    "not_registered",
    "participant_not_found",
    "reason_required",
    "token_forbidden_for_teacher_assisted",
    "user_id_forbidden_for_self_scan",
    "user_id_required",
]


ATTENDANCE_ERROR_CODES: tuple[AttendanceErrorCode, ...] = get_args(AttendanceErrorCode)


class AttendanceValidationError(ValueError):
    """Attendance validation failure with a safe public error code."""

    def __init__(self, code: AttendanceErrorCode) -> None:
        self.code = code
        super().__init__(code)


ATTENDANCE_ERROR_MESSAGES: dict[AttendanceErrorCode, str] = {
    "attendance_check_in_already_completed": "Attendance check-in has already been completed.",
    "attendance_check_in_required": (
        "Please complete attendance check-in before starting the exam."
    ),
    "attendance_check_out_already_completed": "Attendance check-out has already been completed.",
    "attendance_credential_conflict": "Use either QR token or manual code, not both.",
    "attendance_manual_code_generation_failed": (
        "Failed to generate an attendance code. Please try again."
    ),
    "attendance_not_enabled": "Attendance check-in is not enabled for this contest.",
    "attendance_teacher_permission_required": (
        "You do not have permission to record attendance for this contest."
    ),
    "attendance_token_required": "Attendance token or manual code is required.",
    "check_in_only_before_personal_start": "Check-in is only available before entering the exam.",
    "checkout_not_available_until_submitted": "Check-out is only available after submitting the exam.",
    "invalid_attendance_manual_code": "The attendance code is invalid or expired.",
    "invalid_attendance_mode": "Invalid attendance mode.",
    "invalid_attendance_purpose": "Invalid attendance purpose.",
    "invalid_attendance_request": "Invalid attendance request.",
    "invalid_attendance_token": "The attendance QR code is invalid or expired.",
    "not_registered": "Only members of this contest's classroom can check in.",
    "participant_not_found": "Participant not found.",
    "reason_required": "Reason is required.",
    "token_forbidden_for_teacher_assisted": "QR token is not accepted for teacher-assisted attendance.",
    "user_id_forbidden_for_self_scan": "User id is not accepted for student self scan.",
    "user_id_required": "Participant user id is required.",
}


assert set(ATTENDANCE_ERROR_MESSAGES.keys()) == set(ATTENDANCE_ERROR_CODES), (
    "ATTENDANCE_ERROR_MESSAGES must define a message for every AttendanceErrorCode"
)


def build_attendance_error_payload(code: AttendanceErrorCode) -> dict[str, Any]:
    return {
        "code": code,
        "error": {
            "message": ATTENDANCE_ERROR_MESSAGES[code],
        },
    }
